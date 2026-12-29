import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronDown, ChevronUp, ExternalLink, FileText, RefreshCw, TrendingUp } from 'lucide-react';

function renderFires(count = 0) {
  if (!count) return <span style={{ color: 'var(--ink-muted)' }}>—</span>;
  return <span title={`InvestorGain Live Rating: ${count}/5`}>{'🔥'.repeat(Math.min(5, count))}</span>;
}

export default function LiveIpoExplorer({
  ipos,
  loading,
  onRefresh,
  onInspectIpo,
  selectedIpoDetail,
  detailLoading,
  onCloseDetail,
}) {
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterBoard, setFilterBoard] = useState('All');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('status');
  const [sortDir, setSortDir] = useState('asc');
  const [drhpVerifyState, setDrhpVerifyState] = useState({ loading: false, data: null, error: '' });
  const [expandedDrawerQuotas, setExpandedDrawerQuotas] = useState({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ipos.filter((item) => {
      if (filterStatus !== 'All' && item.status !== filterStatus) return false;
      if (filterBoard !== 'All' && item.board !== filterBoard) return false;
      if (q && !item.companyName.toLowerCase().includes(q) && !item.symbol.toLowerCase().includes(q)) return false;
      return true;
    });

    const rank = { Open: 0, Upcoming: 1, Closed: 2 };
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.companyName.localeCompare(b.companyName);
      else if (sortBy === 'rating') cmp = (a.fireRating || 0) - (b.fireRating || 0);
      else if (sortBy === 'gmp') cmp = (a.avgGmpInr || 0) - (b.avgGmpInr || 0);
      else if (sortBy === 'sub') cmp = (a.consolidatedSubTimes || 0) - (b.consolidatedSubTimes || 0);
      else if (sortBy === 'retail') cmp = (a.retailQuotaPct || 0) - (b.retailQuotaPct || 0);
      else cmp = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [ipos, filterStatus, filterBoard, search, sortBy, sortDir]);

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir(col === 'rating' || col === 'gmp' || col === 'sub' || col === 'retail' ? 'desc' : 'asc');
    }
  };

  const handleInspect = (ipo) => {
    setDrhpVerifyState({ loading: false, data: null, error: '' });
    setExpandedDrawerQuotas({});
    onInspectIpo(ipo);
  };

  const verifySebiPdf = async (symbol, series) => {
    setDrhpVerifyState({ loading: true, data: null, error: '' });
    try {
      const res = await fetch(
        `/api/v1/ipos/${encodeURIComponent(symbol)}/drhp-verify?series=${encodeURIComponent(series || 'EQ')}`
      );
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Verification failed');
      setDrhpVerifyState({ loading: false, data: json.data, error: '' });
    } catch (err) {
      setDrhpVerifyState({ loading: false, data: null, error: err.message });
    }
  };

  const mainboardCount = ipos.filter((i) => i.board === 'Mainboard').length;
  const smeCount = ipos.filter((i) => i.board === 'SME').length;

  return (
    <div>
      <div className="surface">
        <div className="filter-bar">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <div className="chip-row">
              {[
                { key: 'All', label: `All IPOs (${ipos.length})` },
                { key: 'Mainboard', label: `Mainboard IPO (${mainboardCount})` },
                { key: 'SME', label: `SME IPO (${smeCount})` },
              ].map((b) => (
                <button
                  key={b.key}
                  type="button"
                  className={`chip ${filterBoard === b.key ? 'active' : ''}`}
                  onClick={() => setFilterBoard(b.key)}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <div className="chip-row">
              {['All', 'Open', 'Upcoming', 'Closed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`chip ${filterStatus === st ? 'active' : ''}`}
                  onClick={() => setFilterStatus(st)}
                >
                  {st} ({st === 'All' ? ipos.length : ipos.filter((i) => i.status === st).length})
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="search"
              className="input"
              placeholder="Search company or NSE symbol..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spinner' : ''} /> Refresh NSE
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ border: 'none', background: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => toggleSort('name')}
                  >
                    NAME <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ border: 'none', background: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => toggleSort('rating')}
                  >
                    🔥 RATING <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ border: 'none', background: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => toggleSort('retail')}
                  >
                    QUOTA SPLIT (% ISSUE) <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ border: 'none', background: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => toggleSort('sub')}
                  >
                    SUB (CONS.) <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>PRICE BAND</th>
                <th>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ border: 'none', background: 'none', color: 'inherit', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => toggleSort('gmp')}
                  >
                    GMP CONSENSUS <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>EST. PROFIT / LOT</th>
                <th>OPEN — CLOSE</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ipo) => {
                const rowClass =
                  ipo.status === 'Open' ? 'row-open' : ipo.status === 'Closed' ? 'row-closed' : 'row-upcoming';
                const statusChar = ipo.status === 'Open' ? 'O' : ipo.status === 'Closed' ? 'C' : 'U';
                const circleClass =
                  ipo.status === 'Open' ? 'circle-open' : ipo.status === 'Closed' ? 'circle-closed' : 'circle-upcoming';
                const hasQibRedFlag = ipo.qibQuotaPct !== null && ipo.qibQuotaPct !== undefined && ipo.qibQuotaPct < 50;
                return (
                  <tr
                    key={ipo.symbol}
                    className={`${rowClass} ipo-row-interactive`}
                    onClick={() => handleInspect(ipo)}
                  >
                    <td>
                      <div className="badge-row">
                        <button
                          type="button"
                          className="ipo-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInspect(ipo);
                          }}
                        >
                          {ipo.companyName}
                        </button>
                        <span className="pill-board">{ipo.board === 'SME' ? 'SME' : 'IPO'}</span>
                        <span className={`circle-status ${circleClass}`} title={ipo.status}>
                          {statusChar}
                        </span>
                        {ipo.isAllotted && <span className="pill-allotted">ALLOTTED</span>}
                        {hasQibRedFlag && (
                          <span className="badge badge-red mono" style={{ fontSize: 10.5, padding: '2px 6px' }}>
                            🚩 QIB {ipo.qibQuotaPct}%
                          </span>
                        )}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {ipo.symbol} {ipo.ipoSizeText ? `· ${ipo.ipoSizeText}` : ''}
                      </div>
                    </td>
                    <td>{renderFires(ipo.fireRating)}</td>
                    <td className="mono">
                      {ipo.retailQuotaPct !== null && ipo.retailQuotaPct !== undefined ? (
                        <div style={{ display: 'grid', gap: 3 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {ipo.qibQuotaPct !== null && ipo.qibQuotaPct !== undefined && (
                              <span
                                className={`badge ${hasQibRedFlag ? 'badge-red' : 'badge-slate'}`}
                                style={{ fontSize: 11, padding: '2px 6px' }}
                                title={hasQibRedFlag ? 'Red Flag: QIB reservation is below 50%' : 'QIB reservation %'}
                              >
                                {hasQibRedFlag ? `🚩 QIB ${ipo.qibQuotaPct}%` : `QIB ${ipo.qibQuotaPct}%`}
                              </span>
                            )}
                            {ipo.hniQuotaPct !== null && ipo.hniQuotaPct !== undefined && (
                              <span className="badge badge-slate" style={{ fontSize: 11, padding: '2px 6px' }}>
                                HNI {ipo.hniQuotaPct}%
                              </span>
                            )}
                            <span
                              className={`badge ${ipo.retailQuotaPct >= 30 ? 'badge-green' : 'badge-amber'}`}
                              style={{ fontSize: 11, padding: '2px 6px' }}
                            >
                              Retail {ipo.retailQuotaPct}%
                            </span>
                          </div>
                          {(ipo.employeeQuotaPct || ipo.marketMakerQuotaPct) && (
                            <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                              {ipo.employeeQuotaPct ? `Emp ${ipo.employeeQuotaPct}% ` : ''}
                              {ipo.marketMakerQuotaPct ? `MM ${ipo.marketMakerQuotaPct}%` : ''}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--ink-muted)' }}>Inspect</span>
                      )}
                    </td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {ipo.consolidatedSubTimes !== null && ipo.consolidatedSubTimes !== undefined
                        ? `${Number(ipo.consolidatedSubTimes).toFixed(2)}x`
                        : '—'}
                    </td>
                    <td className="mono">
                      {ipo.lowerBand && ipo.upperBand
                        ? ipo.lowerBand === ipo.upperBand
                          ? `₹${ipo.upperBand}`
                          : `₹${ipo.lowerBand}–₹${ipo.upperBand}`
                        : ipo.priceRange || 'TBA'}
                    </td>
                    <td className="mono">
                      {ipo.gmpSourceCount > 0 ? (
                        <div>
                          <strong style={{ color: ipo.avgGmpInr > 0 ? 'var(--green)' : 'var(--ink-secondary)' }}>
                            ₹{ipo.avgGmpInr}
                          </strong>{' '}
                          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            ({ipo.estimatedGainPct >= 0 ? '+' : ''}
                            {ipo.estimatedGainPct}%)
                          </span>
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                            {ipo.gmpSourceCount} live portals
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--ink-muted)' }}>No quote</span>
                      )}
                    </td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {ipo.estimatedProfitPerLot !== null && ipo.estimatedProfitPerLot !== undefined && ipo.lotSize ? (
                        <span style={{ color: ipo.estimatedProfitPerLot > 0 ? 'var(--green)' : 'var(--ink-secondary)' }}>
                          ₹{ipo.estimatedProfitPerLot.toLocaleString('en-IN')}
                          <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--ink-muted)' }}>
                            {ipo.lotSize} shares/lot
                          </div>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="mono" style={{ fontSize: 12.5 }}>
                      {ipo.openDate || 'TBA'} → {ipo.closeDate || 'TBA'}
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => handleInspect(ipo)}>
                        <TrendingUp size={13} /> Inspect Bids
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--ink-muted)' }}>
                    {loading ? 'Fetching live NSE & InvestorGain IPO feed...' : 'No IPOs match the current filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live / Past Consolidated Bidding & DRHP Quota Drawer */}
      {(selectedIpoDetail || detailLoading) && (
        <div className="drawer-backdrop" onClick={onCloseDetail}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>
                  {detailLoading ? 'Loading Consolidated Data...' : selectedIpoDetail?.summary?.companyName}
                </h2>
                {selectedIpoDetail && (
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>
                    Symbol: <strong className="mono">{selectedIpoDetail.summary.symbol}</strong> · InvestorGain:{' '}
                    {renderFires(selectedIpoDetail.summary.fireRating)} · Registrar:{' '}
                    <strong>{selectedIpoDetail.registrar?.name}</strong>
                  </div>
                )}
              </div>
              <button type="button" className="btn" onClick={onCloseDetail}>
                Close
              </button>
            </div>

            {detailLoading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 24 }}>
                <div className="spinner" /> Fetching QIB → HNI → Retail bids, DRHP Retail %, Anchor Top-10, SEBI DRHP &amp; GMP...
              </div>
            )}

            {!detailLoading && selectedIpoDetail && (
              <div style={{ display: 'grid', gap: 18 }}>
                {/* DRHP Retail Portion & Official SEBI PDF Verification */}
                <div className="surface surface-pad">
                  <h3 className="section-heading">
                    <FileText size={16} /> DRHP Quota Split &amp; SEBI Offer Document
                  </h3>
                  <div className="kpi-strip" style={{ marginBottom: 12 }}>
                    <div
                      className="kpi-box"
                      style={
                        selectedIpoDetail.quotaAllocation?.qibRedFlag
                          ? { background: 'var(--red-bg)', border: '1.5px solid var(--red)' }
                          : undefined
                      }
                    >
                      <div
                        className="kpi-label"
                        style={selectedIpoDetail.quotaAllocation?.qibRedFlag ? { color: 'var(--red)' } : undefined}
                      >
                        QIB Portion {selectedIpoDetail.quotaAllocation?.qibRedFlag ? '· RED FLAG' : ''}
                      </div>
                      <div
                        className="kpi-value mono"
                        style={selectedIpoDetail.quotaAllocation?.qibRedFlag ? { color: 'var(--red)' } : undefined}
                      >
                        {selectedIpoDetail.quotaAllocation?.qibQuotaPct !== null &&
                        selectedIpoDetail.quotaAllocation?.qibQuotaPct !== undefined
                          ? `${selectedIpoDetail.quotaAllocation.qibQuotaPct}%`
                          : '—'}
                      </div>
                      <div
                        className="kpi-meta"
                        style={
                          selectedIpoDetail.quotaAllocation?.qibRedFlag
                            ? { color: 'var(--red)', fontWeight: 600 }
                            : undefined
                        }
                      >
                        {selectedIpoDetail.quotaAllocation?.qibRedFlag
                          ? '🚩 Red Flag: QIB <50% of issue'
                          : 'Incl. Anchor allocation'}
                      </div>
                    </div>
                    <div className="kpi-box">
                      <div className="kpi-label">HNI / NII Portion</div>
                      <div className="kpi-value mono">
                        {selectedIpoDetail.quotaAllocation?.hniQuotaPct !== null &&
                        selectedIpoDetail.quotaAllocation?.hniQuotaPct !== undefined
                          ? `${selectedIpoDetail.quotaAllocation.hniQuotaPct}%`
                          : '—'}
                      </div>
                      <div className="kpi-meta">bNII (&gt;10L) &amp; sNII (2L–10L)</div>
                    </div>
                    <div className="kpi-box">
                      <div className="kpi-label">Retail Portion</div>
                      <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
                        {selectedIpoDetail.quotaAllocation?.retailQuotaPct !== null &&
                        selectedIpoDetail.quotaAllocation?.retailQuotaPct !== undefined
                          ? `${selectedIpoDetail.quotaAllocation.retailQuotaPct}%`
                          : '—'}
                      </div>
                      <div className="kpi-meta">{selectedIpoDetail.quotaAllocation?.sebiTrackLabel || 'DRHP Reservation'}</div>
                    </div>
                    {(selectedIpoDetail.quotaAllocation?.employeeQuotaPct ||
                      selectedIpoDetail.quotaAllocation?.marketMakerQuotaPct) && (
                      <div className="kpi-box">
                        <div className="kpi-label">
                          {selectedIpoDetail.quotaAllocation?.marketMakerQuotaPct ? 'Market Maker' : 'Employee'}
                        </div>
                        <div className="kpi-value mono">
                          {selectedIpoDetail.quotaAllocation?.marketMakerQuotaPct ??
                            selectedIpoDetail.quotaAllocation?.employeeQuotaPct}
                          %
                        </div>
                        <div className="kpi-meta">% of Total Issue</div>
                      </div>
                    )}
                  </div>
                  {selectedIpoDetail.quotaAllocation?.categories?.length > 0 && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-muted)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        fontSize: 11.5,
                      }}
                    >
                      <strong style={{ color: 'var(--ink-secondary)' }}>All Categories (% Issue):</strong>
                      {selectedIpoDetail.quotaAllocation.categories.map((cat, idx) => {
                        const isQibRow = /^QIB$/i.test(cat.category);
                        const pct = cat.netIssuePct ?? cat.totalIssuePct;
                        const isRedQib = isQibRow && pct !== null && pct < 50;
                        return (
                          <span
                            key={idx}
                            className={`badge ${isRedQib ? 'badge-red' : 'badge-slate'} mono`}
                            style={cat.isSubRow ? { opacity: 0.82, fontSize: 10.5 } : { fontWeight: 700 }}
                          >
                            {cat.isSubRow ? `↳ ${cat.category}` : cat.category}: {pct !== null ? `${pct}%` : '—'}
                            {isRedQib ? ' 🚩' : ''}
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {selectedIpoDetail.sebiDrhp?.primaryFiling?.pdfUrl && (
                      <a
                        href={selectedIpoDetail.sebiDrhp.primaryFiling.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm btn-primary"
                      >
                        Download SEBI {selectedIpoDetail.sebiDrhp.primaryFiling.docType} PDF <ExternalLink size={11} />
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={drhpVerifyState.loading}
                      onClick={() =>
                        verifySebiPdf(selectedIpoDetail.summary.symbol, selectedIpoDetail.summary.series)
                      }
                    >
                      {drhpVerifyState.loading ? 'Parsing SEBI PDF...' : 'Verify directly from SEBI PDF'}
                    </button>
                  </div>
                  {drhpVerifyState.data && (
                    <div className="alert alert-info" style={{ marginTop: 10 }}>
                      <div>
                        <strong>SEBI PDF Verification:</strong>{' '}
                        {drhpVerifyState.data.verified
                          ? `${drhpVerifyState.data.sebiRegulation || 'Offer Document'} · Retail from PDF: ${
                              drhpVerifyState.data.retailPctFromPdf ?? selectedIpoDetail.quotaAllocation?.retailQuotaPct ?? '—'
                            }% (${drhpVerifyState.data.sizeMb} MB, ${drhpVerifyState.data.totalPages || '?'} pages)`
                          : drhpVerifyState.data.message || drhpVerifyState.data.error}
                      </div>
                    </div>
                  )}
                </div>

                {/* Consolidated & Real Bidding Strictly QIB -> HNI -> Retail */}
                <div className="surface surface-pad">
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <h3 className="section-heading" style={{ margin: 0 }}>
                      Consolidated &amp; Real Bidding (QIB → HNI → Retail)
                      <span className="badge badge-slate">
                        {selectedIpoDetail.consolidatedBidding?.sourceLabel ||
                          (selectedIpoDetail.consolidatedBidding?.isConsolidated ? 'NSE + BSE Consolidated' : 'NSE Live')}
                      </span>
                    </h3>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const anyExp = ['qib', 'hni', 'retail'].some((k) => expandedDrawerQuotas[k]);
                        setExpandedDrawerQuotas({ qib: !anyExp, hni: !anyExp, retail: !anyExp });
                      }}
                    >
                      {['qib', 'hni', 'retail'].some((k) => expandedDrawerQuotas[k]) ? (
                        <>
                          <ChevronUp size={13} /> Minimize All Details
                        </>
                      ) : (
                        <>
                          <ChevronDown size={13} /> Show Sub-Details
                        </>
                      )}
                    </button>
                  </div>
                  <div className="quota-stack">
                    {(selectedIpoDetail.consolidatedBidding?.orderedQuotas || []).map((q) => {
                      const pctWidth = Math.min(100, Math.max(2, (q.timesSubscribed || 0) * 12));
                      const isExpanded = Boolean(expandedDrawerQuotas[q.key]);
                      const hasDetails = (q.subCategories || []).length > 0;
                      return (
                        <div key={q.key} className="quota-card">
                          <div className="quota-head">
                            <strong>{q.label}</strong>
                            <span className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                              {q.timesSubscribed !== null ? `${q.timesSubscribed}x Cons.` : '0.00x'}
                            </span>
                          </div>
                          <div className="progress-track">
                            <div className="progress-fill" style={{ width: `${pctWidth}%` }} />
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 4 }} className="mono">
                            Offered: {(q.sharesOffered || 0).toLocaleString('en-IN')}
                            {q.sharesBid ? ` · Total Bid: ${q.sharesBid.toLocaleString('en-IN')}` : ''}
                          </div>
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
                              </div>
                              <span className="mono" style={{ fontWeight: 800, color: 'var(--green)' }}>
                                {q.realTimesSubscribed}x
                              </span>
                            </div>
                          )}
                          {hasDetails && (
                            <div>
                              <button
                                type="button"
                                className="collapse-toggle"
                                onClick={() =>
                                  setExpandedDrawerQuotas((prev) => ({ ...prev, [q.key]: !prev[q.key] }))
                                }
                              >
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                {isExpanded ? 'Minimize details' : `Show details (${q.subCategories.length})`}
                              </button>
                              {isExpanded && (
                                <div style={{ marginTop: 6 }}>
                                  {q.subCategories.map((sub, idx) => (
                                    <div key={idx} className="sub-row">
                                      <span>{sub.shortLabel || sub.category}</span>
                                      <span className="mono">
                                        {sub.sharesBid ? `${sub.sharesBid.toLocaleString('en-IN')} shares ` : ''}
                                        {sub.timesSubscribed !== null ? `(${sub.timesSubscribed}x)` : ''}
                                        {sub.realTimesSubscribed !== null && sub.realTimesSubscribed !== undefined
                                          ? ` / ${sub.realTimesSubscribed}x Real`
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
                    {selectedIpoDetail.consolidatedBidding?.total && (
                      <div className="alert alert-info" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <strong>Total Consolidated Subscription</strong>
                          {selectedIpoDetail.consolidatedBidding.realBiddingSummary?.available && (
                            <div className="mono" style={{ fontSize: 11.5, marginTop: 2 }}>
                              Real Valid (Cut-Off + Upper Band):{' '}
                              <strong>{selectedIpoDetail.consolidatedBidding.realBiddingSummary.totalRealTimes}x</strong> · Below-Band Subtracted:{' '}
                              {(selectedIpoDetail.consolidatedBidding.realBiddingSummary.rejectedBelowCutoffBids || 0).toLocaleString('en-IN')} sh
                            </div>
                          )}
                        </div>
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {selectedIpoDetail.consolidatedBidding.total.timesSubscribed}x Cons.
                          {selectedIpoDetail.consolidatedBidding.realBiddingSummary?.available
                            ? ` / ${selectedIpoDetail.consolidatedBidding.realBiddingSummary.totalRealTimes}x Real`
                            : ''}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Live GMP Table */}
                <div className="surface surface-pad">
                  <h3 className="section-heading">
                    Live Grey Market Premium Consensus ({selectedIpoDetail.gmpConsensus?.sourceCount || 0} Sources)
                  </h3>
                  <div className="kpi-strip" style={{ marginBottom: 12 }}>
                    <div className="kpi-box">
                      <div className="kpi-label">Avg GMP</div>
                      <div className="kpi-value mono">₹{selectedIpoDetail.gmpConsensus?.averageGmpInr ?? 0}</div>
                    </div>
                    <div className="kpi-box">
                      <div className="kpi-label">Est. Listing Price</div>
                      <div className="kpi-value mono">
                        ₹{selectedIpoDetail.gmpConsensus?.estimatedListingPrice ?? '—'}
                      </div>
                    </div>
                    <div className="kpi-box">
                      <div className="kpi-label">Est. Profit / Lot</div>
                      <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
                        ₹{(selectedIpoDetail.gmpConsensus?.estimatedProfitPerLot || 0).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                  {selectedIpoDetail.gmpConsensus?.sources?.length > 0 && (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Tracker / Portal</th>
                            <th>GMP (₹)</th>
                            <th>Est. Gain %</th>
                            <th>Updated</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedIpoDetail.gmpConsensus.sources.map((s, idx) => (
                            <tr key={idx}>
                              <td>
                                <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)', fontWeight: 600 }}>
                                  {s.sourceName} <ExternalLink size={11} />
                                </a>
                              </td>
                              <td className="mono">₹{s.gmpInr}</td>
                              <td className="mono">{s.gmpPctComputed !== null ? `+${s.gmpPctComputed}%` : '—'}</td>
                              <td style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{s.updatedText}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
