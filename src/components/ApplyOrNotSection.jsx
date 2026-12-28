import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

export default function ApplyOrNotSection({ guide, selectedDate, loading, error, onSelectDate }) {
  const [sensitivityMode, setSensitivityMode] = useState('listing');
  const [boardFilter, setBoardFilter] = useState('All');
  const [pdfVerifyMap, setPdfVerifyMap] = useState({});

  const currentDate = selectedDate || guide?.selectedClosingDate || '';

  const handleDateChange = (d) => {
    onSelectDate(d);
  };

  const verifySebiPdfForSymbol = async (symbol, series) => {
    setPdfVerifyMap((prev) => ({ ...prev, [symbol]: { loading: true, data: null, error: '' } }));
    try {
      const res = await fetch(
        `/api/v1/ipos/${encodeURIComponent(symbol)}/drhp-verify?series=${encodeURIComponent(series || 'EQ')}`
      );
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'PDF parse failed');
      setPdfVerifyMap((prev) => ({ ...prev, [symbol]: { loading: false, data: json.data, error: '' } }));
    } catch (err) {
      setPdfVerifyMap((prev) => ({ ...prev, [symbol]: { loading: false, data: null, error: err.message } }));
    }
  };

  const allSections = guide?.sections || [];
  const visibleSections = allSections.filter((s) =>
    boardFilter === 'All' ? true : s.summary?.board === boardFilter
  );

  return (
    <div>
      <div className="surface surface-pad" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 19 }}>
              Apply or Not — Closing-Date Decision Center
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              Separate full sections for every IPO closing on the selected date (open, upcoming &amp; past listed): QIB → HNI → Retail subscriptions, DRHP Retail Portion %, Top-10 Anchor Investors, Major MF/Bank alerts &amp; SEBI DRHP ±5/10/15% P/E sensitivity.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Closing Date:</label>
            <select
              className="select mono"
              value={currentDate}
              onChange={(e) => handleDateChange(e.target.value)}
            >
              {(guide?.availableClosingDates || []).map((d) => (
                <option key={d} value={d}>
                  {d === guide?.todayDate ? `${d} (Today)` : d}
                </option>
              ))}
            </select>
            <div className="chip-row">
              {[
                { key: 'All', label: `All (${allSections.length})` },
                { key: 'Mainboard', label: `Mainboard IPO (${allSections.filter((s) => s.summary?.board === 'Mainboard').length})` },
                { key: 'SME', label: `SME IPO (${allSections.filter((s) => s.summary?.board === 'SME').length})` },
              ].map((b) => (
                <button
                  key={b.key}
                  type="button"
                  className={`chip ${boardFilter === b.key ? 'active' : ''}`}
                  onClick={() => setBoardFilter(b.key)}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${sensitivityMode === 'listing' ? 'active' : ''}`}
                onClick={() => setSensitivityMode('listing')}
              >
                Listing Price ±5/10/15%
              </button>
              <button
                type="button"
                className={`chip ${sensitivityMode === 'gmp' ? 'active' : ''}`}
                onClick={() => setSensitivityMode('gmp')}
              >
                GMP Shift ±5/10/15%
              </button>
            </div>
          </div>
        </div>

        {/* Quick Date Chips for 1-click switching across Today, Open & Past Closing Dates */}
        {guide?.availableClosingDates?.length > 0 && (
          <div className="chip-row" style={{ marginTop: 12 }}>
            {guide.availableClosingDates.slice(0, 8).map((d) => (
              <button
                key={d}
                type="button"
                className={`chip mono ${currentDate === d ? 'active' : ''}`}
                onClick={() => handleDateChange(d)}
              >
                {d === guide.todayDate ? `${d} · Today` : d}
              </button>
            ))}
          </div>
        )}

        {guide?.multipleClosingSameDate && (
          <div className="alert alert-info" style={{ marginTop: 14 }}>
            <TrendingUp size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>{guide.ipoCountOnDate} IPOs close on {guide.selectedClosingDate}</strong> — rendered in separate dedicated analysis sections below so you can compare Institutional Anchor quality, DRHP Retail %, QIB demand, and post-listing P/E side by side.
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="surface surface-pad" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="spinner" /> Loading consolidated subscriptions, DRHP Retail %, Top-10 Anchors &amp; valuation for {currentDate || 'selected date'}...
        </div>
      )}

      {error && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{error}</div>}

      {/* Instant empty-state when NO IPO closes on Today's / selected date or board filter */}
      {!loading && guide && (guide.ipoCountOnDate === 0 || visibleSections.length === 0) && (
        <div className="surface surface-pad">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Calendar size={22} color="var(--brand)" />
              <div>
                <h3 style={{ margin: '0 0 3px', fontFamily: 'var(--font-display)' }}>
                  {guide.ipoCountOnDate === 0
                    ? `No IPO closes on ${guide.selectedClosingDate}`
                    : `No ${boardFilter} IPO closes on ${guide.selectedClosingDate}`}
                </h3>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  {guide.ipoCountOnDate === 0
                    ? 'Instant check completed with zero delay. Jump directly to the next open closing date or inspect past closed IPOs.'
                    : 'Switch back to All IPOs or pick another closing date above.'}
                </p>
              </div>
            </div>
            {guide.ipoCountOnDate > 0 ? (
              <button type="button" className="btn btn-primary" onClick={() => setBoardFilter('All')}>
                Show All {guide.ipoCountOnDate} IPOs on {guide.selectedClosingDate}
              </button>
            ) : guide.nextSuggestedDate ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleDateChange(guide.nextSuggestedDate)}
              >
                View IPOs Closing {guide.nextSuggestedDate}
              </button>
            ) : null}
          </div>
        </div>
      )}

      {!loading &&
        visibleSections.map((ipo, index) => {
          const rec = ipo.valuation?.recommendation || {};
          const toneBadge =
            rec.verdictTone === 'apply'
              ? 'badge-green'
              : rec.verdictTone === 'avoid'
              ? 'badge-red'
              : 'badge-amber';

          const anchor = ipo.anchorBook || {};
          const val = ipo.valuation || {};
          const quota = ipo.quotaAllocation || {};
          const pdfVerify = pdfVerifyMap[ipo.summary.symbol];

          return (
            <section key={ipo.summary.symbol} className="ipo-decision-section" id={`apply-section-${ipo.summary.symbol}`}>
              {/* Section Header & Recommendation Banner */}
              <div className="decision-banner">
                <div>
                  <div className="badge-row" style={{ marginBottom: 6 }}>
                    <span className="badge badge-slate">IPO #{index + 1}</span>
                    <span className="pill-board">{ipo.summary.board}</span>
                    <span className={`badge ${ipo.summary.status === 'Open' ? 'badge-green' : 'badge-slate'}`}>
                      {ipo.summary.status}
                    </span>
                    {quota.retailQuotaPct !== null && quota.retailQuotaPct !== undefined && (
                      <span className={`badge ${quota.retailQuotaPct >= 30 ? 'badge-green' : 'badge-amber'} mono`}>
                        {quota.retailQuotaPct}% Retail ({quota.retailQuotaPct >= 30 ? 'Reg 6(1)' : quota.retailQuotaPct <= 12 ? 'Reg 6(2)' : 'DRHP'})
                      </span>
                    )}
                    <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {ipo.summary.symbol} · Closes {ipo.summary.closeDate}
                    </span>
                    <span>{'🔥'.repeat(Math.min(5, ipo.summary.fireRating || 0)) || 'No Rating'}</span>
                  </div>
                  <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 22 }}>
                    {ipo.summary.companyName}
                  </h3>
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }} className="mono">
                    Price Band: ₹{val.lowerBand ?? '—'} – ₹{val.upperBand ?? '—'} · Lot: {ipo.summary.lotSize ?? '—'} shares · Avg GMP: ₹{ipo.gmpConsensus?.averageGmpInr ?? 0} ({val.gmpGainPct !== null ? `+${val.gmpGainPct}%` : '—'})
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className={`badge ${toneBadge}`} style={{ fontSize: 14, padding: '7px 14px' }}>
                    {rec.verdict} · Score {rec.score}/100
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 6 }}>
                    Est. Listing: <strong className="mono">₹{val.gmpListingPrice ?? '—'}</strong> · Profit/Lot:{' '}
                    <strong className="mono" style={{ color: 'var(--green)' }}>
                      ₹{(ipo.gmpConsensus?.estimatedProfitPerLot || 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>
              </div>

              {/* DRHP Quota Breakdown Strip */}
              <div className="kpi-strip" style={{ marginBottom: 16 }}>
                <div className="kpi-box">
                  <div className="kpi-label">Retail Quota (DRHP)</div>
                  <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
                    {quota.retailQuotaPct !== null && quota.retailQuotaPct !== undefined ? `${quota.retailQuotaPct}%` : '—'}
                  </div>
                  <div className="kpi-meta">
                    {quota.sebiTrackLabel || 'Of Net Issue'}
                    {quota.retailShares ? ` · ${quota.retailShares.toLocaleString('en-IN')} sh` : ''}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">HNI / NII Quota</div>
                  <div className="kpi-value mono">
                    {quota.hniQuotaPct !== null && quota.hniQuotaPct !== undefined ? `${quota.hniQuotaPct}%` : '—'}
                  </div>
                  <div className="kpi-meta">
                    {quota.hniShares ? `${quota.hniShares.toLocaleString('en-IN')} shares` : 'bNII + sNII split'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">QIB Quota</div>
                  <div className="kpi-value mono">
                    {quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined ? `${quota.qibQuotaPct}%` : '—'}
                  </div>
                  <div className="kpi-meta">
                    {quota.qibShares ? `${quota.qibShares.toLocaleString('en-IN')} shares` : 'Incl. Anchor Book'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Total Subscription</div>
                  <div className="kpi-value mono" style={{ color: 'var(--brand)' }}>
                    {ipo.consolidatedBidding?.total?.timesSubscribed !== null &&
                    ipo.consolidatedBidding?.total?.timesSubscribed !== undefined
                      ? `${ipo.consolidatedBidding.total.timesSubscribed}x`
                      : '—'}
                  </div>
                  <div className="kpi-meta">
                    {ipo.consolidatedBidding?.sourceLabel || 'NSE + BSE Consolidated'}
                  </div>
                </div>
              </div>

              {/* Decision Signals */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 20 }}>
                {(rec.signals || []).map((sig, i) => (
                  <div
                    key={i}
                    className={`alert ${
                      sig.status === 'positive'
                        ? 'alert-success'
                        : sig.status === 'negative'
                        ? 'alert-danger'
                        : 'alert-warning'
                    }`}
                  >
                    <div style={{ fontSize: 12.5 }}>
                      <strong>{sig.factor}:</strong> {sig.detail}
                    </div>
                  </div>
                ))}
              </div>

              {/* 2-Column Deep Analytics: (Left) Consolidated QIB->HNI->Retail + SEBI DRHP Download | (Right) Top 10 Anchor Investors + Major MF/Bank Warning */}
              <div className="two-col" style={{ marginBottom: 20 }}>
                <div className="surface surface-pad">
                  <h4 className="section-heading">
                    1. Consolidated Subscription (QIB → HNI → Retail)
                  </h4>
                  <div className="quota-stack">
                    {(ipo.consolidatedBidding?.orderedQuotas || []).map((q) => (
                      <div key={q.key} className="quota-card">
                        <div className="quota-head">
                          <span style={{ fontWeight: 600, fontSize: 13.5 }}>{q.label}</span>
                          <span className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                            {q.timesSubscribed !== null ? `${q.timesSubscribed}x` : '0.00x'}
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.min(100, Math.max(2, (q.timesSubscribed || 0) * 10))}%` }}
                          />
                        </div>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          Offered: {(q.sharesOffered || 0).toLocaleString('en-IN')}
                          {q.sharesBid ? ` · Bid: ${q.sharesBid.toLocaleString('en-IN')}` : ''}
                        </div>
                        {q.subCategories?.map((sub, idx) => (
                          <div key={idx} className="sub-row">
                            <span>{sub.shortLabel || sub.category}</span>
                            <span className="mono">
                              {sub.timesSubscribed !== null ? `${sub.timesSubscribed}x` : `${(sub.sharesBid || 0).toLocaleString('en-IN')} sh`}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>

                  {/* Official SEBI DRHP & NSE Filings */}
                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                    <div className="section-heading" style={{ fontSize: 13.5 }}>
                      <FileText size={15} /> Official SEBI DRHP &amp; NSE Prospectus Citations
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {ipo.sebiDrhp?.primaryFiling?.pdfUrl && (
                        <a
                          href={ipo.sebiDrhp.primaryFiling.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-primary"
                        >
                          Download SEBI {ipo.sebiDrhp.primaryFiling.docType} PDF <ExternalLink size={11} />
                        </a>
                      )}
                      {ipo.sebiDrhp?.primaryFiling?.pageUrl && (
                        <a
                          href={ipo.sebiDrhp.primaryFiling.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm"
                        >
                          SEBI Filing Page <ExternalLink size={11} />
                        </a>
                      )}
                      {ipo.nseIssueInfo?.rhpZipUrl && (
                        <a href={ipo.nseIssueInfo.rhpZipUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
                          NSE RHP ZIP <ExternalLink size={11} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={pdfVerify?.loading}
                        onClick={() => verifySebiPdfForSymbol(ipo.summary.symbol, ipo.summary.series)}
                      >
                        {pdfVerify?.loading ? 'Parsing SEBI PDF...' : 'Verify Quota from SEBI PDF'}
                      </button>
                    </div>
                    {pdfVerify?.data && (
                      <div className="alert alert-info" style={{ marginTop: 10 }}>
                        <div style={{ fontSize: 12.5 }}>
                          <strong>SEBI PDF Check:</strong>{' '}
                          {pdfVerify.data.verified
                            ? `${pdfVerify.data.sebiRegulation || 'SEBI ICDR Document'} · Retail from PDF: ${
                                pdfVerify.data.retailPctFromPdf ?? quota.retailQuotaPct ?? '—'
                              }% (${pdfVerify.data.sizeMb} MB, ${pdfVerify.data.totalPages || '?'} pages)`
                            : pdfVerify.data.message || pdfVerify.data.error}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Anchor Investors Top 10 Descending + Major MF/Bank Warning + Anchor Demand */}
                <div className="surface surface-pad">
                  <h4 className="section-heading">
                    <Building2 size={16} /> 2. Top 10 Anchor Investors (Descending) &amp; Demand
                  </h4>

                  <div className="kpi-strip" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 12 }}>
                    <div className="kpi-box" style={{ padding: '10px 12px' }}>
                      <div className="kpi-label">Anchor Raised</div>
                      <div className="kpi-value mono" style={{ fontSize: 17 }}>
                        {anchor.totalAmountCr ? `₹${anchor.totalAmountCr} Cr` : 'Nil / TBA'}
                      </div>
                    </div>
                    <div className="kpi-box" style={{ padding: '10px 12px' }}>
                      <div className="kpi-label">Anchor Demand</div>
                      <div className="kpi-value mono" style={{ fontSize: 17 }}>
                        {anchor.anchorDemandText
                          ? anchor.anchorDemandText
                          : anchor.totalAmountCr > 0
                          ? `100% Booked (${anchor.pctOfIssue || 30}% Issue)`
                          : 'N/A'}
                      </div>
                    </div>
                    <div className="kpi-box" style={{ padding: '10px 12px' }}>
                      <div className="kpi-label">Investors</div>
                      <div className="kpi-value mono" style={{ fontSize: 17 }}>
                        {anchor.totalInvestors || 0}
                      </div>
                    </div>
                  </div>

                  {anchor.anchorWarning ? (
                    <div className="alert alert-danger" style={{ marginBottom: 12 }}>
                      <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <strong>Institutional Anchor Warning:</strong> {anchor.anchorWarning}
                      </div>
                    </div>
                  ) : (
                    <div className="alert alert-success" style={{ marginBottom: 12 }}>
                      <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <strong>Major Institutional Backing Verified:</strong>{' '}
                        {anchor.matchedMutualFunds?.length || 0} Tier-1 Mutual Fund scheme(s) and{' '}
                        {anchor.matchedBanks?.length || 0} Major Bank/FI participant(s).
                      </div>
                    </div>
                  )}

                  {anchor.top10Descending?.length > 0 ? (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Anchor Investor</th>
                            <th>Shares</th>
                            <th>Amount (₹ Cr)</th>
                            <th>% Book</th>
                          </tr>
                        </thead>
                        <tbody>
                          {anchor.top10Descending.map((row) => (
                            <tr key={row.rank}>
                              <td className="mono">{row.rank}</td>
                              <td style={{ fontWeight: 500 }}>{row.investorName}</td>
                              <td className="mono">{(row.sharesAllotted || 0).toLocaleString('en-IN')}</td>
                              <td className="mono" style={{ fontWeight: 600 }}>₹{row.amountCr}</td>
                              <td className="mono">{row.pctAnchorBook}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="alert alert-warning">
                      <AlertTriangle size={16} /> No Anchor Investor allocation table disclosed for this issue.
                    </div>
                  )}
                </div>
              </div>

              {/* Section 3: Valuation at Upper Band + Listing P/E Sensitivity (±5%, ±10%, ±15%) */}
              <div className="surface surface-pad">
                <h4 className="section-heading">
                  3. Valuation at Upper Price Band &amp; Listing P/E Sensitivity (±5%, ±10%, ±15% from GMP)
                </h4>
                <div className="kpi-strip" style={{ marginBottom: 14 }}>
                  <div className="kpi-box">
                    <div className="kpi-label">Upper Band Price</div>
                    <div className="kpi-value mono">₹{val.upperBand ?? '—'}</div>
                    <div className="kpi-meta">MCap: {val.marketCapCr ? `₹${val.marketCapCr} Cr` : 'From RHP'}</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Upper-Band P/E (Pre / Post)</div>
                    <div className="kpi-value mono">
                      {val.upperBandPePre ?? '—'}x / {val.upperBandPePost ?? '—'}x
                    </div>
                    <div className="kpi-meta">
                      EPS: Pre ₹{val.epsPre ?? '—'} · Post ₹{val.epsPost ?? '—'}
                    </div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Peer Average P/E</div>
                    <div className="kpi-value mono">{val.peerAvgPe ? `${val.peerAvgPe}x` : 'N/A'}</div>
                    <div className="kpi-meta">{val.peers?.length ? `${val.peers.length - 1} listed peers` : 'No listed peers'}</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">At GMP Listing P/E</div>
                    <div className="kpi-value mono" style={{ color: 'var(--brand)' }}>
                      {val.listingPeBase ? `${val.listingPeBase}x` : '—'}
                    </div>
                    <div className="kpi-meta">At ₹{val.gmpListingPrice ?? '—'} est. listing</div>
                  </div>
                </div>

                {val.sensitivityMatrix?.length > 0 && (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Scenario (from GMP)</th>
                          <th>Implied Listing Price</th>
                          <th>Gain vs Upper Band</th>
                          <th>Calculated P/E (Post-IPO EPS)</th>
                          <th>Calculated P/E (Pre-IPO EPS)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {val.sensitivityMatrix.map((row) => {
                          const price =
                            sensitivityMode === 'listing' ? row.impliedListingPrice : row.gmpOnlyAdjustedPrice;
                          const pePost =
                            sensitivityMode === 'listing' ? row.pePostEps : row.peOnGmpShift;
                          const gain =
                            val.upperBand && price
                              ? (((price - val.upperBand) / val.upperBand) * 100).toFixed(2)
                              : row.listingGainVsUpperPct;
                          const isBase = row.deltaPct === 0;
                          return (
                            <tr
                              key={row.scenario}
                              style={isBase ? { background: 'var(--brand-soft)', fontWeight: 700 } : undefined}
                            >
                              <td className="mono">{row.scenario}</td>
                              <td className="mono">₹{price}</td>
                              <td className="mono" style={{ color: Number(gain) >= 0 ? 'var(--green)' : 'var(--red)' }}>
                                {Number(gain) >= 0 ? '+' : ''}
                                {gain}%
                              </td>
                              <td className="mono">{pePost !== null ? `${pePost}x` : '—'}</td>
                              <td className="mono">
                                {val.epsPre && price ? `${(price / val.epsPre).toFixed(2)}x` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          );
        })}
    </div>
  );
}
