import test from 'node:test';
import assert from 'node:assert/strict';
import { getAdminFirestore } from '../lib/server/firebaseAdmin.js';
import { getKolkataYearMonth } from '../lib/server/dates.js';
import {
  batchLookupIntegrationReceipts,
  createIntegrationInvoice,
  createManualReceipt,
  getIntegrationReceiptById,
  validateAndPreviewIntegrationInvoice,
} from '../lib/server/receiptService.js';
import { constructReceiptData } from '../shared/billing.js';

const EMULATOR_HOST = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();

test(
  'Real Firestore Emulator: atomic numbering, concurrency, retries, counter init, historical compat, deletion, preview consistency',
  {
    skip: !EMULATOR_HOST
      ? 'Set FIRESTORE_EMULATOR_HOST to execute against Firestore Emulator'
      : false,
  },
  async () => {
    delete globalThis.__SAARTHI_TEST_FIRESTORE__;
    process.env.FIREBASE_PROJECT_ID =
      process.env.FIREBASE_PROJECT_ID || 'saarthi-billing-system';

    const db = getAdminFirestore();

    async function wipeCollections() {
      for (const colName of [
        'receipts',
        'properties',
        'receipt_counters',
        'idempotency_records',
      ]) {
        const snap = await db.collection(colName).get();
        await Promise.all(snap.docs.map((d) => d.ref.delete()));
      }
    }

    await wipeCollections();

    const ym = getKolkataYearMonth(new Date());
    const prefix = `SG-${ym}-`;

    // 1. Seed historical receipts (including duplicate number & without integration metadata)
    //    to verify monthly counter initialization & historical compatibility
    await db.collection('receipts').doc('hist_legacy_1').set({
      id: 'hist_legacy_1',
      receipt_number: `${prefix}0004`,
      receipt_date: '2026-12-01',
      customer_name: 'Legacy Customer',
      customer_phone: '9876543210',
      num_guests: 2,
      hotel_name: 'Legacy Hotel',
      hotel_phone: '9876500000',
      checkin_date: '2026-12-01',
      checkin_time: '12:00',
      checkout_date: '2026-12-02',
      checkout_time: '11:00',
      room_charges: 1000,
      subtotal: 1000,
      discount: 0,
      total_amount: 1000,
      advance_amount: 1000,
      balance_due: 0,
      earning_amount: 100,
      payment_method: 'Cash',
      payment_status: 'Paid',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    });
    await db.collection('receipts').doc('hist_legacy_dup').set({
      id: 'hist_legacy_dup',
      receipt_number: `${prefix}0004`,
      receipt_date: '2026-12-01',
      customer_name: 'Legacy Dup',
      customer_phone: '9876543211',
      num_guests: 1,
      hotel_name: 'Legacy Hotel',
      hotel_phone: '9876500000',
      checkin_date: '2026-12-01',
      checkin_time: '12:00',
      checkout_date: '2026-12-02',
      checkout_time: '11:00',
      room_charges: 500,
      subtotal: 500,
      discount: 0,
      total_amount: 500,
      advance_amount: 500,
      balance_due: 0,
      earning_amount: 50,
      payment_method: 'Cash',
      payment_status: 'Paid',
      created_at: '2026-12-01T01:00:00.000Z',
      updated_at: '2026-12-01T01:00:00.000Z',
    });

    // Verify historical receipt can still be constructed/edited without integration metadata
    const legacySnap = await db.collection('receipts').doc('hist_legacy_1').get();
    const editedLegacy = constructReceiptData(
      'hist_legacy_1',
      { notes: 'Edited legacy note' },
      legacySnap.data()
    );
    await db.collection('receipts').doc('hist_legacy_1').set(editedLegacy, { merge: true });
    assert.equal('external_booking_id' in editedLegacy, false);

    // Seed partner property
    await db.collection('properties').doc('emu_prop_1').set({
      id: 'emu_prop_1',
      name: 'Emulator Residency',
      type: 'Hotel',
      phone: '9876543210',
      address: 'Tirupati',
    });

    const base = {
      external_booking_id: 'notif_1780000000000_emu1',
      external_source: 'saarthi_rooms_admin',
      property_id: 'emu_prop_1',
      customer_name: 'Emulator Guest',
      customer_phone: '9876543210',
      num_guests: 2,
      checkin_date: '2026-12-10',
      checkin_time: '12:00',
      checkout_date: '2026-12-11',
      checkout_time: '11:00',
      rooms: [{ room_type: 'Standard AC', count: 1, charge: 2000 }],
      food_charges: 0,
      service_charges: 0,
      other_charges: 0,
      discount: 0,
      advance_amount: 1000,
      earning_amount: 200,
      payment_method: 'UPI',
      payment_status: 'Partial',
      notes: '',
    };

    // 2. Validate & obtain preview_hash
    const preview = await validateAndPreviewIntegrationInvoice(base);
    assert.equal(preview.valid, true);
    assert.ok(preview.preview_hash);

    // Reject missing preview_hash on new creation
    await assert.rejects(
      () => createIntegrationInvoice(base, 'emu_no_hash'),
      (err) =>
        err.status === 422 &&
        err.code === 'VALIDATION_ERROR' &&
        err.details?.missing_fields?.includes('preview_hash')
    );

    const payloadWithHash = { ...base, preview_hash: preview.preview_hash };

    // 3. Concurrent requests using IDENTICAL Idempotency-Key -> transaction contention & single receipt
    const sameKeyResults = await Promise.all([
      createIntegrationInvoice(payloadWithHash, 'emu_same_key'),
      createIntegrationInvoice(payloadWithHash, 'emu_same_key'),
      createIntegrationInvoice(payloadWithHash, 'emu_same_key'),
      createIntegrationInvoice(payloadWithHash, 'emu_same_key'),
    ]);
    const uniqueIdsSameKey = new Set(sameKeyResults.map((r) => r.receipt.id));
    assert.equal(uniqueIdsSameKey.size, 1);
    const firstReceipt = sameKeyResults[0].receipt;
    // Counter initialized safely above historical SG-YYYYMM-0004 -> 0005
    assert.equal(firstReceipt.receipt_number, `${prefix}0005`);

    // Historical duplicate records preserved untouched
    const histDupSnap = await db.collection('receipts').doc('hist_legacy_dup').get();
    assert.equal(histDupSnap.data().receipt_number, `${prefix}0004`);

    // 4. Concurrent manual and API receipt creation with DISTINCT keys (transaction retries + unique numbers)
    const manualInput = {
      customer_name: 'Manual Emu',
      customer_phone: '9876543210',
      num_guests: 1,
      hotel_name: 'Walk-in',
      hotel_phone: '9876500000',
      checkin_date: '2026-12-10',
      checkin_time: '12:00',
      checkout_date: '2026-12-11',
      checkout_time: '11:00',
      room_charges: 1000,
    };

    const mixed = await Promise.all([
      createIntegrationInvoice(payloadWithHash, 'emu_diff_1'),
      createIntegrationInvoice(payloadWithHash, 'emu_diff_2'),
      createIntegrationInvoice(payloadWithHash, 'emu_diff_3'),
      createManualReceipt(manualInput, 'emu_manual_1', {
        uid: 'emu_user_1',
        email: 'billing@saarthiguide.com',
      }),
      createManualReceipt(manualInput, 'emu_manual_2', {
        uid: 'emu_user_1',
        email: 'billing@saarthiguide.com',
      }),
    ]);

    const mixedNumbers = mixed.map((r) => r.receipt.receipt_number);
    assert.equal(new Set(mixedNumbers).size, 5);
    assert.deepEqual(
      [...mixedNumbers].sort(),
      [`${prefix}0006`, `${prefix}0007`, `${prefix}0008`, `${prefix}0009`, `${prefix}0010`]
    );

    // 5. Multiple intentional receipts for the same external booking returned in batch lookup
    const lookup = await batchLookupIntegrationReceipts({
      external_source: 'saarthi_rooms_admin',
      external_booking_ids: ['notif_1780000000000_emu1'],
    });
    assert.equal(lookup['notif_1780000000000_emu1'].length, 4);

    // 6. Preview consistency when property details change
    await db.collection('properties').doc('emu_prop_1').update({ phone: '9111111111' });
    await assert.rejects(
      () => createIntegrationInvoice(payloadWithHash, 'emu_stale_preview'),
      (err) =>
        err.status === 409 &&
        err.code === 'PREVIEW_MISMATCH' &&
        err.details?.property?.phone === '9111111111'
    );

    // Idempotent replay STILL succeeds even after property changed or was deleted!
    await db.collection('properties').doc('emu_prop_1').delete();
    const replayAfterDeleteProp = await createIntegrationInvoice(
      payloadWithHash,
      'emu_same_key'
    );
    assert.equal(replayAfterDeleteProp.replayed, true);
    assert.equal(replayAfterDeleteProp.receipt.id, firstReceipt.id);

    // 7. Receipt deletion -> replay returns RECEIPT_DELETED, and number is never reused
    await db.collection('receipts').doc(firstReceipt.id).delete();
    await assert.rejects(
      () => createIntegrationInvoice(payloadWithHash, 'emu_same_key'),
      (err) => err.status === 409 && err.code === 'RECEIPT_DELETED'
    );

    const afterDeleteManual = await createManualReceipt(manualInput, 'emu_manual_3', {
      uid: 'emu_user_1',
      email: 'billing@saarthiguide.com',
    });
    assert.equal(afterDeleteManual.receipt.receipt_number, `${prefix}0011`);

    const single = await getIntegrationReceiptById(
      mixed[0].receipt.id,
      'saarthi_rooms_admin'
    );
    assert.equal(single.id, mixed[0].receipt.id);
  }
);
