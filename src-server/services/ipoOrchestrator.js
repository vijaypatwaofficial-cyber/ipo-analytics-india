import { fetchNseIpoDetail, fetchNseMarketFeed, parsePriceRange } from './nseService.js';
import {
  fetchInvestorGainDetail,
  fetchInvestorGainLiveList,
  findInvestorGainEntry,
} from './investorGainService.js';
import { extractBasisFromNseRhpZip, findSebiOfferDocument } from './sebiDrhpService.js';
import { getTop10GmpConsensus } from './gmpAggregatorService.js';
import { computeValuationAndVerdict } from './valuationService.js';
import { detectRegistrarAdapter, fetchMufgCompanies } from './registrarService.js';
import { persistIpoSnapshot, readRecentIpoSnapshots } from '../firebaseAdmin.js';
import { parseNumber, tokenMatchScore } from '../utils/http.js';

function normalizeStatus(nseStatus, igEntry) {
  if (nseStatus === 'Active') return 'Open';
  if (igEntry?.statusCode === 'O') return 'Open';
  if (igEntry?.isAllotted || igEntry?.statusCode === 'C') return 'Closed';
  return 'Upcoming';
}

function normalizeDisplayDate(d = '') {
  return String(d || '').trim();
}

export async function getMergedIpoList() {
  const [nseFeed, igList] = await Promise.all([
    fetchNseMarketFeed().catch(() => ({ current: [], upcoming: [], past: [], fetchedAt: new Date().toISOString() })),
    fetchInvestorGainLiveList().catch(() => []),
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

  // 1. NSE Open / Current issues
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
      listingDate: ig?.listingDate || '',
      boaDate: ig?.boaDate || '',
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

  // 2. NSE Upcoming issues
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
      listingDate: ig?.listingDate || '',
      boaDate: ig?.boaDate || '',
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

  // 3. NSE Recently Past / Closed issues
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
      boaDate: ig?.boaDate || '',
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

  // 4. Add any InvestorGain Upcoming/Open IPOs not yet listed on NSE API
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
      openDate: ig.openDate,
      closeDate: ig.closeDate,
      listingDate: ig.listingDate,
      boaDate: ig.boaDate,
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

  // Enrich with Top-10 Post-Dec-23 GMP consensus in parallel (fast cached calls)
  const rawList = [...mergedMap.values()];
  const enriched = await Promise.all(
    rawList.map(async (item) => {
      const gmp = await getTop10GmpConsensus(item.companyName, item.upperBand, item.lotSize).catch(
        () => ({
          sourceCount: 0,
          sources: [],
          averageGmpInr: 0,
          estimatedListingPrice: item.upperBand,
          estimatedGainPct: 0,
          estimatedProfitPerLot: 0,
        })
      );
      return {
        ...item,
        avgGmpInr: gmp.averageGmpInr,
        gmpSourceCount: gmp.sourceCount,
        estimatedListingPrice: gmp.estimatedListingPrice,
        estimatedGainPct: gmp.estimatedGainPct,
        estimatedProfitPerLot: gmp.estimatedProfitPerLot,
      };
    })
  );

  // Sort: Open first, then Upcoming, then Closed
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
}

export async function getFullIpoAnalysis(symbol, series = 'EQ') {
  const { ipos } = await getMergedIpoList();
  const cleanSym = String(symbol || '').trim().toUpperCase();
  const baseItem = ipos.find((x) => x.symbol === cleanSym) || {
    symbol: cleanSym,
    series,
    companyName: cleanSym,
    status: 'Open',
    upperBand: null,
    lotSize: null,
  };

  const [nseDetail, igEntry] = await Promise.all([
    fetchNseIpoDetail(cleanSym, baseItem.series || series).catch(() => null),
    baseItem.igDetailUrl
      ? Promise.resolve({
          detailUrl: baseItem.igDetailUrl,
          fireRating: baseItem.fireRating,
          lotSize: baseItem.lotSize,
        })
      : findInvestorGainEntry(baseItem.companyName).catch(() => null),
  ]);

  const effectiveUpperBand = nseDetail?.issueInfo?.upperBand ?? baseItem.upperBand ?? null;
  const effectiveLotSize = nseDetail?.issueInfo?.bidLot ?? baseItem.lotSize ?? igEntry?.lotSize ?? null;

  const [igDetail, gmpData, sebiDoc] = await Promise.all([
    fetchInvestorGainDetail(igEntry?.detailUrl).catch(() => null),
    getTop10GmpConsensus(baseItem.companyName, effectiveUpperBand, effectiveLotSize),
    findSebiOfferDocument(baseItem.companyName).catch(() => ({
      matched: false,
      sourceWebsite: 'https://www.sebi.gov.in/filings/public-issues.html',
      primaryFiling: null,
      relatedFilings: [],
    })),
  ]);

  // If InvestorGain detail didn't provide EPS, extract directly from NSE RHP ZIP PDF
  let rhpBasis = null;
  if (!igDetail?.valuationMetrics?.epsPost && !igDetail?.valuationMetrics?.epsPre && nseDetail?.issueInfo?.rhpZipUrl) {
    rhpBasis = await extractBasisFromNseRhpZip(nseDetail.issueInfo.rhpZipUrl).catch(() => null);
  }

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
            'Warning: No major Mutual Fund or major Bank participated in this Anchor Book (or Anchor Book allocation is not applicable).',
        },
        valuationMetrics: {},
        financials: [],
      };

  const valuation = computeValuationAndVerdict({
    nseDetail,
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
    },
    nseIssueInfo: nseDetail?.issueInfo || null,
    consolidatedBidding: nseDetail?.bidding || null,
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

  // Persist snapshot to Firestore ipoSnapshots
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
}

export async function getApplyOrNotByClosingDate(targetCloseDate = null) {
  const { ipos } = await getMergedIpoList();
  const candidates = ipos.filter((i) => i.status === 'Open' || i.status === 'Upcoming');
  const pool = candidates.length ? candidates : ipos.slice(0, 4);

  const groupedDates = [...new Set(pool.map((i) => i.closeDate || 'TBA'))];
  const selectedDate =
    targetCloseDate && groupedDates.includes(targetCloseDate) ? targetCloseDate : groupedDates[0] || 'TBA';

  const matchingIpos = pool.filter((i) => (i.closeDate || 'TBA') === selectedDate);
  const analyses = await Promise.all(
    matchingIpos.map((item) => getFullIpoAnalysis(item.symbol, item.series))
  );

  return {
    availableClosingDates: groupedDates,
    selectedClosingDate: selectedDate,
    multipleClosingSameDate: analyses.length > 1,
    ipoCountOnDate: analyses.length,
    sections: analyses,
    fetchedAt: new Date().toISOString(),
  };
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
