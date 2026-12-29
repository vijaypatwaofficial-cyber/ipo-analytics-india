import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  getApplyOrNotByClosingDate,
  getFullIpoAnalysis,
  getIpoPeerMarketAnalysis,
  getMergedIpoList,
  getRegistrarDirectory,
} from './src-server/services/ipoOrchestrator.js';
import { extractDrhpDetailsFromPdfUrl } from './src-server/services/sebiDrhpService.js';
import { runBatchAllotmentCheck } from './src-server/services/registrarService.js';
import { getAdminServices, verifyBearerToken } from './src-server/firebaseAdmin.js';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.use(express.json({ limit: '1mb' }));

// CORS headers for future mobile app (Android/iOS/Flutter) and decoupled clients
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/api/v1/health', (_req, res) => {
  const { adminDb, firebaseConfig } = getAdminServices();
  res.json({
    ok: true,
    service: 'ipo-analytics-india-api',
    version: '1.0.0',
    firestoreConfigured: Boolean(adminDb),
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || null,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/v1/docs', (_req, res) => {
  res.json({
    openapi: '3.0.3',
    info: {
      title: 'IPO Analytics India API',
      version: '1.0.0',
      description:
        'API-first backend powering both the Web Platform and Mobile App (NSE Live Bidding, SEBI DRHP Valuation & Retail Quota %, Top-10 Anchor Investors, Post-Dec-23 GMP Consensus, InvestorGain Ratings, and Parallel PAN Allotment Checks).',
    },
    endpoints: [
      { method: 'GET', path: '/api/v1/health', summary: 'Health & backend status' },
      {
        method: 'GET',
        path: '/api/v1/ipos',
        summary: 'List all Open, Upcoming, and Closed IPOs merged from NSE, InvestorGain, DRHP Retail Quota %, and Top-10 GMP sources',
      },
      {
        method: 'GET',
        path: '/api/v1/ipos/:symbol',
        summary: 'Full IPO analytics: NSE/Exchange QIB -> HNI -> Retail bidding, Retail Quota %, Top-10 Anchors, Major MF/Bank warning, SEBI DRHP Valuation & ±5/10/15% P/E sensitivity',
      },
      {
        method: 'GET',
        path: '/api/v1/ipos/:symbol/drhp-verify',
        summary: 'Download & parse official SEBI DRHP/RHP PDF to verify Regulation 6(1)/6(2) and Retail Quota % directly from SEBI',
      },
      {
        method: 'GET',
        path: '/api/v1/apply-guide?closeDate=30-Dec-2026',
        summary: 'Separate Apply-or-Not & Valuation sections for every IPO closing on the selected date (supports Open, Upcoming, and Past/Closed dates)',
      },
      {
        method: 'GET',
        path: '/api/v1/registrars/companies',
        summary: 'List allotment-ready issues on MUFG Intime and all tracked IPOs',
      },
      {
        method: 'POST',
        path: '/api/v1/allotment/batch-check',
        summary: 'Run parallel batch allotment check across unlimited PANs and estimate listing profit from Top-10 GMP consensus',
      },
    ],
  });
});

app.get('/api/v1/ipos', async (_req, res) => {
  try {
    const data = await getMergedIpoList();
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Failed to fetch IPO list' });
  }
});

app.get('/api/v1/ipos/:symbol', async (req, res) => {
  try {
    const series = req.query.series ? String(req.query.series) : 'EQ';
    const fast = req.query.fast === '1' || req.query.fast === 'true';
    const data = await getFullIpoAnalysis(req.params.symbol, series, { fast });
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Failed to fetch IPO analysis' });
  }
});

app.get('/api/v1/ipos/:symbol/peers', async (req, res) => {
  try {
    const series = req.query.series ? String(req.query.series) : 'EQ';
    const data = await getIpoPeerMarketAnalysis(req.params.symbol, series);
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Failed to fetch peer & 6-month industry data' });
  }
});

app.get('/api/v1/ipos/:symbol/drhp-verify', async (req, res) => {
  try {
    const series = req.query.series ? String(req.query.series) : 'EQ';
    const analysis = await getFullIpoAnalysis(req.params.symbol, series);
    const pdfUrl = analysis?.sebiDrhp?.primaryFiling?.pdfUrl || null;
    if (!pdfUrl) {
      return res.json({
        ok: true,
        data: {
          verified: false,
          message: 'Direct SEBI DRHP/RHP PDF link was not listed for this issue; using InvestorGain/NSE DRHP reservation data.',
          quotaAllocation: analysis?.quotaAllocation || null,
        },
      });
    }
    const parsedPdf = await extractDrhpDetailsFromPdfUrl(pdfUrl);
    res.json({
      ok: true,
      data: {
        verified: Boolean(parsedPdf && !parsedPdf.error),
        ...parsedPdf,
        quotaAllocation: analysis?.quotaAllocation || null,
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'SEBI PDF extraction failed' });
  }
});

app.get('/api/v1/apply-guide', async (req, res) => {
  try {
    const closeDate = req.query.closeDate ? String(req.query.closeDate) : null;
    const data = await getApplyOrNotByClosingDate(closeDate);
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Failed to load Apply or Not guide' });
  }
});

app.get('/api/v1/registrars/companies', async (_req, res) => {
  try {
    const data = await getRegistrarDirectory();
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Failed to load registrar list' });
  }
});

app.post('/api/v1/allotment/batch-check', async (req, res) => {
  try {
    const {
      mufgCompanyId,
      ipoSymbol,
      companyName,
      registrarName,
      lotSize = 0,
      avgGmpInr = 0,
      pans = [],
    } = req.body || {};

    if (!Array.isArray(pans) || !pans.length) {
      return res.status(400).json({ ok: false, error: 'Provide at least one PAN entry.' });
    }
    if (!companyName && !mufgCompanyId) {
      return res.status(400).json({ ok: false, error: 'Select a company or MUFG issue ID.' });
    }

    const decodedUser = await verifyBearerToken(req);

    // Ensure fresh GMP/Lot if ipoSymbol was provided
    let effectiveLot = Number(lotSize || 0);
    let effectiveGmp = Number(avgGmpInr || 0);
    if (ipoSymbol && (!effectiveLot || !effectiveGmp)) {
      try {
        const { ipos } = await getMergedIpoList();
        const match = ipos.find((i) => i.symbol === String(ipoSymbol).toUpperCase());
        if (match) {
          if (!effectiveLot && match.lotSize) effectiveLot = match.lotSize;
          if (!effectiveGmp && match.avgGmpInr) effectiveGmp = match.avgGmpInr;
        }
      } catch {
        // fallback to client values
      }
    }

    const checkResult = await runBatchAllotmentCheck({
      mufgCompanyId,
      companyName: companyName || ipoSymbol || 'Selected IPO',
      registrarName: registrarName || '',
      pans,
      lotSize: effectiveLot,
      avgGmpInr: effectiveGmp,
    });

    // If caller is authenticated with Firebase ID token, server can also record audit metadata
    let savedToServerHistory = false;
    const { adminDb } = getAdminServices();
    if (decodedUser?.uid && adminDb) {
      try {
        await adminDb.collection('allotmentHistory').add({
          ownerId: decodedUser.uid,
          ipoSymbol: String(ipoSymbol || mufgCompanyId || 'UNKNOWN').slice(0, 32),
          companyName: String(checkResult.matchedCompanyName || companyName || '').slice(0, 160),
          registrarName: String(checkResult.registrarName || '').slice(0, 120),
          totalChecked: checkResult.totalChecked,
          allottedCount: checkResult.allottedCount,
          notAllottedCount: checkResult.notAllottedCount,
          notAppliedCount: checkResult.notAppliedCount,
          estimatedProfitPerLotInr: checkResult.estimatedProfitPerLotInr || 0,
          totalEstimatedProfitInr: checkResult.totalEstimatedProfitInr || 0,
          latencyMs: checkResult.latencyMs || 0,
          resultsJson: JSON.stringify(checkResult.results).slice(0, 19500),
          checkedAt: new Date().toISOString(),
        });
        savedToServerHistory = true;
      } catch {
        savedToServerHistory = false;
      }
    }

    res.json({
      ok: true,
      data: {
        ...checkResult,
        authenticatedUid: decodedUser?.uid || null,
        savedToServerHistory,
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Batch allotment check failed' });
  }
});

// Serve built Vite SPA in production
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function warmCaches() {
  try {
    await getMergedIpoList();
    await getApplyOrNotByClosingDate();
  } catch {
    // non-fatal warm-up error
  }
}

app.listen(PORT, HOST, () => {
  console.log(`IPO Analytics India listening at http://localhost:${PORT}`);
  if (!process.env.K_SERVICE) {
    setTimeout(warmCaches, 150);
    setInterval(warmCaches, 3 * 60 * 1000).unref();
  }
});
