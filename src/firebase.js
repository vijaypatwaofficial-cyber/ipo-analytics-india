import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  query,
  where,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  getDocs,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Normalize 127.0.0.1 to localhost before Firebase Auth popup runs
export function getStandaloneLocalhostUrl() {
  if (typeof window === 'undefined') return 'http://localhost:8080';
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') {
    u.hostname = 'localhost';
    window.location.replace(u.toString());
  }
  return u.toString();
}

if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
  getStandaloneLocalhostUrl();
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId || null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isEmbeddedWebview() {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

export async function signOutUser() {
  return signOut(auth);
}

export function subscribeUserWatchlist(uid, onData, onError) {
  const q = query(collection(db, 'panWatchlist'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'panWatchlist');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export function subscribeUserAllotmentHistory(uid, onData, onError) {
  const q = query(collection(db, 'allotmentHistory'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.checkedAt || '').localeCompare(String(a.checkedAt || '')));
      onData(items.slice(0, 25));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'allotmentHistory');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export async function addPanToWatchlist({ panNumber, label, applicantCategory }) {
  let user = auth.currentUser;
  if (!user) {
    const cred = await signInWithGoogle();
    user = cred.user;
  }
  const cleanPan = String(panNumber || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
    throw new Error('Invalid PAN format. Expected 10 characters like ABCDE1234F.');
  }
  const cleanLabel = String(label || 'Applicant').trim().slice(0, 60) || 'Applicant';
  const cleanCat = ['Retail', 'sNII', 'bNII'].includes(applicantCategory) ? applicantCategory : 'Retail';

  try {
    const ref = await addDoc(collection(db, 'panWatchlist'), {
      ownerId: user.uid,
      panNumber: cleanPan,
      label: cleanLabel,
      applicantCategory: cleanCat,
      createdAt: new Date().toISOString(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'panWatchlist');
  }
}

export async function removePanFromWatchlist(entryId) {
  try {
    await deleteDoc(doc(db, 'panWatchlist', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `panWatchlist/${entryId}`);
  }
}

export async function saveAllotmentCheckClient(record) {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const ref = await addDoc(collection(db, 'allotmentHistory'), {
      ownerId: user.uid,
      ipoSymbol: String(record.ipoSymbol || 'UNKNOWN').slice(0, 32),
      companyName: String(record.companyName || '').slice(0, 160),
      registrarName: String(record.registrarName || '').slice(0, 120),
      totalChecked: Number(record.totalChecked || 0),
      allottedCount: Number(record.allottedCount || 0),
      notAllottedCount: Number(record.notAllottedCount || 0),
      notAppliedCount: Number(record.notAppliedCount || 0),
      estimatedProfitPerLotInr: Number(record.estimatedProfitPerLotInr || 0),
      totalEstimatedProfitInr: Number(record.totalEstimatedProfitInr || 0),
      latencyMs: Number(record.latencyMs || 0),
      resultsJson: JSON.stringify(record.results || []).slice(0, 19500),
      checkedAt: new Date().toISOString(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'allotmentHistory');
  }
}

export async function fetchPublicIpoSnapshots() {
  try {
    const snap = await getDocs(collection(db, 'ipoSnapshots'));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}

export { onAuthStateChanged };
