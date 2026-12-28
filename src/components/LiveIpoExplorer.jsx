import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ExternalLink, RefreshCw, TrendingUp } from 'lucide-react';

function renderFires(count = 0) {
  if (!count) return <span style={{ color: '#94a3b8' }}>—</span>;
  return <span title={`InvestorGain Live Rating: ${count}/5`}>{'🔥'.repeat(Math.min(5, count))}</span>;
}

export default function LiveIpoExplorer({ ipos, loading, onRefresh, onInspectIpo, selectedIpoDetail, detailLoading, onCloseDetail }) {
  const [filterStatus, setFilterStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('status');
  const [sortDir, setSortDir] = useState('asc');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ipos.filter((item) => {
      if (filterStatus !== 'All' && item.status !== filterStatus) return false;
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
      else cmp = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [ipos, filterStatus, search, sortBy, sortDir]);

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir(col === 'rating' || col === 'gmp' || col === 'sub' ? 'desc' : 'asc');
    }
  };

  return (
    <div>
      <div className="surface">
        <div className="filter-bar">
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
                  <button type="button" className="btn-sm" style={{ border: 'none', background: 'none', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => toggleSort('name')}>
                    NAME <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button type="button" className="btn-sm" style={{ border: 'none', background: 'none', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => toggleSort('rating')}>
                    🔥 RATING <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>
                  <button type="button" className="btn-sm" style={{ border: 'none', background: 'none', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => toggleSort('sub')}>
                    SUB (CONS.) <ArrowUpDown size={12} />
                  </button>
                </th>
                <th>PRICE BAND</th>
                <th>
                  <button type="button" className="btn-sm" style={{ border: 'none', background: 'none', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => toggleSort('gmp')}>
                    GMP (POST-DEC 23) <ArrowUpDown size={12} />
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
                return (
                  <tr key={ipo.symbol} className={rowClass}>
                    <td>
                      <div className="badge-row">
                        <button type="button" className="ipo-link" onClick={() => onInspectIpo(ipo)}>
                          {ipo.companyName}
                        </button>
                        <span className="pill-board">{ipo.board === 'SME' ? 'SME' : 'IPO'}</span>
                        <span className={`circle-status ${circleClass}`} title={ipo.status}>
                          {statusChar}
                        </span>
                        {ipo.isAllotted && <span className="pill-allotted">ALLOTTED</span>}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                        {ipo.symbol} {ipo.ipoSizeText ? `· ${ipo.ipoSizeText}` : ''}
                      </div>
                    </td>
                    <td>{renderFires(ipo.fireRating)}</td>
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
                          <strong style={{ color: ipo.avgGmpInr > 0 ? '#15803d' : '#475569' }}>
                            ₹{ipo.avgGmpInr}
                          </strong>{' '}
                          <span style={{ fontSize: 12, color: '#64748b' }}>
                            ({ipo.estimatedGainPct >= 0 ? '+' : ''}
                            {ipo.estimatedGainPct}%)
                          </span>
                          <div style={{ fontSize: 11, color: '#64748b' }}>
                            {ipo.gmpSourceCount} live portals
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>No quote</span>
                      )}
                    </td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {ipo.estimatedProfitPerLot !== null && ipo.estimatedProfitPerLot !== undefined && ipo.lotSize ? (
                        <span style={{ color: ipo.estimatedProfitPerLot > 0 ? '#15803d' : '#475569' }}>
                          ₹{ipo.estimatedProfitPerLot.toLocaleString('en-IN')}
                          <div style={{ fontSize: 11, fontWeight: 400, color: '#64748b' }}>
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
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => onInspectIpo(ipo)}>
                        <TrendingUp size={13} /> Inspect NSE Bids
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                    {loading ? 'Fetching live NSE & InvestorGain IPO feed...' : 'No IPOs match the current filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live NSE Consolidated Bidding & Deep Analytics Drawer */}
      {(selectedIpoDetail || detailLoading) && (
        <div className="drawer-backdrop" onClick={onCloseDetail}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>
                  {detailLoading ? 'Loading NSE Consolidated Data...' : selectedIpoDetail?.summary?.companyName}
                </h2>
                {selectedIpoDetail && (
                  <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
                    NSE Symbol: <strong className="mono">{selectedIpoDetail.summary.symbol}</strong> · InvestorGain:{' '}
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
                <div className="spinner" /> Fetching NSE consolidated QIB → HNI → Retail bids, Anchor PDF, SEBI DRHP & Top-10 GMP...
              </div>
            )}

            {!detailLoading && selectedIpoDetail && (
              <div style={{ display: 'grid', gap: 18 }}>
                {/* Consolidated Bidding Strictly QIB -> HNI -> Retail */}
                <div className="surface surface-pad">
                  <h3 className="section-heading">
                    NSE Consolidated Bidding (Ordered: QIB → HNI → Retail)
                    <span className="badge badge-slate">
                      {selectedIpoDetail.consolidatedBidding?.isConsolidated ? 'NSE + BSE Consolidated' : 'NSE Live'}
                    </span>
                  </h3>
                  <div className="quota-stack">
                    {(selectedIpoDetail.consolidatedBidding?.orderedQuotas || []).map((q) => {
                      const pctWidth = Math.min(100, Math.max(2, (q.timesSubscribed || 0) * 12));
                      return (
                        <div key={q.key} className="quota-card">
                          <div className="quota-head">
                            <strong>{q.label}</strong>
                            <span className="mono" style={{ fontWeight: 700, color: '#1d4ed8' }}>
                              {q.timesSubscribed !== null ? `${q.timesSubscribed}x` : '0.00x'}
                            </span>
                          </div>
                          <div className="progress-track">
                            <div className="progress-fill" style={{ width: `${pctWidth}%` }} />
                          </div>
                          <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 6 }} className="mono">
                            Offered: {(q.sharesOffered || 0).toLocaleString('en-IN')} · Bid:{' '}
                            {(q.sharesBid || 0).toLocaleString('en-IN')}
                          </div>
                          {q.subCategories?.map((sub, idx) => (
                            <div key={idx} className="sub-row">
                              <span>{sub.shortLabel || sub.category}</span>
                              <span className="mono">
                                {(sub.sharesBid || 0).toLocaleString('en-IN')} shares
                                {sub.timesSubscribed !== null ? ` (${sub.timesSubscribed}x)` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                    {selectedIpoDetail.consolidatedBidding?.total && (
                      <div className="alert alert-info" style={{ justifyContent: 'space-between' }}>
                        <strong>Total Consolidated Subscription</strong>
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {selectedIpoDetail.consolidatedBidding.total.timesSubscribed}x (
                          {(selectedIpoDetail.consolidatedBidding.total.sharesBid || 0).toLocaleString('en-IN')} /{' '}
                          {(selectedIpoDetail.consolidatedBidding.total.sharesOffered || 0).toLocaleString('en-IN')} shares)
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Top 10 Post-Dec-23 GMP Table */}
                <div className="surface surface-pad">
                  <h3 className="section-heading">
                    Post-Dec 23 Grey Market Premium Consensus ({selectedIpoDetail.gmpConsensus?.sourceCount || 0} Sources)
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
                      <div className="kpi-value mono" style={{ color: '#15803d' }}>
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
                                <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: '#1d4ed8', fontWeight: 600 }}>
                                  {s.sourceName} <ExternalLink size={11} />
                                </a>
                              </td>
                              <td className="mono">₹{s.gmpInr}</td>
                              <td className="mono">{s.gmpPctComputed !== null ? `+${s.gmpPctComputed}%` : '—'}</td>
                              <td style={{ fontSize: 12, color: '#64748b' }}>{s.updatedText}</td>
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
