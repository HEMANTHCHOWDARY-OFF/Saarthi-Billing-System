import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, 'saarthi_billing.db');

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    receipt_number TEXT UNIQUE NOT NULL,
    receipt_date TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    num_guests INTEGER NOT NULL,
    customer_address TEXT DEFAULT '',
    hotel_name TEXT NOT NULL,
    hotel_phone TEXT NOT NULL,
    hotel_address TEXT DEFAULT '',
    hotel_gst TEXT DEFAULT '',
    checkin_date TEXT NOT NULL,
    checkin_time TEXT NOT NULL,
    checkout_date TEXT NOT NULL,
    checkout_time TEXT NOT NULL,
    num_rooms INTEGER,
    room_type TEXT DEFAULT '',
    rooms_json TEXT DEFAULT '[]',
    room_charges REAL NOT NULL DEFAULT 0,
    food_charges REAL NOT NULL DEFAULT 0,
    service_charges REAL NOT NULL DEFAULT 0,
    other_charges REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    gst_percent REAL NOT NULL DEFAULT 0,
    gst_amount REAL NOT NULL DEFAULT 0,
    subtotal REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    advance_amount REAL NOT NULL DEFAULT 0,
    balance_due REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    payment_status TEXT NOT NULL DEFAULT 'Paid',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_receipts_date ON receipts(receipt_date);
  CREATE INDEX IF NOT EXISTS idx_receipts_created ON receipts(created_at DESC);
`);

try {
  db.exec(`ALTER TABLE receipts ADD COLUMN rooms_json TEXT DEFAULT '[]'`);
} catch {
  // column already exists
}

function hydrateReceipt(row) {
  if (!row) return null;
  let rooms = [];
  try {
    rooms = row.rooms_json ? JSON.parse(row.rooms_json) : [];
  } catch {
    rooms = [];
  }
  if ((!Array.isArray(rooms) || rooms.length === 0) && (row.room_type || row.num_rooms)) {
    rooms = [{ room_type: row.room_type || 'Standard', count: row.num_rooms || 1 }];
  }
  return { ...row, rooms };
}

function normalizeRooms(rooms) {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .map((r) => ({
      room_type: String(r.room_type || '').trim(),
      count: Math.max(1, parseInt(r.count, 10) || 1),
      charge: r.charge === '' || r.charge === null || r.charge === undefined ? null : Math.max(0, Number(r.charge) || 0),
    }))
    .filter((r) => r.room_type || r.count);
}

export function computeBilling(data) {
  const roomCharges = Math.max(0, Number(data.room_charges) || 0);
  const foodCharges = Math.max(0, Number(data.food_charges) || 0);
  const serviceCharges = Math.max(0, Number(data.service_charges) || 0);
  const otherCharges = Math.max(0, Number(data.other_charges) || 0);
  const subtotal = round2(roomCharges + foodCharges + serviceCharges + otherCharges);

  const rawDiscount = Math.max(0, Number(data.discount) || 0);
  const discount = Math.min(rawDiscount, subtotal);
  const totalAmount = round2(Math.max(0, subtotal - discount));

  const rawAdvance = Math.max(0, Number(data.advance_amount) || 0);
  const advanceAmount = Math.min(rawAdvance, totalAmount);
  const balanceDue = round2(Math.max(0, totalAmount - advanceAmount));

  return {
    room_charges: roomCharges,
    food_charges: foodCharges,
    service_charges: serviceCharges,
    other_charges: otherCharges,
    subtotal,
    discount,
    gst_percent: 0,
    gst_amount: 0,
    total_amount: totalAmount,
    advance_amount: advanceAmount,
    balance_due: balanceDue,
  };
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function generateNextReceiptNumber() {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `SG-${ym}-`;
  const rows = db
    .prepare(`SELECT receipt_number FROM receipts WHERE receipt_number LIKE ? ORDER BY receipt_number DESC LIMIT 1`)
    .all(`${prefix}%`);

  let nextSeq = 1;
  if (rows.length > 0) {
    const last = rows[0].receipt_number;
    const parts = last.split('-');
    const num = parseInt(parts[2], 10);
    if (!Number.isNaN(num)) {
      nextSeq = num + 1;
    }
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export function getStats() {
  const today = new Date().toISOString().slice(0, 10);
  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS totalReceipts,
        COALESCE(SUM(total_amount), 0) AS totalBillingAmount,
        COALESCE(SUM(advance_amount), 0) AS totalAmountReceived,
        COALESCE(SUM(balance_due), 0) AS totalAmountPending,
        COALESCE(SUM(CASE WHEN receipt_date = ? THEN 1 ELSE 0 END), 0) AS todaysReceipts
      FROM receipts`
    )
    .get(today);

  const recentReceipts = db
    .prepare(`SELECT * FROM receipts ORDER BY created_at DESC LIMIT 6`)
    .all()
    .map(hydrateReceipt);

  return {
    totalReceipts: Number(totals.totalReceipts) || 0,
    todaysReceipts: Number(totals.todaysReceipts) || 0,
    totalBillingAmount: round2(Number(totals.totalBillingAmount) || 0),
    totalAmountReceived: round2(Number(totals.totalAmountReceived) || 0),
    totalAmountPending: round2(Number(totals.totalAmountPending) || 0),
    recentReceipts,
  };
}

export function listReceipts({ search = '', status = '', date = '' } = {}) {
  const conditions = [];
  const params = [];

  if (search.trim()) {
    const term = `%${search.trim()}%`;
    conditions.push(
      `(receipt_number LIKE ? OR customer_name LIKE ? OR hotel_name LIKE ? OR customer_phone LIKE ?)`
    );
    params.push(term, term, term, term);
  }

  if (status && status !== 'All') {
    conditions.push(`payment_status = ?`);
    params.push(status);
  }

  if (date) {
    conditions.push(`receipt_date = ?`);
    params.push(date);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM receipts ${where} ORDER BY created_at DESC`).all(...params).map(hydrateReceipt);
}

export function getReceiptById(id) {
  return hydrateReceipt(db.prepare(`SELECT * FROM receipts WHERE id = ?`).get(id) || null);
}

export function createReceipt(payload) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const receiptNumber = payload.receipt_number?.trim() || generateNextReceiptNumber();

  const existing = db
    .prepare(`SELECT id FROM receipts WHERE receipt_number = ?`)
    .get(receiptNumber);
  if (existing) {
    const err = new Error(`Receipt number ${receiptNumber} already exists.`);
    err.statusCode = 409;
    throw err;
  }

  const billing = computeBilling(payload);
  const rooms = normalizeRooms(payload.rooms);
  const numRooms =
    rooms.length > 0
      ? rooms.reduce((sum, r) => sum + r.count, 0)
      : payload.num_rooms === '' || payload.num_rooms === null || payload.num_rooms === undefined
      ? null
      : Math.max(1, parseInt(payload.num_rooms, 10) || 1);
  const roomTypeSummary =
    rooms.length > 0
      ? rooms.map((r) => `${r.count}x ${r.room_type || 'Room'}`).join(', ')
      : (payload.room_type || '').trim();

  const stmt = db.prepare(`
    INSERT INTO receipts (
      id, receipt_number, receipt_date,
      customer_name, customer_phone, num_guests, customer_address,
      hotel_name, hotel_phone, hotel_address, hotel_gst,
      checkin_date, checkin_time, checkout_date, checkout_time, num_rooms, room_type, rooms_json,
      room_charges, food_charges, service_charges, other_charges,
      discount, gst_percent, gst_amount, subtotal, total_amount, advance_amount, balance_due,
      payment_method, payment_status, notes, created_at, updated_at
    ) VALUES (
      ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?
    )
  `);

  stmt.run(
    id,
    receiptNumber,
    payload.receipt_date || now.slice(0, 10),
    payload.customer_name.trim(),
    payload.customer_phone.trim(),
    Math.max(1, parseInt(payload.num_guests, 10) || 1),
    (payload.customer_address || '').trim(),
    payload.hotel_name.trim(),
    payload.hotel_phone.trim(),
    (payload.hotel_address || '').trim(),
    '',
    payload.checkin_date,
    payload.checkin_time,
    payload.checkout_date,
    payload.checkout_time,
    numRooms,
    roomTypeSummary,
    JSON.stringify(rooms),
    billing.room_charges,
    billing.food_charges,
    billing.service_charges,
    billing.other_charges,
    billing.discount,
    0,
    0,
    billing.subtotal,
    billing.total_amount,
    billing.advance_amount,
    billing.balance_due,
    payload.payment_method || 'Cash',
    payload.payment_status || 'Paid',
    (payload.notes || '').trim(),
    now,
    now
  );

  return getReceiptById(id);
}

export function updateReceipt(id, payload) {
  const existing = getReceiptById(id);
  if (!existing) {
    return null;
  }

  const now = new Date().toISOString();
  const billing = computeBilling({ ...existing, ...payload });
  const rooms = payload.rooms !== undefined ? normalizeRooms(payload.rooms) : existing.rooms || [];
  const numRooms =
    rooms.length > 0
      ? rooms.reduce((sum, r) => sum + r.count, 0)
      : payload.num_rooms === '' || payload.num_rooms === null
      ? null
      : payload.num_rooms === undefined
      ? existing.num_rooms
      : Math.max(1, parseInt(payload.num_rooms, 10) || 1);
  const roomTypeSummary =
    rooms.length > 0
      ? rooms.map((r) => `${r.count}x ${r.room_type || 'Room'}`).join(', ')
      : (payload.room_type ?? existing.room_type).trim();

  db.prepare(`
    UPDATE receipts SET
      receipt_date = ?,
      customer_name = ?,
      customer_phone = ?,
      num_guests = ?,
      customer_address = ?,
      hotel_name = ?,
      hotel_phone = ?,
      hotel_address = ?,
      hotel_gst = ?,
      checkin_date = ?,
      checkin_time = ?,
      checkout_date = ?,
      checkout_time = ?,
      num_rooms = ?,
      room_type = ?,
      rooms_json = ?,
      room_charges = ?,
      food_charges = ?,
      service_charges = ?,
      other_charges = ?,
      discount = ?,
      gst_percent = ?,
      gst_amount = ?,
      subtotal = ?,
      total_amount = ?,
      advance_amount = ?,
      balance_due = ?,
      payment_method = ?,
      payment_status = ?,
      notes = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    payload.receipt_date ?? existing.receipt_date,
    (payload.customer_name ?? existing.customer_name).trim(),
    (payload.customer_phone ?? existing.customer_phone).trim(),
    Math.max(1, parseInt(payload.num_guests ?? existing.num_guests, 10) || 1),
    (payload.customer_address ?? existing.customer_address).trim(),
    (payload.hotel_name ?? existing.hotel_name).trim(),
    (payload.hotel_phone ?? existing.hotel_phone).trim(),
    (payload.hotel_address ?? existing.hotel_address).trim(),
    '',
    payload.checkin_date ?? existing.checkin_date,
    payload.checkin_time ?? existing.checkin_time,
    payload.checkout_date ?? existing.checkout_date,
    payload.checkout_time ?? existing.checkout_time,
    numRooms,
    roomTypeSummary,
    JSON.stringify(rooms),
    billing.room_charges,
    billing.food_charges,
    billing.service_charges,
    billing.other_charges,
    billing.discount,
    0,
    0,
    billing.subtotal,
    billing.total_amount,
    billing.advance_amount,
    billing.balance_due,
    payload.payment_method ?? existing.payment_method,
    payload.payment_status ?? existing.payment_status,
    (payload.notes ?? existing.notes).trim(),
    now,
    id
  );

  return getReceiptById(id);
}

export function deleteReceipt(id) {
  const result = db.prepare(`DELETE FROM receipts WHERE id = ?`).run(id);
  return result.changes > 0;
}
