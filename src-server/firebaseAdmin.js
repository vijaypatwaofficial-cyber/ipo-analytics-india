import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseConfig = {};
try {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch {
  firebaseConfig = {};
}

let adminApp = null;
let adminAuth = null;
let adminDb = null;

try {
  if (!getApps().length) {
    adminApp = initializeApp({
      projectId: firebaseConfig.projectId || process.env.GOOGLE_CLOUD_PROJECT || 'neat-habitat-93zd3',
    });
  } else {
    adminApp = getApps()[0];
  }
  adminAuth = getAuth(adminApp);
  adminDb = firebaseConfig.firestoreDatabaseId
    ? getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(adminApp);
} catch (err) {
  console.warn('Firebase Admin init warning:', err.message);
}

export function getAdminServices() {
  return { adminApp, adminAuth, adminDb, firebaseConfig };
}

export async function verifyBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !adminAuth) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

const hasServerCreds = Boolean(process.env.K_SERVICE || process.env.GOOGLE_APPLICATION_CREDENTIALS);

export async function persistIpoSnapshot(snapshot) {
  if (!adminDb || !snapshot?.symbol || !hasServerCreds) return false;
  try {
    await Promise.race([
      adminDb
        .collection('ipoSnapshots')
        .doc(snapshot.symbol)
        .set(
          {
            symbol: String(snapshot.symbol).slice(0, 32),
            companyName: String(snapshot.companyName || snapshot.symbol).slice(0, 160),
            status: String(snapshot.status || 'Open').slice(0, 24),
            closeDate: String(snapshot.closeDate || '').slice(0, 32),
            upperBand: Number(snapshot.upperBand || 0),
            avgGmpInr: Number(snapshot.avgGmpInr || 0),
            fireRating: Number(snapshot.fireRating || 0),
            verdict: String(snapshot.verdict || '').slice(0, 60),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        ),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function readRecentIpoSnapshots(limitCount = 30) {
  if (!adminDb || !hasServerCreds) return [];
  try {
    const snap = await Promise.race([
      adminDb.collection('ipoSnapshots').limit(limitCount).get(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
    ]);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}
