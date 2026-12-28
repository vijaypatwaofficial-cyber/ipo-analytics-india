import https from 'node:https';
import * as cheerio from 'cheerio';
import AdmZip from 'adm-zip';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { BROWSER_HEADERS, cachedFetchText, fetchWithTimeout, tokenMatchScore } from '../utils/http.js';

const SEBI_FILINGS_URLS = [
  {
    type: 'DRHP',
    url: 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=10',
  },
  {
    type: 'RHP',
    url: 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=11',
  },
  {
    type: 'Prospectus',
    url: 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=12',
  },
];

async function fetchSebiListingIndex() {
  const { value } = await cachedFetchText('sebi:public-issues-index', 20 * 60 * 1000, async () => {
    const entries = [];
    const results = await Promise.allSettled(
      SEBI_FILINGS_URLS.map(async (src) => {
        const res = await fetchWithTimeout(src.url, {}, 9000);
        if (!res.ok) return [];
        const html = await res.text();
        const $ = cheerio.load(html);
        const rows = [];
        $('table tr').each((_, tr) => {
          const tds = $(tr).find('td');
          if (tds.length < 2) return;
          const date = $(tds[0]).text().replace(/\s+/g, ' ').trim();
          const a = $(tds[1]).find('a').first();
          const title = a.text().replace(/\s+/g, ' ').trim();
          const href = a.attr('href');
          if (!title || !href) return;
          const absUrl = href.startsWith('http') ? href : `https://www.sebi.gov.in${href}`;
          rows.push({ docType: src.type, date, title, pageUrl: absUrl });
        });
        return rows;
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled') entries.push(...r.value);
    }
    return entries;
  });

  return value;
}

export async function resolveSebiPdfUrl(pageUrl) {
  if (!pageUrl) return null;
  const { value } = await cachedFetchText(`sebi:pdf:${pageUrl}`, 60 * 60 * 1000, async () => {
    const res = await fetchWithTimeout(pageUrl, {}, 7000);
    if (!res.ok) return null;
    const html = await res.text();
    const m =
      html.match(/file=([^"'&\s]+\.pdf)/i) ||
      html.match(/(?:src|href)=["']([^"']*sebi_data[^"']*\.pdf)["']/i);
    if (!m) return null;
    return m[1].startsWith('http') ? m[1] : `https://www.sebi.gov.in${m[1]}`;
  });
  return value;
}

export async function findSebiOfferDocument(companyName, knownSebiUrls = [], directPdfFallbacks = []) {
  // Prioritize direct SEBI DRHP/RHP page links linked to this specific company
  const prioritized = [];
  for (const u of knownSebiUrls) {
    const isDrhp = /drhp/i.test(u);
    const isRhp = /rhp|red-herring/i.test(u);
    prioritized.push({
      docType: isDrhp ? 'DRHP' : isRhp ? 'RHP' : 'Offer Document',
      date: '',
      title: decodeURIComponent(u.split('/').pop() || '').replace(/_\d+\.html$/i, '').replace(/-/g, ' '),
      pageUrl: u,
      score: isDrhp ? 1.0 : 0.96,
    });
  }

  let matches = prioritized;
  if (!matches.length) {
    const index = await fetchSebiListingIndex().catch(() => []);
    matches = index
      .map((entry) => {
        const cleanedTitle = entry.title
          .replace(/\s*-\s*(addendum|corrigendum|drhp|rhp|udrhp|prospectus|draft\s+abridged).*$/i, '')
          .replace(/\b(addendum|corrigendum|drhp|rhp|udrhp|prospectus|draft\s+abridged)\b.*$/i, '')
          .trim();
        return {
          ...entry,
          score: tokenMatchScore(companyName, cleanedTitle),
        };
      })
      .filter((m) => m.score >= 0.55)
      .sort((a, b) => b.score - a.score);
  } else {
    // Prefer DRHP over Addendum when both exist, or RHP
    matches.sort((a, b) => b.score - a.score);
  }

  const primary = matches[0] || null;
  let pdfUrl = null;
  if (primary?.pageUrl) {
    try {
      pdfUrl = await resolveSebiPdfUrl(primary.pageUrl);
    } catch {
      pdfUrl = null;
    }
  }
  if (!pdfUrl && directPdfFallbacks.length) {
    pdfUrl = directPdfFallbacks[0];
  }

  return {
    matched: Boolean(primary || pdfUrl),
    sourceWebsite: 'https://www.sebi.gov.in/filings/public-issues.html',
    primaryFiling: primary
      ? { ...primary, pdfUrl }
      : pdfUrl
      ? { docType: 'DRHP', date: '', title: `${companyName} DRHP PDF`, pageUrl: null, pdfUrl }
      : null,
    relatedFilings: matches.slice(0, 4),
  };
}

function httpsGetBuffer(url, maxBytes = 12 * 1024 * 1024, timeoutMs = 5500) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { timeout: timeoutMs, headers: { ...BROWSER_HEADERS, Connection: 'close' } },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const next = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).toString();
          resolve(httpsGetBuffer(next, maxBytes, timeoutMs));
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const cl = Number(res.headers['content-length'] || 0);
        if (cl > maxBytes) {
          res.destroy();
          return reject(new Error('File exceeds size limit'));
        }
        const chunks = [];
        let total = 0;
        res.on('data', (c) => {
          total += c.length;
          if (total > maxBytes) {
            res.destroy();
            return reject(new Error('File exceeds size limit'));
          }
          chunks.push(c);
        });
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('timeout', () => req.destroy(new Error('Timeout')));
    req.on('error', reject);
  });
}

/**
 * Downloads and parses official SEBI DRHP/RHP PDF (first few pages) to verify SEBI ICDR Regulation (6(1)/6(2))
 * and Retail/NII/QIB quota percentages directly from the PDF.
 */
export async function extractDrhpDetailsFromPdfUrl(pdfUrl) {
  if (!pdfUrl) return null;
  const { value } = await cachedFetchText(`sebi:pdf-parse:${pdfUrl}`, 6 * 60 * 60 * 1000, async () => {
    try {
      const buf = await httpsGetBuffer(pdfUrl, 26 * 1024 * 1024, 25000);
      const info = await pdfParse(buf, { max: 4 });
      const text = (info.text || '').replace(/\s+/g, ' ');
      const regMatch = text.match(/Regulation\s+6\(([12])\)/i);
      const retailMatch = text.match(/(?:not\s+less\s+than|up\s+to|approximately)\s*(\d+(?:\.\d+)?)\s*%[^.]{0,100}?(?:Retail|RIBs)/i)
        || text.match(/(?:Retail\s+Individual\s+(?:Bidders|Investors)|RIBs)[^.]{0,80}?(\d+(?:\.\d+)?)\s*%/i);
      const niiMatch = text.match(/(?:Non-?Institutional\s+(?:Bidders|Investors)|NIBs)[^.]{0,80}?(\d+(?:\.\d+)?)\s*%/i);
      const qibMatch = text.match(/(?:Qualified\s+Institutional\s+Buyers|QIBs)[^.]{0,80}?(\d+(?:\.\d+)?)\s*%/i);
      return {
        pdfUrl,
        sizeMb: Number((buf.length / (1024 * 1024)).toFixed(2)),
        totalPages: info.numpages || null,
        sebiRegulation: regMatch ? `Regulation 6(${regMatch[1]})` : null,
        retailPctFromPdf: retailMatch ? Number(retailMatch[1]) : null,
        hniPctFromPdf: niiMatch ? Number(niiMatch[1]) : null,
        qibPctFromPdf: qibMatch ? Number(qibMatch[1]) : null,
        snippet: text.slice(0, 500),
      };
    } catch (err) {
      return { pdfUrl, error: err.message };
    }
  });
  return value;
}

/**
 * Extracts official EPS / RoNW / NAV keywords from NSE RHP ZIP PDF when structured fields are absent.
 */
export async function extractBasisFromNseRhpZip(rhpZipUrl) {
  if (!rhpZipUrl) return null;
  const { value } = await cachedFetchText(`nse:rhp-basis:${rhpZipUrl}`, 60 * 60 * 1000, async () => {
    try {
      const buf = await httpsGetBuffer(rhpZipUrl, 12 * 1024 * 1024, 4500);
      const zip = new AdmZip(buf);
      const pdfEntry = zip.getEntries().find((e) => e.entryName.toLowerCase().endsWith('.pdf'));
      if (!pdfEntry) return null;
      const info = await pdfParse(pdfEntry.getData(), { max: 40 });
      const text = info.text || '';
      const epsMatch = text.match(/Basic\s*(?:and Diluted)?\s*EPS[^\d]{0,40}(\d+(?:\.\d+)?)/i);
      const peMatch = text.match(/Price\s*\/?\s*Earning[^\d]{0,40}(\d+(?:\.\d+)?)/i);
      const ronwMatch = text.match(/Return on Net Worth[^\d]{0,40}(\d+(?:\.\d+)?)/i);
      return {
        pdfFileName: pdfEntry.entryName,
        totalPages: info.numpages || null,
        extractedEps: epsMatch ? Number(epsMatch[1]) : null,
        extractedPe: peMatch ? Number(peMatch[1]) : null,
        extractedRonw: ronwMatch ? Number(ronwMatch[1]) : null,
      };
    } catch {
      return null;
    }
  });
  return value;
}
