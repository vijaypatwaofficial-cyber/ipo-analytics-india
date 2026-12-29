import { fetchNseIpoDetail, fetchNseMarketFeed, parsePriceRange } from './nseService.js';
import {
  fetchInvestorGainDetail,
  fetchInvestorGainLiveList,
  findInvestorGainEntry,
} from './investorGainService.js';
import { extractBasisFromNseRhpZip, findSebiOfferDocument } from './sebiDrhpService.js';
import { fetchGlobalGmpBoard, getTop10GmpConsensus } from './gmpAggregatorService.js';
import { getPeerAndRecentIpoAnalysis } from './peerMarketService.js';
import { computeValuationAndVerdict } from './valuationService.js';
import { detectRegistrarAdapter, fetchMufgCompanies } from './registrarService.js';
import { persistIpoSnapshot, readRecentIpoSnapshots } from '../firebaseAdmin.js';
import { cachedFetchText, parseNumber, tokenMatchScore } from '../utils/http.js';

function normalizeStatus(nseStatus, igEntry) {
  if (nseStatus === 'Active') return 'Open';
  if (igEntry?.statusCode === 'O') return 'Open';
  if (igEntry?.isAllotted || igEntry?.statusCode === 'C') return 'Closed';
  return 'Upcoming';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Normalizes date strings like "24-Dec", "24-DEC-2026", "30-Dec-2026" to "DD-MMM-YYYY".
 */
export function normalizeDisplayDate(d = '') {
  const s = String(d || '').trim();
  if (!s || s === '-') return '';
  const mFull = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (mFull) {
    const mon = MONTHS.find((x) => x.toLowerCase() === mFull[2].toLowerCase()) || mFull[2];
    return `${mFull[1].padStart(2, '0')}-${mon}-${mFull[3]}`;
  }
  const mShort = s.match(/^(\d{1,2})-([A-Za-z]{3})$/);
  if (mShort) {
    const mon = MONTHS.find((x) => x.toLowerCase() === mShort[2].toLowerCase()) || mShort[2];
    const nowYear = new Date().getFullYear();
    return `${mShort[1].padStart(2, '0')}-${mon}-${nowYear}`;
  }
  return s;
}

function getTodayIstString() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mmm = MONTHS[ist.getUTCMonth()];
  const yyyy = ist.getUTCFullYear();
  return `${dd}-${mmm}-${yyyy}`;
}

function parseSortableDate(d = '') {
  const m = String(d).match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return 0;
  const monIdx = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (monIdx < 0) return 0;
  return Date.UTC(Number(m[3]), monIdx, Number(m[1]));
}

function buildFallbackBiddingFromIg(igDetail, nseBidding = null, status = 'Open') {
  const sub = igDetail?.finalSubscription;
  const res = igDetail?.reservation || {};
  if (!sub) return null;

  const realSummary = nseBidding?.realBiddingSummary?.available ? nseBidding.realBiddingSummary : null;
  const validRatio = realSummary?.priceBidValidRatio ?? 1;
  const findNseQ = (k) => (nseBidding?.orderedQuotas || []).find((x) => x.key === k) || null;

  const buildQuota = (key, label, offered, times, fallbackSubs = []) => {
    const nseQ = findNseQ(key);
    const mergedSubs =
      nseQ?.subCategories?.length > 0 && nseQ.subCategories.some((s) => (s.sharesBid || 0) > 0)
        ? nseQ.subCategories
        : fallbackSubs.map((s) =>
            realSummary && s.timesSubscribed !== null && s.timesSubscribed !== undefined
              ? { ...s, realTimesSubscribed: Number((s.timesSubscribed * validRatio).toFixed(2)) }
              : s
          );
    const sharesBid = nseQ?.sharesBid || null;
    const realTimes =
      realSummary && times !== null && times !== undefined ? Number((times * validRatio).toFixed(2)) : null;
    const realSharesBid = realSummary && sharesBid ? Math.round(sharesBid * validRatio) : null;
    return {
      key,
      label,
      sharesOffered: offered || nseQ?.sharesOffered || null,
      sharesBid,
      timesSubscribed: times ?? 0,
      realTimesSubscribed: realTimes,
      realSharesBid,
      exactCutOffTimes: null,
      exactCutOffSharesBid: null,
      subCategories: mergedSubs,
    };
  };

  return {
    isConsolidated: true,
    sourceLabel: `Exchange Subscription (${sub.dayLabel}${sub.asOfDate ? ` · ${sub.asOfDate}` : ''})`,
    orderedQuotas: [
      buildQuota('qib', 'QIBs (Qualified Institutional Buyers)', res.qibShares, sub.qib, []),
      buildQuota('hni', 'HNIs / NIIs (Non-Institutional Investors)', res.hniShares, sub.nii, [
        sub.bNii !== null ? { shortLabel: 'bNII (> ₹10 Lakh)', timesSubscribed: sub.bNii, sharesBid: null } : null,
        sub.sNii !== null ? { shortLabel: 'sNII (₹2L – ₹10L)', timesSubscribed: sub.sNii, sharesBid: null } : null,
      ].filter(Boolean)),
      buildQuota('retail', 'Retail (Retail Individual Investors)', res.retailShares, sub.retail, []),
    ],
    total: {
      category: 'Total',
      sharesOffered: null,
      sharesBid: realSummary?.totalGraphBids || null,
      timesSubscribed: sub.total ?? 0,
      realTimesSubscribed: realSummary?.totalRealTimes ?? null,
      realSharesBid: realSummary?.exactTotalValidBids ?? null,
      rejectedBelowCutoffBids: realSummary?.rejectedBelowCutoffBids ?? 0,
    },
    realBiddingSummary: realSummary || {
      available: false,
      reason:
        status === 'Closed'
          ? 'Exchange price-band cut-off distribution archived after IPO closure'
          : 'Exchange price-band cut-off distribution pending live update',
    },
  };
}

function computeRetailPctFromNse(bidding) {
  const quotas = bidding?.orderedQuotas || [];
  const total = bidding?.total?.sharesOffered;
  const retailOffered = quotas.find((q) => q.key === 'retail')?.sharesOffered;
  const hniOffered = quotas.find((q) => q.key === 'hni')?.sharesOffered;
  const qibOffered = quotas.find((q) => q.key === 'qib')?.sharesOffered;
  if (!total || !retailOffered) return null;
  return {
    retailPct: Number(((retailOffered / total) * 100).toFixed(2)),
    hniPct: hniOffered ? Number(((hniOffered / total) * 100).toFixed(2)) : null,
    qibPct: qibOffered ? Number(((qibOffered / total) * 100).toFixed(2)) : null,
  };
}

export async function getMergedIpoList() {
  const { value } = await cachedFetchText(
    'orchestrator:merged-list',
    2 * 60 * 1000,
    async () => {
      const fetchIgWithRetry = async () => {
        try {
          const first = await fetchInvestorGainLiveList();
          if (first?.length) return first;
        } catch {
          // retry once after short pause
        }
        await new Promise((r) => setTimeout(r, 350));
        return fetchInvestorGainLiveList().catch(() => []);
      };

      const [nseFeed, igList] = await Promise.all([
        fetchNseMarketFeed().catch(() => ({ current: [], upcoming: [], past: [], fetchedAt: new Date().toISOString() })),
        fetchIgWithRetry(),
      ]);

    const mergedMap = new Map();

    const matchIg = (companyName) => {
      let best = null;
      let bestScore = 0;
      for (const item of igList) {
        const s = tokenMatchScore(companyName, item.cleanName);
        if (s > bestScore) {
          bestScore = s;
          best = item;
        }
      }
      return bestScore >= 0.45 ? best : null;
    };

    for (const row of nseFeed.current || []) {
      const symbol = (row.symbol || '').toUpperCase();
      if (!symbol) continue;
      const ig = matchIg(row.companyName);
      const { lowerBand, upperBand } = parsePriceRange(row.issuePrice);
      mergedMap.set(symbol, {
        symbol,
        series: row.series || 'EQ',
        companyName: row.companyName,
        board: row.segment === 'SME' || row.series === 'SME' ? 'SME' : 'Mainboard',
        status: 'Open',
        isAllotted: Boolean(ig?.isAllotted),
        openDate: normalizeDisplayDate(row.issueStartDate),
        closeDate: normalizeDisplayDate(row.issueEndDate),
        listingDate: normalizeDisplayDate(ig?.listingDate || ''),
        boaDate: normalizeDisplayDate(ig?.boaDate || ''),
        issueType: row.issueType || '',
        priceRange: row.issuePrice || '',
        lowerBand,
        upperBand,
        lotSize: ig?.lotSize || null,
        ipoSizeText: ig?.sizeText || '',
        consolidatedSubTimes: parseNumber(row.noOfTotalMeantcons ?? row.noOfTime),
        fireRating: ig?.fireRating ?? 0,
        hasAnchor: ig?.hasAnchor ?? null,
        igDetailUrl: ig?.detailUrl || null,
        sourceOrigin: 'NSE_LIVE',
      });
    }

    for (const row of nseFeed.upcoming || []) {
      const symbol = (row.symbol || '').toUpperCase();
      if (!symbol || mergedMap.has(symbol)) continue;
      const ig = matchIg(row.companyName || row.company);
      const { lowerBand, upperBand } = parsePriceRange(row.issuePrice || row.priceRange);
      mergedMap.set(symbol, {
        symbol,
        series: row.series || 'EQ',
        companyName: row.companyName || row.company,
        board: row.segment === 'SME' || row.series === 'SME' ? 'SME' : 'Mainboard',
        status: 'Upcoming',
        isAllotted: false,
        openDate: normalizeDisplayDate(row.issueStartDate || row.ipoStartDate),
        closeDate: normalizeDisplayDate(row.issueEndDate || row.ipoEndDate),
        listingDate: normalizeDisplayDate(ig?.listingDate || ''),
        boaDate: normalizeDisplayDate(ig?.boaDate || ''),
        issueType: row.issueType || '',
        priceRange: row.issuePrice || row.priceRange || '',
        lowerBand,
        upperBand,
        lotSize: ig?.lotSize || null,
        ipoSizeText: ig?.sizeText || '',
        consolidatedSubTimes: null,
        fireRating: ig?.fireRating ?? 0,
        hasAnchor: ig?.hasAnchor ?? null,
        igDetailUrl: ig?.detailUrl || null,
        sourceOrigin: 'NSE_UPCOMING',
      });
    }

    for (const row of (nseFeed.past || []).slice(0, 14)) {
      const symbol = (row.symbol || '').toUpperCase();
      if (!symbol || mergedMap.has(symbol)) continue;
      const name = row.companyName || row.company || '';
      const ig = matchIg(name);
      const { lowerBand, upperBand } = parsePriceRange(row.priceRange || '');
      mergedMap.set(symbol, {
        symbol,
        series: row.securityType === 'SME' ? 'SME' : 'EQ',
        companyName: name,
        board: row.securityType === 'SME' ? 'SME' : 'Mainboard',
        status: 'Closed',
        isAllotted: Boolean(ig?.isAllotted),
        openDate: normalizeDisplayDate(row.ipoStartDate),
        closeDate: normalizeDisplayDate(row.ipoEndDate),
        listingDate: normalizeDisplayDate(row.listingDate !== '-' ? row.listingDate : ig?.listingDate || ''),
        boaDate: normalizeDisplayDate(ig?.boaDate || ''),
        issueType: row.issueType || '',
        priceRange: row.priceRange || '',
        lowerBand,
        upperBand,
        lotSize: ig?.lotSize || null,
        ipoSizeText: ig?.sizeText || '',
        consolidatedSubTimes: ig?.subMultiple ?? null,
        fireRating: ig?.fireRating ?? 0,
        hasAnchor: ig?.hasAnchor ?? null,
        igDetailUrl: ig?.detailUrl || null,
        sourceOrigin: 'NSE_PAST',
      });
    }

    for (const ig of igList.slice(0, 20)) {
      const alreadyExists = [...mergedMap.values()].some(
        (x) => tokenMatchScore(x.companyName, ig.cleanName) >= 0.65
      );
      if (alreadyExists) continue;
      const pseudoSymbol = ig.cleanName
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 12);
      if (!pseudoSymbol || mergedMap.has(pseudoSymbol)) continue;

      mergedMap.set(pseudoSymbol, {
        symbol: pseudoSymbol,
        series: ig.board === 'SME' ? 'SME' : 'EQ',
        companyName: ig.cleanName,
        board: ig.board,
        status: normalizeStatus(null, ig),
        isAllotted: ig.isAllotted,
        openDate: normalizeDisplayDate(ig.openDate),
        closeDate: normalizeDisplayDate(ig.closeDate),
        listingDate: normalizeDisplayDate(ig.listingDate),
        boaDate: normalizeDisplayDate(ig.boaDate),
        issueType: 'Book Building',
        priceRange: ig.priceUpper ? `Rs. ${ig.priceUpper}` : 'TBA',
        lowerBand: ig.priceUpper,
        upperBand: ig.priceUpper,
        lotSize: ig.lotSize,
        ipoSizeText: ig.sizeText,
        consolidatedSubTimes: ig.subMultiple,
        fireRating: ig.fireRating,
        hasAnchor: ig.hasAnchor,
        igDetailUrl: ig.detailUrl,
        sourceOrigin: 'INVESTORGAIN_LIVE',
      });
    }

    const rawList = [...mergedMap.values()];

    // Pre-fetch global GMP board once across all portals before mapping 20+ IPOs
    await fetchGlobalGmpBoard().catch(() => []);

    // Enrich with global GMP consensus + DRHP Quota % in parallel (boardOnly avoids 100+ individual page fetches)
    const enriched = await Promise.all(
      rawList.map(async (item, idx) => {
        const shouldFetchIgDetail =
          (item.status === 'Open' || item.status === 'Upcoming' || idx < 10) && Boolean(item.igDetailUrl);
        const [gmp, igDetail] = await Promise.all([
          getTop10GmpConsensus(item.companyName, item.upperBand, item.lotSize, { boardOnly: true }).catch(() => ({
            sourceCount: 0,
            sources: [],
            averageGmpInr: 0,
            estimatedListingPrice: item.upperBand,
            estimatedGainPct: 0,
            estimatedProfitPerLot: 0,
          })),
          shouldFetchIgDetail ? fetchInvestorGainDetail(item.igDetailUrl).catch(() => null) : Promise.resolve(null),
        ]);

        const res = igDetail?.reservation || {};
        const qibRedFlag = res.qibPct !== null && res.qibPct !== undefined ? res.qibPct < 50 : false;
        return {
          ...item,
          retailQuotaPct: res.retailPct ?? null,
          hniQuotaPct: res.hniPct ?? null,
          qibQuotaPct: res.qibPct ?? null,
          employeeQuotaPct: res.employeePct ?? null,
          marketMakerQuotaPct: res.marketMakerPct ?? null,
          qibRedFlag,
          reservationCategories: res.categories || [],
          sebiTrackLabel: res.sebiTrackLabel ?? null,
          avgGmpInr: gmp.averageGmpInr,
          gmpSourceCount: gmp.sourceCount,
          estimatedListingPrice: gmp.estimatedListingPrice,
          estimatedGainPct: gmp.estimatedGainPct,
          estimatedProfitPerLot: gmp.estimatedProfitPerLot,
        };
      })
    );

    const order = { Open: 0, Upcoming: 1, Closed: 2 };
    enriched.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));

    const storedSnapshots = await readRecentIpoSnapshots(25);

    return {
      ipos: enriched,
      counts: {
        open: enriched.filter((i) => i.status === 'Open').length,
        upcoming: enriched.filter((i) => i.status === 'Upcoming').length,
        closed: enriched.filter((i) => i.status === 'Closed').length,
        total: enriched.length,
      },
      cachedSnapshotCount: storedSnapshots.length,
      fetchedAt: new Date().toISOString(),
    };
  },
  (val) => Boolean(val?.ipos?.some((i) => Boolean(i.igDetailUrl)))
  );

  return value;
}

export async function getFullIpoAnalysis(symbol, series = 'EQ', { fast = false } = {}) {
  const cleanSym = String(symbol || '').trim().toUpperCase();
  const cleanSeries = String(series || 'EQ').trim().toUpperCase();
  const cacheKey = fast
    ? `orchestrator:fast:${cleanSym}:${cleanSeries}`
    : `orchestrator:full:${cleanSym}:${cleanSeries}`;

  const { value } = await cachedFetchText(cacheKey, 3 * 60 * 1000, async () => {
    const { ipos } = await getMergedIpoList();
    const baseItem = ipos.find((x) => x.symbol === cleanSym) || {
      symbol: cleanSym,
      series: cleanSeries,
      companyName: cleanSym,
      status: 'Open',
      upperBand: null,
      lotSize: null,
    };

    const igDetailPromise = baseItem.igDetailUrl
      ? fetchInvestorGainDetail(baseItem.igDetailUrl)
          .then((d) => ({ entry: { detailUrl: baseItem.igDetailUrl, fireRating: baseItem.fireRating, lotSize: baseItem.lotSize }, detail: d }))
          .catch(() => ({ entry: null, detail: null }))
      : findInvestorGainEntry(baseItem.companyName)
          .then(async (entry) => ({
            entry,
            detail: entry?.detailUrl ? await fetchInvestorGainDetail(entry.detailUrl).catch(() => null) : null,
          }))
          .catch(() => ({ entry: null, detail: null }));

    const [nseDetail, igPack, gmpPre] = await Promise.all([
      fetchNseIpoDetail(cleanSym, baseItem.series || cleanSeries).catch(() => null),
      igDetailPromise,
      getTop10GmpConsensus(baseItem.companyName, baseItem.upperBand, baseItem.lotSize, { boardOnly: fast }).catch(() => null),
    ]);

    const igEntry = igPack?.entry || null;
    const igDetail = igPack?.detail || null;
    const effectiveUpperBand = nseDetail?.issueInfo?.upperBand ?? baseItem.upperBand ?? null;
    const effectiveLotSize = nseDetail?.issueInfo?.bidLot ?? baseItem.lotSize ?? igEntry?.lotSize ?? null;

    const gmpData =
      gmpPre && effectiveUpperBand === baseItem.upperBand && effectiveLotSize === baseItem.lotSize
        ? gmpPre
        : await getTop10GmpConsensus(baseItem.companyName, effectiveUpperBand, effectiveLotSize, { boardOnly: fast });

    const directPdf = igDetail?.directProspectusPdfs?.[0] || null;
    const directSebiPage = igDetail?.sebiFilingUrls?.[0] || null;
    const sebiDoc = fast
      ? {
          matched: Boolean(directPdf || directSebiPage),
          sourceWebsite: 'https://www.sebi.gov.in/filings/public-issues.html',
          primaryFiling:
            directPdf || directSebiPage
              ? {
                  docType: 'DRHP',
                  date: '',
                  title: `${baseItem.companyName} DRHP`,
                  pageUrl: directSebiPage,
                  pdfUrl: directPdf,
                }
              : null,
          relatedFilings: [],
        }
      : await findSebiOfferDocument(
          baseItem.companyName,
          igDetail?.sebiFilingUrls || [],
          igDetail?.directProspectusPdfs || []
        ).catch(() => ({
          matched: false,
          sourceWebsite: 'https://www.sebi.gov.in/filings/public-issues.html',
          primaryFiling: null,
          relatedFilings: [],
        }));

    // Use NSE live consolidated bidding when populated; otherwise use InvestorGain final Day-N exchange subscription (essential for Closed / Past IPOs!)
    const nseQuotas = nseDetail?.bidding?.orderedQuotas || [];
    const nseHasBids = nseQuotas.some((q) => (q.timesSubscribed || 0) > 0 || (q.sharesOffered || 0) > 0);
    const effectiveBidding = nseHasBids
      ? nseDetail.bidding
      : buildFallbackBiddingFromIg(igDetail, nseDetail?.bidding, baseItem.status) || nseDetail?.bidding || null;

    // Resolve Retail Portion % (35% vs 15% vs 10%) from DRHP Reservation Table -> NSE activeCat fallback
    const igRes = igDetail?.reservation || {};
    const nseRatios = computeRetailPctFromNse(nseDetail?.bidding);
    const retailQuotaPct = igRes.retailPct ?? nseRatios?.retailPct ?? baseItem.retailQuotaPct ?? null;
    const hniQuotaPct = igRes.hniPct ?? nseRatios?.hniPct ?? baseItem.hniQuotaPct ?? null;
    const qibQuotaPct = igRes.qibPct ?? nseRatios?.qibPct ?? baseItem.qibQuotaPct ?? null;
    const sebiTrackLabel =
      igRes.sebiTrackLabel ||
      (retailQuotaPct !== null
        ? retailQuotaPct >= 30 && retailQuotaPct <= 40
          ? `${retailQuotaPct}% Retail (SEBI Reg 6(1))`
          : retailQuotaPct >= 8 && retailQuotaPct <= 12
          ? `${retailQuotaPct}% Retail (SEBI Reg 6(2))`
          : `${retailQuotaPct}% Retail Quota`
        : null);

    // Skip heavy synchronous NSE RHP ZIP downloads; on-demand /drhp-verify handles direct SEBI PDF verification
    const rhpBasis = null;

    const enrichedIgDetail = igDetail
      ? { ...igDetail, fireRating: igEntry?.fireRating ?? baseItem.fireRating ?? 0 }
      : {
          fireRating: igEntry?.fireRating ?? baseItem.fireRating ?? 0,
          anchorBook: {
            totalInvestors: 0,
            totalSharesAllotted: nseDetail?.issueInfo?.anchorSharesFromIssueInfo || 0,
            totalAmountCr: 0,
            pctOfIssue: null,
            anchorDemandText: null,
            top10Descending: [],
            hasMajorMutualFund: false,
            hasMajorBank: false,
            matchedMutualFunds: [],
            matchedBanks: [],
            anchorWarning:
              'Warning: No Anchor Investor book allocation was conducted or disclosed for this IPO (no major mutual fund or bank anchor backing).',
          },
          valuationMetrics: {},
          financials: [],
        };

    const effectiveNseForValuation = {
      ...(nseDetail || {}),
      bidding: effectiveBidding,
      issueInfo: {
        ...(nseDetail?.issueInfo || {}),
        upperBand: effectiveUpperBand,
        lowerBand: nseDetail?.issueInfo?.lowerBand ?? baseItem.lowerBand ?? null,
      },
    };

    const valuation = computeValuationAndVerdict({
      nseDetail: effectiveNseForValuation,
      igDetail: enrichedIgDetail,
      gmpData,
      sebiDoc,
      rhpBasis,
    });

    const registrarName =
      nseDetail?.issueInfo?.registrarName || igDetail?.registrarEmail || 'Registrar Pending';
    const registrarAdapter = detectRegistrarAdapter(registrarName);

    const result = {
      summary: {
        ...baseItem,
        upperBand: effectiveUpperBand,
        lowerBand: nseDetail?.issueInfo?.lowerBand ?? baseItem.lowerBand ?? null,
        lotSize: effectiveLotSize,
        fireRating: igEntry?.fireRating ?? baseItem.fireRating ?? 0,
        teamRatingText: igDetail?.teamRatingText || null,
        retailQuotaPct,
        hniQuotaPct,
        qibQuotaPct,
        employeeQuotaPct: igRes.employeePct ?? null,
        marketMakerQuotaPct: igRes.marketMakerPct ?? null,
        qibRedFlag: qibQuotaPct !== null && qibQuotaPct < 50,
        sebiTrackLabel,
      },
      quotaAllocation: {
        retailQuotaPct,
        hniQuotaPct,
        qibQuotaPct,
        qibTotalIssuePct: igRes.qibTotalIssuePct ?? qibQuotaPct ?? null,
        hniTotalIssuePct: igRes.hniTotalIssuePct ?? hniQuotaPct ?? null,
        retailTotalIssuePct: igRes.retailTotalIssuePct ?? retailQuotaPct ?? null,
        employeeQuotaPct: igRes.employeePct ?? null,
        marketMakerQuotaPct: igRes.marketMakerPct ?? null,
        qibRedFlag: qibQuotaPct !== null && qibQuotaPct < 50,
        retailShares: igRes.retailShares ?? effectiveBidding?.orderedQuotas?.find((q) => q.key === 'retail')?.sharesOffered ?? null,
        hniShares: igRes.hniShares ?? effectiveBidding?.orderedQuotas?.find((q) => q.key === 'hni')?.sharesOffered ?? null,
        qibShares: igRes.qibShares ?? effectiveBidding?.orderedQuotas?.find((q) => q.key === 'qib')?.sharesOffered ?? null,
        employeeShares: igRes.employeeShares ?? null,
        marketMakerShares: igRes.marketMakerShares ?? null,
        sebiTrackLabel,
        categories: igRes.categories || [],
      },
      nseIssueInfo: nseDetail?.issueInfo || null,
      consolidatedBidding: effectiveBidding,
      anchorBook: enrichedIgDetail.anchorBook,
      valuation,
      financials: enrichedIgDetail.financials || [],
      gmpConsensus: gmpData,
      sebiDrhp: sebiDoc,
      registrar: {
        name: registrarName,
        contact: nseDetail?.issueInfo?.registrarContact || igDetail?.registrarEmail || '',
        ...registrarAdapter,
      },
      fetchedAt: new Date().toISOString(),
    };

    await persistIpoSnapshot({
      symbol: cleanSym,
      companyName: baseItem.companyName,
      status: baseItem.status,
      closeDate: baseItem.closeDate,
      upperBand: effectiveUpperBand || 0,
      avgGmpInr: gmpData.averageGmpInr || 0,
      fireRating: result.summary.fireRating || 0,
      verdict: valuation.recommendation.verdict,
    });

    return result;
  });

  return value;
}

export async function getApplyOrNotByClosingDate(targetCloseDate = null) {
  const todayStr = getTodayIstString();
  const { ipos } = await getMergedIpoList();

  // Include ALL closing dates across Open, Upcoming, and Closed/Listed IPOs!
  const allDatesSet = new Set(ipos.map((i) => i.closeDate).filter(Boolean));
  const sortedDates = [...allDatesSet].sort((a, b) => parseSortableDate(b) - parseSortableDate(a));

  const openDates = new Set(ipos.filter((i) => i.status === 'Open').map((i) => i.closeDate).filter(Boolean));
  const defaultDate =
    openDates.has(todayStr)
      ? todayStr
      : [...openDates][0] || sortedDates[0] || todayStr;

  const selectedDate = targetCloseDate || defaultDate;
  const availableClosingDates = sortedDates.includes(todayStr)
    ? sortedDates
    : [todayStr, ...sortedDates];

  const matchingIpos = ipos.filter((i) => i.closeDate === selectedDate);

  // Instant short-circuit when NO IPO closes on selectedDate (e.g. Today has 0 closing IPOs)
  if (!matchingIpos.length) {
    return {
      todayDate: todayStr,
      availableClosingDates,
      selectedClosingDate: selectedDate,
      nextSuggestedDate: [...openDates][0] || sortedDates[0] || null,
      multipleClosingSameDate: false,
      ipoCountOnDate: 0,
      sections: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  const { value } = await cachedFetchText(`orchestrator:apply-guide:${selectedDate}`, 2 * 60 * 1000, async () => {
    const analyses = await Promise.all(
      matchingIpos.map((item) => getFullIpoAnalysis(item.symbol, item.series))
    );

    return {
      todayDate: todayStr,
      availableClosingDates,
      selectedClosingDate: selectedDate,
      nextSuggestedDate: [...openDates][0] || sortedDates[0] || null,
      multipleClosingSameDate: analyses.length > 1,
      ipoCountOnDate: analyses.length,
      sections: analyses,
      fetchedAt: new Date().toISOString(),
    };
  });

  return value;
}

export async function getRegistrarDirectory() {
  const [mufgList, { ipos }] = await Promise.all([
    fetchMufgCompanies().catch(() => []),
    getMergedIpoList(),
  ]);
  return {
    mufgLiveCompanies: mufgList,
    ipoDirectory: ipos,
    fetchedAt: new Date().toISOString(),
  };
}

export async function getIpoPeerMarketAnalysis(symbol, series = 'EQ') {
  const cleanSym = String(symbol || '').trim().toUpperCase();
  const cleanSeries = String(series || 'EQ').trim().toUpperCase();

  const { value } = await cachedFetchText(`orchestrator:peers:${cleanSym}:${cleanSeries}`, 10 * 60 * 1000, async () => {
    const quick = await getFullIpoAnalysis(cleanSym, cleanSeries, { fast: true });
    return getPeerAndRecentIpoAnalysis({
      companyName: quick?.summary?.companyName || cleanSym,
      symbol: cleanSym,
      drhpPeers: quick?.valuation?.peers || [],
      closeDate: quick?.summary?.closeDate || '',
    });
  });

  return value;
}
