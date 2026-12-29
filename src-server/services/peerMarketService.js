import * as cheerio from 'cheerio';
import https from 'node:https';
import {
  BROWSER_HEADERS,
  cachedFetchText,
  fetchWithTimeout,
  normalizeCompanyName,
  parseNumber,
  tokenMatchScore,
} from '../utils/http.js';

function cleanStockName(name = '') {
  return String(name)
    .replace(/\b(Limited|Ltd|Private|Pvt|Co|Inc)\b\.?/gi, '')
    .replace(/[.,()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function coreStockName(name = '') {
  return cleanStockName(name)
    .replace(/\b(India|Industries|Technologies|Engineering)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSearchCandidates(raw = '') {
  return [...new Set([cleanStockName(raw), coreStockName(raw), String(raw).trim()].filter(Boolean))];
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function httpsGetJson(url, extraHeaders = {}, maxRedirects = 4, timeoutMs = 3200) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { timeout: timeoutMs, headers: { ...BROWSER_HEADERS, Connection: 'close', ...extraHeaders } },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
          res.resume();
          const next = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).toString();
          resolve(httpsGetJson(next, extraHeaders, maxRedirects - 1, timeoutMs));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      }
    );
    req.on('timeout', () => req.destroy(new Error(`Timeout fetching ${url}`)));
    req.on('error', reject);
  });
}

async function fetchChittorgarhPastIssues() {
  const now = new Date();
  const yr = now.getUTCFullYear();
  const mo = now.getUTCMonth() + 1;
  const fyStart = mo >= 4 ? yr : yr - 1;
  const fy = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
  const url = `https://webnodejs.chittorgarh.com/cloud/report/data-read/82/1/${mo}/${yr}/${fy}/0/all`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Referer: 'https://www.chittorgarh.com/', Origin: 'https://www.chittorgarh.com' } },
    5000
  );
  if (!res.ok) return [];
  const j = await res.json();
  const rows = [];
  for (const r of j?.reportTableData || []) {
    const listingDate = String(r['Listing Date'] || '').trim();
    if (!listingDate || listingDate === '-') continue;
    const rawHtml = String(r.Company || '');
    const companyText = rawHtml ? cheerio.load(rawHtml).text().replace(/\s+/g, ' ').trim() : '';
    const company = companyText || String(r['~compare_name'] || '').replace(/\s*IPO$/i, '').trim();
    const sym = String(r['~nse_symbol'] || r['~bse_script_code'] || '').trim().toUpperCase();
    if (!company || !sym) continue;
    rows.push({
      symbol: sym,
      company,
      listingDate: listingDate.toUpperCase(),
      ipoEndDate: String(r['Closing Date'] || '').trim(),
      priceRange: String(r['Issue Price (Rs.)'] || '').trim(),
    });
  }
  return rows;
}

async function fetchNseRecentPastIssues() {
  const { value } = await cachedFetchText('nse:all-past-issues-raw-v2', 30 * 60 * 1000, async () => {
    const nsePromise = (async () => {
      const init = await httpsGetJson('https://www.nseindia.com/market-data/all-upcoming-issues-ipo', {
        Accept: 'text/html,application/xhtml+xml,*/*',
      }).catch(() => null);
      const cookies = (init?.headers?.['set-cookie'] || []).map((x) => x.split(';')[0]).join('; ');
      const res = await httpsGetJson('https://www.nseindia.com/api/public-past-issues', {
        Accept: 'application/json,text/plain,*/*',
        Referer: 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo',
        ...(cookies ? { Cookie: cookies } : {}),
      });
      if (res.status !== 200 || !res.body.trim().startsWith('[')) return [];
      return JSON.parse(res.body);
    })().catch(() => []);

    const chittorPromise = fetchChittorgarhPastIssues().catch(() => []);
    const [nseRows, chittorRows] = await Promise.all([nsePromise, chittorPromise]);

    const mergedMap = new Map();
    for (const row of nseRows) {
      const k = String(row.symbol || '').trim().toUpperCase() || normalizeCompanyName(row.company);
      if (k) mergedMap.set(k, row);
    }
    for (const row of chittorRows) {
      const k = String(row.symbol || '').trim().toUpperCase() || normalizeCompanyName(row.company);
      if (k && !mergedMap.has(k)) mergedMap.set(k, row);
    }
    return [...mergedMap.values()];
  });
  return value || [];
}

async function fetchYahooChartQuote(symbol) {
  if (!symbol) return null;
  const cleanSym = String(symbol).trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
  const { value } = await cachedFetchText(`yahoo:chart:${cleanSym}`, 10 * 60 * 1000, async () => {
    for (const suffix of ['.NS', '.BO']) {
      try {
        const res = await fetchWithTimeout(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSym + suffix)}?range=1d&interval=1d`,
          {},
          3500
        );
        if (!res.ok) continue;
        const j = await res.json();
        const meta = j?.chart?.result?.[0]?.meta;
        if (meta?.regularMarketPrice) {
          return {
            symbol: cleanSym,
            cmp: Number(Number(meta.regularMarketPrice).toFixed(2)),
            high52: meta.fiftyTwoWeekHigh ? Number(Number(meta.fiftyTwoWeekHigh).toFixed(2)) : null,
            low52: meta.fiftyTwoWeekLow ? Number(Number(meta.fiftyTwoWeekLow).toFixed(2)) : null,
          };
        }
      } catch {
        // try next suffix
      }
    }
    return null;
  });
  return value;
}

async function searchYahooSymbol(name) {
  for (const q of buildSearchCandidates(name)) {
    try {
      const res = await fetchWithTimeout(
        `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=6&newsCount=0`,
        {},
        3000
      );
      if (!res.ok) continue;
      const j = await res.json();
      const quotes = (j?.quotes || []).filter(
        (it) => /\.(NS|BO)$/i.test(it.symbol || '') && it.quoteType === 'EQUITY'
      );
      const targetName = cleanStockName(name) || name;
      const best =
        quotes.find((it) => tokenMatchScore(it.longname || it.shortname || '', targetName) >= 0.5) || quotes[0];
      if (best?.symbol) {
        return {
          symbol: best.symbol.replace(/\.(NS|BO)$/i, '').toUpperCase(),
          name: best.longname || best.shortname || name,
        };
      }
    } catch {
      // try next query
    }
  }
  return null;
}

export async function fetchScreenerCompanyQuote(nameOrSymbol, explicitSymbol = null) {
  const queryKey = String(explicitSymbol || nameOrSymbol || '').trim();
  if (!queryKey) return null;

  const { value } = await cachedFetchText(`screener:quote-v2:${queryKey.toLowerCase()}`, 12 * 60 * 1000, async () => {
    let companyPath = null;
    let resolvedName = nameOrSymbol;

    if (explicitSymbol) {
      companyPath = `/company/${encodeURIComponent(String(explicitSymbol).toUpperCase())}/`;
    }

    if (!companyPath) {
      const targetName = cleanStockName(nameOrSymbol) || nameOrSymbol;
      for (const q of buildSearchCandidates(nameOrSymbol)) {
        try {
          const sRes = await fetchWithTimeout(
            `https://www.screener.in/api/company/search/?q=${encodeURIComponent(q)}`,
            {},
            3500
          );
          if (!sRes.ok) continue;
          const arr = await sRes.json();
          if (Array.isArray(arr) && arr.length) {
            const best =
              arr.find((a) => tokenMatchScore(a.name, targetName) >= 0.55) || arr[0];
            if (best?.url) {
              companyPath = best.url;
              resolvedName = best.name || nameOrSymbol;
              break;
            }
          }
        } catch {
          // continue
        }
      }
    }

    if (!companyPath) {
      const yahooHit = await searchYahooSymbol(nameOrSymbol).catch(() => null);
      if (yahooHit?.symbol) {
        companyPath = `/company/${encodeURIComponent(yahooHit.symbol)}/`;
        resolvedName = yahooHit.name || resolvedName;
      }
    }

    let cmp = null;
    let pe = null;
    let high52 = null;
    let low52 = null;
    let marketCapCr = null;
    let industryLinks = [];
    let screenerSymbol = explicitSymbol ? String(explicitSymbol).toUpperCase() : null;

    if (companyPath) {
      const symM = companyPath.match(/\/company\/([^/]+)/i);
      if (symM) screenerSymbol = symM[1].toUpperCase();

      const urlsToTry = companyPath.includes('/consolidated')
        ? [companyPath, companyPath.replace('/consolidated/', '/')]
        : [`${companyPath.replace(/\/$/, '')}/consolidated/`, companyPath];

      for (const p of urlsToTry) {
        try {
          const res = await fetchWithTimeout(`https://www.screener.in${p}`, {}, 4000);
          if (!res.ok) continue;
          const html = await res.text();
          const parsedCmp = parseNumber(
            html.match(/Current Price[\s\S]{0,180}?<span class="number">([\d,.]+)<\/span>/i)?.[1]
          );
          const parsedPe = parseNumber(
            html.match(/Stock P\/E[\s\S]{0,180}?<span class="number">([\d,.]+)<\/span>/i)?.[1]
          );
          const hiLo = html.match(
            /High\s*\/\s*Low[\s\S]{0,220}?<span class="number">([\d,.]+)<\/span>[\s\S]{0,80}?<span class="number">([\d,.]+)<\/span>/i
          );
          const parsedMcap = parseNumber(
            html.match(/Market Cap[\s\S]{0,180}?<span class="number">([\d,.]+)<\/span>/i)?.[1]
          );
          const links = [...html.matchAll(/<a[^>]+href="(\/market\/[^"]+)"[^>]*>([^<]+)<\/a>/gi)].map((m) => ({
            href: m[1],
            label: decodeHtmlEntities(m[2]).replace(/\s+/g, ' ').trim(),
          }));

          if (parsedCmp !== null || links.length) {
            cmp = parsedCmp ?? cmp;
            pe = parsedPe ?? pe;
            high52 = parseNumber(hiLo?.[1]) ?? high52;
            low52 = parseNumber(hiLo?.[2]) ?? low52;
            marketCapCr = parsedMcap ?? marketCapCr;
            if (links.length) industryLinks = links;
            if (cmp !== null && high52 !== null && low52 !== null && pe !== null) break;
          }
        } catch {
          // try standalone page
        }
      }
    }

    // Fallback to Yahoo Finance for live CMP & 52W High/Low if Screener missed any numeric value
    if ((cmp === null || high52 === null || low52 === null) && screenerSymbol) {
      const yq = await fetchYahooChartQuote(screenerSymbol).catch(() => null);
      if (yq) {
        cmp = cmp ?? yq.cmp;
        high52 = high52 ?? yq.high52;
        low52 = low52 ?? yq.low52;
      }
    }

    const week52PositionPct =
      cmp !== null && high52 !== null && low52 !== null && high52 > low52
        ? Number(Math.max(0, Math.min(100, ((cmp - low52) / (high52 - low52)) * 100)).toFixed(1))
        : null;

    return {
      companyName: resolvedName,
      symbol: screenerSymbol,
      cmp,
      pe,
      high52,
      low52,
      week52PositionPct,
      marketCapCr,
      industryLinks,
    };
  });

  return value;
}

async function fetchScreenerIndustryCompanies(marketHref) {
  if (!marketHref) return [];
  const { value } = await cachedFetchText(`screener:industry:${marketHref}`, 20 * 60 * 1000, async () => {
    const res = await fetchWithTimeout(`https://www.screener.in${marketHref}`, {}, 5000);
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const rows = [];
    $('table tbody tr').each((_, tr) => {
      const tds = $(tr).find('td');
      if (tds.length < 5) return;
      const link = $(tds[1]).find('a').first();
      const companyName = link.text().replace(/\s+/g, ' ').trim();
      const href = link.attr('href') || '';
      const sym = href.match(/\/company\/([^/]+)/i)?.[1]?.toUpperCase() || null;
      const cmp = parseNumber($(tds[2]).text());
      const pe = parseNumber($(tds[3]).text());
      const marketCapCr = parseNumber($(tds[4]).text());
      if (companyName) {
        rows.push({ companyName, symbol: sym, cmp, pe, marketCapCr });
      }
    });
    return rows;
  });
  return value || [];
}

function parseIssueBandUpper(priceRange = '') {
  const nums = String(priceRange).replace(/,/g, '').match(/\d+(?:\.\d+)?/g)?.map(Number);
  if (!nums?.length) return null;
  return Math.max(...nums);
}

function parseReferenceDateMs(dateStr = '') {
  const t = Date.parse(dateStr);
  return Number.isFinite(t) ? t : Date.now();
}

export async function getPeerAndRecentIpoAnalysis({
  companyName,
  symbol,
  drhpPeers = [],
  closeDate = '',
}) {
  const normIssuer = normalizeCompanyName(companyName);
  const filteredDrhpPeers = drhpPeers.filter((p) => {
    const n = normalizeCompanyName(p.companyName || '');
    return n && n !== normIssuer && tokenMatchScore(companyName, p.companyName) < 0.85;
  });

  // 1. Enrich up to 5 DRHP peers in parallel (live CMP, P/E, 52W High/Low)
  const initialSeeds = filteredDrhpPeers.slice(0, 5);
  const enrichedSeedPeers = await Promise.all(
    initialSeeds.map(async (p) => {
      const q = await fetchScreenerCompanyQuote(p.companyName).catch(() => null);
      return {
        companyName: q?.companyName || p.companyName,
        symbol: q?.symbol || null,
        cmp: q?.cmp ?? null,
        pe: q?.pe ?? p.pe ?? null,
        drhpPe: p.pe ?? null,
        high52: q?.high52 ?? null,
        low52: q?.low52 ?? null,
        week52PositionPct: q?.week52PositionPct ?? null,
        marketCapCr: q?.marketCapCr ?? null,
        sourceTag: 'DRHP Peer',
        industryLinks: q?.industryLinks || [],
      };
    })
  );

  // Discover exact Screener sub-industry & parent sector links from resolved peers (or issuer if listed)
  let industryLink = null;
  let sectorLink = null;
  for (const p of enrichedSeedPeers) {
    if (p.industryLinks?.length) {
      industryLink = p.industryLinks[p.industryLinks.length - 1];
      if (p.industryLinks.length >= 2) sectorLink = p.industryLinks[p.industryLinks.length - 2];
      break;
    }
  }

  // Fallback: try issuer search itself if no peer had industryLinks
  if (!industryLink && symbol) {
    const selfQ = await fetchScreenerCompanyQuote(companyName, symbol).catch(() => null);
    if (selfQ?.industryLinks?.length) {
      industryLink = selfQ.industryLinks[selfQ.industryLinks.length - 1];
      if (selfQ.industryLinks.length >= 2) sectorLink = selfQ.industryLinks[selfQ.industryLinks.length - 2];
    }
  }

  // 2. Fetch industry table + sector table + NSE 6-month historical IPOs in parallel
  const [industryCompanies, sectorCompanies, pastIssues] = await Promise.all([
    fetchScreenerIndustryCompanies(industryLink?.href).catch(() => []),
    sectorLink && sectorLink.href !== industryLink?.href
      ? fetchScreenerIndustryCompanies(sectorLink?.href).catch(() => [])
      : Promise.resolve([]),
    fetchNseRecentPastIssues().catch(() => []),
  ]);

  // Supplement up to Top 5 Peers from Screener's same industry if DRHP had < 5 peers
  const top5Peers = [...enrichedSeedPeers];
  if (top5Peers.length < 5 && industryCompanies.length) {
    const extrasNeeded = 5 - top5Peers.length;
    const candidates = industryCompanies
      .filter(
        (ic) =>
          ic.symbol &&
          normalizeCompanyName(ic.companyName) !== normIssuer &&
          !top5Peers.some(
            (existing) =>
              existing.symbol === ic.symbol || tokenMatchScore(existing.companyName, ic.companyName) >= 0.75
          )
      )
      .slice(0, extrasNeeded);

    const extraEnriched = await Promise.all(
      candidates.map(async (c) => {
        const q = await fetchScreenerCompanyQuote(c.companyName, c.symbol).catch(() => null);
        return {
          companyName: q?.companyName || c.companyName,
          symbol: q?.symbol || c.symbol,
          cmp: q?.cmp ?? c.cmp ?? null,
          pe: q?.pe ?? c.pe ?? null,
          drhpPe: null,
          high52: q?.high52 ?? null,
          low52: q?.low52 ?? null,
          week52PositionPct: q?.week52PositionPct ?? null,
          marketCapCr: q?.marketCapCr ?? c.marketCapCr ?? null,
          sourceTag: `Industry Peer (${industryLink?.label || 'Sector'})`,
        };
      })
    );
    top5Peers.push(...extraEnriched);
  }

  // 3. Intersect NSE past IPOs listed within 6 months prior to selected IPO against same industry/sector
  const refMs = parseReferenceDateMs(closeDate);
  const sixMonthsMs = 185 * 24 * 60 * 60 * 1000;
  const recent6mNse = pastIssues.filter((row) => {
    const rowSym = String(row.symbol || '').toUpperCase();
    if (!rowSym || rowSym === String(symbol || '').toUpperCase()) return false;
    if (normIssuer && normalizeCompanyName(row.company || '') === normIssuer) return false;
    const rawDate = row.listingDate && row.listingDate !== '-' ? row.listingDate : row.ipoEndDate;
    const dt = Date.parse(rawDate);
    return Number.isFinite(dt) && dt <= refMs && dt >= refMs - sixMonthsMs;
  });

  const matchInList = (nseRow, list) => {
    const nseSym = String(nseRow.symbol || '').toUpperCase();
    const normNse = normalizeCompanyName(nseRow.company || '');
    const nseWords = new Set(normNse.split(' ').filter((w) => w.length > 1));
    return list.find((c) => {
      if (c.symbol && nseSym && c.symbol === nseSym) return true;
      const normCand = normalizeCompanyName(c.companyName || '');
      if (!normNse || !normCand) return false;
      if (normNse === normCand) return true;
      const candWords = new Set(normCand.split(' ').filter((w) => w.length > 1));
      let common = 0;
      for (const w of nseWords) {
        if (candWords.has(w)) common++;
      }
      const minRequiredWords = Math.max(nseWords.size, candWords.size) >= 2 ? 2 : 1;
      const ratio = common / Math.max(nseWords.size, candWords.size);
      return common >= minRequiredWords && ratio >= 0.78;
    });
  };

  const matchedRecentRows = [];
  for (const r of recent6mNse) {
    const exactMatch = matchInList(r, industryCompanies);
    const broadMatch = !exactMatch ? matchInList(r, sectorCompanies) : null;
    if (exactMatch || broadMatch) {
      matchedRecentRows.push({
        nseRow: r,
        screenerSeed: exactMatch || broadMatch,
        matchScope: exactMatch
          ? `Exact Industry · ${industryLink?.label}`
          : `Same Sector · ${sectorLink?.label}`,
      });
    }
  }

  const recent6mIndustryIpos = await Promise.all(
    matchedRecentRows.slice(0, 5).map(async ({ nseRow, screenerSeed, matchScope }) => {
      const q = await fetchScreenerCompanyQuote(nseRow.company, nseRow.symbol).catch(() => null);
      const issuePrice = parseIssueBandUpper(nseRow.priceRange);
      const cmp = q?.cmp ?? screenerSeed?.cmp ?? null;
      const gainFromIssuePct =
        issuePrice && cmp !== null
          ? Number((((cmp - issuePrice) / issuePrice) * 100).toFixed(2))
          : null;

      return {
        companyName: q?.companyName || nseRow.company,
        symbol: String(nseRow.symbol || q?.symbol || '').toUpperCase(),
        listingDate: nseRow.listingDate && nseRow.listingDate !== '-' ? nseRow.listingDate : nseRow.ipoEndDate,
        issuePrice,
        cmp,
        gainFromIssuePct,
        pe: q?.pe ?? screenerSeed?.pe ?? null,
        high52: q?.high52 ?? null,
        low52: q?.low52 ?? null,
        week52PositionPct: q?.week52PositionPct ?? null,
        marketCapCr: q?.marketCapCr ?? screenerSeed?.marketCapCr ?? null,
        matchScope,
      };
    })
  );

  return {
    industryName: industryLink?.label || null,
    sectorName: sectorLink?.label || null,
    top5Peers: top5Peers.slice(0, 5).map(({ industryLinks: _omit, ...rest }) => rest),
    recent6mIndustryIpos,
    sixMonthWindowLookbackDays: 185,
  };
}
