import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, ExternalLink, Plus, Trash2, Users, XCircle, Zap } from 'lucide-react';
import {
  addPanToWatchlist,
  auth,
  isEmbeddedWebview,
  removePanFromWatchlist,
  saveAllotmentCheckClient,
  signInWithGoogle,
} from '../firebase';

export default function BatchAllotmentSection({ user, watchlist, watchlistError, history, ipos, standaloneUrl }) {
  const [registrarData, setRegistrarData] = useState({ mufgLiveCompanies: [], ipoDirectory: [] });
  const [selectedKey, setSelectedKey] = useState('');
  const [panInput, setPanInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [catInput, setCatInput] = useState('Retail');
  const [savingPan, setSavingPan] = useState(false);
  const [panError, setPanError] = useState('');
  const [needsBrowserLink, setNeedsBrowserLink] = useState(false);

  const [checking, setChecking] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const [checkError, setCheckError] = useState('');

  useEffect(() => {
    fetch('/api/v1/registrars/companies')
      .then((r) => r.json())
      .then((j) => {
        if (j.ok && j.data) {
          setRegistrarData(j.data);
          if (j.data.mufgLiveCompanies?.length) {
            setSelectedKey(`MUFG:${j.data.mufgLiveCompanies[0].companyId}`);
          } else if (j.data.ipoDirectory?.length) {
            setSelectedKey(`IPO:${j.data.ipoDirectory[0].symbol}`);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleAddPan = async (e) => {
    e.preventDefault();
    setPanError('');
    setNeedsBrowserLink(false);
    setSavingPan(true);
    try {
      await addPanToWatchlist({
        panNumber: panInput,
        label: labelInput || `PAN #${watchlist.length + 1}`,
        applicantCategory: catInput,
      });
      setPanInput('');
      setLabelInput('');
    } catch (err) {
      const msg = err?.message || 'Could not save PAN.';
      if (
        msg.includes('popup-blocked') ||
        msg.includes('popup-closed-by-user') ||
        msg.includes('cancelled-popup-request') ||
        msg.includes('unauthorized-domain') ||
        isEmbeddedWebview()
      ) {
        setNeedsBrowserLink(true);
      }
      setPanError(msg);
    } finally {
      setSavingPan(false);
    }
  };

  const handleBatchCheck = async () => {
    if (!watchlist.length) {
      setCheckError('Add at least one PAN card to your watchlist first.');
      return;
    }
    setChecking(true);
    setCheckError('');
    setBatchResult(null);

    try {
      let payload = { pans: watchlist };
      if (selectedKey.startsWith('MUFG:')) {
        const companyId = selectedKey.slice(5);
        const mufgItem = registrarData.mufgLiveCompanies.find((c) => c.companyId === companyId);
        const matchingIpo = ipos.find(
          (i) =>
            mufgItem &&
            i.companyName.toLowerCase().includes(mufgItem.companyName.split(' ')[0].toLowerCase())
        );
        payload = {
          ...payload,
          mufgCompanyId: companyId,
          ipoSymbol: matchingIpo?.symbol || companyId,
          companyName: mufgItem?.companyName || 'MUFG Intime IPO',
          registrarName: 'MUFG Intime India Pvt. Ltd.',
          lotSize: matchingIpo?.lotSize || 0,
          avgGmpInr: matchingIpo?.avgGmpInr || 0,
        };
      } else if (selectedKey.startsWith('IPO:')) {
        const sym = selectedKey.slice(4);
        const ipoItem = ipos.find((i) => i.symbol === sym);
        payload = {
          ...payload,
          ipoSymbol: sym,
          companyName: ipoItem?.companyName || sym,
          registrarName: '',
          lotSize: ipoItem?.lotSize || 0,
          avgGmpInr: ipoItem?.avgGmpInr || 0,
        };
      }

      let idToken = null;
      if (auth.currentUser) {
        try {
          idToken = await auth.currentUser.getIdToken();
        } catch {
          idToken = null;
        }
      }

      const res = await fetch('/api/v1/allotment/batch-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Batch check failed');
      setBatchResult(json.data);

      // Persist client copy if server didn't have Admin credentials locally
      if (auth.currentUser && !json.data.savedToServerHistory) {
        await saveAllotmentCheckClient({
          ipoSymbol: payload.ipoSymbol,
          companyName: json.data.matchedCompanyName || payload.companyName,
          registrarName: json.data.registrarName,
          ...json.data,
        }).catch(() => {});
      }
    } catch (err) {
      setCheckError(err.message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Unlimited Saved PAN Watchlist */}
      <div className="surface surface-pad">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontFamily: 'var(--font-display)', fontSize: 19, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} /> Unlimited Saved PAN Watchlist ({watchlist.length} Saved)
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              Add as many PAN cards as you want (4, 10, 50+). Stored securely under your Google account so you never re-enter them.
            </p>
          </div>
          {!user && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                try {
                  await signInWithGoogle();
                } catch {
                  setNeedsBrowserLink(true);
                }
              }}
            >
              Sign in with Google to Sync PANs
            </button>
          )}
        </div>

        {(needsBrowserLink || isEmbeddedWebview()) && !user && (
          <div className="alert alert-info" style={{ marginBottom: 14 }}>
            <div>
              Embedded preview frames can block Google Sign-In popups.{' '}
              <a href={standaloneUrl} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                Open in Browser to Sign In
              </a>
            </div>
          </div>
        )}

        {watchlistError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{watchlistError}</div>}
        {panError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{panError}</div>}

        <form onSubmit={handleAddPan} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <input
            type="text"
            className="input mono"
            placeholder="PAN (e.g. ABCDE1234F)"
            maxLength={10}
            value={panInput}
            onChange={(e) => setPanInput(e.target.value.toUpperCase())}
            required
            style={{ width: 190 }}
          />
          <input
            type="text"
            className="input"
            placeholder="Label (e.g. Self, Dad, Mom)"
            maxLength={60}
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            style={{ width: 200 }}
          />
          <select className="select" value={catInput} onChange={(e) => setCatInput(e.target.value)}>
            <option value="Retail">Retail</option>
            <option value="sNII">sNII (2L–10L)</option>
            <option value="bNII">bNII (&gt; 10L)</option>
          </select>
          <button type="submit" className="btn btn-primary" disabled={savingPan}>
            <Plus size={15} /> {savingPan ? 'Saving...' : 'Add PAN'}
          </button>
        </form>

        <div className="pan-grid">
          {watchlist.map((entry) => (
            <div key={entry.id} className="pan-chip">
              <div>
                <div className="mono" style={{ fontWeight: 700, fontSize: 14 }}>
                  {entry.panNumber}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {entry.label} · {entry.applicantCategory}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Copy PAN"
                  onClick={() => navigator.clipboard?.writeText(entry.panNumber)}
                >
                  <Copy size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Delete PAN"
                  onClick={() => removePanFromWatchlist(entry.id)}
                >
                  <Trash2 size={12} color="var(--red)" />
                </button>
              </div>
            </div>
          ))}
          {!watchlist.length && (
            <div style={{ color: 'var(--ink-muted)', fontSize: 13.5, gridColumn: '1 / -1' }}>
              {user
                ? 'No PAN cards saved yet. Add your 4+ PAN cards above once and check any IPO in one click.'
                : 'Sign in with Google or add your first PAN above to begin building your unlimited allotment watchlist.'}
            </div>
          )}
        </div>
      </div>

      {/* Parallel Batch Allotment Runner */}
      <div className="surface surface-pad">
        <h2 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: 19, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Zap size={18} color="var(--brand)" /> Parallel Batch Allotment Checker (&lt; 2 Seconds)
        </h2>
        <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          Select the company below and run all saved PANs simultaneously. Estimated profit is calculated automatically from the live Top-10 Post-Dec-23 GMP consensus when allotted.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 16 }}>
          <select
            className="select"
            style={{ minWidth: 320, flex: '1 1 320px' }}
            value={selectedKey}
            onChange={(e) => setSelectedKey(e.target.value)}
          >
            {registrarData.mufgLiveCompanies?.length > 0 && (
              <optgroup label="Live on MUFG Intime (Automated Parallel API)">
                {registrarData.mufgLiveCompanies.map((c) => (
                  <option key={`MUFG:${c.companyId}`} value={`MUFG:${c.companyId}`}>
                    {c.companyName} — MUFG Intime
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Mainboard IPOs">
              {(registrarData.ipoDirectory || ipos)
                .filter((i) => i.board !== 'SME')
                .map((i) => (
                  <option key={`IPO:${i.symbol}`} value={`IPO:${i.symbol}`}>
                    {i.companyName} — Mainboard ({i.status})
                  </option>
                ))}
            </optgroup>
            <optgroup label="SME IPOs">
              {(registrarData.ipoDirectory || ipos)
                .filter((i) => i.board === 'SME')
                .map((i) => (
                  <option key={`IPO:${i.symbol}`} value={`IPO:${i.symbol}`}>
                    {i.companyName} — SME ({i.status})
                  </option>
                ))}
            </optgroup>
          </select>
          <button
            type="button"
            className="btn btn-primary"
            disabled={checking || !watchlist.length}
            onClick={handleBatchCheck}
          >
            {checking ? <div className="spinner" style={{ borderTopColor: '#fff' }} /> : <Zap size={15} />}
            {checking ? 'Checking All PANs...' : `Check All ${watchlist.length} PANs Now`}
          </button>
        </div>

        {checkError && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{checkError}</div>}

        {batchResult && (
          <div>
            <div className="kpi-strip" style={{ marginBottom: 14 }}>
              <div className="kpi-box">
                <div className="kpi-label">Execution Time</div>
                <div className="kpi-value mono" style={{ color: 'var(--brand)' }}>
                  {batchResult.latencyMs} ms
                </div>
                <div className="kpi-meta">{batchResult.registrarName}</div>
              </div>
              <div className="kpi-box">
                <div className="kpi-label">Allotted PANs</div>
                <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
                  {batchResult.allottedCount} / {batchResult.totalChecked}
                </div>
                <div className="kpi-meta">
                  Not Allotted: {batchResult.notAllottedCount} · Not Applied: {batchResult.notAppliedCount}
                </div>
              </div>
              <div className="kpi-box">
                <div className="kpi-label">Total Est. Profit</div>
                <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
                  ₹{(batchResult.totalEstimatedProfitInr || 0).toLocaleString('en-IN')}
                </div>
                <div className="kpi-meta">Avg GMP: ₹{batchResult.avgGmpInr || 0}/sh</div>
              </div>
            </div>

            {!batchResult.automated && (
              <div className="alert alert-warning" style={{ marginBottom: 14 }}>
                <Clock size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Manual Registrar Verification Needed ({batchResult.registrarName}):</strong> {batchResult.reason}{' '}
                  <a
                    href={batchResult.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontWeight: 700, color: '#1d4ed8', marginLeft: 6 }}
                  >
                    Open Official Registrar Portal <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            )}

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>PAN</th>
                    <th>Status</th>
                    <th>Shares Applied / Allotted</th>
                    <th>Est. Listing Profit (GMP)</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {(batchResult.results || []).map((r, i) => {
                    const badgeClass =
                      r.status === 'ALLOTTED'
                        ? 'badge-green'
                        : r.status === 'NOT_ALLOTTED'
                        ? 'badge-red'
                        : 'badge-slate';
                    return (
                      <tr key={i}>
                        <td style={{ fontWeight: 600 }}>{r.label}</td>
                        <td className="mono">{r.pan}</td>
                        <td>
                          <span className={`badge ${badgeClass}`}>
                            {r.status === 'ALLOTTED' && <CheckCircle2 size={12} />}
                            {r.status === 'NOT_ALLOTTED' && <XCircle size={12} />}
                            {r.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="mono">
                          {r.sharesApplied} / <strong>{r.sharesAllotted}</strong>
                        </td>
                        <td className="mono" style={{ fontWeight: 700, color: r.estimatedProfitInr > 0 ? '#15803d' : '#64748b' }}>
                          ₹{(r.estimatedProfitInr || 0).toLocaleString('en-IN')}
                        </td>
                        <td style={{ fontSize: 12.5, color: '#475569' }}>
                          {r.applicantName ? `${r.applicantName} (${r.category})` : r.message || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Saved Allotment History */}
      {history.length > 0 && (
        <div className="surface surface-pad">
          <h3 className="section-heading">Recent Allotment Checks</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Registrar</th>
                  <th>Allotted / Checked</th>
                  <th>Est. Profit</th>
                  <th>Speed</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {new Date(h.checkedAt).toLocaleString('en-IN')}
                    </td>
                    <td style={{ fontWeight: 600 }}>{h.companyName}</td>
                    <td style={{ fontSize: 12.5 }}>{h.registrarName}</td>
                    <td className="mono">
                      {h.allottedCount} / {h.totalChecked}
                    </td>
                    <td className="mono" style={{ color: '#15803d', fontWeight: 600 }}>
                      ₹{(h.totalEstimatedProfitInr || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="mono">{h.latencyMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
