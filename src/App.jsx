import React, { useEffect, useState } from 'react';
import { BarChart3, CheckSquare, LogOut, Moon, ShieldCheck, Smartphone, Sun, UserCheck } from 'lucide-react';
import {
  auth,
  fetchPublicIpoSnapshots,
  getStandaloneLocalhostUrl,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser,
  subscribeUserAllotmentHistory,
  subscribeUserWatchlist,
} from './firebase';
import LiveIpoExplorer from './components/LiveIpoExplorer';
import ApplyOrNotSection from './components/ApplyOrNotSection';
import BatchAllotmentSection from './components/BatchAllotmentSection';
import MobileApiDocsSection from './components/MobileApiDocsSection';

export default function App() {
  const [theme, setTheme] = useState('light');
  const [activeTab, setActiveTab] = useState('live');
  const [user, setUser] = useState(null);
  const [watchlist, setWatchlist] = useState([]);
  const [watchlistError, setWatchlistError] = useState('');
  const [history, setHistory] = useState([]);
  const [snapshotCount, setSnapshotCount] = useState(0);

  const [ipos, setIpos] = useState([]);
  const [counts, setCounts] = useState({ open: 0, upcoming: 0, closed: 0, total: 0 });
  const [loadingIpos, setLoadingIpos] = useState(true);
  const [ipoError, setIpoError] = useState('');

  // Preloaded Apply-or-Not cache keyed by closeDate ('__DEFAULT__' for initial date)
  const [applyGuideCache, setApplyGuideCache] = useState({});
  const [activeApplyDate, setActiveApplyDate] = useState('');
  const [loadingApplyDate, setLoadingApplyDate] = useState(false);
  const [applyError, setApplyError] = useState('');

  const [selectedIpoDetail, setSelectedIpoDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const standaloneUrl = getStandaloneLocalhostUrl();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const fetchApplyGuide = async (closeDate = '') => {
    const cacheKey = closeDate || '__DEFAULT__';
    if (applyGuideCache[cacheKey]) {
      setActiveApplyDate(applyGuideCache[cacheKey].selectedClosingDate || closeDate);
      return applyGuideCache[cacheKey];
    }
    setLoadingApplyDate(true);
    setApplyError('');
    try {
      const q = closeDate ? `?closeDate=${encodeURIComponent(closeDate)}` : '';
      const res = await fetch(`/api/v1/apply-guide${q}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Failed to load Apply or Not guide');
      const data = json.data;
      setApplyGuideCache((prev) => ({
        ...prev,
        [cacheKey]: data,
        [data.selectedClosingDate]: data,
      }));
      setActiveApplyDate(data.selectedClosingDate || closeDate);
      return data;
    } catch (err) {
      setApplyError(err.message);
      return null;
    } finally {
      setLoadingApplyDate(false);
    }
  };

  const loadIpos = async () => {
    setLoadingIpos(true);
    setIpoError('');
    try {
      const res = await fetch('/api/v1/ipos');
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Failed to load live IPO feed');
      setIpos(json.data.ipos || []);
      setCounts(json.data.counts || { open: 0, upcoming: 0, closed: 0, total: 0 });
    } catch (err) {
      setIpoError(err.message);
    } finally {
      setLoadingIpos(false);
    }
  };

  useEffect(() => {
    loadIpos();
    // Silently pre-warm Apply-or-Not section in background so tab switching is instant
    fetchApplyGuide().catch(() => {});
  }, []);

  useEffect(() => {
    let unsubWatch = null;
    let unsubHist = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubWatch?.();
      unsubHist?.();
      unsubWatch = null;
      unsubHist = null;
      setUser(currentUser);
      setWatchlistError('');

      if (!currentUser) {
        setWatchlist([]);
        setHistory([]);
        setSnapshotCount(0);
        return;
      }

      fetchPublicIpoSnapshots().then((s) => setSnapshotCount(s.length)).catch(() => {});

      unsubWatch = subscribeUserWatchlist(
        currentUser.uid,
        (items) => setWatchlist(items),
        (err) => setWatchlistError(err.message)
      );
      unsubHist = subscribeUserAllotmentHistory(
        currentUser.uid,
        (items) => setHistory(items),
        () => {}
      );
    });

    return () => {
      unsubWatch?.();
      unsubHist?.();
      unsubAuth();
    };
  }, []);

  const handleInspectIpo = async (ipo) => {
    setDetailLoading(true);
    setSelectedIpoDetail(null);
    try {
      const res = await fetch(
        `/api/v1/ipos/${encodeURIComponent(ipo.symbol)}?series=${encodeURIComponent(ipo.series || 'EQ')}`
      );
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Failed to inspect IPO');
      setSelectedIpoDetail(json.data);
    } catch (err) {
      setIpoError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-lockup">
            <div className="brand-mark">IPO</div>
            <div>
              <div className="brand-title">IPO Analytics India</div>
              <div className="brand-sub">NSE Bidding · Anchor Books · SEBI DRHP · Allotment</div>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'live' ? 'active' : ''}`}
              onClick={() => setActiveTab('live')}
            >
              <BarChart3 size={15} /> Live IPOs &amp; Bidding
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'apply' ? 'active' : ''}`}
              onClick={() => setActiveTab('apply')}
            >
              <ShieldCheck size={15} /> Apply or Not &amp; Valuation
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'allotment' ? 'active' : ''}`}
              onClick={() => setActiveTab('allotment')}
            >
              <CheckSquare size={15} /> Batch Allotment ({watchlist.length})
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'api' ? 'active' : ''}`}
              onClick={() => setActiveTab('api')}
            >
              <Smartphone size={15} /> App API (v1)
            </button>
          </nav>

          <div className="auth-controls">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              aria-label="Toggle Dark Mode"
            >
              {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>

            {user ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="badge badge-green">
                  <UserCheck size={13} /> {user.displayName || user.email}
                </span>
                <button type="button" className="btn btn-sm" onClick={() => signOutUser()}>
                  <LogOut size={13} /> Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => signInWithGoogle().catch(() => {})}
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="page-shell">
        <div className="page-header">
          <div>
            <h1>
              {activeTab === 'live' && 'Current & Upcoming Indian IPOs'}
              {activeTab === 'apply' && 'Apply or Not — Institutional & Valuation Intelligence'}
              {activeTab === 'allotment' && 'Batch PAN Allotment & GMP Profit Tracker'}
              {activeTab === 'api' && 'Mobile-App-Ready REST API Reference'}
            </h1>
            <p>
              {activeTab === 'live' &&
                'Live NSE open, upcoming & closed issues, DRHP Retail Quota %, InvestorGain 🔥 ratings, and post-Dec-23 grey market consensus.'}
              {activeTab === 'apply' &&
                'Separate per-IPO decision sections for any closing date (open, upcoming & past) with QIB → HNI → Retail bids, DRHP Retail %, Top-10 Anchor Investors, and SEBI DRHP P/E sensitivity.'}
              {activeTab === 'allotment' &&
                'Unlimited PAN watchlist synced to your account with parallel registrar checks and estimated listing gains.'}
              {activeTab === 'api' && 'Clean JSON endpoints ready for web and mobile clients.'}
            </p>
          </div>
        </div>

        <div className="kpi-strip">
          <div className="kpi-box">
            <div className="kpi-label">Open IPOs (NSE)</div>
            <div className="kpi-value mono" style={{ color: 'var(--green)' }}>
              {counts.open}
            </div>
            <div className="kpi-meta">Live QIB · HNI · Retail bids</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Upcoming &amp; Pipeline</div>
            <div className="kpi-value mono">{counts.upcoming}</div>
            <div className="kpi-meta">NSE + SEBI DRHP tracked</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Closed / Allotment</div>
            <div className="kpi-value mono">{counts.closed}</div>
            <div className="kpi-meta">{snapshotCount > 0 ? `${snapshotCount} archived analyses` : 'Past subscriptions & PAN checks'}</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Saved PAN Watchlist</div>
            <div className="kpi-value mono" style={{ color: 'var(--brand)' }}>
              {watchlist.length}
            </div>
            <div className="kpi-meta">Unlimited PANs supported</div>
          </div>
        </div>

        {ipoError && (
          <div className="alert alert-danger" style={{ marginBottom: 16 }}>
            {ipoError}
          </div>
        )}

        {activeTab === 'live' && (
          <LiveIpoExplorer
            ipos={ipos}
            loading={loadingIpos}
            onRefresh={loadIpos}
            onInspectIpo={handleInspectIpo}
            selectedIpoDetail={selectedIpoDetail}
            detailLoading={detailLoading}
            onCloseDetail={() => setSelectedIpoDetail(null)}
          />
        )}

        {activeTab === 'apply' && (
          <ApplyOrNotSection
            guide={applyGuideCache[activeApplyDate] || applyGuideCache['__DEFAULT__'] || null}
            selectedDate={activeApplyDate}
            loading={loadingApplyDate}
            error={applyError}
            onSelectDate={fetchApplyGuide}
          />
        )}

        {activeTab === 'allotment' && (
          <BatchAllotmentSection
            user={user}
            watchlist={watchlist}
            watchlistError={watchlistError}
            history={history}
            ipos={ipos}
            standaloneUrl={standaloneUrl}
          />
        )}

        {activeTab === 'api' && <MobileApiDocsSection />}
      </main>
    </div>
  );
}
