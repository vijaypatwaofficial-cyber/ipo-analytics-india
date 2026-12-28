import React, { useEffect, useState } from 'react';
import { Code2, ExternalLink, Smartphone } from 'lucide-react';

export default function MobileApiDocsSection() {
  const [docs, setDocs] = useState(null);
  const [previewJson, setPreviewJson] = useState('');
  const [loadingUrl, setLoadingUrl] = useState('');

  useEffect(() => {
    fetch('/api/v1/docs')
      .then((r) => r.json())
      .then(setDocs)
      .catch(() => {});
  }, []);

  const testEndpoint = async (epPath) => {
    const resolved = epPath.replace(':symbol', 'OSWALCABLE').split('?')[0];
    setLoadingUrl(resolved);
    try {
      const res = await fetch(resolved);
      const data = await res.json();
      setPreviewJson(JSON.stringify(data, null, 2).slice(0, 6000));
    } catch (err) {
      setPreviewJson(`Error: ${err.message}`);
    } finally {
      setLoadingUrl('');
    }
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="surface surface-pad">
        <h2 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: 19, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Smartphone size={18} color="var(--brand)" /> API-First Architecture for Upcoming Mobile App
        </h2>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          All data pipelines expose versioned REST JSON endpoints under <code>/api/v1/*</code> with CORS enabled, so your Flutter, React Native, or Android/iOS mobile app can connect directly without duplicating scraping or valuation logic.
        </p>
      </div>

      <div className="surface surface-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 className="section-heading" style={{ margin: 0 }}>
            <Code2 size={16} /> Available REST Endpoints ({docs?.info?.version || '1.0.0'})
          </h3>
          <a href="/api/v1/docs" target="_blank" rel="noopener noreferrer" className="btn btn-sm">
            Raw OpenAPI JSON <ExternalLink size={12} />
          </a>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Method</th>
                <th>Endpoint</th>
                <th>Description</th>
                <th>Test Live</th>
              </tr>
            </thead>
            <tbody>
              {(docs?.endpoints || []).map((ep, idx) => (
                <tr key={idx}>
                  <td>
                    <span className={`badge ${ep.method === 'POST' ? 'badge-amber' : 'badge-green'} mono`}>
                      {ep.method}
                    </span>
                  </td>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {ep.path}
                  </td>
                  <td style={{ fontSize: 13 }}>{ep.summary}</td>
                  <td>
                    {ep.method === 'GET' ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(loadingUrl)}
                        onClick={() => testEndpoint(ep.path)}
                      >
                        Run GET
                      </button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Use Allotment tab</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {previewJson && (
        <div className="surface surface-pad">
          <h4 className="section-heading">Live JSON Response Preview</h4>
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 14,
              background: '#0f172a',
              color: '#e2e8f0',
              borderRadius: 8,
              overflowX: 'auto',
              fontSize: 12,
              maxHeight: 360,
            }}
          >
            {previewJson}
          </pre>
        </div>
      )}
    </div>
  );
}
