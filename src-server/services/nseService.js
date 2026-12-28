import https from 'node:https';
import { BROWSER_HEADERS, cachedFetchText, parseNumber } from '../utils/http.js';

let nseCookieHeader = '';
let cookieRefreshedAt = 0;

function httpsGetWithRedirects(url, extraHeaders = {}, maxRedirects = 4) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: 9000,
        headers: {
          ...BROWSER_HEADERS,
          Connection: 'close',
          ...extraHeaders,
        },
      },
      (res) => {
        const setCookie = res.headers['set-cookie'];
        if (Array.isArray(setCookie) && setCookie.length) {
          const merged = new Map(
            nseCookieHeader
              .split(';')
              .map((s) => s.trim())
              .filter(Boolean)
              .map((pair) => {
                const idx = pair.indexOf('=');
                return idx > 0 ? [pair.slice(0, idx), pair.slice(idx + 1)] : [pair, ''];
              })
          );
          for (const raw of setCookie) {
            const part = raw.split(';')[0].trim();
            const idx = part.indexOf('=');
            if (idx > 0) merged.set(part.slice(0, idx), part.slice(idx + 1));
          }
          nseCookieHeader = [...merged.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
          cookieRefreshedAt = Date.now();
        }

        if (
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location &&
          maxRedirects > 0
        ) {
          res.resume();
          const nextUrl = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).toString();
          resolve(httpsGetWithRedirects(nextUrl, extraHeaders, maxRedirects - 1));
          return;
        }

        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout fetching ${url}`));
    });
    req.on('error', reject);
  });
}

async function ensureNseCookies(force = false) {
  if (!force && nseCookieHeader && Date.now() - cookieRefreshedAt < 8 * 60 * 1000) {
    return nseCookieHeader;
  }
  try {
    await httpsGetWithRedirects('https://www.nseindia.com/market-data/all-upcoming-issues-ipo', {
      Accept: 'text/html,application/xhtml+xml,*/*',
    });
  } catch {
    // Ignore warm-up failure and allow direct API call
  }
  return nseCookieHeader;
}

async function fetchNseJson(url, retried = false) {
  const cookies = await ensureNseCookies(retried);
  const res = await httpsGetWithRedirects(url, {
    Accept: 'application/json, text/plain, */*',
    Referer: 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo',
    ...(cookies ? { Cookie: cookies } : {}),
  });

  if ((res.status === 401 || res.status === 403) && !retried) {
    return fetchNseJson(url, true);
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`NSE HTTP ${res.status} for ${url}`);
  }
  const text = (res.body || '').trim();
  if (!text || text.startsWith('<')) {
    if (!retried) return fetchNseJson(url, true);
    throw new Error(`NSE returned non-JSON for ${url}`);
  }
  return JSON.parse(text);
}

export function parsePriceRange(priceStr = '') {
  const nums = String(priceStr)
    .replace(/,/g, '')
    .match(/\d+(?:\.\d+)?/g)
    ?.map(Number);
  if (!nums || !nums.length) return { lowerBand: null, upperBand: null };
  if (nums.length === 1) return { lowerBand: nums[0], upperBand: nums[0] };
  return { lowerBand: Math.min(...nums), upperBand: Math.max(...nums) };
}

function parseCategoryRow(row) {
  const offered = parseNumber(row.noOfShareOffered ?? row.noOfSharesOffered);
  const bid = parseNumber(row.noOfSharesBid ?? row.noOfsharesBid);
  const times = parseNumber(row.noOfTotalMeant ?? row.noOfTime);
  return {
    srNo: row.srNo || null,
    category: row.category || '',
    sharesOffered: offered,
    sharesBid: bid,
    timesSubscribed: times !== null ? Number(times.toFixed(2)) : null,
  };
}

/**
 * Parses NSE consolidated subscription (activeCat.dataList, falling back to bidDetails)
 * Strictly ordered: 1. QIB -> 2. HNI (NII) -> 3. Retail (RII) -> Total.
 */
export function parseConsolidatedBidding(detailJson) {
  const rows =
    detailJson?.activeCat?.dataList?.length > 1
      ? detailJson.activeCat.dataList.slice(1)
      : detailJson?.bidDetails || [];

  const parsed = rows.map(parseCategoryRow);

  const qibMain =
    parsed.find((r) => r.srNo === '1') ||
    parsed.find((r) => /qualified institutional/i.test(r.category)) ||
    null;
  const qibBreakdown = parsed.filter((r) => /^1\([a-z]\)/i.test(String(r.srNo || '')));

  const hniMain =
    parsed.find((r) => r.srNo === '2') ||
    parsed.find((r) => /^non institutional investors$/i.test(r.category.trim())) ||
    null;
  const hniBig =
    parsed.find((r) => r.srNo === '2.1') ||
    parsed.find((r) => /more than ten lakh/i.test(r.category)) ||
    null;
  const hniSmall =
    parsed.find((r) => r.srNo === '2.2') ||
    parsed.find((r) => /two lakh.*ten lakh/i.test(r.category)) ||
    null;

  const retailMain =
    parsed.find((r) => r.srNo === '3') ||
    parsed.find((r) => /retail individual/i.test(r.category)) ||
    null;
  const retailBreakdown = parsed.filter((r) => /^3\([a-z]\)/i.test(String(r.srNo || '')));

  const totalRow =
    parsed.find((r) => r.category.toLowerCase() === 'total') ||
    parsed.find((r) => r.srNo === null && r.sharesOffered) ||
    null;

  return {
    isConsolidated: Boolean(detailJson?.activeCat?.dataList?.length > 1),
    orderedQuotas: [
      {
        key: 'qib',
        label: 'QIBs (Qualified Institutional Buyers)',
        ...(qibMain || { sharesOffered: null, sharesBid: null, timesSubscribed: 0 }),
        subCategories: qibBreakdown,
      },
      {
        key: 'hni',
        label: 'HNIs / NIIs (Non-Institutional Investors)',
        ...(hniMain || { sharesOffered: null, sharesBid: null, timesSubscribed: 0 }),
        subCategories: [
          hniBig ? { ...hniBig, shortLabel: 'bNII (> ₹10 Lakh)' } : null,
          hniSmall ? { ...hniSmall, shortLabel: 'sNII (₹2L – ₹10L)' } : null,
        ].filter(Boolean),
      },
      {
        key: 'retail',
        label: 'Retail (Retail Individual Investors)',
        ...(retailMain || { sharesOffered: null, sharesBid: null, timesSubscribed: 0 }),
        subCategories: retailBreakdown,
      },
    ],
    total: totalRow,
    rawRows: parsed,
  };
}

export function parseIssueInfo(detailJson) {
  const list = detailJson?.issueInfo?.dataList || [];
  const map = {};
  for (const item of list) {
    if (item.title) {
      map[item.title.trim()] = String(item.value || '')
        .replace(/^"|"$/g, '')
        .trim();
    }
  }
  const priceText = map['Price Range'] || '';
  const { lowerBand, upperBand } = parsePriceRange(priceText);
  const lotMatch = (map['Bid Lot'] || '').replace(/,/g, '').match(/(\d+)/);
  const fvMatch = (map['Face Value'] || '').match(/(\d+(?:\.\d+)?)/);
  const anchorSharesMatch = (map['Issue Size'] || '')
    .replace(/,/g, '')
    .match(/Anchor Allocation portion of\s*(\d+)/i);

  const extractHref = (val = '') => {
    const m = val.match(/https?:\/\/[^\s"'<>]+/i);
    return m ? m[0] : null;
  };

  return {
    symbol: map['Symbol'] || detailJson?.companyName || '',
    issuePeriod: map['Issue Period'] || '',
    issueSizeText: map['Issue Size'] || '',
    issueType: map['Issue Type'] || '',
    priceRange: priceText,
    lowerBand,
    upperBand,
    faceValue: fvMatch ? Number(fvMatch[1]) : null,
    bidLot: lotMatch ? Number(lotMatch[1]) : null,
    anchorSharesFromIssueInfo: anchorSharesMatch ? Number(anchorSharesMatch[1]) : null,
    leadManagers: map['Book Running Lead Managers'] || '',
    sponsorBank: map['Sponsor Bank'] || '',
    registrarName: map['Name of the Registrar'] || '',
    registrarContact: map['Contact person name number and Email id'] || '',
    anchorZipUrl: extractHref(map['Anchor Allocation Report']),
    rhpZipUrl: extractHref(map['Red Herring Prospectus']),
    ratiosZipUrl: extractHref(map['Ratios / Basis of Issue Price']),
    upiCutoff: map['Cut-off time for UPI Mandate Confirmation'] || '',
  };
}

export async function fetchNseMarketFeed() {
  const { value, cacheHit } = await cachedFetchText('nse:market-feed', 90 * 1000, async () => {
    const [currentRes, upcomingRes, pastRes] = await Promise.allSettled([
      fetchNseJson('https://www.nseindia.com/api/ipo-current-issue'),
      fetchNseJson('https://www.nseindia.com/api/all-upcoming-issues?category=ipo'),
      fetchNseJson('https://www.nseindia.com/api/public-past-issues'),
    ]);

    const current = currentRes.status === 'fulfilled' && Array.isArray(currentRes.value) ? currentRes.value : [];
    const upcoming = upcomingRes.status === 'fulfilled' && Array.isArray(upcomingRes.value) ? upcomingRes.value : [];
    const past = pastRes.status === 'fulfilled' && Array.isArray(pastRes.value) ? pastRes.value : [];

    return {
      current,
      upcoming,
      past: past.slice(0, 25),
      fetchedAt: new Date().toISOString(),
    };
  });
  return { ...value, cacheHit };
}

export async function fetchNseIpoDetail(symbol, series = 'EQ') {
  const cleanSymbol = String(symbol || '').trim().toUpperCase();
  const cleanSeries = String(series || 'EQ').trim().toUpperCase();
  const key = `nse:detail:${cleanSymbol}:${cleanSeries}`;

  const { value, cacheHit } = await cachedFetchText(key, 60 * 1000, async () => {
    let json = null;
    try {
      json = await fetchNseJson(
        `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(cleanSymbol)}&series=${encodeURIComponent(cleanSeries)}`
      );
    } catch {
      json = await fetchNseJson(
        `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(cleanSymbol)}`
      );
    }
    return {
      symbol: cleanSymbol,
      series: cleanSeries,
      bidding: parseConsolidatedBidding(json),
      issueInfo: parseIssueInfo(json),
      fetchedAt: new Date().toISOString(),
    };
  });
  return { ...value, cacheHit };
}
