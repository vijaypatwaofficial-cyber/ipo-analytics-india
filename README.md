# IPO Analytics India

An API-first Indian IPO Analytics & Batch Allotment Platform built for web and mobile app integration.

## Key Features

- **Live NSE Market Feed & Consolidated Bidding**: Tracks Open, Upcoming, and Closed IPOs directly from NSE India APIs, presenting consolidated (NSE + BSE) subscription multipliers strictly ordered **QIB → HNI (`bNII > ₹10L`, `sNII ₹2L–₹10L`) → Retail**.
- **InvestorGain Live 🔥 Ratings**: Surfaces live fire ratings (`1–5 🔥`), allotment status indicators, and listing timelines.
- **Top-10 Post-Dec 23 GMP Consensus**: Aggregates live Grey Market Premium quotes across independent trackers publishing after the Dec 16–23, 2026 SEBI/NSE advisory, calculating consensus average, median, spread, implied listing price, and estimated profit per lot.
- **Closing-Date "Apply or Not" Decision Engine**: Automatically groups multiple IPOs closing on the same date into separate dedicated deep-dive sections:
  - **Top 10 Anchor Investors (Descending)** with institutional detection and automated warnings whenever **no major Mutual Fund or major Bank** participates in the anchor book.
  - **Official SEBI DRHP / NSE RHP Valuation**: Pre-IPO & Post-IPO EPS and P/E ratios vs listed industry peers, plus a **±5%, ±10%, ±15% GMP & Listing Price P/E Sensitivity Matrix**.
  - **Quantitative Recommendation Score (0–100)** synthesizing QIB momentum, anchor quality, GMP consensus, and valuation discount.
- **Unlimited PAN Watchlist & Parallel Batch Allotment Checker**: Store unlimited PAN cards securely with Google Sign-In, run concurrent registrar checks (e.g. MUFG Intime live parallel lookup in under 2 seconds), display `ALLOTTED` / `NOT ALLOTTED` / `NOT APPLIED`, and compute total estimated profit across all allotted PANs.
- **Mobile-App-Ready REST API (`/api/v1/*`)**: Versioned JSON endpoints + OpenAPI metadata (`/api/v1/docs`) designed to power a companion Android/iOS/Flutter mobile app.

## API Endpoints (`/api/v1`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Service & database health check |
| `GET` | `/api/v1/docs` | OpenAPI 3.0.3 metadata for web and mobile clients |
| `GET` | `/api/v1/ipos` | Merged Open, Upcoming & Closed IPOs with InvestorGain ratings & GMP |
| `GET` | `/api/v1/ipos/:symbol` | Full single-IPO analysis (QIB → HNI → Retail, Anchors, Valuation, SEBI DRHP) |
| `GET` | `/api/v1/apply-guide?closeDate=` | Separate Apply-or-Not sections for all IPOs closing on a given date |
| `GET` | `/api/v1/registrars/companies` | Live allotment-ready issues on registrars |
| `POST` | `/api/v1/allotment/batch-check` | Concurrent batch PAN allotment check + GMP profit estimator |

## Tech Stack

- **Backend**: Node.js 22, Express, Cheerio, `adm-zip`, `pdf-parse`, Firebase Admin SDK
- **Frontend**: React 19, Vite, Vanilla CSS, Firebase Web SDK (Google Auth + Firestore Enterprise)
- **Cloud**: Google Cloud Run (`asia-south1`) + Firestore Enterprise + Firebase Auth

## Local Setup

```bash
bun install
bun run build
npm start
```
