import React, { useEffect, useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, ExternalLink, FileText, ShieldAlert, TrendingUp } from 'lucide-react';

export default function ApplyOrNotSection() {
  const [guide, setGuide] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sensitivityMode, setSensitivityMode] = useState('listing'); // 'listing' vs 'gmp'

  const loadGuide = async (closeDate = '') => {
    setLoading(true);
    setError(null);
    try {
      const q = closeDate ? `?closeDate=${encodeURIComponent(closeDate)}` : '';
      const res = await fetch(`/api/v1/apply-guide${q}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Failed to load Apply or Not guide');
      setGuide(json.data);
      setSelectedDate(json.data.selectedClosingDate || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGuide();
  }, []);

  const handleDateChange = (d) => {
    setSelectedDate(d);
    loadGuide(d);
  };

  return (
    <div>
      <div className="surface surface-pad" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 19 }}>
              Apply or Not — Closing-Date Decision Center
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: '#475569' }}>
              Separate full analysis sections for every IPO closing on the selected date: Consolidated NSE Bids (QIB → HNI → Retail), Top-10 Anchor Investors, Major MF/Bank alerts, SEBI DRHP Valuation &amp; ±5%/±10%/±15% P/E sensitivity.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Closing Date:</label>
            <select
              className="select mono"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
            >
              {(guide?.availableClosingDates || []).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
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

        {guide?.multipleClosingSameDate && (
          <div className="alert alert-info" style={{ marginTop: 14 }}>
            <TrendingUp size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>{guide.ipoCountOnDate} IPOs close on {guide.selectedClosingDate}</strong> — rendered in separate dedicated analysis sections below so you can compare Institutional Anchor quality, QIB demand, and post-listing P/E side by side.
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="surface surface-pad" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="spinner" /> Computing NSE consolidated bids, Anchor Top-10 tables, SEBI DRHP ratios &amp; GMP sensitivity across all IPOs closing on {selectedDate || 'selected date'}...
        </div>
      )}

      {error && <div className="alert alert-danger">{error}</div>}

      {!loading &&
        (guide?.sections || []).map((ipo, index) => {
          const rec = ipo.valuation?.recommendation || {};
          const toneBadge =
            rec.verdictTone === 'apply'
              ? 'badge-green'
              : rec.verdictTone === 'avoid'
              ? 'badge-red'
              : 'badge-amber';

          const anchor = ipo.anchorBook || {};
          const val = ipo.valuation || {};

          return (
            <section key={ipo.summary.symbol} className="ipo-decision-section" id={`apply-section-${ipo.summary.symbol}`}>
              {/* Section Header & Recommendation Banner */}
              <div className="decision-banner">
                <div>
                  <div className="badge-row" style={{ marginBottom: 6 }}>
                    <span className="badge badge-slate">IPO #{index + 1}</span>
                    <span className="pill-board">{ipo.summary.board}</span>
                    <span className="mono" style={{ fontSize: 12, color: '#64748b' }}>
                      {ipo.summary.symbol} · Closes {ipo.summary.closeDate}
                    </span>
                    <span>{'🔥'.repeat(Math.min(5, ipo.summary.fireRating || 0)) || 'No Rating'}</span>
                  </div>
                  <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 22 }}>
                    {ipo.summary.companyName}
                  </h3>
                  <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }} className="mono">
                    Price Band: ₹{val.lowerBand ?? '—'} – ₹{val.upperBand ?? '—'} · Lot: {ipo.summary.lotSize ?? '—'} shares · Avg GMP: ₹{ipo.gmpConsensus?.averageGmpInr ?? 0} ({val.gmpGainPct !== null ? `+${val.gmpGainPct}%` : '—'})
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className={`badge ${toneBadge}`} style={{ fontSize: 14, padding: '7px 14px' }}>
                    {rec.verdict} · Score {rec.score}/100
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>
                    Est. Listing: <strong className="mono">₹{val.gmpListingPrice ?? '—'}</strong> · Profit/Lot:{' '}
                    <strong className="mono" style={{ color: '#15803d' }}>
                      ₹{(ipo.gmpConsensus?.estimatedProfitPerLot || 0).toLocaleString('en-IN')}
                    </strong>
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

              {/* 2-Column Deep Analytics: (Left) NSE QIB->HNI->Retail + SEBI DRHP Links | (Right) Top 10 Anchor Investors + Major MF/Bank Warning */}
              <div className="two-col" style={{ marginBottom: 20 }}>
                {/* Consolidated Bidding (Strictly QIB -> HNI -> Retail) */}
                <div className="surface surface-pad">
                  <h4 className="section-heading">
                    1. NSE Consolidated Subscription (QIB → HNI → Retail)
                  </h4>
                  <div className="quota-stack">
                    {(ipo.consolidatedBidding?.orderedQuotas || []).map((q) => (
                      <div key={q.key} className="quota-card">
                        <div className="quota-head">
                          <span style={{ fontWeight: 600, fontSize: 13.5 }}>{q.label}</span>
                          <span className="mono" style={{ fontWeight: 700, color: '#1d4ed8' }}>
                            {q.timesSubscribed !== null ? `${q.timesSubscribed}x` : '0.00x'}
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.min(100, Math.max(2, (q.timesSubscribed || 0) * 10))}%` }}
                          />
                        </div>
                        <div className="mono" style={{ fontSize: 12, color: '#475569' }}>
                          Offered: {(q.sharesOffered || 0).toLocaleString('en-IN')} · Bid:{' '}
                          {(q.sharesBid || 0).toLocaleString('en-IN')}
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
                          className="btn btn-sm"
                        >
                          SEBI {ipo.sebiDrhp.primaryFiling.docType} PDF <ExternalLink size={11} />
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
                      {ipo.nseIssueInfo?.anchorZipUrl && (
                        <a href={ipo.nseIssueInfo.anchorZipUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
                          NSE Anchor Intimation ZIP <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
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
                        {anchor.matchedMutualFunds?.length || 0} Mutual Fund scheme(s) and{' '}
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
                    <div className="kpi-value mono" style={{ color: '#1d4ed8' }}>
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
                              style={isBase ? { background: '#eff6ff', fontWeight: 700 } : undefined}
                            >
                              <td className="mono">{row.scenario}</td>
                              <td className="mono">₹{price}</td>
                              <td className="mono" style={{ color: Number(gain) >= 0 ? '#15803d' : '#b91c1c' }}>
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
