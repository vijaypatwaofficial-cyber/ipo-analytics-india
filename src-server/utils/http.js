const cache = new Map();

export const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/json,text/plain,*/*',
  'Accept-Language': 'en-US,en;q=0.9',
};

export async function fetchWithTimeout(url, options = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: { ...BROWSER_HEADERS, ...(options.headers || {}) },
      signal: controller.signal,
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function cachedFetchText(key, ttlMs, fn, shouldCache = null) {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) {
    return { value: hit.value, cacheHit: true };
  }
  if (hit && hit.promise) {
    const value = await hit.promise;
    return { value, cacheHit: true };
  }
  const promise = (async () => {
    const val = await fn();
    const effectiveTtl = shouldCache && !shouldCache(val) ? Math.min(ttlMs, 5000) : ttlMs;
    cache.set(key, { value: val, expiresAt: Date.now() + effectiveTtl });
    return val;
  })();
  cache.set(key, { promise, expiresAt: hit ? hit.expiresAt : 0 });
  try {
    const value = await promise;
    return { value, cacheHit: false };
  } catch (err) {
    cache.delete(key);
    throw err;
  }
}

export function normalizeCompanyName(name = '') {
  return String(name)
    .toLowerCase()
    .replace(/&amp;/g, 'and')
    .replace(/&/g, ' and ')
    .replace(/\b(limited|ltd|private|pvt|india|nse|bse|sme|emerge|ipo|invit|trust|corp|inc|the)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function tokenMatchScore(a, b) {
  const na = normalizeCompanyName(a);
  const nb = normalizeCompanyName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1.0;
  if (na.includes(nb) || nb.includes(na)) return 0.92;
  const ta = new Set(na.split(' ').filter((t) => t.length > 1));
  const tb = new Set(nb.split(' ').filter((t) => t.length > 1));
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  for (const t of ta) {
    if (tb.has(t)) common++;
  }
  return common / Math.max(ta.size, tb.size);
}

export function parseNumber(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[₹,\s%xX+]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === 'NA' || cleaned === 'N/A') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseCroreValue(raw) {
  if (!raw) return null;
  const m = String(raw).replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}
