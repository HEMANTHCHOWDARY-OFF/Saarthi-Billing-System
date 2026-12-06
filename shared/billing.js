export const ROOM_TYPES = [
  'Standard Non-AC',
  'Standard AC',
  'Deluxe AC',
  'Super Deluxe',
  'Family Suite',
  'Dormitory',
];

export const PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank Transfer'];

export const PAYMENT_STATUSES = ['Paid', 'Partial', 'Pending'];

export const ALLOWED_EXTERNAL_SOURCES = ['saarthi_rooms_admin'];

export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function normalizeRooms(rooms) {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .map((r) => ({
      room_type: String(r?.room_type || '').trim(),
      count: Math.max(1, parseInt(r?.count, 10) || 1),
      charge:
        r?.charge === '' || r?.charge === null || r?.charge === undefined
          ? null
          : Math.max(0, Number(r.charge) || 0),
    }))
    .filter((r) => r.room_type || r.count);
}

export function hasPerRoomCharges(rooms) {
  return (
    Array.isArray(rooms) &&
    rooms.some(
      (r) =>
        r?.charge !== '' &&
        r?.charge !== null &&
        r?.charge !== undefined &&
        Number(r.charge) > 0
    )
  );
}

export function computeEffectiveRoomCharges(rooms, flatRoomCharges) {
  if (hasPerRoomCharges(rooms)) {
    const total = rooms.reduce((sum, r) => {
      const count = Math.max(1, parseInt(r?.count, 10) || 1);
      const unitCharge = Math.max(0, Number(r?.charge) || 0);
      return sum + count * unitCharge;
    }, 0);
    return round2(total);
  }
  return Math.max(0, Number(flatRoomCharges) || 0);
}

export function calculateBillingSummary(form) {
  const roomCharges = Math.max(0, Number(form.room_charges) || 0);
  const foodCharges = Math.max(0, Number(form.food_charges) || 0);
  const serviceCharges = Math.max(0, Number(form.service_charges) || 0);
  const otherCharges = Math.max(0, Number(form.other_charges) || 0);
  const subtotal = round2(roomCharges + foodCharges + serviceCharges + otherCharges);

  const rawDiscount = Math.max(0, Number(form.discount) || 0);
  const discount = Math.min(rawDiscount, subtotal);
  const totalAmount = round2(Math.max(0, subtotal - discount));

  const rawAdvance = Math.max(0, Number(form.advance_amount) || 0);
  const advanceAmount = Math.min(rawAdvance, totalAmount);
  const balanceDue = round2(Math.max(0, totalAmount - advanceAmount));

  return {
    roomCharges,
    foodCharges,
    serviceCharges,
    otherCharges,
    subtotal,
    discount,
    totalAmount,
    advanceAmount,
    balanceDue,
  };
}

export function constructReceiptData(id, payload, existing = null, options = {}) {
  const now = options.now || new Date().toISOString();
  const merged = existing ? { ...existing, ...payload } : payload;
  const rooms =
    payload.rooms !== undefined
      ? normalizeRooms(payload.rooms)
      : normalizeRooms(existing?.rooms || []);

  const effectiveRoomCharges = computeEffectiveRoomCharges(rooms, merged.room_charges);
  const summary = calculateBillingSummary({
    ...merged,
    room_charges: effectiveRoomCharges,
  });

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

  const paymentMethod = options.preserveEmptyPaymentMethod
    ? merged.payment_method !== undefined && merged.payment_method !== null
      ? String(merged.payment_method).trim()
      : ''
    : merged.payment_method || 'Cash';

  const receipt = {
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
    payment_method: paymentMethod,
    payment_status: merged.payment_status || 'Paid',
    notes: String(merged.notes || '').trim(),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  // Preserve or attach integration & source metadata without polluting legacy manual docs
  const metadataFields = [
    'external_booking_id',
    'external_source',
    'idempotency_key',
    'source',
    'property_id',
  ];
  for (const field of metadataFields) {
    const val = merged[field];
    if (typeof val === 'string' && val.trim() !== '') {
      receipt[field] = val.trim();
    }
  }

  return receipt;
}

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidTime24(timeStr) {
  if (typeof timeStr !== 'string' || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return false;
  }
  const [h, m] = timeStr.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function parseStrictNonNegativeNumber(val) {
  if (typeof val === 'boolean' || val === null || Array.isArray(val) || typeof val === 'object') {
    return { valid: false, value: null };
  }
  if (typeof val === 'string' && val.trim() === '') {
    return { valid: false, value: null };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: round2(num) };
}

function parseStrictPositiveInt(val) {
  if (typeof val === 'boolean' || val === null || Array.isArray(val) || typeof val === 'object') {
    return { valid: false, value: null };
  }
  if (typeof val === 'string' && val.trim() === '') {
    return { valid: false, value: null };
  }
  const num = Number(val);
  if (!Number.isInteger(num) || num < 1) {
    return { valid: false, value: null };
  }
  return { valid: true, value: num };
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

export function validateAndNormalizeIntegrationPayload(rawBody, options = {}) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return {
      valid: false,
      missing_fields: [],
      field_errors: { body: 'Request body must be a JSON object.' },
    };
  }

  const missing_fields = [];
  const field_errors = {};

  const requireField = (field, label) => {
    const val = rawBody[field];
    if (
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '')
    ) {
      missing_fields.push(field);
      field_errors[field] = `${label} is required.`;
      return false;
    }
    return true;
  };

  if (requireField('external_booking_id', 'External booking ID')) {
    const bid = String(rawBody.external_booking_id).trim();
    if (typeof rawBody.external_booking_id !== 'string' || bid.length > 128 || /[\r\n]/.test(bid)) {
      field_errors.external_booking_id = 'External booking ID must be a valid string (max 128 chars).';
    }
  }

  if (requireField('external_source', 'External source')) {
    const src = typeof rawBody.external_source === 'string' ? rawBody.external_source.trim() : '';
    if (!ALLOWED_EXTERNAL_SOURCES.includes(src)) {
      field_errors.external_source = `External source must be one of: ${ALLOWED_EXTERNAL_SOURCES.join(', ')}.`;
    }
  }

  if (requireField('property_id', 'Property ID')) {
    const pid = typeof rawBody.property_id === 'string' ? rawBody.property_id.trim() : '';
    if (!pid || pid.includes('/') || pid.length > 128) {
      field_errors.property_id = 'Property ID must be a valid document identifier.';
    }
  }

  if (requireField('customer_name', 'Customer name')) {
    if (typeof rawBody.customer_name !== 'string' || rawBody.customer_name.trim().length > 200) {
      field_errors.customer_name = 'Customer name must be a valid string.';
    }
  }

  if (requireField('customer_phone', 'Customer phone number')) {
    if (typeof rawBody.customer_phone !== 'string') {
      field_errors.customer_phone = 'Enter a valid phone number.';
    } else if (rawBody.customer_phone.replace(/\D/g, '').length < 7) {
      field_errors.customer_phone = 'Enter a valid phone number.';
    }
  }

  let parsedGuests = 1;
  if (requireField('num_guests', 'Number of guests')) {
    const g = parseStrictPositiveInt(rawBody.num_guests);
    if (!g.valid) {
      field_errors.num_guests = 'Number of guests must be an integer of at least 1.';
    } else {
      parsedGuests = g.value;
    }
  }

  let customerAddress = '';
  if (rawBody.customer_address !== undefined && rawBody.customer_address !== null) {
    if (typeof rawBody.customer_address !== 'string') {
      field_errors.customer_address = 'Customer address must be a string.';
    } else {
      customerAddress = rawBody.customer_address.trim();
    }
  }

  if (requireField('checkin_date', 'Check-in date')) {
    if (!isValidCalendarDate(rawBody.checkin_date)) {
      field_errors.checkin_date = 'Check-in date must be a valid YYYY-MM-DD date.';
    }
  }

  if (requireField('checkin_time', 'Check-in time')) {
    if (!isValidTime24(rawBody.checkin_time)) {
      field_errors.checkin_time = 'Check-in time must be a valid HH:mm time.';
    }
  }

  if (requireField('checkout_date', 'Check-out date')) {
    if (!isValidCalendarDate(rawBody.checkout_date)) {
      field_errors.checkout_date = 'Check-out date must be a valid YYYY-MM-DD date.';
    } else if (
      isValidCalendarDate(rawBody.checkin_date) &&
      rawBody.checkout_date < rawBody.checkin_date
    ) {
      field_errors.checkout_date = 'Check-out date cannot be before check-in date.';
    }
  }

  if (requireField('checkout_time', 'Check-out time')) {
    if (!isValidTime24(rawBody.checkout_time)) {
      field_errors.checkout_time = 'Check-out time must be a valid HH:mm time.';
    }
  }

  let receiptDate = options.defaultReceiptDate || new Date().toISOString().slice(0, 10);
  if (rawBody.receipt_date !== undefined && rawBody.receipt_date !== null && rawBody.receipt_date !== '') {
    if (!isValidCalendarDate(rawBody.receipt_date)) {
      field_errors.receipt_date = 'Receipt date must be a valid YYYY-MM-DD date.';
    } else {
      receiptDate = rawBody.receipt_date;
    }
  }

  // Validate rooms
  let normalizedRooms = [];
  let hasRoomsInput = false;
  let itemizedTotal = 0;
  let hasItemizedCharges = false;

  if (rawBody.rooms !== undefined && rawBody.rooms !== null) {
    hasRoomsInput = true;
    if (!Array.isArray(rawBody.rooms) || rawBody.rooms.length === 0) {
      field_errors.rooms = 'Rooms must be a non-empty array when provided.';
    } else {
      for (let i = 0; i < rawBody.rooms.length; i += 1) {
        const rm = rawBody.rooms[i];
        if (!rm || typeof rm !== 'object' || Array.isArray(rm)) {
          field_errors.rooms = `Room entry at index ${i} must be an object.`;
          break;
        }
        const rt = typeof rm.room_type === 'string' ? rm.room_type.trim() : '';
        if (!ROOM_TYPES.includes(rt)) {
          field_errors.rooms = `Invalid room_type at index ${i}. Allowed: ${ROOM_TYPES.join(', ')}.`;
          break;
        }
        const cnt = parseStrictPositiveInt(rm.count);
        if (!cnt.valid) {
          field_errors.rooms = `Room count at index ${i} must be an integer >= 1.`;
          break;
        }
        let unitCharge = null;
        if (rm.charge !== undefined && rm.charge !== null && rm.charge !== '') {
          const ch = parseStrictNonNegativeNumber(rm.charge);
          if (!ch.valid) {
            field_errors.rooms = `Room charge at index ${i} must be a non-negative number.`;
            break;
          }
          unitCharge = ch.value;
          if (unitCharge > 0) {
            hasItemizedCharges = true;
          }
          itemizedTotal = round2(itemizedTotal + cnt.value * unitCharge);
        }
        normalizedRooms.push({
          room_type: rt,
          count: cnt.value,
          charge: unitCharge,
        });
      }
    }
  }

  // Check if all provided rooms explicitly provided numeric charges (even 0)
  const allRoomsHaveExplicitCharge =
    hasRoomsInput &&
    normalizedRooms.length > 0 &&
    normalizedRooms.every((r) => r.charge !== null);

  let authoritativeRoomCharges = 0;
  const flatSupplied =
    rawBody.room_charges !== undefined &&
    rawBody.room_charges !== null &&
    rawBody.room_charges !== '';

  if (hasItemizedCharges || allRoomsHaveExplicitCharge) {
    authoritativeRoomCharges = itemizedTotal;
    if (flatSupplied) {
      const flat = parseStrictNonNegativeNumber(rawBody.room_charges);
      if (!flat.valid) {
        field_errors.room_charges = 'Room charges must be a non-negative number.';
      } else if (flat.value !== itemizedTotal) {
        field_errors.room_charges =
          'room_charges conflicts with the sum of itemized room charges.';
      }
    }
  } else {
    if (!flatSupplied) {
      missing_fields.push('room_charges');
      field_errors.room_charges =
        'Room charges (or itemized room charges) are required.';
    } else {
      const flat = parseStrictNonNegativeNumber(rawBody.room_charges);
      if (!flat.valid) {
        field_errors.room_charges = 'Room charges must be a non-negative number.';
      } else {
        authoritativeRoomCharges = flat.value;
      }
    }
  }

  // Optional financial charges
  const parseOptionalCharge = (field) => {
    const val = rawBody[field];
    if (val === undefined || val === null || val === '') return 0;
    const parsed = parseStrictNonNegativeNumber(val);
    if (!parsed.valid) {
      field_errors[field] = `${field.replace(/_/g, ' ')} must be a non-negative number.`;
      return 0;
    }
    return parsed.value;
  };

  const foodCharges = parseOptionalCharge('food_charges');
  const serviceCharges = parseOptionalCharge('service_charges');
  const otherCharges = parseOptionalCharge('other_charges');
  const discount = parseOptionalCharge('discount');
  const earningAmount = parseOptionalCharge('earning_amount');

  const subtotal = round2(
    authoritativeRoomCharges + foodCharges + serviceCharges + otherCharges
  );

  if (!field_errors.discount && discount > subtotal) {
    field_errors.discount = 'Discount cannot exceed subtotal.';
  }

  const totalAmount = round2(Math.max(0, subtotal - Math.min(discount, subtotal)));

  // Explicit advance_amount
  let advanceAmount = 0;
  const hasAdvance =
    rawBody.advance_amount !== undefined &&
    rawBody.advance_amount !== null &&
    rawBody.advance_amount !== '';
  if (!hasAdvance) {
    missing_fields.push('advance_amount');
    field_errors.advance_amount =
      'Explicit advance_amount is required (use 0 when no advance has been received).';
  } else {
    const adv = parseStrictNonNegativeNumber(rawBody.advance_amount);
    if (!adv.valid) {
      field_errors.advance_amount = 'Advance amount must be a non-negative number.';
    } else {
      advanceAmount = adv.value;
      if (!field_errors.discount && advanceAmount > totalAmount) {
        field_errors.advance_amount = 'Advance amount cannot exceed total amount.';
      }
    }
  }

  // Explicit payment_status
  let paymentStatus = '';
  if (requireField('payment_status', 'Payment status')) {
    const ps = typeof rawBody.payment_status === 'string' ? rawBody.payment_status.trim() : '';
    if (!PAYMENT_STATUSES.includes(ps)) {
      field_errors.payment_status = `Payment status must be one of: ${PAYMENT_STATUSES.join(', ')}.`;
    } else {
      paymentStatus = ps;
    }
  }

  // Consistency between payment_status, advance_amount, and total_amount
  if (
    paymentStatus &&
    !field_errors.advance_amount &&
    !field_errors.discount &&
    !field_errors.room_charges
  ) {
    if (totalAmount === 0) {
      if (advanceAmount !== 0) {
        field_errors.advance_amount = 'Advance amount must be 0 when total amount is 0.';
      }
      if (paymentStatus !== 'Paid') {
        field_errors.payment_status =
          'Zero-total receipts have zero balance due and must have payment_status "Paid".';
      }
    } else if (paymentStatus === 'Pending' && advanceAmount !== 0) {
      field_errors.payment_status =
        'Pending payment status requires advance_amount to be 0.';
    } else if (
      paymentStatus === 'Partial' &&
      !(advanceAmount > 0 && advanceAmount < totalAmount)
    ) {
      field_errors.payment_status =
        'Partial payment status requires advance_amount > 0 and less than total_amount.';
    } else if (paymentStatus === 'Paid' && advanceAmount !== totalAmount) {
      field_errors.payment_status =
        'Paid payment status requires advance_amount to equal total_amount.';
    }
  }

  // Payment method consistency
  let paymentMethod = '';
  const rawPm = rawBody.payment_method;
  const pmStr = typeof rawPm === 'string' ? rawPm.trim() : '';
  if (rawPm !== undefined && rawPm !== null && typeof rawPm !== 'string') {
    field_errors.payment_method = 'Payment method must be a string.';
  } else if (hasAdvance && !field_errors.advance_amount) {
    if (advanceAmount > 0) {
      if (!pmStr) {
        missing_fields.push('payment_method');
        field_errors.payment_method =
          'Payment method is required when advance_amount is greater than 0.';
      } else if (!PAYMENT_METHODS.includes(pmStr)) {
        field_errors.payment_method = `Payment method must be one of: ${PAYMENT_METHODS.join(', ')}.`;
      } else {
        paymentMethod = pmStr;
      }
    } else if (pmStr) {
      if (!PAYMENT_METHODS.includes(pmStr)) {
        field_errors.payment_method = `Payment method must be one of: ${PAYMENT_METHODS.join(', ')}.`;
      } else {
        paymentMethod = pmStr;
      }
    }
  }

  let notes = '';
  if (rawBody.notes !== undefined && rawBody.notes !== null) {
    if (typeof rawBody.notes !== 'string') {
      field_errors.notes = 'Notes must be a string.';
    } else if (rawBody.notes.trim().length > 2000) {
      field_errors.notes = 'Notes cannot exceed 2000 characters.';
    } else {
      notes = rawBody.notes.trim();
    }
  }

  if (missing_fields.length > 0 || Object.keys(field_errors).length > 0) {
    return {
      valid: false,
      missing_fields: Array.from(new Set(missing_fields)),
      field_errors,
    };
  }

  const normalized = {
    external_booking_id: rawBody.external_booking_id.trim(),
    external_source: rawBody.external_source.trim(),
    property_id: rawBody.property_id.trim(),
    receipt_date: receiptDate,
    customer_name: rawBody.customer_name.trim(),
    customer_phone: rawBody.customer_phone.trim(),
    num_guests: parsedGuests,
    customer_address: customerAddress,
    checkin_date: rawBody.checkin_date,
    checkin_time: rawBody.checkin_time,
    checkout_date: rawBody.checkout_date,
    checkout_time: rawBody.checkout_time,
    rooms: normalizedRooms,
    room_charges: authoritativeRoomCharges,
    food_charges: foodCharges,
    service_charges: serviceCharges,
    other_charges: otherCharges,
    discount,
    advance_amount: advanceAmount,
    earning_amount: earningAmount,
    payment_method: paymentMethod,
    payment_status: paymentStatus,
    notes,
  };

  const calculated = calculateBillingSummary(normalized);

  return {
    valid: true,
    normalized,
    calculated: {
      room_charges: calculated.roomCharges,
      subtotal: calculated.subtotal,
      discount: calculated.discount,
      gst_percent: 0,
      gst_amount: 0,
      total_amount: calculated.totalAmount,
      advance_amount: calculated.advanceAmount,
      balance_due: calculated.balanceDue,
      earning_amount: earningAmount,
    },
  };
}

export function validateManualReceiptPayload(rawBody, options = {}) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return {
      valid: false,
      missing_fields: [],
      field_errors: { body: 'Request body must be a JSON object.' },
    };
  }

  const missing_fields = [];
  const field_errors = {};

  const requireString = (field, label) => {
    if (!isNonEmptyString(rawBody[field])) {
      missing_fields.push(field);
      field_errors[field] = `${label} is required.`;
      return false;
    }
    return true;
  };

  requireString('customer_name', 'Customer name');
  if (requireString('customer_phone', 'Customer phone number')) {
    if (rawBody.customer_phone.replace(/\D/g, '').length < 7) {
      field_errors.customer_phone = 'Enter a valid phone number.';
    }
  }

  const guests = parseStrictPositiveInt(
    rawBody.num_guests === undefined ? 1 : Number(rawBody.num_guests)
  );
  if (!guests.valid) {
    field_errors.num_guests = 'At least 1 guest is required.';
  }

  requireString('hotel_name', 'Hotel name');
  if (requireString('hotel_phone', 'Hotel phone number')) {
    if (rawBody.hotel_phone.replace(/\D/g, '').length < 7) {
      field_errors.hotel_phone = 'Enter a valid hotel phone number.';
    }
  }

  if (requireString('checkin_date', 'Check-in date') && !isValidCalendarDate(rawBody.checkin_date)) {
    field_errors.checkin_date = 'Check-in date must be YYYY-MM-DD.';
  }
  if (requireString('checkin_time', 'Check-in time') && !isValidTime24(rawBody.checkin_time)) {
    field_errors.checkin_time = 'Check-in time must be HH:mm.';
  }
  if (requireString('checkout_date', 'Check-out date')) {
    if (!isValidCalendarDate(rawBody.checkout_date)) {
      field_errors.checkout_date = 'Check-out date must be YYYY-MM-DD.';
    } else if (
      isValidCalendarDate(rawBody.checkin_date) &&
      rawBody.checkout_date < rawBody.checkin_date
    ) {
      field_errors.checkout_date = 'Check-out date cannot be before check-in date.';
    }
  }
  if (requireString('checkout_time', 'Check-out time') && !isValidTime24(rawBody.checkout_time)) {
    field_errors.checkout_time = 'Check-out time must be HH:mm.';
  }

  const rooms = normalizeRooms(rawBody.rooms);
  const perRoomActive = hasPerRoomCharges(rooms);
  if (
    !perRoomActive &&
    (rawBody.room_charges === '' ||
      rawBody.room_charges === undefined ||
      rawBody.room_charges === null ||
      Number(rawBody.room_charges) < 0 ||
      !Number.isFinite(Number(rawBody.room_charges)))
  ) {
    field_errors.room_charges = 'Enter room charges (0 or more).';
  }

  const nonNegativeFields = [
    'food_charges',
    'service_charges',
    'other_charges',
    'discount',
    'advance_amount',
    'earning_amount',
  ];
  for (const field of nonNegativeFields) {
    const v = rawBody[field];
    if (v !== undefined && v !== null && v !== '') {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) {
        field_errors[field] = `${field.replace(/_/g, ' ')} must be 0 or more.`;
      }
    }
  }

  if (missing_fields.length > 0 || Object.keys(field_errors).length > 0) {
    return {
      valid: false,
      missing_fields: Array.from(new Set(missing_fields)),
      field_errors,
    };
  }

  const effectiveRoomCharges = computeEffectiveRoomCharges(rooms, rawBody.room_charges);
  const normalized = {
    receipt_date:
      isValidCalendarDate(rawBody.receipt_date)
        ? rawBody.receipt_date
        : options.defaultReceiptDate || new Date().toISOString().slice(0, 10),
    customer_name: rawBody.customer_name.trim(),
    customer_phone: rawBody.customer_phone.trim(),
    num_guests: guests.value,
    customer_address: String(rawBody.customer_address || '').trim(),
    hotel_name: rawBody.hotel_name.trim(),
    hotel_phone: rawBody.hotel_phone.trim(),
    hotel_address: String(rawBody.hotel_address || '').trim(),
    checkin_date: rawBody.checkin_date,
    checkin_time: rawBody.checkin_time,
    checkout_date: rawBody.checkout_date,
    checkout_time: rawBody.checkout_time,
    rooms,
    room_charges: effectiveRoomCharges,
    food_charges: Math.max(0, Number(rawBody.food_charges) || 0),
    service_charges: Math.max(0, Number(rawBody.service_charges) || 0),
    other_charges: Math.max(0, Number(rawBody.other_charges) || 0),
    discount: Math.max(0, Number(rawBody.discount) || 0),
    advance_amount: Math.max(0, Number(rawBody.advance_amount) || 0),
    earning_amount: Math.max(0, Number(rawBody.earning_amount) || 0),
    payment_method: rawBody.payment_method || 'Cash',
    payment_status: rawBody.payment_status || 'Paid',
    notes: String(rawBody.notes || '').trim(),
  };

  return {
    valid: true,
    normalized,
  };
}
