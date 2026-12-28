import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { cachedFetchText, fetchWithTimeout, tokenMatchScore } from '../utils/http.js';

const MUFG_AES_KEY = Buffer.from('8080808080808080', 'utf8');

function encryptMufgToken(rawToken) {
  const cipher = crypto.createCipheriv('aes-128-cbc', MUFG_AES_KEY, MUFG_AES_KEY);
  return Buffer.concat([cipher.update(String(rawToken), 'utf8'), cipher.final()]).toString('base64');
}

export async function fetchMufgCompanies() {
  const { value } = await cachedFetchText('registrar:mufg:companies', 5 * 60 * 1000, async () => {
    const res = await fetchWithTimeout(
      'https://in.mpms.mufg.com/Initial_Offer/IPO.aspx/GetDetails',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
        },
        body: '{}',
      },
      10000
    );
    if (!res.ok) throw new Error(`MUFG GetDetails HTTP ${res.status}`);
    const json = await res.json();
    const xml = json?.d || '';
    const $ = cheerio.load(xml, { xmlMode: true });
    const list = [];
    $('Table').each((_, tbl) => {
      const id = $(tbl).find('company_id').text().trim();
      const name = $(tbl).find('companyname').text().trim();
      if (id && name) list.push({ companyId: id, companyName: name, registrar: 'MUFG Intime India Pvt. Ltd.' });
    });
    return list;
  });
  return value;
}

async function checkSinglePanMufg(companyId, pan, lotSize = 0, avgGmpInr = 0) {
  const started = Date.now();
  const cleanPan = String(pan || '').trim().toUpperCase();
  try {
    const tokRes = await fetchWithTimeout(
      'https://in.mpms.mufg.com/Initial_Offer/IPO.aspx/generateToken',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
        },
        body: '{}',
      },
      7000
    );
    if (!tokRes.ok) throw new Error(`Token HTTP ${tokRes.status}`);
    const tokJson = await tokRes.json();
    const encToken = encryptMufgToken(tokJson.d);

    const searchRes = await fetchWithTimeout(
      'https://in.mpms.mufg.com/Initial_Offer/IPO.aspx/SearchOnPan',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
        },
        body: JSON.stringify({
          clientid: String(companyId),
          PAN: cleanPan,
          IFSC: '',
          CHKVAL: '1',
          token: encToken,
        }),
      },
      7000
    );
    if (!searchRes.ok) throw new Error(`SearchOnPan HTTP ${searchRes.status}`);
    const searchJson = await searchRes.json();
    const xml = searchJson?.d || '';
    const $ = cheerio.load(xml, { xmlMode: true });

    const errMsg = $('Table1 Msg').first().text().trim();
    if (errMsg) {
      return {
        pan: cleanPan,
        status: /not found|no record/i.test(errMsg) ? 'NOT_APPLIED' : 'ERROR',
        message: errMsg,
        sharesApplied: 0,
        sharesAllotted: 0,
        estimatedProfitInr: 0,
        latencyMs: Date.now() - started,
      };
    }

    const tbl = $('Table').first();
    if (!tbl.length) {
      return {
        pan: cleanPan,
        status: 'NOT_APPLIED',
        message: 'No application found for this PAN on registrar database.',
        sharesApplied: 0,
        sharesAllotted: 0,
        estimatedProfitInr: 0,
        latencyMs: Date.now() - started,
      };
    }

    const sharesApplied = Number(tbl.find('SHARES').text().trim() || 0);
    const sharesAllotted = Number(tbl.find('ALLOT').text().trim() || 0);
    const applicantName = tbl.find('NAME1').text().trim() || '';
    const category = tbl.find('PEMNDG').text().trim() || '';
    const offerPrice = Number(tbl.find('offer_price').text().trim() || 0);
    const amountAdjusted = Number(tbl.find('AMTADJ').text().trim() || 0);
    const refundAmount = Number(tbl.find('RFNDAMT').text().trim() || 0);

    const status = sharesAllotted > 0 ? 'ALLOTTED' : sharesApplied > 0 ? 'NOT_ALLOTTED' : 'NOT_APPLIED';
    const effectiveShares = sharesAllotted || 0;
    const estimatedProfitInr = status === 'ALLOTTED' ? Math.round(effectiveShares * avgGmpInr) : 0;

    return {
      pan: cleanPan,
      status,
      applicantName,
      category,
      offerPrice,
      sharesApplied,
      sharesAllotted,
      amountAdjusted,
      refundAmount,
      estimatedProfitInr,
      lotMultiplier: lotSize > 0 && sharesAllotted > 0 ? Number((sharesAllotted / lotSize).toFixed(2)) : 0,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      pan: cleanPan,
      status: 'ERROR',
      message: err.message || 'Registrar request failed',
      sharesApplied: 0,
      sharesAllotted: 0,
      estimatedProfitInr: 0,
      latencyMs: Date.now() - started,
    };
  }
}

export function detectRegistrarAdapter(registrarName = '') {
  const r = registrarName.toLowerCase();
  if (r.includes('mufg') || r.includes('link intime') || r.includes('intime')) {
    return {
      key: 'mufg_intime',
      label: 'MUFG Intime India Pvt. Ltd.',
      automatedBatchSupported: true,
      portalUrl: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
    };
  }
  if (r.includes('kfintech') || r.includes('kfin')) {
    return {
      key: 'kfintech',
      label: 'KFin Technologies Limited',
      automatedBatchSupported: false,
      portalUrl: 'https://ipostatus.kfintech.com/',
      reason: 'Uses client-side SPA / verification tokens; open official portal directly for lookup.',
    };
  }
  if (r.includes('bigshare')) {
    return {
      key: 'bigshare',
      label: 'Bigshare Services Pvt. Ltd.',
      automatedBatchSupported: false,
      portalUrl: 'https://ipo.bigshareonline.com/IPO_Status.html',
      reason: 'Protected by anti-bot challenge; use the official registrar portal link directly.',
    };
  }
  if (r.includes('maashitla')) {
    return {
      key: 'maashitla',
      label: 'Maashitla Securities Pvt. Ltd.',
      automatedBatchSupported: false,
      portalUrl: 'https://maashitla.com/allotment-status/public-issues',
      reason: 'Interactive portal; open official registrar link directly.',
    };
  }
  if (r.includes('cameo')) {
    return {
      key: 'cameo',
      label: 'Cameo Corporate Services Limited',
      automatedBatchSupported: false,
      portalUrl: 'https://ipo.cameoindia.com/',
      reason: 'Uses image CAPTCHA verification; complete directly on official registrar site.',
    };
  }
  if (r.includes('skyline')) {
    return {
      key: 'skyline',
      label: 'Skyline Financial Services Pvt. Ltd.',
      automatedBatchSupported: false,
      portalUrl: 'https://www.skylinerta.com/ipo.php',
      reason: 'Select company on official Skyline portal directly.',
    };
  }
  return {
    key: 'other',
    label: registrarName || 'Official Registrar',
    automatedBatchSupported: false,
    portalUrl: 'https://www.bseindia.com/investors/appli_check.aspx',
    reason: 'Official BSE/Registrar allotment portal.',
  };
}

export async function runBatchAllotmentCheck({
  mufgCompanyId,
  companyName,
  registrarName,
  pans = [],
  lotSize = 0,
  avgGmpInr = 0,
}) {
  const started = Date.now();
  const adapter = detectRegistrarAdapter(registrarName);

  // If no explicit mufgCompanyId passed, try matching against live MUFG dropdown
  let resolvedMufgId = mufgCompanyId || null;
  let mufgMatchedName = null;
  if (!resolvedMufgId && (adapter.key === 'mufg_intime' || !registrarName)) {
    try {
      const mufgList = await fetchMufgCompanies();
      let best = null;
      let bestScore = 0;
      for (const c of mufgList) {
        const s = tokenMatchScore(companyName, c.companyName);
        if (s > bestScore) {
          bestScore = s;
          best = c;
        }
      }
      if (best && bestScore >= 0.45) {
        resolvedMufgId = best.companyId;
        mufgMatchedName = best.companyName;
      }
    } catch {
      // ignore
    }
  }

  if (resolvedMufgId) {
    // Run ALL PANs concurrently in parallel (< 2s!)
    const results = await Promise.all(
      pans.map(async (entry) => {
        const res = await checkSinglePanMufg(resolvedMufgId, entry.panNumber || entry.pan, lotSize, avgGmpInr);
        return {
          label: entry.label || 'Applicant',
          ...res,
        };
      })
    );

    const allottedCount = results.filter((r) => r.status === 'ALLOTTED').length;
    const notAllottedCount = results.filter((r) => r.status === 'NOT_ALLOTTED').length;
    const notAppliedCount = results.filter((r) => r.status === 'NOT_APPLIED').length;
    const totalEstimatedProfitInr = results.reduce((sum, r) => sum + (r.estimatedProfitInr || 0), 0);

    return {
      mode: 'LIVE_CONCURRENT_API',
      automated: true,
      registrarName: 'MUFG Intime India Pvt. Ltd.',
      portalUrl: 'https://in.mpms.mufg.com/Initial_Offer/public-issues.html',
      mufgCompanyId: resolvedMufgId,
      matchedCompanyName: mufgMatchedName || companyName,
      totalChecked: results.length,
      allottedCount,
      notAllottedCount,
      notAppliedCount,
      avgGmpInr,
      estimatedProfitPerLotInr: lotSize > 0 ? Math.round(lotSize * avgGmpInr) : 0,
      totalEstimatedProfitInr,
      latencyMs: Date.now() - started,
      results,
    };
  }

  return {
    mode: 'MANUAL_PORTAL_REQUIRED',
    automated: false,
    registrarName: adapter.label,
    portalUrl: adapter.portalUrl,
    reason:
      adapter.reason ||
      'This issue is either not yet finalized on MUFG Intime or is handled by a registrar with anti-bot/CAPTCHA verification.',
    totalChecked: pans.length,
    allottedCount: 0,
    notAllottedCount: 0,
    notAppliedCount: 0,
    avgGmpInr,
    estimatedProfitPerLotInr: lotSize > 0 ? Math.round(lotSize * avgGmpInr) : 0,
    totalEstimatedProfitInr: 0,
    latencyMs: Date.now() - started,
    results: pans.map((entry) => ({
      label: entry.label || 'Applicant',
      pan: String(entry.panNumber || entry.pan || '').toUpperCase(),
      status: 'PORTAL_VERIFICATION_REQUIRED',
      message: `Check directly on ${adapter.label}`,
      sharesApplied: 0,
      sharesAllotted: 0,
      estimatedProfitInr: 0,
    })),
  };
}
