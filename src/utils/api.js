import { calculateBillingSummary } from './format';

const STORAGE_KEY = 'saarthi_guide_receipts';

function readLocalReceipts() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalReceipts(receipts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(receipts));
  } catch {
    // ignore storage quota errors
  }
}

function upsertLocalReceipt(receipt) {
  const list = readLocalReceipts().filter((r) => r.id !== receipt.id);
  list.unshift(receipt);
  writeLocalReceipts(list);
}

function removeLocalReceipt(id) {
  writeLocalReceipts(readLocalReceipts().filter((r) => r.id !== id));
}

function generateLocalReceiptNumber() {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `SG-${ym}-`;
  const existing = readLocalReceipts()
    .map((r) => r.receipt_number)
    .filter((n) => typeof n === 'string' && n.startsWith(prefix))
    .sort()
    .reverse();

  let nextSeq = 1;
  if (existing.length > 0) {
    const num = parseInt(existing[0].split('-')[2], 10);
    if (!Number.isNaN(num)) nextSeq = num + 1;
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('Backend API returned non-JSON response');
    err.status = 404;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function isBackendUnavailable(err) {
  return !err?.status || err.status === 404 || err.status >= 500;
}

export const api = {
  getStats: async () => {
    try {
      const data = await request('/api/stats');
      if (Array.isArray(data.recentReceipts) && data.recentReceipts.length > 0) {
        const existing = readLocalReceipts();
        const byId = new Map(existing.map((r) => [r.id, r]));
        for (const r of data.recentReceipts) byId.set(r.id, r);
        writeLocalReceipts(
          Array.from(byId.values()).sort((a, b) =>
            String(b.created_at || '').localeCompare(String(a.created_at || ''))
          )
        );
      }
      return data;
    } catch {
      const all = readLocalReceipts();
      const today = new Date().toISOString().slice(0, 10);
      return {
        totalReceipts: all.length,
        todaysReceipts: all.filter((r) => r.receipt_date === today).length,
        totalBillingAmount: all.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0),
        recentReceipts: all.slice(0, 6),
      };
    }
  },

  getNextReceiptNumber: async () => {
    try {
      return await request('/api/receipts/next-number');
    } catch {
      return { receiptNumber: generateLocalReceiptNumber() };
    }
  },

  listReceipts: async ({ search = '', status = '', date = '' } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status && status !== 'All') params.set('status', status);
    if (date) params.set('date', date);
    const qs = params.toString();

    try {
      const data = await request(`/api/receipts${qs ? `?${qs}` : ''}`);
      if (!search && (!status || status === 'All') && !date && Array.isArray(data.receipts)) {
        writeLocalReceipts(data.receipts);
      }
      return data;
    } catch {
      let list = readLocalReceipts();
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (r) =>
            r.receipt_number?.toLowerCase().includes(q) ||
            r.customer_name?.toLowerCase().includes(q) ||
            r.hotel_name?.toLowerCase().includes(q) ||
            r.customer_phone?.toLowerCase().includes(q)
        );
      }
      if (status && status !== 'All') {
        list = list.filter((r) => r.payment_status === status);
      }
      if (date) {
        list = list.filter((r) => r.receipt_date === date);
      }
      return { receipts: list };
    }
  },

  createReceipt: async (payload) => {
    try {
      const data = await request('/api/receipts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (data.receipt) upsertLocalReceipt(data.receipt);
      return data;
    } catch (err) {
      if (!isBackendUnavailable(err)) {
        throw err;
      }
      const now = new Date().toISOString();
      const summary = calculateBillingSummary(payload);
      const rooms = Array.isArray(payload.rooms) ? payload.rooms : [];
      const receipt = {
        ...payload,
        id: crypto.randomUUID(),
        receipt_number: payload.receipt_number || generateLocalReceiptNumber(),
        num_rooms: rooms.reduce((sum, r) => sum + (Number(r.count) || 1), 0) || payload.num_rooms || 1,
        room_type: rooms.map((r) => `${r.count}x ${r.room_type || 'Room'}`).join(', '),
        subtotal: summary.subtotal,
        discount: summary.discount,
        total_amount: summary.totalAmount,
        advance_amount: summary.advanceAmount,
        balance_due: summary.balanceDue,
        created_at: now,
        updated_at: now,
      };
      upsertLocalReceipt(receipt);
      return { receipt };
    }
  },

  updateReceipt: async (id, payload) => {
    try {
      const data = await request(`/api/receipts/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (data.receipt) upsertLocalReceipt(data.receipt);
      return data;
    } catch (err) {
      if (!isBackendUnavailable(err)) {
        throw err;
      }
      const now = new Date().toISOString();
      const summary = calculateBillingSummary(payload);
      const rooms = Array.isArray(payload.rooms) ? payload.rooms : [];
      const receipt = {
        ...payload,
        id,
        num_rooms: rooms.reduce((sum, r) => sum + (Number(r.count) || 1), 0) || payload.num_rooms || 1,
        room_type: rooms.map((r) => `${r.count}x ${r.room_type || 'Room'}`).join(', '),
        subtotal: summary.subtotal,
        discount: summary.discount,
        total_amount: summary.totalAmount,
        advance_amount: summary.advanceAmount,
        balance_due: summary.balanceDue,
        updated_at: now,
      };
      upsertLocalReceipt(receipt);
      return { receipt };
    }
  },

  deleteReceipt: async (id) => {
    try {
      const data = await request(`/api/receipts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      removeLocalReceipt(id);
      return data;
    } catch {
      removeLocalReceipt(id);
      return { ok: true };
    }
  },
};
