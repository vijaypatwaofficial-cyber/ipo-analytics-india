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
        const res = await fetchWithTimeout(src.url, {}, 12000);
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

async function resolveSebiPdfUrl(pageUrl) {
  if (!pageUrl) return null;
  const { value } = await cachedFetchText(`sebi:pdf:${pageUrl}`, 60 * 60 * 1000, async () => {
    const res = await fetchWithTimeout(pageUrl, {}, 10000);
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

export async function findSebiOfferDocument(companyName) {
  const index = await fetchSebiListingIndex();
  const matches = index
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

  const primary = matches[0] || null;
  let pdfUrl = null;
  if (primary?.pageUrl) {
    try {
      pdfUrl = await resolveSebiPdfUrl(primary.pageUrl);
    } catch {
      pdfUrl = null;
    }
  }

  return {
    matched: Boolean(primary),
    sourceWebsite: 'https://www.sebi.gov.in/filings/public-issues.html',
    primaryFiling: primary ? { ...primary, pdfUrl } : null,
    relatedFilings: matches.slice(0, 4),
  };
}

function httpsGetBuffer(url, maxBytes = 12 * 1024 * 1024, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { timeout: timeoutMs, headers: { ...BROWSER_HEADERS, Connection: 'close' } },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const cl = Number(res.headers['content-length'] || 0);
        if (cl > maxBytes) {
          res.destroy();
          return reject(new Error('File exceeds limit'));
        }
        const chunks = [];
        let total = 0;
        res.on('data', (c) => {
          total += c.length;
          if (total > maxBytes) {
            res.destroy();
            return reject(new Error('File exceeds limit'));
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
