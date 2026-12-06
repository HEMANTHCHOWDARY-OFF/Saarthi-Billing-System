import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PassThrough } from 'node:stream';
import { createApiServer } from '../scripts/dev-api.js';

/**
 * In-memory Firestore & Auth test double for isolated HTTP contract testing
 * when Firebase Emulator is not running locally.
 * NOTE: This validates HTTP handlers, routing, auth, validation, idempotency,
 * and transaction call structure, NOT real Cloud Firestore network concurrency.
 */
function createInMemoryFirestore() {
  const collections = new Map();

  function getCol(name) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  }

  function makeSnap(id, data) {
    return {
      id,
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : structuredClone(data)),
    };
  }

  function makeDocRef(colName, id) {
    return {
      _colName: colName,
      id,
      async get() {
        return makeSnap(id, getCol(colName).get(id));
      },
      async set(data) {
        getCol(colName).set(id, structuredClone(data));
      },
      async update(patch) {
        const cur = getCol(colName).get(id);
        if (!cur) throw new Error('Not found');
        getCol(colName).set(id, { ...cur, ...structuredClone(patch) });
      },
      async delete() {
        getCol(colName).delete(id);
      },
    };
  }

  function makeQuery(colName, filters = []) {
    return {
      where(field, op, value) {
        return makeQuery(colName, [...filters, { field, op, value }]);
      },
      async get() {
        const docs = [];
        for (const [id, data] of getCol(colName).entries()) {
          let match = true;
          for (const f of filters) {
            const val = data[f.field];
            if (f.op === '==' && val !== f.value) match = false;
            if (f.op === '>=' && !(val >= f.value)) match = false;
            if (f.op === '<' && !(val < f.value)) match = false;
            if (f.op === 'in' && (!Array.isArray(f.value) || !f.value.includes(val))) {
              match = false;
            }
          }
          if (match) docs.push(makeSnap(id, data));
        }
        return { docs };
      },
    };
  }

  return {
    _collections: collections,
    collection(name) {
      return {
        doc(id) {
          const docId = id || `doc_${crypto.randomBytes(6).toString('hex')}`;
          return makeDocRef(name, docId);
        },
        where(field, op, value) {
          return makeQuery(name, [{ field, op, value }]);
        },
        async get() {
          return makeQuery(name).get();
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(refOrQuery) {
          return refOrQuery.get();
        },
        set(ref, data) {
          getCol(ref._colName).set(ref.id, structuredClone(data));
        },
        update(ref, patch) {
          const cur = getCol(ref._colName).get(ref.id);
          if (!cur) throw new Error('Not found');
          getCol(ref._colName).set(ref.id, { ...cur, ...structuredClone(patch) });
        },
      };
      return fn(tx);
    },
  };
}

function createMockAuth() {
  return {
    async verifyIdToken(token) {
      if (token === 'valid-user-token') {
        return {
          uid: 'user_123',
          email: 'billing@saarthiguide.com',
          firebase: { sign_in_provider: 'password' },
        };
      }
      throw new Error('Invalid token');
    },
    async getUser(uid) {
      if (uid === 'user_123') {
        return {
          uid: 'user_123',
          email: 'billing@saarthiguide.com',
          disabled: false,
          customClaims: {},
        };
      }
      throw new Error('Not found');
    },
  };
}

const API_SECRET = 'test-integration-secret-placeholder-32chars';

async function startTestServer() {
  process.env.NODE_ENV = 'test';
  process.env.BILLING_API_SECRET = API_SECRET;
  const db = createInMemoryFirestore();
  globalThis.__SAARTHI_TEST_FIRESTORE__ = db;
  globalThis.__SAARTHI_TEST_AUTH__ = createMockAuth();

  await db.collection('properties').doc('prop_1').set({
    id: 'prop_1',
    name: 'Sample Residency',
    type: 'Hotel',
    phone: '9876543210',
    address: 'Sample Address',
  });
  await db.collection('properties').doc('prop_2').set({
    id: 'prop_2',
    name: 'Alpha Homestay',
    type: 'Homestay',
    phone: '9876501111',
    address: 'Hill Road',
  });

  const server = createApiServer();
  const [requestListener] = server.listeners('request');

  async function request(urlPath, options = {}) {
    const req = new PassThrough();
    req.method = options.method || 'GET';
    req.url = urlPath;
    req.headers = {};
    for (const [k, v] of Object.entries(options.headers || {})) {
      req.headers[k.toLowerCase()] = v;
    }

    const resHeaders = {};
    const chunks = [];
    let ended = false;
    const res = {
      statusCode: 200,
      setHeader(name, value) {
        resHeaders[name.toLowerCase()] = value;
      },
      getHeader(name) {
        return resHeaders[name.toLowerCase()];
      },
      end(chunk) {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        ended = true;
        resolveResponse();
      },
    };

    let resolveResponse;
    const done = new Promise((resolve) => {
      resolveResponse = resolve;
    });

    const handlerPromise = requestListener(req, res);
    if (options.body !== undefined) {
      req.end(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    } else {
      req.end();
    }

    await Promise.all([handlerPromise, ended ? Promise.resolve() : done]);
    const rawBuffer = Buffer.concat(chunks);

    return {
      status: res.statusCode,
      headers: {
        get: (name) => resHeaders[name.toLowerCase()] || null,
      },
      async json() {
        return JSON.parse(rawBuffer.toString('utf8'));
      },
      async arrayBuffer() {
        return rawBuffer;
      },
    };
  }

  return {
    request,
    db,
    close: async () => {},
  };
}

function basePayload(overrides = {}) {
  return {
    external_booking_id: 'notif_1780000000000_ab12',
    external_source: 'saarthi_rooms_admin',
    property_id: 'prop_1',
    customer_name: 'Sample Customer',
    customer_phone: '9876543210',
    num_guests: 4,
    customer_address: '',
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
    notes: '',
    receipt_date: '2026-12-05',
    ...overrides,
  };
}

test('Full HTTP API contract: auth, properties, validate, preview consistency, idempotency, lookup, PDF, manual', async () => {
  const { request, db, close } = await startTestServer();
  try {
    // 1. Unauthorized properties request
    const unauth = await request('/api/v1/properties');
    assert.equal(unauth.status, 401);
    assert.ok(unauth.headers.get('cache-control').includes('no-store'));

    // 2. Authorized properties retrieval (sorted alphabetically)
    const propsRes = await request('/api/v1/properties', {
      headers: { Authorization: `Bearer ${API_SECRET}` },
    });
    assert.equal(propsRes.status, 200);
    const propsJson = await propsRes.json();
    assert.equal(propsJson.success, true);
    assert.equal(propsJson.properties.length, 2);
    assert.equal(propsJson.properties[0].name, 'Alpha Homestay');
    assert.equal(propsJson.properties[1].name, 'Sample Residency');

    // 3. Invalid content-type & method checks
    const wrongMethod = await request('/api/v1/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_SECRET}` },
    });
    assert.equal(wrongMethod.status, 405);

    const wrongCt = await request('/api/v1/invoices/validate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'text/plain',
      },
      body: '{}',
    });
    assert.equal(wrongCt.status, 415);

    // 4. Validate & preview returns calculated totals + preview_hash without writing
    const valRes = await request('/api/v1/invoices/validate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload()),
    });
    assert.equal(valRes.status, 200);
    const valJson = await valRes.json();
    assert.equal(valJson.valid, true);
    assert.equal(valJson.calculated.total_amount, 2800);
    assert.ok(valJson.preview_hash);
    assert.equal((await db.collection('receipts').get()).docs.length, 0);
    assert.equal((await db.collection('receipt_counters').get()).docs.length, 0);

    // 4b. New external receipt WITHOUT preview_hash is rejected (422 VALIDATION_ERROR)
    const missingHashRes = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_no_hash',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload()),
    });
    assert.equal(missingHashRes.status, 422);
    const missingHashJson = await missingHashRes.json();
    assert.equal(missingHashJson.code, 'VALIDATION_ERROR');
    assert.ok(missingHashJson.missing_fields.includes('preview_hash'));

    // 5. Property change after preview triggers 409 PREVIEW_MISMATCH
    await db.collection('properties').doc('prop_1').update({ phone: '9000000000' });
    const mismatchRes = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_mismatch_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload({ preview_hash: valJson.preview_hash })),
    });
    assert.equal(mismatchRes.status, 409);
    const mismatchJson = await mismatchRes.json();
    assert.equal(mismatchJson.code, 'PREVIEW_MISMATCH');
    assert.equal(mismatchJson.property.phone, '9000000000');
    assert.equal((await db.collection('receipts').get()).docs.length, 0);

    // 6. Re-validate and create receipt (201)
    const val2Res = await request('/api/v1/invoices/validate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload()),
    });
    const val2Json = await val2Res.json();

    const createRes = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_create_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload({ preview_hash: val2Json.preview_hash })),
    });
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    assert.equal(createJson.replayed, false);
    assert.match(createJson.receipt.receipt_number, /^SG-\d{6}-0001$/);
    assert.equal(createJson.receipt.hotel_phone, '9000000000');

    // 7. Delete property AFTER creation — idempotent replay STILL succeeds (200, replayed: true)
    await db.collection('properties').doc('prop_1').delete();
    const replayRes = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_create_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload({ preview_hash: val2Json.preview_hash })),
    });
    assert.equal(replayRes.status, 200);
    const replayJson = await replayRes.json();
    assert.equal(replayJson.replayed, true);
    assert.equal(replayJson.receipt.id, createJson.receipt.id);

    // 8. Same Idempotency-Key with different payload returns 409 IDEMPOTENCY_CONFLICT
    const conflictRes = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_create_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload({ customer_name: 'Different Guest' })),
    });
    assert.equal(conflictRes.status, 409);
    assert.equal((await conflictRes.json()).code, 'IDEMPOTENCY_CONFLICT');

    // 9. Second intentional receipt for the SAME external_booking_id with new Idempotency-Key
    const payload2 = basePayload({
      property_id: 'prop_2',
      rooms: [{ room_type: 'Deluxe AC', count: 1, charge: 1500 }],
      food_charges: 0,
      discount: 0,
      advance_amount: 1500,
      payment_status: 'Paid',
    });
    const valProp2 = await (
      await request('/api/v1/invoices/validate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${API_SECRET}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload2),
      })
    ).json();

    const create2Res = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_create_2',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...payload2, preview_hash: valProp2.preview_hash }),
    });
    assert.equal(create2Res.status, 201);
    const create2Json = await create2Res.json();
    assert.match(create2Json.receipt.receipt_number, /^SG-\d{6}-0002$/);

    // 10. Manual endpoint shares the atomic counter & requires valid Firebase user
    const unauthManual = await request('/api/manual/receipts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'manual_op_1',
      },
      body: JSON.stringify({
        customer_name: 'Manual Guest',
        customer_phone: '9876543210',
        num_guests: 1,
        hotel_name: 'Walk-in Lodge',
        hotel_phone: '9876543211',
        checkin_date: '2026-12-05',
        checkin_time: '12:00',
        checkout_date: '2026-12-06',
        checkout_time: '11:00',
        room_charges: 1000,
      }),
    });
    assert.equal(unauthManual.status, 401);

    const manualRes = await request('/api/manual/receipts', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-user-token',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'manual_op_1',
      },
      body: JSON.stringify({
        customer_name: 'Manual Guest',
        customer_phone: '9876543210',
        num_guests: 1,
        hotel_name: 'Walk-in Lodge',
        hotel_phone: '9876543211',
        checkin_date: '2026-12-05',
        checkin_time: '12:00',
        checkout_date: '2026-12-06',
        checkout_time: '11:00',
        room_charges: 1000,
      }),
    });
    assert.equal(manualRes.status, 201);
    const manualJson = await manualRes.json();
    assert.match(manualJson.receipt.receipt_number, /^SG-\d{6}-0003$/);
    assert.equal(manualJson.receipt.source, 'manual_web');

    // Manual receipt must NOT be accessible via /api/v1/invoices/:id (404)
    const manualLeakCheck = await request(
      `/api/v1/invoices/${manualJson.receipt.id}`,
      { headers: { Authorization: `Bearer ${API_SECRET}` } }
    );
    assert.equal(manualLeakCheck.status, 404);

    // 11. Batch lookup returns both receipts for booking 1 and [] for unknown booking
    const lookupRes = await request('/api/v1/invoices/lookup', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        external_source: 'saarthi_rooms_admin',
        external_booking_ids: ['notif_1780000000000_ab12', 'notif_nonexistent_999'],
      }),
    });
    assert.equal(lookupRes.status, 200);
    const lookupJson = await lookupRes.json();
    assert.equal(lookupJson.results['notif_1780000000000_ab12'].length, 2);
    assert.deepEqual(lookupJson.results['notif_nonexistent_999'], []);

    // 12. Single receipt retrieval & PDF download
    const getRes = await request(`/api/v1/invoices/${createJson.receipt.id}`, {
      headers: { Authorization: `Bearer ${API_SECRET}` },
    });
    assert.equal(getRes.status, 200);
    assert.equal((await getRes.json()).receipt.id, createJson.receipt.id);

    const pdfRes = await request(
      `/api/v1/invoices/${createJson.receipt.id}/pdf?download=1`,
      { headers: { Authorization: `Bearer ${API_SECRET}` } }
    );
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.ok(
      pdfRes.headers
        .get('content-disposition')
        .includes(`attachment; filename="${createJson.receipt.receipt_number}.pdf"`)
    );
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 7).toString('ascii'), '%PDF-1.');

    // 13. Delete receipt 1 -> replay returns RECEIPT_DELETED, lookup excludes it, number not reused
    await db.collection('receipts').doc(createJson.receipt.id).delete();
    const deletedReplay = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_create_1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload({ preview_hash: val2Json.preview_hash })),
    });
    assert.equal(deletedReplay.status, 409);
    assert.equal((await deletedReplay.json()).code, 'RECEIPT_DELETED');

    const create4Res = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_create_4',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...payload2, preview_hash: valProp2.preview_hash }),
    });
    assert.equal(create4Res.status, 201);
    assert.match((await create4Res.json()).receipt.receipt_number, /^SG-\d{6}-0004$/);

    // 14. Batch lookup > 30 IDs chunks cleanly and > 50 IDs returns 422
    const ids35 = Array.from({ length: 35 }, (_, i) => `notif_1780000000000_b${i}`);
    ids35[0] = 'notif_1780000000000_ab12';
    const chunkRes = await request('/api/v1/invoices/lookup', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        external_source: 'saarthi_rooms_admin',
        external_booking_ids: ids35,
      }),
    });
    assert.equal(chunkRes.status, 200);
    const chunkJson = await chunkRes.json();
    assert.equal(Object.keys(chunkJson.results).length, 35);
    assert.equal(chunkJson.results['notif_1780000000000_ab12'].length, 2);

    const ids51 = Array.from({ length: 51 }, (_, i) => `notif_1780000000000_x${i}`);
    const over50Res = await request('/api/v1/invoices/lookup', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        external_source: 'saarthi_rooms_admin',
        external_booking_ids: ids51,
      }),
    });
    assert.equal(over50Res.status, 422);

    // 15. Oversized payload rejected (413)
    const hugeBody = JSON.stringify(basePayload({ notes: 'a'.repeat(120 * 1024) }));
    const tooLargeRes = await request('/api/v1/invoices/validate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: hugeBody,
    });
    assert.equal(tooLargeRes.status, 413);

    // 16. Manual auth allowlist blocks unauthorized email (403)
    process.env.BILLING_ALLOWED_EMAILS = 'admin@saarthiguide.com';
    const forbiddenManual = await request('/api/manual/receipts', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-user-token',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'manual_op_forbidden',
      },
      body: JSON.stringify({
        customer_name: 'Manual Guest',
        customer_phone: '9876543210',
        num_guests: 1,
        hotel_name: 'Walk-in Lodge',
        hotel_phone: '9876543211',
        checkin_date: '2026-12-05',
        checkin_time: '12:00',
        checkout_date: '2026-12-06',
        checkout_time: '11:00',
        room_charges: 1000,
      }),
    });
    assert.equal(forbiddenManual.status, 403);
    delete process.env.BILLING_ALLOWED_EMAILS;
  } finally {
    delete process.env.BILLING_ALLOWED_EMAILS;
    delete globalThis.__SAARTHI_TEST_FIRESTORE__;
    delete globalThis.__SAARTHI_TEST_AUTH__;
    await close();
  }
});

test('Counter initialization scans existing month receipts, handles >4 digit sequences, and detects duplicates without mutating historical records', async () => {
  const { request, db, close } = await startTestServer();
  try {
    const now = new Date();
    const ym = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    })
      .formatToParts(now)
      .reduce((acc, p) => (p.type === 'year' || p.type === 'month' ? acc + p.value : acc), '');
    const prefix = `SG-${ym}-`;

    // Seed historical receipts including a >4 digit sequence and a duplicate number
    await db.collection('receipts').doc('hist_1').set({
      id: 'hist_1',
      receipt_number: `${prefix}9999`,
      created_at: '2026-12-01T00:00:00.000Z',
    });
    await db.collection('receipts').doc('hist_2').set({
      id: 'hist_2',
      receipt_number: `${prefix}10000`,
      created_at: '2026-12-01T01:00:00.000Z',
    });
    await db.collection('receipts').doc('hist_3').set({
      id: 'hist_3',
      receipt_number: `${prefix}9999`,
      created_at: '2026-12-01T02:00:00.000Z',
    });

    const valHist = await (
      await request('/api/v1/invoices/validate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${API_SECRET}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(basePayload()),
      })
    ).json();

    const createRes = await request('/api/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_SECRET}`,
        'Idempotency-Key': 'op_seq_10001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(basePayload({ preview_hash: valHist.preview_hash })),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.receipt.receipt_number, `${prefix}10001`);

    // Historical duplicates preserved untouched
    const hist1 = await db.collection('receipts').doc('hist_1').get();
    const hist3 = await db.collection('receipts').doc('hist_3').get();
    assert.equal(hist1.data().receipt_number, `${prefix}9999`);
    assert.equal(hist3.data().receipt_number, `${prefix}9999`);
  } finally {
    delete globalThis.__SAARTHI_TEST_FIRESTORE__;
    delete globalThis.__SAARTHI_TEST_AUTH__;
    await close();
  }
});
