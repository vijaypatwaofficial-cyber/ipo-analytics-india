import * as cheerio from 'cheerio';
import { cachedFetchText, fetchWithTimeout, parseCroreValue, parseNumber, tokenMatchScore } from '../utils/http.js';

const MAJOR_MUTUAL_FUNDS = [
  'sbi ',
  'hdfc ',
  'icici prudential',
  'icici pru',
  'nippon india',
  'kotak mahindra',
  'kotak ',
  'axis ',
  'mirae asset',
  'aditya birla',
  'dsp ',
  'uti ',
  'tata ',
  'bandhan ',
  'franklin templeton',
  'sundaram ',
  'edelweiss ',
  'hsbc ',
  'parag parikh',
  'ppfas',
  'motilal oswal',
  'quant ',
  'invesco ',
  'canara robeco',
  'whiteoak',
  'baroda bnp',
  'bajaj finserv',
  'mahindra manulife',
  'pgim ',
  '360 one',
  'mutual fund',
];

const MINOR_DOMESTIC_MFS = ['iti ', 'taurus ', 'union ', 'lic ', 'shriram ', 'samco ', 'helios ', 'trust mf'];

const MAJOR_BANKS_AND_INSURERS = [
  'state bank of india',
  'sbi life',
  'hdfc bank',
  'hdfc life',
  'icici bank',
  'icici lombard',
  'icici prudential life',
  'axis bank',
  'kotak mahindra bank',
  'bank of baroda',
  'canara bank',
  'punjab national bank',
  'indusind bank',
  'federal bank',
  'yes bank',
  'idfc first',
  'life insurance corporation',
  'lic of india',
  'max life',
  'bajaj allianz',
  'tata aia',
  'goldman sachs',
  'morgan stanley',
  'jpmorgan',
  'jp morgan',
  'citigroup',
  'citibank',
  'nomura',
  'ubs ',
  'bnp paribas',
  'societe generale',
  'bank of america',
  'bofa',
  'barclays',
  'deutsche bank',
  'hsbc',
  'merrill lynch',
];

export function analyzeAnchorInstitutions(anchors = []) {
  const matchedMutualFunds = [];
  const matchedSmallerMfs = [];
  const matchedBanks = [];

  for (const row of anchors) {
    const low = String(row.investorName || '').toLowerCase();
    const looksLikeFund = /\bfund\b|\bmf\b|\bmutual\b|\bscheme\b/i.test(low);
    const isMajorMf =
      (looksLikeFund && MAJOR_MUTUAL_FUNDS.some((k) => low.includes(k))) ||
      /\bmutual\s*fund\b/i.test(low);
    const isMinorMf = !isMajorMf && looksLikeFund && MINOR_DOMESTIC_MFS.some((k) => low.includes(k));
    const isBank = MAJOR_BANKS_AND_INSURERS.some((k) => low.includes(k));

    if (isMajorMf) matchedMutualFunds.push(row.investorName);
    else if (isMinorMf) matchedSmallerMfs.push(row.investorName);
    if (isBank) matchedBanks.push(row.investorName);
  }

  const hasMajorMutualFund = matchedMutualFunds.length > 0;
  const hasMajorBank = matchedBanks.length > 0;

  let anchorWarning = null;
  if (!anchors.length) {
    anchorWarning =
      'Warning: No Anchor Investor book allocation was conducted or disclosed for this IPO (no major mutual fund or bank anchor backing).';
  } else if (!hasMajorMutualFund && !hasMajorBank && matchedSmallerMfs.length > 0) {
    anchorWarning =
      `Warning: No Tier-1 Major Mutual Fund or Major Bank participated in the Anchor Book (only smaller MFs: ${matchedSmallerMfs.join(', ')}).`;
  } else if (!hasMajorMutualFund && !hasMajorBank) {
    anchorWarning =
      'Warning: No major Mutual Fund or major Bank participated in this Anchor Book — anchor demand is driven solely by AIFs/FPIs/NBFCs.';
  } else if (!hasMajorMutualFund) {
    anchorWarning =
      'Notice: No major domestic Mutual Fund participated in the Anchor Book (institutional backing relies on banks/FPIs/other funds).';
  }

  return {
    hasMajorMutualFund,
    hasMajorBank,
    matchedMutualFunds: [...new Set(matchedMutualFunds)],
    matchedSmallerMfs: [...new Set(matchedSmallerMfs)],
    matchedBanks: [...new Set(matchedBanks)],
    anchorWarning,
  };
}

function extractAllHtmlChunks(rawHtml) {
  const unescaped = rawHtml
    .replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>')
    .replace(/\\u0026/gi, '&')
    .replace(/\\r/g, '')
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/');

  // Collect raw DOM plus any HTML fragments embedded inside <script> tags
  const scriptTables = unescaped.match(/<table[\s\S]*?<\/table>/gi) || [];
  return `${rawHtml}\n<!--RSC_TABLES-->\n${scriptTables.join('\n')}`;
}

export async function fetchInvestorGainLiveList() {
  const { value } = await cachedFetchText('ig:live-list', 2 * 60 * 1000, async () => {
    const res = await fetchWithTimeout('https://www.investorgain.com/report/ipo-live/331/', {}, 10000);
    if (!res.ok) throw new Error(`InvestorGain HTTP ${res.status}`);
    const html = await res.text();
    const $ = cheerio.load(html);
    const items = [];

    $('table tbody tr').each((_, tr) => {
      const tds = $(tr).find('td');
      if (tds.length < 6) return;

      const nameTd = $(tds[0]);
      const linkEl = nameTd.find('a').first();
      const rawHref = linkEl.attr('href') || '';
      const rawName = linkEl.text().trim() || nameTd.text().trim();
      const badges = nameTd
        .find('span.badge')
        .map((__, sp) => $(sp).text().trim())
        .get();

      const statusCode = badges.find((b) => ['O', 'C', 'U'].includes(b)) || null;
      const isAllotted = badges.some((b) => /^ALLOTTED$/i.test(b));
      const isSme = badges.some((b) => /\bSME\b/i.test(b));

      const ratingHtml = $(tds[1]).html() || '';
      const ratingText = $(tds[1]).text() || '';
      const fireRating = Math.max(
        (ratingHtml.match(/&#128293;/g) || []).length,
        (ratingText.match(/🔥/g) || []).length
      );

      const subText = $(tds[2]).text().trim();
      const priceText = $(tds[3]).text().trim();
      const sizeText = $(tds[4]).text().trim();
      const lotText = $(tds[5]).text().trim();
      const openDate = tds.length > 6 ? $(tds[6]).text().trim() : '';
      const closeDate = tds.length > 7 ? $(tds[7]).text().trim() : '';
      const boaDate = tds.length > 8 ? $(tds[8]).text().trim() : '';
      const listingDate = tds.length > 9 ? $(tds[9]).text().trim() : '';
      const updatedOn = tds.length > 10 ? $(tds[10]).text().trim() : '';
      const anchorCell = tds.length > 11 ? $(tds[11]).text().trim() : '';

      let detailUrl = null;
      const idMatch = rawHref.match(/\/(?:gmp|ipo)\/([^/]+)\/(\d+)\/?/);
      if (idMatch) {
        detailUrl = `https://www.investorgain.com/ipo/${idMatch[1]}/${idMatch[2]}/`;
      }

      const cleanName = rawName
        .replace(/\b(NSE SME|BSE SME|IPO|FPO|InvIT)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanName) return;

      items.push({
        rawName,
        cleanName,
        board: isSme ? 'SME' : 'Mainboard',
        statusCode: statusCode || (isAllotted ? 'C' : 'U'),
        isAllotted,
        fireRating,
        subText,
        subMultiple: parseNumber(subText),
        priceUpper: parseNumber(priceText),
        sizeText,
        lotSize: parseNumber(lotText),
        openDate,
        closeDate,
        boaDate,
        listingDate,
        updatedOn,
        hasAnchor: anchorCell.includes('✅'),
        detailUrl,
        gmpReportUrl: rawHref ? `https://www.investorgain.com${rawHref}` : null,
      });
    });

    return items;
  });

  return value;
}

export async function findInvestorGainEntry(companyName) {
  const list = await fetchInvestorGainLiveList();
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    const score = tokenMatchScore(companyName, item.cleanName);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore >= 0.45 ? best : null;
}

export async function fetchInvestorGainDetail(detailUrl) {
  if (!detailUrl) return null;
  const { value } = await cachedFetchText(`ig:detail:${detailUrl}`, 3 * 60 * 1000, async () => {
    const res = await fetchWithTimeout(detailUrl, {}, 12000);
    if (!res.ok) throw new Error(`InvestorGain detail HTTP ${res.status}`);
    const rawHtml = await res.text();
    const combinedHtml = extractAllHtmlChunks(rawHtml);
    const $ = cheerio.load(combinedHtml);

    // 1. Parse AnchorTable -> sort descending by Amount / Shares -> Top 10
    const anchorRows = [];
    const seenAnchors = new Set();
    let anchorSummary = { totalShares: null, totalAmountCr: null, pctOfIssue: null };

    $('#AnchorTable tbody tr, #AnchorTable tr').each((_, tr) => {
      const cells = $(tr)
        .find('td')
        .map((__, td) => $(td).text().replace(/\s+/g, ' ').trim())
        .get();
      if (!cells.length) return;

      // Summary row usually has empty # column and totals in shares/amount
      if (!cells[0] && cells.length >= 5) {
        anchorSummary = {
          totalShares: parseNumber(cells[1]),
          totalAmountCr: parseCroreValue(cells[2]),
          pctOfIssue: parseNumber(cells[4]),
        };
        return;
      }

      if (cells.length >= 5 && /^\d+$/.test(cells[0])) {
        const key = `${cells[0]}:${cells[1]}`;
        if (seenAnchors.has(key)) return;
        seenAnchors.add(key);
        const sharesAllotted = parseNumber(cells[2]);
        const amountCr = parseCroreValue(cells[3]);
        const pctAnchorBook = parseNumber(cells[4]);
        const pctIssue = parseNumber(cells[5]);
        anchorRows.push({
          investorName: cells[1],
          sharesAllotted: sharesAllotted || 0,
          amountCr: amountCr || 0,
          pctAnchorBook: pctAnchorBook || 0,
          pctIssue: pctIssue || 0,
        });
      }
    });

    anchorRows.sort((a, b) => b.amountCr - a.amountCr || b.sharesAllotted - a.sharesAllotted);
    const top10Anchors = anchorRows.slice(0, 10).map((r, i) => ({ rank: i + 1, ...r }));
    const institutionFlags = analyzeAnchorInstitutions(anchorRows);

    // Extract anchor demand / summary narrative if mentioned
    const bodyText = combinedHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const anchorDemandMatch = bodyText.match(
      /anchor\s+(?:book|portion|allocation)[^.]{0,120}?(\d+(?:\.\d+)?x|\d+(?:\.\d+)?\s*times)/i
    );

    // 2. Parse Valuation, Issue Reservation (Retail %, HNI %, QIB %), Final Subscription (for past/closed IPOs), & Peer Comparison
    let epsPre = null;
    let epsPost = null;
    let pePre = null;
    let pePost = null;
    let marketCapCr = null;
    let promoterPre = '';
    let promoterPost = '';
    const peers = [];
    const seenPeers = new Set();
    const financials = [];
    const kpis = [];

    const reservation = {
      qibShares: null,
      qibPct: null,
      qibTotalIssuePct: null,
      hniShares: null,
      hniPct: null,
      hniTotalIssuePct: null,
      retailShares: null,
      retailPct: null,
      retailTotalIssuePct: null,
      employeeShares: null,
      employeePct: null,
      marketMakerShares: null,
      marketMakerPct: null,
      qibRedFlag: false,
      sebiTrackLabel: null,
      categories: [],
    };

    let finalSubscription = null;

    $('table').each((_, tbl) => {
      const headers = $(tbl)
        .find('tr')
        .first()
        .find('th, td')
        .map((__, c) => $(c).text().replace(/\s+/g, ' ').trim())
        .get();
      const hdrJoin = headers.join(' | ');

      if (/Investor Category/i.test(hdrJoin) && /Shares/i.test(hdrJoin) && reservation.categories.length === 0) {
        const netColIdx = headers.findIndex((h) => /% of Net Issue/i.test(h));
        const totalColIdx = headers.findIndex((h) => /% of Total Issue/i.test(h));
        const fallbackPctIdx = headers.findIndex((h) => /%/i.test(h));

        $(tbl)
          .find('tr')
          .slice(1)
          .each((__, tr) => {
            const c = $(tr)
              .find('td, th')
              .map((___, x) => $(x).text().replace(/\s+/g, ' ').trim())
              .get();
            if (c.length < 2) return;
            const rawCat = c[0];
            if (!rawCat || /Preferential Reservations|Firm Reservations/i.test(rawCat)) return;

            const isSubRow = /^[−\-–]/.test(rawCat);
            const cleanCat = rawCat.replace(/^[−\-–\s]+/, '').trim();
            const shares = parseNumber(c[1]);
            const netPct =
              netColIdx >= 0
                ? parseNumber(c[netColIdx])
                : totalColIdx >= 0
                ? parseNumber(c[totalColIdx])
                : fallbackPctIdx >= 0
                ? parseNumber(c[fallbackPctIdx])
                : null;
            const totalPct =
              totalColIdx >= 0
                ? parseNumber(c[totalColIdx])
                : netPct;
            const maxAllotteesColIdx = headers.findIndex((h) => /Max Allottees/i.test(h));
            const maxAllottees = maxAllotteesColIdx >= 0 ? c[maxAllotteesColIdx] || null : null;

            if (!/^Total$/i.test(cleanCat)) {
              reservation.categories.push({
                category: cleanCat,
                isSubRow,
                shares,
                netIssuePct: netPct,
                totalIssuePct: totalPct ?? netPct,
                maxAllottees: maxAllottees && maxAllottees !== 'NA' ? maxAllottees : null,
              });
            }

            if (/^QIB$/i.test(cleanCat)) {
              reservation.qibShares = shares;
              reservation.qibPct = netPct ?? totalPct;
              reservation.qibTotalIssuePct = totalPct ?? netPct;
            } else if (/^NII\s*\(HNI\)$/i.test(cleanCat)) {
              reservation.hniShares = shares;
              reservation.hniPct = netPct ?? totalPct;
              reservation.hniTotalIssuePct = totalPct ?? netPct;
            } else if (/^Retail|^RII/i.test(cleanCat)) {
              reservation.retailShares = shares;
              reservation.retailPct = netPct ?? totalPct;
              reservation.retailTotalIssuePct = totalPct ?? netPct;
            } else if (/Employee/i.test(cleanCat)) {
              reservation.employeeShares = shares;
              reservation.employeePct = totalPct ?? netPct;
            } else if (/Market Maker/i.test(cleanCat)) {
              reservation.marketMakerShares = shares;
              reservation.marketMakerPct = totalPct ?? netPct;
            }
          });
      } else if (/Day/i.test(hdrJoin) && /QIB/i.test(hdrJoin) && (/RII/i.test(hdrJoin) || /Retail/i.test(hdrJoin))) {
        const colIdx = {
          qib: headers.findIndex((h) => /^QIB$/i.test(h)),
          nii: headers.findIndex((h) => /^NII$/i.test(h)),
          snii: headers.findIndex((h) => /^S-NII$/i.test(h)),
          bnii: headers.findIndex((h) => /^B-NII$/i.test(h)),
          rii: headers.findIndex((h) => /^(RII|Retail)$/i.test(h)),
          total: headers.findIndex((h) => /^Total$/i.test(h)),
        };
        const dayRows = $(tbl).find('tr').slice(1);
        dayRows.each((__, tr) => {
          const c = $(tr)
            .find('td')
            .map((___, x) => $(x).text().replace(/\s+/g, ' ').trim())
            .get();
          if (c.length < 4 || !/Day/i.test(c[0])) return;
          finalSubscription = {
            dayLabel: c[0],
            asOfDate: c[1] || '',
            qib: colIdx.qib >= 0 ? parseNumber(c[colIdx.qib]) : null,
            nii: colIdx.nii >= 0 ? parseNumber(c[colIdx.nii]) : null,
            sNii: colIdx.snii >= 0 ? parseNumber(c[colIdx.snii]) : null,
            bNii: colIdx.bnii >= 0 ? parseNumber(c[colIdx.bnii]) : null,
            retail: colIdx.rii >= 0 ? parseNumber(c[colIdx.rii]) : null,
            total: colIdx.total >= 0 ? parseNumber(c[colIdx.total]) : null,
          };
        });
      } else if (/Pre IPO/i.test(hdrJoin) && /Post IPO/i.test(hdrJoin)) {
        $(tbl)
          .find('tr')
          .slice(1)
          .each((__, tr) => {
            const c = $(tr)
              .find('td, th')
              .map((___, x) => $(x).text().replace(/\s+/g, ' ').trim())
              .get();
            if (c.length < 2) return;
            if (/EPS/i.test(c[0]) && epsPre === null) {
              epsPre = parseNumber(c[1]);
              epsPost = parseNumber(c[2]);
            } else if (/P\/E/i.test(c[0]) && pePre === null) {
              pePre = parseNumber(c[1]);
              pePost = parseNumber(c[2]);
            } else if (/Market Cap/i.test(c[0]) && marketCapCr === null) {
              marketCapCr = parseCroreValue(c[1]);
            } else if (/Promoter Holding/i.test(c[0]) && !promoterPre) {
              promoterPre = c[1] || '';
              promoterPost = c[2] || '';
            }
          });
      } else if (/EPS\s*\(Basic\)/i.test(hdrJoin) && /P\/E/i.test(hdrJoin)) {
        $(tbl)
          .find('tr')
          .slice(1)
          .each((__, tr) => {
            const c = $(tr)
              .find('td')
              .map((___, x) => $(x).text().replace(/\s+/g, ' ').trim())
              .get();
            if (c.length >= 5 && c[0] && !seenPeers.has(c[0])) {
              seenPeers.add(c[0]);
              peers.push({
                companyName: c[0],
                epsBasic: parseNumber(c[1]),
                epsDiluted: parseNumber(c[2]),
                nav: parseNumber(c[3]),
                pe: parseNumber(c[4]),
                ronw: parseNumber(c[5]),
                pbv: parseNumber(c[6]),
              });
            }
          });
      } else if (/Period Ended/i.test(hdrJoin) && (/Assets/i.test(hdrJoin) || /Total Income/i.test(hdrJoin))) {
        const rows = $(tbl)
          .find('tr')
          .map((__, tr) =>
            $(tr)
              .find('th, td')
              .map((___, x) => $(x).text().replace(/\s+/g, ' ').trim())
              .get()
          )
          .get();
        if (rows.length && !financials.length) financials.push({ headers, rows });
      } else if (/KPI/i.test(hdrJoin)) {
        $(tbl)
          .find('tr')
          .slice(1)
          .each((__, tr) => {
            const c = $(tr)
              .find('td')
              .map((___, x) => $(x).text().replace(/\s+/g, ' ').trim())
              .get();
            if (c.length >= 2 && !kpis.some((k) => k.metric === c[0])) {
              kpis.push({ metric: c[0], values: c.slice(1) });
            }
          });
      }
    });

    if (reservation.qibPct !== null) {
      reservation.qibRedFlag = reservation.qibPct < 50;
    }

    if (reservation.retailPct !== null) {
      if (reservation.retailPct >= 30 && reservation.retailPct <= 40) {
        reservation.sebiTrackLabel = `${reservation.retailPct}% Retail (SEBI Reg 6(1))`;
      } else if (reservation.retailPct >= 8 && reservation.retailPct <= 12) {
        reservation.sebiTrackLabel = `${reservation.retailPct}% Retail (SEBI Reg 6(2))`;
      } else {
        reservation.sebiTrackLabel = `${reservation.retailPct}% Retail Quota`;
      }
    }

    const peerValues = peers.filter((p, idx) => idx > 0 && p.pe && p.pe > 0);
    const peerAvgPe = peerValues.length
      ? Number((peerValues.reduce((s, p) => s + p.pe, 0) / peerValues.length).toFixed(2))
      : null;

    const ratingMatch = bodyText.match(/Rated\s*(\d+(?:\.\d+)?)\s*\/\s*5/i);
    const registrarMatch = rawHtml.match(/"registrar_email":"([^"]+)"/);

    // Extract official SEBI DRHP/RHP page URLs and direct DRHP/RHP PDF links embedded in the page
    const unescapedUrls = rawHtml.replace(/\\\//g, '/');
    const sebiFilingUrls = [
      ...new Set(unescapedUrls.match(/https?:\/\/www\.sebi\.gov\.in\/filings\/public-issues\/[^\s"'<>\\]+/gi) || []),
    ];
    const directProspectusPdfs = [
      ...new Set(
        unescapedUrls.match(/https?:\/\/[^\s"'<>\\]+(?:drhp|rhp|sebi_data|bseindia|nsearchives)[^\s"'<>\\]*\.pdf/gi) || []
      ),
    ];

    return {
      detailUrl,
      teamRatingText: ratingMatch ? `${ratingMatch[1]}/5` : null,
      registrarEmail: registrarMatch ? registrarMatch[1] : null,
      reservation,
      finalSubscription,
      sebiFilingUrls,
      directProspectusPdfs,
      anchorBook: {
        totalInvestors: anchorRows.length,
        totalSharesAllotted:
          anchorSummary.totalShares || anchorRows.reduce((s, r) => s + r.sharesAllotted, 0),
        totalAmountCr:
          anchorSummary.totalAmountCr ||
          Number(anchorRows.reduce((s, r) => s + r.amountCr, 0).toFixed(2)),
        pctOfIssue: anchorSummary.pctOfIssue,
        anchorDemandText: anchorDemandMatch ? anchorDemandMatch[1] : null,
        top10Descending: top10Anchors,
        ...institutionFlags,
      },
      valuationMetrics: {
        epsPre,
        epsPost,
        pePre,
        pePost,
        marketCapCr,
        promoterPre,
        promoterPost,
        peerAvgPe,
        peers,
        kpis,
      },
      financials,
    };
  });

  return value;
}
