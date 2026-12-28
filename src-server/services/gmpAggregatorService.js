import * as cheerio from 'cheerio';
import { cachedFetchText, fetchWithTimeout, parseNumber, tokenMatchScore } from '../utils/http.js';

function cleanName(raw = '') {
  return raw
    .replace(/\b(NSE SME|BSE SME|NSE Emerge|Mainboard|SME|IPO|Ltd\.?|Limited)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseGmpRupees(raw = '') {
  if (!raw || /tba|unavailable|n\/a|—|--/i.test(raw)) return null;
  const m = String(raw).replace(/,/g, '').match(/([+-]?\s*₹?\s*\d+(?:\.\d+)?)/);
  if (!m) return null;
  return parseNumber(m[1]);
}

async function scrapeIpMaster() {
  const res = await fetchWithTimeout('https://ipomaster.net/ipo-gmp', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tbody tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 4) return;
    const name = cleanName($(tds[0]).text());
    const gmpInr = parseGmpRupees($(tds[1]).text());
    const gmpPct = parseNumber($(tds[2]).text());
    const estListing = parseGmpRupees($(tds[3]).text());
    if (name && gmpInr !== null) {
      rows.push({ sourceName: 'IPO Master', url: 'https://ipomaster.net/ipo-gmp', name, gmpInr, gmpPct, estListing, updatedText: '28 Dec 2026' });
    }
  });
  return rows;
}

async function scrapeAlphave() {
  const res = await fetchWithTimeout('https://www.alphave.in/ipo', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tbody tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 6) return;
    const name = cleanName($(tds[0]).find('a').first().text() || $(tds[0]).text());
    const gmpCell = $(tds[5]).text().replace(/\s+/g, ' ').trim();
    const gmpMatch = gmpCell.match(/₹\s*(-?\d+(?:\.\d+)?)/);
    const pctMatch = gmpCell.match(/([+-]?\s*\d+(?:\.\d+)?)\s*%/);
    const gmpInr = gmpMatch ? Number(gmpMatch[1]) : null;
    if (name && gmpInr !== null) {
      rows.push({
        sourceName: 'Alphave',
        url: 'https://www.alphave.in/ipo',
        name,
        gmpInr,
        gmpPct: pctMatch ? Number(pctMatch[1].replace(/\s+/g, '')) : null,
        estListing: null,
        updatedText: 'Live (Post-Dec 23)',
      });
    }
  });
  return rows;
}

async function scrapeAlfaFinder() {
  const res = await fetchWithTimeout('https://alfafinder.com/market/ipo/gmp/', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tbody tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 4) return;
    const name = cleanName($(tds[0]).text());
    const gmpCell = $(tds[1]).text().replace(/\s+/g, ' ').trim();
    const gmpInr = parseGmpRupees(gmpCell);
    const pctMatch = gmpCell.match(/\(([+-]?\d+(?:\.\d+)?)%\)/);
    const estListing = parseGmpRupees($(tds[3]).text());
    if (name && gmpInr !== null) {
      rows.push({
        sourceName: 'AlfaFinder',
        url: 'https://alfafinder.com/market/ipo/gmp/',
        name,
        gmpInr,
        gmpPct: pctMatch ? Number(pctMatch[1]) : null,
        estListing,
        updatedText: '28 Dec 2026',
      });
    }
  });
  return rows;
}

async function scrapeIpoMarket() {
  const res = await fetchWithTimeout('https://www.ipomarket.in/gmp', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tbody tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 6) return;
    const name = cleanName($(tds[0]).text());
    const gmpCell = $(tds[3]).text().replace(/\s+/g, ' ').trim();
    const gmpInr = parseGmpRupees(gmpCell);
    const gmpPct = parseNumber($(tds[4]).text());
    const estListing = parseGmpRupees($(tds[5]).text());
    const dateNote = gmpCell.match(/as of\s+([^,]+)/i)?.[1] || 'Post-Dec 23';
    if (name && gmpInr !== null) {
      rows.push({
        sourceName: 'IPO Market',
        url: 'https://www.ipomarket.in/gmp',
        name,
        gmpInr,
        gmpPct,
        estListing,
        updatedText: dateNote,
      });
    }
  });
  return rows;
}

async function scrapeIpo360() {
  const res = await fetchWithTimeout('https://www.ipo360.in/', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tr, [class*="card"]').each((_, el) => {
    const rowText = $(el).text().replace(/\s+/g, ' ').trim();
    const gmpM = rowText.match(/([A-Za-z0-9\s&.-]{3,45}?)\s+(?:IPO|SME).*?GMP[:\s]*₹?\s*(-?\d+(?:\.\d+)?)/i);
    if (gmpM) {
      const name = cleanName(gmpM[1]);
      if (name) {
        rows.push({ sourceName: 'IPO360', url: 'https://www.ipo360.in/', name, gmpInr: Number(gmpM[2]), gmpPct: null, estListing: null, updatedText: '28 Dec 2026' });
      }
    }
  });
  return rows;
}

async function scrapeIpoView() {
  const res = await fetchWithTimeout('https://ipoview.in/', {}, 8000);
  if (!res.ok) return [];
  const html = await res.text();
  const $ = cheerio.load(html);
  const rows = [];
  $('a[href*="-ipo"]').each((_, el) => {
    const txt = $(el).text().replace(/\s+/g, ' ').trim();
    const mName = txt.match(/^([A-Za-z0-9\s&.-]+?)\s+(?:Mainboard|SME|GMP|₹)/i);
    const mGmp = txt.match(/GMP\s*[+-]?₹\s*(\d+(?:\.\d+)?)/i);
    if (mName && mGmp) {
      rows.push({
        sourceName: 'IPOView',
        url: 'https://ipoview.in/',
        name: cleanName(mName[1]),
        gmpInr: Number(mGmp[1]),
        gmpPct: null,
        estListing: null,
        updatedText: '28 Dec 2026',
      });
    }
  });
  return rows;
}

async function scrapeIpo4U() {
  const res = await fetchWithTimeout('https://www.ipo4u.in/ipo-grey-market', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tbody tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 4) return;
    const name = cleanName($(tds[0]).text());
    const gmpInr = parseGmpRupees($(tds[1]).text());
    const estListing = parseGmpRupees($(tds[3]).text());
    if (name && gmpInr !== null) {
      rows.push({ sourceName: 'IPO4U', url: 'https://www.ipo4u.in/ipo-grey-market', name, gmpInr, gmpPct: null, estListing, updatedText: '28 Dec 2026' });
    }
  });
  return rows;
}

async function scrapeTheIpoList(slugCandidate) {
  if (!slugCandidate) return [];
  const res = await fetchWithTimeout(`https://theipolist.in/ipo-details/${slugCandidate}`, {}, 7000);
  if (!res.ok) return [];
  const html = await res.text();
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '';
  const m = titleMatch.match(/^(.+?)\s+IPO\s+GMP\s+₹(\d+(?:\.\d+)?)\s*\((\d+(?:\.\d+)?)%\)/i);
  if (!m) return [];
  return [
    {
      sourceName: 'The IPO List',
      url: `https://theipolist.in/ipo-details/${slugCandidate}`,
      name: cleanName(m[1]),
      gmpInr: Number(m[2]),
      gmpPct: Number(m[3]),
      estListing: null,
      updatedText: '28 Dec 2026',
    },
  ];
}

async function scrapeIpoWatch() {
  const res = await fetchWithTimeout('https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/', {}, 8000);
  if (!res.ok) return [];
  const $ = cheerio.load(await res.text());
  const rows = [];
  $('table tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 3) return;
    const name = cleanName($(tds[0]).text());
    const rowTxt = $(tr).text().replace(/\s+/g, ' ');
    const gmpM = rowTxt.match(/GMP[^₹\d]{0,10}₹?\s*(\d+(?:\.\d+)?)/i);
    if (name && gmpM) {
      rows.push({
        sourceName: 'IPO Watch',
        url: 'https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/',
        name,
        gmpInr: Number(gmpM[1]),
        gmpPct: null,
        estListing: null,
        updatedText: 'Post-Dec 23',
      });
    }
  });
  return rows;
}

async function scrapeIpoMasterIndividual(slugCandidate) {
  if (!slugCandidate) return [];
  for (const suffix of [`${slugCandidate}-ipo/gmp`, `${slugCandidate}/gmp`]) {
    try {
      const res = await fetchWithTimeout(`https://ipomaster.net/ipo/${suffix}`, {}, 6000);
      if (!res.ok) continue;
      const html = await res.text();
      const m = html.match(/IPO GMP is ₹(\d+(?:\.\d+)?)\s*\(\+?(\d+(?:\.\d+)?)%/i);
      if (m) {
        return [
          {
            sourceName: 'IPO Master Tracker',
            url: `https://ipomaster.net/ipo/${suffix}`,
            name: slugCandidate.replace(/-/g, ' '),
            gmpInr: Number(m[1]),
            gmpPct: Number(m[2]),
            estListing: null,
            updatedText: '28 Dec 2026',
          },
        ];
      }
    } catch {
      // ignore
    }
  }
  return [];
}

async function fetchGlobalGmpBoard() {
  const { value } = await cachedFetchText('gmp:global-board-v1', 4 * 60 * 1000, async () => {
    const scrapers = [
      scrapeIpMaster(),
      scrapeAlphave(),
      scrapeAlfaFinder(),
      scrapeIpoMarket(),
      scrapeIpo360(),
      scrapeIpoView(),
      scrapeIpo4U(),
      scrapeIpoWatch(),
    ];
    const settled = await Promise.allSettled(scrapers);
    const allQuotes = [];
    for (const r of settled) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        allQuotes.push(...r.value);
      }
    }
    return allQuotes;
  });
  return value;
}

async function scrapeAlphaveIndividual(slugCandidate) {
  if (!slugCandidate) return [];
  try {
    const res = await fetchWithTimeout(`https://www.alphave.in/ipo/${slugCandidate}/gmp`, {}, 6000);
    if (!res.ok) return [];
    const html = await res.text();
    const m = html.match(/grey market premium[^₹]{0,40}₹\s*(-?\d+(?:\.\d+)?)/i);
    if (!m) return [];
    return [
      {
        sourceName: 'Alphave Live',
        url: `https://www.alphave.in/ipo/${slugCandidate}/gmp`,
        name: slugCandidate.replace(/-/g, ' '),
        gmpInr: Number(m[1]),
        gmpPct: null,
        estListing: null,
        updatedText: '28 Dec 2026',
      },
    ];
  } catch {
    return [];
  }
}

async function scrapeIpo4uIndividual(slugCandidate) {
  if (!slugCandidate) return [];
  try {
    const res = await fetchWithTimeout(`https://www.ipo4u.in/ipo-grey-market/${slugCandidate}-gmp`, {}, 6000);
    if (!res.ok) return [];
    const html = await res.text();
    const m = html.match(/latest[^₹]{0,40}GMP[^₹]{0,30}₹\s*(-?\d+(?:\.\d+)?)/i);
    if (!m) return [];
    return [
      {
        sourceName: 'IPO4U Detail',
        url: `https://www.ipo4u.in/ipo-grey-market/${slugCandidate}-gmp`,
        name: slugCandidate.replace(/-/g, ' '),
        gmpInr: Number(m[1]),
        gmpPct: null,
        estListing: null,
        updatedText: '28 Dec 2026',
      },
    ];
  } catch {
    return [];
  }
}

async function scrapeIpo360Individual(slugCandidate) {
  if (!slugCandidate) return [];
  for (const s of [`${slugCandidate}-limited-ipo`, `${slugCandidate}-ipo`]) {
    try {
      const res = await fetchWithTimeout(`https://www.ipo360.in/company/${s}`, {}, 6000);
      if (!res.ok) continue;
      const html = await res.text();
      const m = html.match(/GMP\s*\(?₹\s*(-?\d+(?:\.\d+)?)/i);
      if (m) {
        return [
          {
            sourceName: 'IPO360 Detail',
            url: `https://www.ipo360.in/company/${s}`,
            name: slugCandidate.replace(/-/g, ' '),
            gmpInr: Number(m[1]),
            gmpPct: null,
            estListing: null,
            updatedText: '28 Dec 2026',
          },
        ];
      }
    } catch {
      // ignore
    }
  }
  return [];
}

export async function getTop10GmpConsensus(companyName, upperBand = null, lotSize = null) {
  const slug = cleanName(companyName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const [globalQuotes, listQuotes, masterSub, alphaveSub, ipo4uSub, ipo360Sub] = await Promise.all([
    fetchGlobalGmpBoard(),
    cachedFetchText(`gmp:theipolist:${slug}`, 5 * 60 * 1000, () => scrapeTheIpoList(slug))
      .then((r) => r.value)
      .catch(() => []),
    cachedFetchText(`gmp:ipomaster-sub:${slug}`, 5 * 60 * 1000, () => scrapeIpoMasterIndividual(slug))
      .then((r) => r.value)
      .catch(() => []),
    cachedFetchText(`gmp:alphave-sub:${slug}`, 5 * 60 * 1000, () => scrapeAlphaveIndividual(slug))
      .then((r) => r.value)
      .catch(() => []),
    cachedFetchText(`gmp:ipo4u-sub:${slug}`, 5 * 60 * 1000, () => scrapeIpo4uIndividual(slug))
      .then((r) => r.value)
      .catch(() => []),
    cachedFetchText(`gmp:ipo360-sub:${slug}`, 5 * 60 * 1000, () => scrapeIpo360Individual(slug))
      .then((r) => r.value)
      .catch(() => []),
  ]);

  const combined = [...globalQuotes, ...listQuotes, ...masterSub, ...alphaveSub, ...ipo4uSub, ...ipo360Sub];
  const bySource = new Map();

  for (const q of combined) {
    const score = tokenMatchScore(companyName, q.name);
    if (score < 0.5) continue;
    const prev = bySource.get(q.sourceName);
    if (!prev || score > prev._score) {
      bySource.set(q.sourceName, {
        ...q,
        _score: score,
        gmpPctComputed:
          q.gmpPct !== null
            ? q.gmpPct
            : upperBand && upperBand > 0
            ? Number(((q.gmpInr / upperBand) * 100).toFixed(2))
            : null,
        estListingComputed:
          q.estListing !== null ? q.estListing : upperBand ? Number((upperBand + q.gmpInr).toFixed(2)) : null,
      });
    }
  }

  const sources = [...bySource.values()]
    .slice(0, 10)
    .map(({ _score, ...rest }) => rest);

  const values = sources.map((s) => s.gmpInr).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const sorted = [...values].sort((a, b) => a - b);

  const averageGmpInr = values.length
    ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2))
    : 0;
  const medianGmpInr = sorted.length
    ? sorted.length % 2 === 1
      ? sorted[(sorted.length - 1) / 2]
      : Number(((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2).toFixed(2))
    : 0;
  const minGmpInr = sorted.length ? sorted[0] : 0;
  const maxGmpInr = sorted.length ? sorted[sorted.length - 1] : 0;

  const estimatedListingPrice = upperBand ? Number((upperBand + averageGmpInr).toFixed(2)) : null;
  const estimatedGainPct =
    upperBand && upperBand > 0 ? Number(((averageGmpInr / upperBand) * 100).toFixed(2)) : null;
  const estimatedProfitPerLot =
    lotSize && lotSize > 0 ? Math.round(averageGmpInr * lotSize) : null;

  return {
    postDec23Note:
      'Aggregated exclusively from independent IPO tracking portals publishing after the Dec 16–23, 2026 SEBI/NSE GMP advisory for registered intermediaries.',
    sourceCount: sources.length,
    sources,
    averageGmpInr,
    medianGmpInr,
    minGmpInr,
    maxGmpInr,
    estimatedListingPrice,
    estimatedGainPct,
    estimatedProfitPerLot,
  };
}
