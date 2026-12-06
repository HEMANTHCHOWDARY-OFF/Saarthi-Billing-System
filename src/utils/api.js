import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { constructReceiptData } from '../../shared/billing.js';

const RECEIPTS_COLLECTION = 'receipts';
const PROPERTIES_COLLECTION = 'properties';
const LOCAL_PROPERTIES_KEY = 'saarthi_properties_fallback_v1';
const localPropertyListeners = new Set();

function isPermissionDenied(err) {
  const code = err?.code || '';
  const msg = (err?.message || '').toLowerCase();
  return code === 'permission-denied' || msg.includes('insufficient permissions');
}

function readLocalProperties() {
  try {
    const raw = localStorage.getItem(LOCAL_PROPERTIES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      : [];
  } catch {
    return [];
  }
}

function writeLocalProperties(list) {
  const sorted = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  try {
    localStorage.setItem(LOCAL_PROPERTIES_KEY, JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors
  }
  localPropertyListeners.forEach((cb) => cb(sorted));
  return sorted;
}

function requireAuth() {
  if (!auth.currentUser) {
    throw new Error('Authentication required. Please sign in.');
  }
}

function buildReceiptData(id, payload, existing = null) {
  return constructReceiptData(id, payload, existing, {
    preserveEmptyPaymentMethod: existing?.source === 'admin_api',
  });
}

export function nextReceiptNumberFromList(receipts) {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `SG-${ym}-`;
  const matching = receipts
    .map((r) => r.receipt_number)
    .filter((n) => typeof n === 'string' && n.startsWith(prefix))
    .sort()
    .reverse();

  let nextSeq = 1;
  if (matching.length > 0) {
    const num = parseInt(matching[0].split('-')[2], 10);
    if (!Number.isNaN(num)) nextSeq = num + 1;
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export function computeStatsFromReceipts(all) {
  const today = new Date().toISOString().slice(0, 10);
  return {
    totalReceipts: all.length,
    todaysReceipts: all.filter((r) => r.receipt_date === today).length,
    totalBillingAmount: round2(
      all.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0)
    ),
    totalAmountReceived: round2(
      all.reduce((sum, r) => sum + (Number(r.advance_amount) || 0), 0)
    ),
    totalAmountPending: round2(
      all.reduce((sum, r) => sum + (Number(r.balance_due) || 0), 0)
    ),
    totalEarnings: round2(
      all.reduce((sum, r) => sum + (Number(r.earning_amount) || 0), 0)
    ),
    recentReceipts: all.slice(0, 6),
  };
}

export function filterReceipts(list, { search = '', status = '', date = '' } = {}) {
  let filtered = list;
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.receipt_number?.toLowerCase().includes(q) ||
        r.customer_name?.toLowerCase().includes(q) ||
        r.hotel_name?.toLowerCase().includes(q) ||
        r.customer_phone?.toLowerCase().includes(q)
    );
  }
  if (status && status !== 'All') {
    filtered = filtered.filter((r) => r.payment_status === status);
  }
  if (date) {
    filtered = filtered.filter((r) => r.receipt_date === date);
  }
  return filtered;
}

async function fetchAllReceiptsFromFirestore() {
  requireAuth();
  const q = query(collection(db, RECEIPTS_COLLECTION), orderBy('created_at', 'desc'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const api = {
  subscribeReceipts: (onData, onError) => {
    if (!auth.currentUser) {
      if (onError) onError(new Error('Authentication required. Please sign in.'));
      return () => {};
    }
    const q = query(collection(db, RECEIPTS_COLLECTION), orderBy('created_at', 'desc'));
    return onSnapshot(
      q,
      (snapshot) => {
        const all = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        onData(all);
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  },

  getStats: async () => {
    const all = await fetchAllReceiptsFromFirestore();
    return computeStatsFromReceipts(all);
  },

  getNextReceiptNumber: async () => {
    const all = await fetchAllReceiptsFromFirestore();
    return { receiptNumber: nextReceiptNumberFromList(all) };
  },

  listReceipts: async ({ search = '', status = '', date = '' } = {}) => {
    const all = await fetchAllReceiptsFromFirestore();
    return { receipts: filterReceipts(all, { search, status, date }) };
  },

  createReceipt: async (payload, options = {}) => {
    requireAuth();
    const idToken = await auth.currentUser.getIdToken();
    const idempotencyKey =
      options.idempotencyKey ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

    const response = await fetch('/api/manual/receipts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || !data?.receipt) {
      const err = new Error(
        data?.message || data?.error || 'Failed to save receipt. Please try again.'
      );
      err.code = data?.code;
      err.status = response.status;
      err.fieldErrors = data?.field_errors;
      throw err;
    }

    return {
      receipt: data.receipt,
      replayed: Boolean(data.replayed),
    };
  },

  updateReceipt: async (id, payload) => {
    requireAuth();
    const docRef = doc(db, RECEIPTS_COLLECTION, id);
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      throw new Error('Receipt not found in database.');
    }

    const existing = { id: existingSnap.id, ...existingSnap.data() };
    const receipt = buildReceiptData(id, payload, existing);
    await setDoc(docRef, receipt, { merge: true });
    return { receipt };
  },

  updateReceiptEarning: async (id, earningAmount) => {
    requireAuth();
    const docRef = doc(db, RECEIPTS_COLLECTION, id);
    const cleaned = Math.max(0, round2(Number(earningAmount) || 0));
    await setDoc(
      docRef,
      { earning_amount: cleaned, updated_at: new Date().toISOString() },
      { merge: true }
    );
    return { ok: true, earning_amount: cleaned };
  },

  deleteReceipt: async (id) => {
    requireAuth();
    await deleteDoc(doc(db, RECEIPTS_COLLECTION, id));
    return { ok: true };
  },

  subscribeProperties: (onData, onError) => {
    if (!auth.currentUser) {
      if (onError) onError(new Error('Authentication required. Please sign in.'));
      return () => {};
    }
    let usingLocalFallback = false;
    const localHandler = (list) => {
      if (usingLocalFallback) onData(list);
    };
    localPropertyListeners.add(localHandler);

    const q = query(collection(db, PROPERTIES_COLLECTION));
    const unsubscribeFirestore = onSnapshot(
      q,
      (snapshot) => {
        usingLocalFallback = false;
        const list = snapshot.docs
          .map((docSnap) => ({
            id: docSnap.id,
            ...docSnap.data(),
          }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        onData(list);
      },
      (err) => {
        if (isPermissionDenied(err)) {
          usingLocalFallback = true;
          onData(readLocalProperties());
          if (onError) {
            onError(
              new Error(
                'Properties are saved locally in this browser. To sync across devices, publish the updated firestore.rules in Firebase Console.'
              )
            );
          }
        } else if (onError) {
          onError(err);
        }
      }
    );

    return () => {
      localPropertyListeners.delete(localHandler);
      unsubscribeFirestore();
    };
  },

  createProperty: async (payload) => {
    requireAuth();
    const now = new Date().toISOString();
    const name = String(payload.name || '').trim();
    const phone = String(payload.phone || '').trim();
    const address = String(payload.address || '').trim();
    const type = payload.type === 'Homestay' ? 'Homestay' : 'Hotel';

    if (!name) throw new Error('Property name is required.');
    if (!phone) throw new Error('Property phone number is required.');

    const docRef = doc(collection(db, PROPERTIES_COLLECTION));
    const property = {
      id: docRef.id,
      name,
      type,
      phone,
      address,
      created_at: now,
      updated_at: now,
    };

    try {
      await setDoc(docRef, property);
      return { property };
    } catch (err) {
      if (isPermissionDenied(err)) {
        const current = readLocalProperties();
        writeLocalProperties([...current, property]);
        return { property, localOnly: true };
      }
      throw err;
    }
  },

  updateProperty: async (id, payload) => {
    requireAuth();
    const docRef = doc(db, PROPERTIES_COLLECTION, id);
    try {
      const existingSnap = await getDoc(docRef);
      if (!existingSnap.exists()) {
        throw new Error('Property not found in database.');
      }

      const existing = existingSnap.data();
      const name = String(payload.name ?? existing.name ?? '').trim();
      const phone = String(payload.phone ?? existing.phone ?? '').trim();
      const address = String(payload.address ?? existing.address ?? '').trim();
      const type = (payload.type ?? existing.type) === 'Homestay' ? 'Homestay' : 'Hotel';

      if (!name) throw new Error('Property name is required.');
      if (!phone) throw new Error('Property phone number is required.');

      const updated = {
        ...existing,
        id,
        name,
        type,
        phone,
        address,
        updated_at: new Date().toISOString(),
      };

      await setDoc(docRef, updated, { merge: true });
      return { property: updated };
    } catch (err) {
      if (isPermissionDenied(err)) {
        const current = readLocalProperties();
        const existing = current.find((p) => p.id === id);
        if (!existing) throw new Error('Property not found.');
        const name = String(payload.name ?? existing.name ?? '').trim();
        const phone = String(payload.phone ?? existing.phone ?? '').trim();
        const address = String(payload.address ?? existing.address ?? '').trim();
        const type = (payload.type ?? existing.type) === 'Homestay' ? 'Homestay' : 'Hotel';
        if (!name) throw new Error('Property name is required.');
        if (!phone) throw new Error('Property phone number is required.');
        const updated = {
          ...existing,
          id,
          name,
          type,
          phone,
          address,
          updated_at: new Date().toISOString(),
        };
        writeLocalProperties(current.map((p) => (p.id === id ? updated : p)));
        return { property: updated, localOnly: true };
      }
      throw err;
    }
  },

  deleteProperty: async (id) => {
    requireAuth();
    try {
      await deleteDoc(doc(db, PROPERTIES_COLLECTION, id));
      return { ok: true };
    } catch (err) {
      if (isPermissionDenied(err)) {
        const current = readLocalProperties();
        writeLocalProperties(current.filter((p) => p.id !== id));
        return { ok: true, localOnly: true };
      }
      throw err;
    }
  },
};
