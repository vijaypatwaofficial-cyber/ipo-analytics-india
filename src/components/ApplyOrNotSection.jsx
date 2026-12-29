import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Layers,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

function Range52Bar({ low52, high52, cmp }) {
  if (low52 === null || low52 === undefined || high52 === null || high52 === undefined || high52 <= low52) {
    return <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>52W range N/A</span>;
  }
  const hasCmp = cmp !== null && cmp !== undefined && Number.isFinite(Number(cmp));
  const rawPct = hasCmp ? ((Number(cmp) - Number(low52)) / (Number(high52) - Number(low52))) * 100 : 50;
  const clampedPct = Math.max(2, Math.min(98, Number(rawPct.toFixed(1))));

  return (
    <div
      className="range52-wrap"
      title={hasCmp ? `CMP ₹${cmp.toLocaleString('en-IN')} (${Math.round(rawPct)}% of 52W range)` : ''}
    >
      <div className="range52-labels">
        <div>
          <div className="range52-caption">52 week low</div>
          <div className="range52-num">{Number(low52).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="range52-caption">52 week high</div>
          <div className="range52-num">{Number(high52).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
      </div>
      <div className="range52-track-wrap">
        <div className="range52-track" />
        {hasCmp && <div className="range52-pointer" style={{ left: `${clampedPct}%` }} />}
      </div>
    </div>
  );
}

export default function ApplyOrNotSection({ guide, selectedDate, loading, error, onSelectDate }) {
  const [sensitivityMode, setSensitivityMode] = useState('gmp');
  const [boardFilter, setBoardFilter] = useState('All');
  const [selectedSymbol, setSelectedSymbol] = useState('');
  const [compareAll, setCompareAll] = useState(false);
  const [pdfVerifyMap, setPdfVerifyMap] = useState({});
  const [expandedQuotas, setExpandedQuotas] = useState({});
  const [customExitPctMap, setCustomExitPctMap] = useState({});
  const [peerDataMap, setPeerDataMap] = useState({});

  const currentDate = selectedDate || guide?.selectedClosingDate || '';

  const handleDateChange = (d) => {
    setCompareAll(false);
    setSelectedSymbol('');
    onSelectDate(d);
  };

  const toggleQuotaDetails = (symbol, quotaKey) => {
    const id = `${symbol}:${quotaKey}`;
    setExpandedQuotas((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAllQuotaDetailsForIpo = (symbol, expand) => {
    setExpandedQuotas((prev) => ({
      ...prev,
      [`${symbol}:qib`]: expand,
      [`${symbol}:hni`]: expand,
      [`${symbol}:retail`]: expand,
    }));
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

  const effectiveSymbol = visibleSections.some((s) => s.summary?.symbol === selectedSymbol)
    ? selectedSymbol
    : visibleSections[0]?.summary?.symbol || '';

  const displayedSections = compareAll
    ? visibleSections
    : visibleSections.filter((s) => s.summary?.symbol === effectiveSymbol);

  // Lazy-fetch live Top 5 Peers + 6-Month Industry IPOs + 52W High/Low ONLY for rendered IPO(s)
  useEffect(() => {
    for (const sec of displayedSections) {
      const sym = sec?.summary?.symbol;
      const series = sec?.summary?.series || 'EQ';
      if (!sym || peerDataMap[sym]) continue;
      setPeerDataMap((prev) => ({ ...prev, [sym]: { loading: true, data: null, error: '' } }));
      fetch(`/api/v1/ipos/${encodeURIComponent(sym)}/peers?series=${encodeURIComponent(series)}`)
        .then((r) => r.json())
        .then((json) => {
          if (!json.ok) throw new Error(json.error || 'Failed to load peer quotes');
          setPeerDataMap((prev) => ({ ...prev, [sym]: { loading: false, data: json.data, error: '' } }));
        })
        .catch((err) => {
          setPeerDataMap((prev) => ({ ...prev, [sym]: { loading: false, data: null, error: err.message } }));
        });
    }
  }, [displayedSections.map((s) => s.summary?.symbol).join(',')]);

  return (
    <div>
      <div className="surface surface-pad" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 19 }}>
              Apply or Not — Closing-Date Decision Center
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              Choose a closing date and IPO to view QIB → HNI → Retail Consolidated &amp; Real Cut-Off subscriptions, Category % Red Flags, Top-10 Anchor Investors, GMP Scenario P/E vs Peers, and Top-5 Peers + 6-Month Industry IPO 52W High/Low tracking.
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
                className={`chip ${sensitivityMode === 'gmp' ? 'active' : ''}`}
                onClick={() => setSensitivityMode('gmp')}
              >
                GMP Shift ±5/10/15%
              </button>
              <button
                type="button"
                className={`chip ${sensitivityMode === 'listing' ? 'active' : ''}`}
                onClick={() => setSensitivityMode('listing')}
              >
                Listing Price ±5/10/15%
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

        {/* Choose Specific IPO Bar (replaces forced vertical stack, with optional Compare All toggle) */}
        {visibleSections.length > 0 && (
          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Layers size={15} /> Choose IPO ({visibleSections.length} closing {guide.selectedClosingDate}):
              </span>
              {visibleSections.map((sec) => {
                const sym = sec.summary.symbol;
                const isSelected = !compareAll && effectiveSymbol === sym;
                const qibPct = sec.quotaAllocation?.qibQuotaPct;
                const isRed = qibPct !== null && qibPct !== undefined && qibPct < 50;
                return (
                  <button
                    key={sym}
                    type="button"
                    className={`chip ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      setCompareAll(false);
                      setSelectedSymbol(sym);
                    }}
                  >
                    {sec.summary.companyName} ({sec.summary.board})
                    {isRed ? ` · 🚩 QIB ${qibPct}%` : ''}
                  </button>
                );
              })}
            </div>
            {visibleSections.length > 1 && (
              <button
                type="button"
                className={`btn btn-sm ${compareAll ? 'btn-primary' : ''}`}
                onClick={() => setCompareAll((c) => !c)}
              >
                {compareAll ? `Viewing All ${visibleSections.length}` : `Compare All (${visibleSections.length})`}
              </button>
            )}
          </div>
        )}
      </div>

      {loading && (
        <div className="surface surface-pad" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="spinner" /> Loading consolidated &amp; real subscriptions, DRHP quotas, Top-10 Anchors &amp; valuation for {currentDate || 'selected date'}...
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
        displayedSections.map((ipo, index) => {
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
          const peerState = peerDataMap[ipo.summary.symbol];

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
                    {quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && (
                      <span className={`badge ${quota.qibQuotaPct < 50 ? 'badge-red' : 'badge-slate'} mono`}>
                        {quota.qibQuotaPct < 50 ? `🚩 RED FLAG: ${quota.qibQuotaPct}% QIB (<50%)` : `${quota.qibQuotaPct}% QIB`}
                      </span>
                    )}
                    {quota.hniQuotaPct !== null && quota.hniQuotaPct !== undefined && (
                      <span className="badge badge-slate mono">{quota.hniQuotaPct}% HNI</span>
                    )}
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

              {/* DRHP Quota Breakdown Strip (% of Issue Size for All Categories + QIB <50% Red Flag) */}
              <div className="kpi-strip" style={{ marginBottom: 12 }}>
                <div
                  className="kpi-box"
                  style={
                    quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && quota.qibQuotaPct < 50
                      ? { background: 'var(--red-bg)', border: '1.5px solid var(--red)' }
                      : undefined
                  }
                >
                  <div
                    className="kpi-label"
                    style={
                      quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && quota.qibQuotaPct < 50
                        ? { color: 'var(--red)' }
                        : undefined
                    }
                  >
                    QIB Quota (% of Issue){' '}
                    {quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && quota.qibQuotaPct < 50 ? '· RED FLAG' : ''}
                  </div>
                  <div
                    className="kpi-value mono"
                    style={{
                      color:
                        quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && quota.qibQuotaPct < 50
                          ? 'var(--red)'
                          : 'var(--ink-primary)',
                    }}
                  >
                    {quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined ? `${quota.qibQuotaPct}%` : '—'}
                  </div>
                  <div
                    className="kpi-meta"
                    style={
                      quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && quota.qibQuotaPct < 50
                        ? { color: 'var(--red)', fontWeight: 600 }
                        : undefined
                    }
                  >
                    {quota.qibQuotaPct !== null && quota.qibQuotaPct !== undefined && quota.qibQuotaPct < 50
                      ? `🚩 <50% QIB Alert (${(quota.qibShares || 0).toLocaleString('en-IN')} sh)`
                      : quota.qibShares
                      ? `${quota.qibShares.toLocaleString('en-IN')} sh (Incl. Anchor)`
                      : 'Incl. Anchor Book'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">HNI / NII Quota (% of Issue)</div>
                  <div className="kpi-value mono">
                    {quota.hniQuotaPct !== null && quota.hniQuotaPct !== undefined ? `${quota.hniQuotaPct}%` : '—'}
                  </div>
                  <div className="kpi-meta">
                    {quota.hniShares ? `${quota.hniShares.toLocaleString('en-IN')} shares` : 'bNII + sNII split'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Retail Quota (% of Issue)</div>
                  <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
                    {quota.retailQuotaPct !== null && quota.retailQuotaPct !== undefined ? `${quota.retailQuotaPct}%` : '—'}
                  </div>
                  <div className="kpi-meta">
                    {quota.sebiTrackLabel || 'Of Net Issue'}
                    {quota.retailShares ? ` · ${quota.retailShares.toLocaleString('en-IN')} sh` : ''}
                  </div>
                </div>
                {(quota.employeeQuotaPct !== null && quota.employeeQuotaPct !== undefined) ||
                (quota.marketMakerQuotaPct !== null && quota.marketMakerQuotaPct !== undefined) ? (
                  <div className="kpi-box">
                    <div className="kpi-label">
                      {quota.marketMakerQuotaPct !== null && quota.marketMakerQuotaPct !== undefined
                        ? 'Market Maker (% Total)'
                        : 'Employee (% Total)'}
                    </div>
                    <div className="kpi-value mono">
                      {quota.marketMakerQuotaPct !== null && quota.marketMakerQuotaPct !== undefined
                        ? `${quota.marketMakerQuotaPct}%`
                        : `${quota.employeeQuotaPct}%`}
                    </div>
                    <div className="kpi-meta">
                      {(quota.marketMakerShares || quota.employeeShares || 0).toLocaleString('en-IN')} shares reserved
                    </div>
                  </div>
                ) : null}
                <div className="kpi-box">
                  <div className="kpi-label">Total Subscription (Cons. / Real)</div>
                  <div className="kpi-value mono" style={{ color: 'var(--brand)' }}>
                    {ipo.consolidatedBidding?.total?.timesSubscribed !== null &&
                    ipo.consolidatedBidding?.total?.timesSubscribed !== undefined
                      ? `${ipo.consolidatedBidding.total.timesSubscribed}x`
                      : '—'}
                    {ipo.consolidatedBidding?.realBiddingSummary?.available &&
                    ipo.consolidatedBidding?.realBiddingSummary?.totalRealTimes !== null
                      ? ` / ${ipo.consolidatedBidding.realBiddingSummary.totalRealTimes}x`
                      : ''}
                  </div>
                  <div className="kpi-meta">
                    {ipo.consolidatedBidding?.realBiddingSummary?.available
                      ? `Real at Cut-Off + Upper Band (${ipo.consolidatedBidding.realBiddingSummary.rejectedPctOfTotalBids}% below band excluded)`
                      : ipo.consolidatedBidding?.sourceLabel || 'NSE + BSE Consolidated'}
                  </div>
                </div>
              </div>

              {/* All Issue Categories Reservation Pill Strip */}
              {quota.categories?.length > 0 && (
                <div
                  style={{
                    marginBottom: 14,
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-muted)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <strong style={{ color: 'var(--ink-secondary)' }}>Issue Size Split (All Categories):</strong>
                  {quota.categories.map((cat, idx) => {
                    const isQibRow = /^QIB$/i.test(cat.category);
                    const pct = cat.netIssuePct ?? cat.totalIssuePct;
                    const isRedQib = isQibRow && pct !== null && pct < 50;
                    return (
                      <span
                        key={idx}
                        className={`badge ${isRedQib ? 'badge-red' : cat.isSubRow ? 'badge-slate' : 'badge-slate'} mono`}
                        style={cat.isSubRow ? { opacity: 0.85, fontSize: 11 } : { fontWeight: 700 }}
                      >
                        {cat.isSubRow ? `↳ ${cat.category}` : cat.category}:{' '}
                        {cat.netIssuePct !== null && cat.netIssuePct !== undefined
                          ? `${cat.netIssuePct}% Net`
                          : ''}
                        {cat.totalIssuePct !== null &&
                        cat.totalIssuePct !== undefined &&
                        cat.totalIssuePct !== cat.netIssuePct
                          ? `${cat.netIssuePct !== null ? ' / ' : ''}${cat.totalIssuePct}% Total`
                          : cat.netIssuePct === null && cat.totalIssuePct !== null
                          ? `${cat.totalIssuePct}%`
                          : ''}
                        {isRedQib ? ' 🚩' : ''}
                      </span>
                    );
                  })}
                </div>
              )}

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

              {/* 2-Column Deep Analytics: (Left) Consolidated & Real QIB->HNI->Retail + SEBI DRHP Download | (Right) Top 10 Anchor Investors + Major MF/Bank Warning */}
              <div className="two-col" style={{ marginBottom: 20 }}>
                <div className="surface surface-pad">
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <h4 className="section-heading" style={{ margin: 0 }}>
                      1. Consolidated &amp; Real Subscription (QIB → HNI → Retail)
                    </h4>
                    {(() => {
                      const sym = ipo.summary.symbol;
                      const anyExpanded = ['qib', 'hni', 'retail'].some((k) => expandedQuotas[`${sym}:${k}`]);
                      return (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => toggleAllQuotaDetailsForIpo(sym, !anyExpanded)}
                        >
                          {anyExpanded ? (
                            <>
                              <ChevronUp size={13} /> Minimize All Details
                            </>
                          ) : (
                            <>
                              <ChevronDown size={13} /> Show Sub-Details
                            </>
                          )}
                        </button>
                      );
                    })()}
                  </div>

                  <div className="quota-stack">
                    {(ipo.consolidatedBidding?.orderedQuotas || []).map((q) => {
                      const sym = ipo.summary.symbol;
                      const isExpanded = Boolean(expandedQuotas[`${sym}:${q.key}`]);
                      const hasDetails = (q.subCategories || []).length > 0;
                      const realDiff =
                        q.timesSubscribed !== null && q.realTimesSubscribed !== null
                          ? Number((q.timesSubscribed - q.realTimesSubscribed).toFixed(2))
                          : 0;
                      const quotaPctBadge =
                        q.key === 'qib'
                          ? quota.qibQuotaPct
                          : q.key === 'hni'
                          ? quota.hniQuotaPct
                          : quota.retailQuotaPct;
                      const isRedQibCard =
                        q.key === 'qib' && quotaPctBadge !== null && quotaPctBadge !== undefined && quotaPctBadge < 50;
                      return (
                        <div
                          key={q.key}
                          className="quota-card"
                          style={isRedQibCard ? { borderColor: 'var(--red)', background: 'var(--red-bg)' } : undefined}
                        >
                          <div className="quota-head">
                            <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                              {q.label}
                              {quotaPctBadge !== null && quotaPctBadge !== undefined && (
                                <span
                                  className={`badge ${isRedQibCard ? 'badge-red' : 'badge-slate'} mono`}
                                  style={{ marginLeft: 8, fontSize: 11, padding: '2px 7px' }}
                                >
                                  {quotaPctBadge}% of issue{isRedQibCard ? ' 🚩 RED FLAG' : ''}
                                </span>
                              )}
                            </span>
                            <span className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                              {q.timesSubscribed !== null ? `${q.timesSubscribed}x` : '0.00x'}
                              <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-muted)', marginLeft: 5 }}>
                                Cons.
                              </span>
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
                            {q.sharesBid ? ` · Total Bid: ${q.sharesBid.toLocaleString('en-IN')}` : ''}
                          </div>

                          {/* Dedicated Real Subscription Rate Row (Cut-Off + Upper Band valid bids) */}
                          {q.realTimesSubscribed !== null && q.realTimesSubscribed !== undefined && (
                            <div className="real-sub-row">
                              <div>
                                <strong style={{ color: 'var(--brand)' }}>
                                  Real Subscription ({q.key === 'retail' ? 'Cut-Off + Upper Band' : 'Ex-Below-Cutoff Est.'})
                                </strong>
                                {q.key === 'retail' && q.exactCutOffTimes !== null && (
                                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                                    Exact Retail Cut-Off Only (3a): <strong>{q.exactCutOffTimes}x</strong> ({(q.exactCutOffSharesBid || 0).toLocaleString('en-IN')} sh)
                                  </div>
                                )}
                                {q.realSharesBid !== null && (
                                  <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 1 }}>
                                    Valid Bid: {q.realSharesBid.toLocaleString('en-IN')} sh
                                    {realDiff > 0 ? ` (-${realDiff}x below upper band)` : ''}
                                  </div>
                                )}
                              </div>
                              <span className="mono" style={{ fontWeight: 800, fontSize: 14, color: 'var(--green)' }}>
                                {q.realTimesSubscribed}x
                              </span>
                            </div>
                          )}

                          {hasDetails && (
                            <div>
                              <button
                                type="button"
                                className="collapse-toggle"
                                onClick={() => toggleQuotaDetails(sym, q.key)}
                              >
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                {isExpanded
                                  ? `Minimize ${q.key.toUpperCase()} breakdown`
                                  : `Show ${q.key.toUpperCase()} details (${q.subCategories.length}: ${
                                      q.key === 'qib'
                                        ? 'FIIs, DFIs, MFs, Others'
                                        : q.key === 'hni'
                                        ? 'bNII >10L, sNII 2L–10L'
                                        : 'Cut-Off vs Price Bids'
                                    })`}
                              </button>
                              {isExpanded && (
                                <div style={{ marginTop: 8 }}>
                                  {q.subCategories.map((sub, idx) => (
                                    <div key={idx} className="sub-row">
                                      <span>{sub.shortLabel || sub.category}</span>
                                      <span className="mono" style={{ textAlign: 'right' }}>
                                        {sub.sharesBid ? `${sub.sharesBid.toLocaleString('en-IN')} sh` : ''}
                                        {sub.timesSubscribed !== null ? ` · ${sub.timesSubscribed}x Cons.` : ''}
                                        {sub.realTimesSubscribed !== null && sub.realTimesSubscribed !== undefined
                                          ? ` (${sub.realTimesSubscribed}x Real)`
                                          : ''}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Total Exact NSE Real Subscription Summary Box */}
                    {ipo.consolidatedBidding?.realBiddingSummary && (
                      <div
                        className={`alert ${
                          ipo.consolidatedBidding.realBiddingSummary.available ? 'alert-info' : 'alert-warning'
                        }`}
                        style={{ justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        {ipo.consolidatedBidding.realBiddingSummary.available ? (
                          <>
                            <div>
                              <strong>Total Real Subscription (Exact NSE Cut-Off + Upper Band)</strong>
                              <div className="mono" style={{ fontSize: 11.5, marginTop: 2 }}>
                                Valid Bids: {(ipo.consolidatedBidding.realBiddingSummary.exactTotalValidBids || 0).toLocaleString('en-IN')} sh
                                {' · '}Subtracted Below Upper Band:{' '}
                                {(ipo.consolidatedBidding.realBiddingSummary.rejectedBelowCutoffBids || 0).toLocaleString('en-IN')} sh (
                                {ipo.consolidatedBidding.realBiddingSummary.rejectedPctOfTotalBids}%)
                              </div>
                            </div>
                            <div className="mono" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ fontWeight: 800, fontSize: 16 }}>
                                {ipo.consolidatedBidding.realBiddingSummary.totalRealTimes}x Real
                              </div>
                              <div style={{ fontSize: 11.5, opacity: 0.85 }}>
                                vs {ipo.consolidatedBidding.realBiddingSummary.totalConsolidatedTimes ?? ipo.consolidatedBidding.total?.timesSubscribed}x Cons.
                              </div>
                            </div>
                          </>
                        ) : (
                          <div style={{ fontSize: 12.5 }}>
                            <strong>Real Subscription (Cut-Off Breakdown):</strong>{' '}
                            {ipo.consolidatedBidding.realBiddingSummary.reason}
                          </div>
                        )}
                      </div>
                    )}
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

              {/* Section 3: Valuation at Upper Band + GMP Scenario P/E Sensitivity (±5%, ±10%, ±15% of GMP) */}
              <div className="surface surface-pad">
                <h4 className="section-heading">
                  3. Valuation at Upper Price Band &amp; GMP Scenario P/E Sensitivity (±5%, ±10%, ±15%)
                </h4>
                <div className="kpi-strip" style={{ marginBottom: 12 }}>
                  <div className="kpi-box">
                    <div className="kpi-label">Upper Band Price</div>
                    <div className="kpi-value mono">₹{val.upperBand ?? '—'}</div>
                    <div className="kpi-meta">MCap: {val.marketCapCr ? `₹${val.marketCapCr} Cr` : 'From RHP'}</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Upper-Band P/E Ratio</div>
                    <div className="kpi-value mono">
                      {val.upperBandPe ?? val.upperBandPePost ?? '—'}x
                    </div>
                    <div className="kpi-meta">
                      {val.upperBandPeBasis || 'Post-Issue P/E'} at ₹{val.upperBand ?? '—'} cap
                    </div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">Peer Average P/E</div>
                    <div className="kpi-value mono">{val.peerAvgPe ? `${val.peerAvgPe}x` : 'N/A'}</div>
                    <div className="kpi-meta">
                      {val.fairExitPriceAtPeerPe !== null
                        ? `Peer Parity: ₹${val.fairExitPriceAtPeerPe} (${val.fairExitGainPct >= 0 ? '+' : ''}${val.fairExitGainPct}%)`
                        : val.peers?.length
                        ? `${Math.max(0, val.peers.length - 1)} listed peers`
                        : 'No listed peers'}
                    </div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-label">At GMP Listing P/E</div>
                    <div className="kpi-value mono" style={{ color: 'var(--brand)' }}>
                      {val.listingPeBase ? `${val.listingPeBase}x` : '—'}
                    </div>
                    <div className="kpi-meta">
                      At ₹{val.gmpListingPrice ?? '—'}
                      {val.listingPeVsPeersPct !== null ? ` · ${val.listingPeVsPeersLabel}` : ''}
                    </div>
                  </div>
                </div>

                <div
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    color: 'var(--ink-secondary)',
                    marginBottom: 10,
                    padding: '6px 10px',
                    background: 'var(--bg-muted)',
                    borderRadius: 6,
                  }}
                >
                  Standard P/E Formula: Scenario Listing P/E = Upper-Band P/E × (Scenario Price ÷ Upper Band Price) — keeps company earnings constant and checks valuation directly against Peer Avg P/E.
                </div>

                {val.sensitivityMatrix?.length > 0 && (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{sensitivityMode === 'gmp' ? 'GMP Scenario' : 'Listing Price Scenario'}</th>
                          <th>{sensitivityMode === 'gmp' ? 'Adjusted GMP' : 'Implied GMP'}</th>
                          <th>Implied Listing Price</th>
                          <th>Gain vs Upper Band</th>
                          <th>Calculated Listing P/E</th>
                          <th>vs Peer Avg P/E ({val.peerAvgPe ? `${val.peerAvgPe}x` : 'N/A'})</th>
                        </tr>
                      </thead>
                      <tbody>
                        {val.sensitivityMatrix.map((row) => {
                          const isGmpMode = sensitivityMode === 'gmp';
                          const price = isGmpMode ? row.gmpOnlyAdjustedPrice : row.impliedListingPrice;
                          const impliedGmp =
                            isGmpMode
                              ? row.adjustedGmpInr
                              : val.upperBand !== null && price !== null
                              ? Number((price - val.upperBand).toFixed(2))
                              : null;
                          const peVal = isGmpMode
                            ? row.peOnGmpShift ?? row.pePostEps
                            : row.peOnListingVariance ?? row.pePostEps;
                          const gain = isGmpMode
                            ? row.gmpGainVsUpperPct
                            : val.upperBand && price
                            ? Number((((price - val.upperBand) / val.upperBand) * 100).toFixed(2))
                            : row.listingGainVsUpperPct;
                          const peerLabel = isGmpMode ? row.vsPeersLabelOnGmp : row.vsPeersLabelOnListing;
                          const peerTone = isGmpMode ? row.vsPeersToneOnGmp : row.vsPeersToneOnListing;
                          const peerBadgeClass =
                            peerTone === 'discount'
                              ? 'badge-green'
                              : peerTone === 'expensive'
                              ? 'badge-red'
                              : 'badge-amber';
                          const isBase = row.deltaPct === 0;
                          const scenarioLabel = isGmpMode
                            ? row.scenario
                            : row.deltaPct === 0
                            ? 'Base (Est. Listing)'
                            : `${row.deltaPct > 0 ? '+' : ''}${row.deltaPct}% Listing`;

                          return (
                            <tr
                              key={row.scenario}
                              style={isBase ? { background: 'var(--brand-soft)', fontWeight: 700 } : undefined}
                            >
                              <td className="mono">{scenarioLabel}</td>
                              <td className="mono">{impliedGmp !== null ? `₹${impliedGmp}` : '—'}</td>
                              <td className="mono">₹{price ?? '—'}</td>
                              <td className="mono" style={{ color: Number(gain) >= 0 ? 'var(--green)' : 'var(--red)' }}>
                                {gain !== null && gain !== undefined ? `${Number(gain) >= 0 ? '+' : ''}${gain}%` : '—'}
                              </td>
                              <td className="mono" style={{ fontWeight: 700 }}>
                                {peVal !== null && peVal !== undefined ? `${peVal}x` : '—'}
                              </td>
                              <td>
                                {peerLabel ? <span className={`badge ${peerBadgeClass} mono`}>{peerLabel}</span> : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Quick Exit Target Premium -> P/E vs Peers Check (e.g. +20% listing) */}
                {val.upperBand > 0 && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-muted)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    {(() => {
                      const sym = ipo.summary.symbol;
                      const exitPct = customExitPctMap[sym] ?? 20;
                      const numericExitPct = Number.isFinite(Number(exitPct)) ? Number(exitPct) : 20;
                      const exitPrice = Number((val.upperBand * (1 + numericExitPct / 100)).toFixed(2));
                      const upperPe = val.upperBandPe ?? val.upperBandPePost ?? null;
                      const exitPe = upperPe ? Number(((upperPe * exitPrice) / val.upperBand).toFixed(2)) : null;
                      const diffVsPeers =
                        exitPe !== null && val.peerAvgPe
                          ? Number((((exitPe - val.peerAvgPe) / val.peerAvgPe) * 100).toFixed(2))
                          : null;
                      const isExpensive = diffVsPeers !== null && diffVsPeers > 5;
                      const isDiscount = diffVsPeers !== null && diffVsPeers < -5;

                      return (
                        <>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 13 }}>Exit Target P/E Check:</strong>
                            {[10, 20, 35, 50].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                className={`chip mono ${numericExitPct === preset ? 'active' : ''}`}
                                style={{ padding: '4px 10px', fontSize: 12 }}
                                onClick={() => setCustomExitPctMap((p) => ({ ...p, [sym]: preset }))}
                              >
                                +{preset}%
                              </button>
                            ))}
                            <label className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                              Custom %:
                            </label>
                            <input
                              type="number"
                              className="input mono"
                              style={{ width: 76, padding: '4px 8px', fontSize: 12.5 }}
                              value={exitPct}
                              onChange={(e) => setCustomExitPctMap((p) => ({ ...p, [sym]: e.target.value }))}
                            />
                          </div>
                          <div className="mono" style={{ fontSize: 13 }}>
                            At <strong>{numericExitPct >= 0 ? `+${numericExitPct}%` : `${numericExitPct}%`}</strong> (
                            <strong>₹{exitPrice}</strong>):{' '}
                            <strong style={{ color: 'var(--brand)' }}>
                              P/E {exitPe !== null ? `${exitPe}x` : '—'}
                            </strong>
                            {diffVsPeers !== null && (
                              <span
                                className={`badge ${isExpensive ? 'badge-red' : isDiscount ? 'badge-green' : 'badge-amber'}`}
                                style={{ marginLeft: 8 }}
                              >
                                {diffVsPeers >= 0 ? `+${diffVsPeers}%` : `${diffVsPeers}%`} vs Peers (
                                {isExpensive ? 'Expensive — consider exit' : isDiscount ? 'Still at discount' : 'Fair vs peers'})
                              </span>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Section 4: Top 5 Peers (P/E, CMP & 52W High/Low) + Prior 6-Month Listed Same-Industry IPOs */}
              <div className="surface surface-pad" style={{ marginTop: 18 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <h4 className="section-heading" style={{ margin: 0 }}>
                    4. Top 5 Industry Peers &amp; Recent 6-Month Same-Industry IPOs
                  </h4>
                  {peerState?.data?.industryName && (
                    <span className="badge badge-slate mono">
                      Industry: {peerState.data.industryName}
                      {peerState.data.sectorName && peerState.data.sectorName !== peerState.data.industryName
                        ? ` (${peerState.data.sectorName})`
                        : ''}
                    </span>
                  )}
                </div>

                {peerState?.loading && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', fontSize: 13 }}>
                    <div className="spinner" /> Fetching live CMP, Market P/E, 52-Week High/Low &amp; 6-month industry IPO history...
                  </div>
                )}

                {peerState?.error && (
                  <div className="alert alert-warning" style={{ marginBottom: 10 }}>
                    Could not fetch live peer market quotes: {peerState.error}
                  </div>
                )}

                {!peerState?.loading && peerState?.data && (
                  <div style={{ display: 'grid', gap: 18 }}>
                    {/* Sub-section 4A: Top 5 Peers */}
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: 'var(--ink-secondary)' }}>
                        Top {peerState.data.top5Peers?.length || 0} Listed Peers (P/E · Live CMP · 52-Week Low / High Position)
                      </div>
                      {peerState.data.top5Peers?.length > 0 ? (
                        <div className="table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Peer Company Name</th>
                                <th>P/E Valuation</th>
                                <th>Current Market Price (CMP)</th>
                                <th>52-Week High / Low Position</th>
                              </tr>
                            </thead>
                            <tbody>
                              {peerState.data.top5Peers.map((peer, pidx) => (
                                <tr key={pidx}>
                                  <td>
                                    <div style={{ fontWeight: 600 }}>{peer.companyName}</div>
                                    <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                                      {peer.symbol ? `${peer.symbol} · ` : ''}
                                      {peer.sourceTag}
                                    </div>
                                  </td>
                                  <td className="mono" style={{ fontWeight: 700 }}>
                                    {peer.pe !== null && peer.pe !== undefined ? `${peer.pe}x` : '—'}
                                    {peer.drhpPe && peer.drhpPe !== peer.pe && (
                                      <div style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--ink-muted)' }}>
                                        DRHP P/E: {peer.drhpPe}x
                                      </div>
                                    )}
                                  </td>
                                  <td className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                                    {peer.cmp !== null && peer.cmp !== undefined
                                      ? `₹${peer.cmp.toLocaleString('en-IN')}`
                                      : '—'}
                                  </td>
                                  <td>
                                    <Range52Bar low52={peer.low52} high52={peer.high52} cmp={peer.cmp} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="alert alert-warning">
                          No listed DRHP peers matched for this issue.
                        </div>
                      )}
                    </div>

                    {/* Sub-section 4B: Same-Industry IPOs Listed in Prior 6 Months */}
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: 'var(--ink-secondary)' }}>
                        Same-Industry IPOs Listed Within Prior 6 Months
                      </div>
                      {peerState.data.recent6mIndustryIpos?.length > 0 ? (
                        <div className="table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Recent IPO Company</th>
                                <th>Listing Date</th>
                                <th>Issue Price → CMP</th>
                                <th>P/E Valuation</th>
                                <th>52-Week High / Low Position</th>
                              </tr>
                            </thead>
                            <tbody>
                              {peerState.data.recent6mIndustryIpos.map((recent, ridx) => (
                                <tr key={ridx}>
                                  <td>
                                    <div style={{ fontWeight: 600 }}>{recent.companyName}</div>
                                    <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                                      {recent.symbol} · {recent.matchScope}
                                    </div>
                                  </td>
                                  <td className="mono" style={{ fontSize: 12.5 }}>{recent.listingDate || '—'}</td>
                                  <td className="mono">
                                    <div>
                                      {recent.issuePrice ? `₹${recent.issuePrice}` : '—'} →{' '}
                                      <strong>{recent.cmp !== null ? `₹${recent.cmp.toLocaleString('en-IN')}` : '—'}</strong>
                                    </div>
                                    {recent.gainFromIssuePct !== null && (
                                      <div
                                        style={{
                                          fontSize: 11.5,
                                          fontWeight: 700,
                                          color: recent.gainFromIssuePct >= 0 ? 'var(--green)' : 'var(--red)',
                                        }}
                                      >
                                        {recent.gainFromIssuePct >= 0 ? '+' : ''}
                                        {recent.gainFromIssuePct}% since issue
                                      </div>
                                    )}
                                  </td>
                                  <td className="mono" style={{ fontWeight: 700 }}>
                                    {recent.pe !== null && recent.pe !== undefined ? `${recent.pe}x` : '—'}
                                  </td>
                                  <td>
                                    <Range52Bar low52={recent.low52} high52={recent.high52} cmp={recent.cmp} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="alert alert-info">
                          No NSE Mainboard/SME IPO in {peerState.data.industryName || 'this exact industry'} listed within the 6 months prior to {ipo.summary.closeDate || 'this issue'}.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })}
    </div>
  );
}
