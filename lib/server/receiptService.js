import crypto from 'node:crypto';
import {
  ALLOWED_EXTERNAL_SOURCES,
  constructReceiptData,
  validateAndNormalizeIntegrationPayload,
  validateManualReceiptPayload,
} from '../../shared/billing.js';
import { getKolkataDateStr, getKolkataYearMonth } from './dates.js';
import { getAdminFirestore } from './firebaseAdmin.js';
import { ApiError } from './http.js';

const RECEIPTS_COLLECTION = 'receipts';
const PROPERTIES_COLLECTION = 'properties';
const COUNTERS_COLLECTION = 'receipt_counters';
const IDEMPOTENCY_COLLECTION = 'idempotency_records';
const FIRESTORE_IN_LIMIT = 30;

function canonicalizeValue(val) {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  if (typeof val === 'object') {
    const sorted = {};
    for (const key of Object.keys(val).sort()) {
      if (val[key] !== undefined) {
        sorted[key] = canonicalizeValue(val[key]);
      }
    }
    return sorted;
  }
  return val;
}

export function sha256Hex(objOrString) {
  const input =
    typeof objOrString === 'string'
      ? objOrString
      : JSON.stringify(canonicalizeValue(objOrString));
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function computePreviewHash({ property, normalized, calculated }) {
  return sha256Hex({
    property: {
      id: property.id,
      name: property.name,
      type: property.type,
      phone: property.phone,
      address: property.address,
    },
    normalized,
    calculated,
  });
}

function buildPropertySnapshot(docSnap) {
  const data = docSnap.data() || {};
  return {
    id: docSnap.id,
    name: String(data.name || '').trim(),
    type: data.type === 'Homestay' ? 'Homestay' : 'Hotel',
    phone: String(data.phone || '').trim(),
    address: String(data.address || '').trim(),
  };
}

function formatReceiptNumber(prefix, seq) {
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

function parseSequenceFromReceiptNumber(receiptNumber, prefix) {
  if (typeof receiptNumber !== 'string' || !receiptNumber.startsWith(prefix)) {
    return null;
  }
  const suffix = receiptNumber.slice(prefix.length);
  if (!/^\d+$/.test(suffix)) return null;
  const parsed = Number.parseInt(suffix, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function getIdempotencyDocId(namespace, idempotencyKey) {
  return sha256Hex(`${namespace}:${idempotencyKey}`);
}

export async function listAuthoritativeProperties() {
  const db = getAdminFirestore();
  const snapshot = await db.collection(PROPERTIES_COLLECTION).get();
  return snapshot.docs
    .map(buildPropertySnapshot)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function validateAndPreviewIntegrationInvoice(rawBody) {
  const defaultReceiptDate = getKolkataDateStr();
  const validation = validateAndNormalizeIntegrationPayload(rawBody, {
    defaultReceiptDate,
  });

  if (!validation.valid) {
    throw new ApiError(
      422,
      'VALIDATION_ERROR',
      'Please complete the required billing details.',
      {
        missing_fields: validation.missing_fields,
        field_errors: validation.field_errors,
      }
    );
  }

  const db = getAdminFirestore();
  const propSnap = await db
    .collection(PROPERTIES_COLLECTION)
    .doc(validation.normalized.property_id)
    .get();

  if (!propSnap.exists) {
    throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'Selected property does not exist.');
  }

  const property = buildPropertySnapshot(propSnap);
  if (!property.name || !property.phone) {
    throw new ApiError(
      422,
      'INVALID_PROPERTY',
      'Selected property is missing required name or phone details.'
    );
  }

  const preview_hash = computePreviewHash({
    property,
    normalized: validation.normalized,
    calculated: validation.calculated,
  });

  return {
    success: true,
    valid: true,
    property,
    calculated: validation.calculated,
    preview_hash,
  };
}

/**
 * Reads counter state (and if uninitialized, scans existing month receipts) inside a transaction.
 * Must be called BEFORE any transaction writes.
 */
async function prepareCounterAllocation(tx, db, monthKey, prefix) {
  const counterRef = db.collection(COUNTERS_COLLECTION).doc(monthKey);
  const counterSnap = await tx.get(counterRef);

  if (counterSnap.exists) {
    const currentSeq = Number(counterSnap.data()?.last_seq) || 0;
    const nextSeq = currentSeq + 1;
    return {
      counterRef,
      exists: true,
      nextSeq,
      receiptNumber: formatReceiptNumber(prefix, nextSeq),
    };
  }

  // First receipt for this month under atomic counter: scan existing receipts safely
  const upperBound = `${monthKey}.`; // '.' (ASCII 46) immediately follows '-' (ASCII 45)
  const existingMonthQuery = db
    .collection(RECEIPTS_COLLECTION)
    .where('receipt_number', '>=', prefix)
    .where('receipt_number', '<', upperBound);

  const monthSnap = await tx.get(existingMonthQuery);

  let maxSeq = 0;
  const seenNumbers = new Set();
  const duplicateNumbers = [];

  for (const docSnap of monthSnap.docs) {
    const rn = docSnap.data()?.receipt_number;
    if (typeof rn === 'string') {
      if (seenNumbers.has(rn)) {
        duplicateNumbers.push(rn);
      } else {
        seenNumbers.add(rn);
      }
      const seq = parseSequenceFromReceiptNumber(rn, prefix);
      if (seq !== null && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  if (duplicateNumbers.length > 0) {
    console.warn(
      `[Billing Counter] Detected historical duplicate receipt numbers in ${monthKey}: ${duplicateNumbers.join(', ')}`
    );
  }

  const nextSeq = maxSeq + 1;
  return {
    counterRef,
    exists: false,
    nextSeq,
    receiptNumber: formatReceiptNumber(prefix, nextSeq),
  };
}

function commitCounterAllocation(tx, allocation, monthKey, nowIso) {
  if (allocation.exists) {
    tx.update(allocation.counterRef, {
      last_seq: allocation.nextSeq,
      updated_at: nowIso,
    });
  } else {
    tx.set(allocation.counterRef, {
      month_key: monthKey,
      last_seq: allocation.nextSeq,
      initialized_from_existing: true,
      updated_at: nowIso,
    });
  }
}

export async function createIntegrationInvoice(rawBody, idempotencyKey, options = {}) {
  if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new ApiError(
      400,
      'MISSING_IDEMPOTENCY_KEY',
      'Idempotency-Key header is required.'
    );
  }
  const cleanKey = idempotencyKey.trim();
  if (cleanKey.length > 128 || /[\r\n]/.test(cleanKey)) {
    throw new ApiError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'Idempotency-Key header must be a valid string (max 128 chars).'
    );
  }

  const defaultReceiptDate = getKolkataDateStr();
  const validation = validateAndNormalizeIntegrationPayload(rawBody, {
    defaultReceiptDate,
  });

  if (!validation.valid) {
    throw new ApiError(
      422,
      'VALIDATION_ERROR',
      'Please complete the required billing details.',
      {
        missing_fields: validation.missing_fields,
        field_errors: validation.field_errors,
      }
    );
  }

  const { normalized, calculated } = validation;
  const requestHash = sha256Hex(normalized);
  const suppliedPreviewHash =
    typeof rawBody.preview_hash === 'string' && rawBody.preview_hash.trim()
      ? rawBody.preview_hash.trim()
      : typeof options.previewHashHeader === 'string' && options.previewHashHeader.trim()
      ? options.previewHashHeader.trim()
      : '';

  const db = getAdminFirestore();
  const idemDocId = getIdempotencyDocId(normalized.external_source, cleanKey);
  const idemRef = db.collection(IDEMPOTENCY_COLLECTION).doc(idemDocId);
  const propertyRef = db.collection(PROPERTIES_COLLECTION).doc(normalized.property_id);

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const ym = getKolkataYearMonth(nowDate);
  const monthKey = `SG-${ym}`;
  const prefix = `${monthKey}-`;

  return db.runTransaction(async (tx) => {
    // 1. Check idempotency FIRST (before checking property or counter so replays stay reliable
    //    even if the property was subsequently edited or deleted)
    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) {
      const idemData = idemSnap.data();
      if (idemData.request_hash !== requestHash) {
        throw new ApiError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This Idempotency-Key was already used with a different billing payload.'
        );
      }

      const existingReceiptRef = db
        .collection(RECEIPTS_COLLECTION)
        .doc(idemData.receipt_id);
      const existingReceiptSnap = await tx.get(existingReceiptRef);
      if (!existingReceiptSnap.exists) {
        throw new ApiError(
          409,
          'RECEIPT_DELETED',
          'The receipt previously generated for this Idempotency-Key has been deleted and cannot be recreated automatically.'
        );
      }

      return {
        replayed: true,
        receipt: { id: existingReceiptSnap.id, ...existingReceiptSnap.data() },
      };
    }

    // 2. Require preview_hash for NEW external receipt creation operations
    if (!suppliedPreviewHash) {
      throw new ApiError(
        422,
        'VALIDATION_ERROR',
        'A valid preview_hash from /api/v1/invoices/validate is required to create a new receipt.',
        {
          missing_fields: ['preview_hash'],
          field_errors: {
            preview_hash: 'preview_hash from /api/v1/invoices/validate is required.',
          },
        }
      );
    }

    // 3. Remaining transaction reads (property + counter) BEFORE any writes
    const propSnap = await tx.get(propertyRef);
    if (!propSnap.exists) {
      throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'Selected property does not exist.');
    }

    const property = buildPropertySnapshot(propSnap);
    if (!property.name || !property.phone) {
      throw new ApiError(
        422,
        'INVALID_PROPERTY',
        'Selected property is missing required name or phone details.'
      );
    }

    const currentPreviewHash = computePreviewHash({
      property,
      normalized,
      calculated,
    });

    if (suppliedPreviewHash !== currentPreviewHash) {
      throw new ApiError(
        409,
        'PREVIEW_MISMATCH',
        'Property details, normalized billing data, or calculations have changed since preview. Please review and re-validate before confirming.',
        {
          property,
          calculated,
          preview_hash: currentPreviewHash,
        }
      );
    }

    const allocation = await prepareCounterAllocation(tx, db, monthKey, prefix);

    // 3. Build canonical receipt & perform all atomic writes
    const receiptRef = db.collection(RECEIPTS_COLLECTION).doc();
    const receipt = constructReceiptData(
      receiptRef.id,
      {
        ...normalized,
        hotel_name: property.name,
        hotel_phone: property.phone,
        hotel_address: property.address,
        receipt_number: allocation.receiptNumber,
        idempotency_key: cleanKey,
        source: 'admin_api',
      },
      null,
      {
        now: nowIso,
        preserveEmptyPaymentMethod: true,
      }
    );

    commitCounterAllocation(tx, allocation, monthKey, nowIso);
    tx.set(receiptRef, receipt);
    tx.set(idemRef, {
      idempotency_key: cleanKey,
      external_source: normalized.external_source,
      external_booking_id: normalized.external_booking_id,
      request_hash: requestHash,
      receipt_id: receiptRef.id,
      receipt_number: allocation.receiptNumber,
      created_at: nowIso,
    });

    return {
      replayed: false,
      receipt,
    };
  });
}

export async function createManualReceipt(rawBody, idempotencyKey, user) {
  if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new ApiError(
      400,
      'MISSING_IDEMPOTENCY_KEY',
      'Idempotency-Key header is required.'
    );
  }
  const cleanKey = idempotencyKey.trim();
  if (cleanKey.length > 128 || /[\r\n]/.test(cleanKey)) {
    throw new ApiError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'Idempotency-Key header must be a valid string.'
    );
  }

  const defaultReceiptDate = getKolkataDateStr();
  const validation = validateManualReceiptPayload(rawBody, {
    defaultReceiptDate,
  });

  if (!validation.valid) {
    throw new ApiError(
      422,
      'VALIDATION_ERROR',
      'Please complete all required receipt fields.',
      {
        missing_fields: validation.missing_fields,
        field_errors: validation.field_errors,
      }
    );
  }

  const { normalized } = validation;
  const requestHash = sha256Hex(normalized);
  const db = getAdminFirestore();
  const idemDocId = getIdempotencyDocId(`manual_web:${user.uid}`, cleanKey);
  const idemRef = db.collection(IDEMPOTENCY_COLLECTION).doc(idemDocId);

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const ym = getKolkataYearMonth(nowDate);
  const monthKey = `SG-${ym}`;
  const prefix = `${monthKey}-`;

  return db.runTransaction(async (tx) => {
    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) {
      const idemData = idemSnap.data();
      if (idemData.request_hash !== requestHash) {
        throw new ApiError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This operation key was already used with different receipt details.'
        );
      }

      const existingReceiptRef = db
        .collection(RECEIPTS_COLLECTION)
        .doc(idemData.receipt_id);
      const existingReceiptSnap = await tx.get(existingReceiptRef);
      if (!existingReceiptSnap.exists) {
        throw new ApiError(
          409,
          'RECEIPT_DELETED',
          'The receipt created by this operation has been deleted.'
        );
      }

      return {
        replayed: true,
        receipt: { id: existingReceiptSnap.id, ...existingReceiptSnap.data() },
      };
    }

    const allocation = await prepareCounterAllocation(tx, db, monthKey, prefix);
    const receiptRef = db.collection(RECEIPTS_COLLECTION).doc();
    const receipt = constructReceiptData(
      receiptRef.id,
      {
        ...normalized,
        receipt_number: allocation.receiptNumber,
        idempotency_key: cleanKey,
        source: 'manual_web',
      },
      null,
      {
        now: nowIso,
        preserveEmptyPaymentMethod: false,
      }
    );

    commitCounterAllocation(tx, allocation, monthKey, nowIso);
    tx.set(receiptRef, receipt);
    tx.set(idemRef, {
      idempotency_key: cleanKey,
      external_source: 'manual_web',
      external_booking_id: '',
      created_by_uid: user.uid,
      request_hash: requestHash,
      receipt_id: receiptRef.id,
      receipt_number: allocation.receiptNumber,
      created_at: nowIso,
    });

    return {
      replayed: false,
      receipt,
    };
  });
}

export async function batchLookupIntegrationReceipts(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new ApiError(400, 'MALFORMED_JSON', 'Request body must be a JSON object.');
  }

  const externalSource =
    typeof rawBody.external_source === 'string' ? rawBody.external_source.trim() : '';
  if (!ALLOWED_EXTERNAL_SOURCES.includes(externalSource)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid external_source.', {
      missing_fields: externalSource ? [] : ['external_source'],
      field_errors: {
        external_source: `external_source must be one of: ${ALLOWED_EXTERNAL_SOURCES.join(', ')}.`,
      },
    });
  }

  if (!Array.isArray(rawBody.external_booking_ids)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'external_booking_ids must be an array.', {
      missing_fields: ['external_booking_ids'],
      field_errors: {
        external_booking_ids: 'external_booking_ids must be an array of booking IDs.',
      },
    });
  }

  const uniqueIds = [];
  const seen = new Set();
  for (const item of rawBody.external_booking_ids) {
    if (typeof item !== 'string' || !item.trim() || item.trim().length > 128) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid booking ID in lookup list.', {
        missing_fields: [],
        field_errors: {
          external_booking_ids: 'Each external_booking_id must be a non-empty string.',
        },
      });
    }
    const clean = item.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      uniqueIds.push(clean);
    }
  }

  if (uniqueIds.length === 0) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'At least one external_booking_id is required.', {
      missing_fields: ['external_booking_ids'],
      field_errors: {
        external_booking_ids: 'Provide at least 1 external_booking_id.',
      },
    });
  }

  if (uniqueIds.length > 50) {
    throw new ApiError(
      422,
      'VALIDATION_ERROR',
      'Maximum 50 unique external_booking_ids allowed per request.',
      {
        missing_fields: [],
        field_errors: {
          external_booking_ids: 'Maximum 50 unique booking IDs allowed per request.',
        },
      }
    );
  }

  const results = {};
  for (const bid of uniqueIds) {
    results[bid] = [];
  }

  const db = getAdminFirestore();
  const chunks = [];
  for (let i = 0; i < uniqueIds.length; i += FIRESTORE_IN_LIMIT) {
    chunks.push(uniqueIds.slice(i, i + FIRESTORE_IN_LIMIT));
  }

  const snapshots = await Promise.all(
    chunks.map((chunk) =>
      db
        .collection(RECEIPTS_COLLECTION)
        .where('external_source', '==', externalSource)
        .where('external_booking_id', 'in', chunk)
        .get()
    )
  );

  for (const snap of snapshots) {
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const bid = data.external_booking_id;
      if (bid && Object.prototype.hasOwnProperty.call(results, bid)) {
        results[bid].push({
          id: docSnap.id,
          receipt_number: data.receipt_number,
          receipt_date: data.receipt_date,
          total_amount: data.total_amount,
          advance_amount: data.advance_amount,
          balance_due: data.balance_due,
          payment_status: data.payment_status,
          _created_at: data.created_at || '',
        });
      }
    }
  }

  // Sort newest first consistently and strip internal sort helper
  for (const bid of uniqueIds) {
    results[bid].sort((a, b) => {
      const cmp = (b._created_at || '').localeCompare(a._created_at || '');
      if (cmp !== 0) return cmp;
      return (b.receipt_number || '').localeCompare(a.receipt_number || '');
    });
    results[bid] = results[bid].map(({ _created_at, ...rest }) => rest);
  }

  return results;
}

export async function getIntegrationReceiptById(receiptId, externalSource) {
  if (typeof receiptId !== 'string' || !receiptId.trim() || receiptId.includes('/')) {
    throw new ApiError(400, 'INVALID_RECEIPT_ID', 'Invalid receipt ID.');
  }

  const db = getAdminFirestore();
  const snap = await db.collection(RECEIPTS_COLLECTION).doc(receiptId.trim()).get();
  if (!snap.exists) {
    throw new ApiError(404, 'RECEIPT_NOT_FOUND', 'Receipt not found.');
  }

  const data = snap.data();
  if (data.external_source !== externalSource) {
    throw new ApiError(404, 'RECEIPT_NOT_FOUND', 'Receipt not found.');
  }

  return { id: snap.id, ...data };
}
