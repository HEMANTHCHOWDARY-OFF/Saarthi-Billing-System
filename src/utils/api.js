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
import { calculateBillingSummary } from './format';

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

function normalizeRooms(rooms) {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .map((r) => ({
      room_type: String(r.room_type || '').trim(),
      count: Math.max(1, parseInt(r.count, 10) || 1),
      charge:
        r.charge === '' || r.charge === null || r.charge === undefined
          ? null
          : Math.max(0, Number(r.charge) || 0),
    }))
    .filter((r) => r.room_type || r.count);
}

function buildReceiptData(id, payload, existing = null) {
  const now = new Date().toISOString();
  const merged = existing ? { ...existing, ...payload } : payload;
  const summary = calculateBillingSummary(merged);
  const rooms =
    payload.rooms !== undefined
      ? normalizeRooms(payload.rooms)
      : normalizeRooms(existing?.rooms || []);

  const numRooms =
    rooms.length > 0
      ? rooms.reduce((sum, r) => sum + r.count, 0)
      : merged.num_rooms === '' || merged.num_rooms === null || merged.num_rooms === undefined
      ? null
      : Math.max(1, parseInt(merged.num_rooms, 10) || 1);

  const roomTypeSummary =
    rooms.length > 0
      ? rooms.map((r) => `${r.count}x ${r.room_type || 'Room'}`).join(', ')
      : String(merged.room_type || '').trim();

  return {
    id,
    receipt_number: String(merged.receipt_number || '').trim(),
    receipt_date: merged.receipt_date || now.slice(0, 10),
    customer_name: String(merged.customer_name || '').trim(),
    customer_phone: String(merged.customer_phone || '').trim(),
    num_guests: Math.max(1, parseInt(merged.num_guests, 10) || 1),
    customer_address: String(merged.customer_address || '').trim(),
    hotel_name: String(merged.hotel_name || '').trim(),
    hotel_phone: String(merged.hotel_phone || '').trim(),
    hotel_address: String(merged.hotel_address || '').trim(),
    hotel_gst: '',
    checkin_date: merged.checkin_date || '',
    checkin_time: merged.checkin_time || '',
    checkout_date: merged.checkout_date || '',
    checkout_time: merged.checkout_time || '',
    num_rooms: numRooms,
    room_type: roomTypeSummary,
    rooms,
    room_charges: summary.roomCharges,
    food_charges: summary.foodCharges,
    service_charges: summary.serviceCharges,
    other_charges: summary.otherCharges,
    discount: summary.discount,
    gst_percent: 0,
    gst_amount: 0,
    subtotal: summary.subtotal,
    total_amount: summary.totalAmount,
    advance_amount: summary.advanceAmount,
    balance_due: summary.balanceDue,
    earning_amount: Math.max(0, round2(Number(merged.earning_amount) || 0)),
    payment_method: merged.payment_method || 'Cash',
    payment_status: merged.payment_status || 'Paid',
    notes: String(merged.notes || '').trim(),
    created_at: existing?.created_at || now,
    updated_at: now,
  };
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

function getLocalTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeStatsFromReceipts(all) {
  const today = getLocalTodayISO();
  let totalEarnings = 0;
  let totalEarningsReceived = 0;
  let totalEarningsPending = 0;

  for (const r of all) {
    const earning = Number(r.earning_amount) || 0;
    totalEarnings += earning;
    if (r.checkout_date && r.checkout_date <= today) {
      totalEarningsReceived += earning;
    } else {
      totalEarningsPending += earning;
    }
  }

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
    totalEarnings: round2(totalEarnings),
    totalEarningsReceived: round2(totalEarningsReceived),
    totalEarningsPending: round2(totalEarningsPending),
    recentReceipts: all.slice(0, 6),
  };
}

export function getStayStatus(receipt, today = getLocalTodayISO()) {
  const checkin = receipt?.checkin_date || '';
  const checkout = receipt?.checkout_date || '';

  if (checkout && checkout <= today) {
    return 'checked_out';
  }
  if (checkin && checkin > today) {
    return 'upcoming';
  }
  if (checkin && checkin <= today && (!checkout || checkout > today)) {
    return 'checked_in';
  }
  return '';
}

export function filterReceipts(
  list,
  { search = '', status = '', stayStatus = '', hotel = '', date = '' } = {}
) {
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
  if (stayStatus && stayStatus !== 'All') {
    const today = getLocalTodayISO();
    filtered = filtered.filter((r) => getStayStatus(r, today) === stayStatus);
  }
  if (hotel && hotel !== 'All') {
    const target = hotel.trim().replace(/\s+/g, ' ').toLowerCase();
    filtered = filtered.filter(
      (r) => (r.hotel_name || '').trim().replace(/\s+/g, ' ').toLowerCase() === target
    );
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

  createReceipt: async (payload) => {
    requireAuth();
    let receiptNumber = String(payload.receipt_number || '').trim();
    if (!receiptNumber) {
      const next = await api.getNextReceiptNumber();
      receiptNumber = next.receiptNumber;
    } else {
      const dupQuery = query(
        collection(db, RECEIPTS_COLLECTION),
        where('receipt_number', '==', receiptNumber)
      );
      const dupSnap = await getDocs(dupQuery);
      if (!dupSnap.empty) {
        throw new Error(`Receipt number ${receiptNumber} already exists.`);
      }
    }

    const docRef = doc(collection(db, RECEIPTS_COLLECTION));
    const receipt = buildReceiptData(docRef.id, {
      ...payload,
      receipt_number: receiptNumber,
    });

    await setDoc(docRef, receipt);
    return { receipt };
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
