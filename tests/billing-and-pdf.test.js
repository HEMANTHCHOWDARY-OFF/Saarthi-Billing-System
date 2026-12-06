import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  calculateBillingSummary,
  constructReceiptData,
  validateAndNormalizeIntegrationPayload,
  validateManualReceiptPayload,
} from '../shared/billing.js';
import { buildReceiptPdfDocument } from '../shared/pdfTemplate.js';
import { generateReceiptPdfBuffer } from '../lib/server/pdfNode.js';
import { getKolkataDateStr, getKolkataYearMonth } from '../lib/server/dates.js';
import { verifyBillingApiSecret } from '../lib/server/auth.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function validIntegrationPayload(overrides = {}) {
  return {
    external_booking_id: 'notif_1780000000000_ab12',
    external_source: 'saarthi_rooms_admin',
    property_id: 'prop_1',
    customer_name: 'Sample Guest',
    customer_phone: '9876543210',
    num_guests: 2,
    customer_address: 'Tirupati',
    checkin_date: '2026-12-10',
    checkin_time: '12:00',
    checkout_date: '2026-12-11',
    checkout_time: '11:00',
    rooms: [{ room_type: 'Standard AC', count: 2, charge: 1250 }],
    food_charges: 400,
    service_charges: 0,
    other_charges: 0,
    discount: 100,
    advance_amount: 1000,
    earning_amount: 350,
    payment_method: 'UPI',
    payment_status: 'Partial',
    notes: 'Test booking',
    receipt_date: '2026-12-05',
    ...overrides,
  };
}

test('calculateBillingSummary preserves exact rounding, discount cap, and advance cap', () => {
  const s1 = calculateBillingSummary({
    room_charges: 2500.55,
    food_charges: 400.45,
    service_charges: 100,
    other_charges: 50,
    discount: 151,
    advance_amount: 1000,
  });
  assert.equal(s1.subtotal, 3051);
  assert.equal(s1.discount, 151);
  assert.equal(s1.totalAmount, 2900);
  assert.equal(s1.advanceAmount, 1000);
  assert.equal(s1.balanceDue, 1900);

  // Discount and advance capping
  const s2 = calculateBillingSummary({
    room_charges: 500,
    discount: 900,
    advance_amount: 100,
  });
  assert.equal(s2.subtotal, 500);
  assert.equal(s2.discount, 500);
  assert.equal(s2.totalAmount, 0);
  assert.equal(s2.advanceAmount, 0);
  assert.equal(s2.balanceDue, 0);
});

test('validateAndNormalizeIntegrationPayload validates required fields and rejects conflicts', () => {
  const ok = validateAndNormalizeIntegrationPayload(validIntegrationPayload());
  assert.equal(ok.valid, true);
  assert.equal(ok.calculated.room_charges, 2500);
  assert.equal(ok.calculated.subtotal, 2900);
  assert.equal(ok.calculated.total_amount, 2800);
  assert.equal(ok.calculated.balance_due, 1800);
  assert.equal(ok.calculated.gst_percent, 0);
  assert.equal(ok.calculated.gst_amount, 0);

  // Missing required fields
  const missing = validateAndNormalizeIntegrationPayload({});
  assert.equal(missing.valid, false);
  assert.ok(missing.missing_fields.includes('external_booking_id'));
  assert.ok(missing.missing_fields.includes('property_id'));
  assert.ok(missing.missing_fields.includes('customer_phone'));
  assert.ok(missing.missing_fields.includes('advance_amount'));
  assert.ok(missing.missing_fields.includes('payment_status'));

  // Conflicting room_charges vs itemized room charge
  const conflictRoom = validateAndNormalizeIntegrationPayload(
    validIntegrationPayload({ room_charges: 3000 })
  );
  assert.equal(conflictRoom.valid, false);
  assert.ok(conflictRoom.field_errors.room_charges);

  // Matching room_charges passes
  const matchingRoom = validateAndNormalizeIntegrationPayload(
    validIntegrationPayload({ room_charges: 2500 })
  );
  assert.equal(matchingRoom.valid, true);

  // Payment status / advance mismatch
  const badStatus = validateAndNormalizeIntegrationPayload(
    validIntegrationPayload({ payment_status: 'Paid', advance_amount: 1000 })
  );
  assert.equal(badStatus.valid, false);
  assert.ok(badStatus.field_errors.payment_status);

  // Zero-total invoice rules
  const zeroPaid = validateAndNormalizeIntegrationPayload(
    validIntegrationPayload({
      rooms: [{ room_type: 'Standard AC', count: 1, charge: 0 }],
      room_charges: 0,
      food_charges: 0,
      discount: 0,
      advance_amount: 0,
      payment_status: 'Paid',
      payment_method: '',
    })
  );
  assert.equal(zeroPaid.valid, true);
  assert.equal(zeroPaid.normalized.payment_method, '');

  const zeroPending = validateAndNormalizeIntegrationPayload(
    validIntegrationPayload({
      rooms: [{ room_type: 'Standard AC', count: 1, charge: 0 }],
      room_charges: 0,
      food_charges: 0,
      discount: 0,
      advance_amount: 0,
      payment_status: 'Pending',
      payment_method: '',
    })
  );
  assert.equal(zeroPending.valid, false);
  assert.ok(zeroPending.field_errors.payment_status);

  // Paid advance > 0 requires valid payment_method
  const missingPm = validateAndNormalizeIntegrationPayload(
    validIntegrationPayload({ payment_method: '' })
  );
  assert.equal(missingPm.valid, false);
  assert.ok(missingPm.missing_fields.includes('payment_method'));
});

test('validateManualReceiptPayload preserves manual workflow rules', () => {
  const ok = validateManualReceiptPayload({
    customer_name: 'Walk-in Guest',
    customer_phone: '9876543210',
    num_guests: 2,
    hotel_name: 'Manual Hotel',
    hotel_phone: '9876500000',
    checkin_date: '2026-12-05',
    checkin_time: '12:00',
    checkout_date: '2026-12-06',
    checkout_time: '11:00',
    rooms: [{ room_type: 'Deluxe AC', count: 1, charge: '' }],
    room_charges: 1500,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized.room_charges, 1500);
});

test('constructReceiptData preserves integration metadata on edit and keeps legacy docs clean', () => {
  const existingApi = constructReceiptData(
    'rec_1',
    {
      receipt_number: 'SG-202612-0001',
      customer_name: 'Guest',
      customer_phone: '9876543210',
      hotel_name: 'Hotel A',
      hotel_phone: '9999999999',
      checkin_date: '2026-12-10',
      checkin_time: '12:00',
      checkout_date: '2026-12-11',
      checkout_time: '11:00',
      room_charges: 2000,
      advance_amount: 0,
      payment_method: '',
      payment_status: 'Pending',
      external_booking_id: 'notif_123_abc',
      external_source: 'saarthi_rooms_admin',
      idempotency_key: 'op_1',
      source: 'admin_api',
      property_id: 'prop_1',
    },
    null,
    { preserveEmptyPaymentMethod: true }
  );
  assert.equal(existingApi.payment_method, '');

  const edited = constructReceiptData(
    'rec_1',
    { notes: 'Updated note', earning_amount: 500 },
    existingApi,
    { preserveEmptyPaymentMethod: existingApi.source === 'admin_api' }
  );
  assert.equal(edited.external_booking_id, 'notif_123_abc');
  assert.equal(edited.external_source, 'saarthi_rooms_admin');
  assert.equal(edited.idempotency_key, 'op_1');
  assert.equal(edited.source, 'admin_api');
  assert.equal(edited.property_id, 'prop_1');
  assert.equal(edited.payment_method, '');

  const legacyManual = constructReceiptData('rec_2', {
    receipt_number: 'SG-202612-0002',
    customer_name: 'Manual',
    customer_phone: '9876543210',
    hotel_name: 'Hotel B',
    hotel_phone: '8888888888',
    room_charges: 1000,
  });
  assert.equal('external_booking_id' in legacyManual, false);
  assert.equal('source' in legacyManual, false);
});

test('PDF generation produces valid A4 PDF without earning_amount or fabricated payment_method', () => {
  const unpaidApiReceipt = {
    id: 'r1',
    receipt_number: 'SG-202612-0009',
    receipt_date: '2026-12-05',
    customer_name: 'Test Guest',
    customer_phone: '9876543210',
    num_guests: 3,
    customer_address: 'Bengaluru',
    hotel_name: 'Sample Residency',
    hotel_phone: '9876500000',
    hotel_address: 'Tirupati',
    checkin_date: '2026-12-10',
    checkin_time: '12:00',
    checkout_date: '2026-12-12',
    checkout_time: '11:00',
    num_rooms: 3,
    rooms: [
      { room_type: 'Standard AC', count: 2, charge: 1200 },
      { room_type: 'Deluxe AC', count: 1, charge: 1800 },
    ],
    room_charges: 4200,
    food_charges: 600,
    service_charges: 100,
    other_charges: 50,
    discount: 150,
    subtotal: 4950,
    total_amount: 4800,
    advance_amount: 0,
    balance_due: 4800,
    earning_amount: 774411,
    payment_method: '',
    payment_status: 'Pending',
    source: 'admin_api',
    notes: 'Multi-room test with longer notes to verify clean PDF rendering without crashing.',
  };

  const doc = buildReceiptPdfDocument(unpaidApiReceipt, null);
  const pageContent = doc.internal.pages[1].join('\n');
  assert.ok(pageContent.includes('SG-202612-0009'));
  assert.ok(pageContent.includes('Payment: Not Paid'));
  assert.equal(pageContent.includes('Payment: Cash'), false);
  assert.equal(pageContent.includes('774411'), false);
  assert.equal(pageContent.includes('7,74,411'), false);

  const pdfBuffer = generateReceiptPdfBuffer(unpaidApiReceipt);
  assert.ok(Buffer.isBuffer(pdfBuffer));
  assert.ok(pdfBuffer.length > 1000);
  assert.equal(pdfBuffer.subarray(0, 7).toString('ascii'), '%PDF-1.');
});

test('Asia/Kolkata date helpers handle UTC midnight rollover accurately', () => {
  // 2026-11-30 19:00:00 UTC === 2026-12-01 00:30:00 IST
  const d = new Date('2026-11-30T19:00:00.000Z');
  assert.equal(getKolkataDateStr(d), '2026-12-01');
  assert.equal(getKolkataYearMonth(d), '202612');
});

test('verifyBillingApiSecret fails closed and uses constant-time comparison', () => {
  const prevSecret = process.env.BILLING_API_SECRET;
  try {
    delete process.env.BILLING_API_SECRET;
    assert.throws(
      () => verifyBillingApiSecret({ headers: { authorization: 'Bearer test' } }),
      (err) => err.status === 503 && err.code === 'SERVICE_UNAVAILABLE'
    );

    process.env.BILLING_API_SECRET = 'super-secret-integration-token-123456';
    assert.throws(
      () => verifyBillingApiSecret({ headers: {} }),
      (err) => err.status === 401
    );
    assert.throws(
      () => verifyBillingApiSecret({ headers: { authorization: 'Bearer wrong-secret' } }),
      (err) => err.status === 401
    );
    const ok = verifyBillingApiSecret({
      headers: { authorization: 'Bearer super-secret-integration-token-123456' },
    });
    assert.equal(ok.externalSource, 'saarthi_rooms_admin');
  } finally {
    if (prevSecret === undefined) delete process.env.BILLING_API_SECRET;
    else process.env.BILLING_API_SECRET = prevSecret;
  }
});

test('Built dist/ frontend bundle contains no server secrets or firebase-admin', () => {
  const assetsDir = path.join(ROOT_DIR, 'dist', 'assets');
  if (!fs.existsSync(assetsDir)) {
    return;
  }
  const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    assert.equal(content.includes('BILLING_API_SECRET'), false);
    assert.equal(content.includes('FIREBASE_PRIVATE_KEY'), false);
    assert.equal(content.includes('FIREBASE_CLIENT_EMAIL'), false);
    assert.equal(content.includes('firebase-admin'), false);
  }
});
