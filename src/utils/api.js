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
};
