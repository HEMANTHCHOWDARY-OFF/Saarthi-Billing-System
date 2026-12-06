import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  Building2,
  CalendarClock,
  IndianRupee,
  FileText,
  Sparkles,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Plus,
  Trash2,
} from 'lucide-react';
import { calculateBillingSummary, formatINR } from '../utils/format';
import { ROOM_TYPES as SHARED_ROOM_TYPES } from '../../shared/billing.js';

const todayStr = () => new Date().toISOString().slice(0, 10);

const ROOM_TYPES = SHARED_ROOM_TYPES;

function createOperationKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getInitialState() {
  const today = todayStr();
  return {
    receipt_number: '',
    receipt_date: today,
    customer_name: '',
    customer_phone: '',
    num_guests: '1',
    customer_address: '',
    hotel_name: '',
    hotel_phone: '',
    hotel_address: '',
    checkin_date: today,
    checkin_time: '12:00',
    checkout_date: today,
    checkout_time: '11:00',
    rooms: [{ room_type: 'Standard AC', count: '1', charge: '' }],
    room_charges: '',
    food_charges: '',
    service_charges: '',
    other_charges: '',
    discount: '',
    advance_amount: '',
    earning_amount: '',
    payment_method: 'UPI',
    payment_status: 'Paid',
    notes: '',
  };
}

export const PENDING_MANUAL_OP_STORAGE_KEY = 'saarthi_pending_manual_op_v1';

function readPendingManualOp() {
  try {
    const raw = sessionStorage.getItem(PENDING_MANUAL_OP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.status === 'uncertain' && parsed.operationKey && parsed.form) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writePendingManualOp(record) {
  try {
    if (!record) {
      sessionStorage.removeItem(PENDING_MANUAL_OP_STORAGE_KEY);
    } else {
      sessionStorage.setItem(PENDING_MANUAL_OP_STORAGE_KEY, JSON.stringify(record));
    }
  } catch {
    // ignore storage errors
  }
}

export default function CreateReceiptForm({
  nextReceiptNumber,
  editingReceipt,
  properties = [],
  preselectedProperty = null,
  submissionOutcomeVersion = 0,
  lastSubmissionOutcome = null,
  onCancelEdit,
  onSubmit,
  submitting,
  errorMessage,
}) {
  const [pendingRecovery, setPendingRecovery] = useState(() =>
    editingReceipt || preselectedProperty ? null : readPendingManualOp()
  );
  const [form, setForm] = useState(() => {
    if (editingReceipt) return hydrateEditState(editingReceipt);
    if (!preselectedProperty) {
      const pending = readPendingManualOp();
      if (pending) return pending.form;
    }
    return applyPropertyToForm(getInitialState(), preselectedProperty);
  });
  const [selectedPropertyId, setSelectedPropertyId] = useState(() => {
    if (!editingReceipt && !preselectedProperty) {
      const pending = readPendingManualOp();
      if (pending) return pending.selectedPropertyId || '';
    }
    return preselectedProperty?.id || '';
  });
  const [operationKey, setOperationKey] = useState(() => {
    if (!editingReceipt && !preselectedProperty) {
      const pending = readPendingManualOp();
      if (pending) return pending.operationKey;
    }
    return createOperationKey();
  });
  const [errors, setErrors] = useState({});

  function applyPropertyToForm(baseForm, property) {
    if (!property) return baseForm;
    return {
      ...baseForm,
      hotel_name: property.name || '',
      hotel_phone: property.phone || '',
      hotel_address: property.address || '',
    };
  }

  function hydrateEditState(r) {
    const rooms =
      Array.isArray(r.rooms) && r.rooms.length > 0
        ? r.rooms.map((rm) => ({
            room_type: rm.room_type || 'Standard AC',
            count: String(rm.count ?? 1),
            charge: rm.charge != null ? String(rm.charge) : '',
          }))
        : [{ room_type: r.room_type || 'Standard AC', count: String(r.num_rooms ?? 1), charge: '' }];

    return {
      ...r,
      num_guests: String(r.num_guests ?? 1),
      rooms,
      room_charges: String(r.room_charges ?? ''),
      food_charges: String(r.food_charges || ''),
      service_charges: String(r.service_charges || ''),
      other_charges: String(r.other_charges || ''),
      discount: String(r.discount || ''),
      advance_amount: String(r.advance_amount || ''),
      earning_amount: String(r.earning_amount || ''),
    };
  }

  useEffect(() => {
    if (editingReceipt) {
      setForm(hydrateEditState(editingReceipt));
      const matched = properties.find(
        (p) =>
          p.name?.trim().toLowerCase() === editingReceipt.hotel_name?.trim().toLowerCase() &&
          p.phone?.trim() === editingReceipt.hotel_phone?.trim()
      );
      setSelectedPropertyId(matched?.id || '');
    } else if (preselectedProperty) {
      writePendingManualOp(null);
      setPendingRecovery(null);
      setForm((prev) => ({
        ...prev,
        receipt_number: '',
        hotel_name: preselectedProperty.name || '',
        hotel_phone: preselectedProperty.phone || '',
        hotel_address: preselectedProperty.address || '',
      }));
      setSelectedPropertyId(preselectedProperty.id || '');
      setOperationKey(createOperationKey());
    } else {
      setForm((prev) => ({
        ...prev,
        receipt_number: '',
      }));
    }
  }, [editingReceipt, preselectedProperty]);

  useEffect(() => {
    if (!submissionOutcomeVersion || !lastSubmissionOutcome) return;
    if (lastSubmissionOutcome === 'definitive_reject' || lastSubmissionOutcome === 'succeeded') {
      writePendingManualOp(null);
      setPendingRecovery(null);
    } else if (lastSubmissionOutcome === 'uncertain') {
      setPendingRecovery((prev) =>
        prev ? { ...prev } : readPendingManualOp()
      );
    }
  }, [submissionOutcomeVersion, lastSubmissionOutcome]);

  const savedHotels = useMemo(
    () => properties.filter((p) => p.type !== 'Homestay'),
    [properties]
  );
  const savedHomestays = useMemo(
    () => properties.filter((p) => p.type === 'Homestay'),
    [properties]
  );

  function markFormMutated() {
    if (pendingRecovery) {
      setPendingRecovery((prev) =>
        prev ? { ...prev, modifiedAfterUncertain: true } : prev
      );
      return;
    }
    setOperationKey(createOperationKey());
  }

  function handleSelectProperty(propertyId) {
    setSelectedPropertyId(propertyId);
    markFormMutated();
    if (!propertyId) return;
    const chosen = properties.find((p) => p.id === propertyId);
    if (!chosen) return;
    setForm((prev) => ({
      ...prev,
      hotel_name: chosen.name || '',
      hotel_phone: chosen.phone || '',
      hotel_address: chosen.address || '',
    }));
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.hotel_name;
      delete copy.hotel_phone;
      return copy;
    });
  }

  const hasPerRoomCharges = useMemo(
    () => form.rooms.some((r) => r.charge !== '' && Number(r.charge) > 0),
    [form.rooms]
  );

  const effectiveRoomCharges = useMemo(() => {
    if (hasPerRoomCharges) {
      const total = form.rooms.reduce((sum, r) => {
        const count = Math.max(1, parseInt(r.count, 10) || 1);
        const unitCharge = Math.max(0, Number(r.charge) || 0);
        return sum + count * unitCharge;
      }, 0);
      return Math.round((total + Number.EPSILON) * 100) / 100;
    }
    return Math.max(0, Number(form.room_charges) || 0);
  }, [form.rooms, form.room_charges, hasPerRoomCharges]);

  const totalRoomsCount = useMemo(
    () => form.rooms.reduce((sum, r) => sum + Math.max(1, parseInt(r.count, 10) || 1), 0),
    [form.rooms]
  );

  const billing = useMemo(
    () => calculateBillingSummary({ ...form, room_charges: effectiveRoomCharges }),
    [form, effectiveRoomCharges]
  );

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    markFormMutated();
    if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  }

  function handleNumericChange(field, value) {
    if (value === '') {
      handleChange(field, '');
      return;
    }
    const num = Number(value);
    if (Number.isNaN(num) || num < 0) return;
    handleChange(field, value);
  }

  function handleRoomChange(index, key, value) {
    if ((key === 'count' || key === 'charge') && value !== '') {
      const num = Number(value);
      if (Number.isNaN(num) || num < 0) return;
    }
    markFormMutated();
    setForm((prev) => {
      const nextRooms = prev.rooms.map((item, idx) =>
        idx === index ? { ...item, [key]: value } : item
      );
      return { ...prev, rooms: nextRooms };
    });
  }

  function handleAddRoom() {
    markFormMutated();
    setForm((prev) => ({
      ...prev,
      rooms: [...prev.rooms, { room_type: 'Deluxe AC', count: '1', charge: '' }],
    }));
  }

  function handleRemoveRoom(index) {
    markFormMutated();
    setForm((prev) => {
      if (prev.rooms.length <= 1) return prev;
      return { ...prev, rooms: prev.rooms.filter((_, idx) => idx !== index) };
    });
  }

  function validate() {
    const next = {};
    if (!form.customer_name.trim()) next.customer_name = 'Customer name is required.';
    if (!form.customer_phone.trim()) {
      next.customer_phone = 'Customer phone number is required.';
    } else if (form.customer_phone.replace(/\D/g, '').length < 7) {
      next.customer_phone = 'Enter a valid phone number.';
    }
    if (!form.num_guests || Number(form.num_guests) < 1) {
      next.num_guests = 'At least 1 guest is required.';
    }
    if (!form.hotel_name.trim()) next.hotel_name = 'Hotel name is required.';
    if (!form.hotel_phone.trim()) {
      next.hotel_phone = 'Hotel phone number is required.';
    } else if (form.hotel_phone.replace(/\D/g, '').length < 7) {
      next.hotel_phone = 'Enter a valid hotel phone number.';
    }
    if (!form.checkin_date) next.checkin_date = 'Check-in date is required.';
    if (!form.checkin_time) next.checkin_time = 'Check-in time is required.';
    if (!form.checkout_date) next.checkout_date = 'Check-out date is required.';
    if (!form.checkout_time) next.checkout_time = 'Check-out time is required.';
    if (
      form.checkin_date &&
      form.checkout_date &&
      form.checkout_date < form.checkin_date
    ) {
      next.checkout_date = 'Check-out date cannot be before check-in date.';
    }
    if (!hasPerRoomCharges && (form.room_charges === '' || Number(form.room_charges) < 0)) {
      next.room_charges = 'Enter room charges (0 or more).';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function buildNormalizedSubmitPayload(sourceForm) {
    const normalizedRooms = sourceForm.rooms.map((r) => ({
      room_type: r.room_type || 'Standard',
      count: Math.max(1, parseInt(r.count, 10) || 1),
      charge: r.charge === '' ? null : Math.max(0, Number(r.charge) || 0),
    }));
    const roomsCount = normalizedRooms.reduce((sum, r) => sum + r.count, 0);
    const computedRoomCharges = hasPerRoomCharges
      ? Math.round(
          (normalizedRooms.reduce(
            (sum, r) => sum + r.count * Math.max(0, Number(r.charge) || 0),
            0
          ) +
            Number.EPSILON) *
            100
        ) / 100
      : Math.max(0, Number(sourceForm.room_charges) || 0);

    return {
      ...sourceForm,
      num_guests: Number(sourceForm.num_guests) || 1,
      rooms: normalizedRooms,
      num_rooms: roomsCount,
      room_type: normalizedRooms.map((r) => `${r.count}x ${r.room_type}`).join(', '),
      room_charges: computedRoomCharges,
      food_charges: Number(sourceForm.food_charges) || 0,
      service_charges: Number(sourceForm.service_charges) || 0,
      other_charges: Number(sourceForm.other_charges) || 0,
      discount: Number(sourceForm.discount) || 0,
      advance_amount: Number(sourceForm.advance_amount) || 0,
      earning_amount: Number(sourceForm.earning_amount) || 0,
    };
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!editingReceipt && pendingRecovery?.modifiedAfterUncertain) {
      return;
    }
    if (!validate()) return;

    const payload = buildNormalizedSubmitPayload(form);
    if (!editingReceipt) {
      const pendingRecord = {
        operationKey,
        form,
        selectedPropertyId,
        status: 'uncertain',
        modifiedAfterUncertain: false,
        updatedAt: new Date().toISOString(),
      };
      writePendingManualOp(pendingRecord);
      setPendingRecovery(pendingRecord);
    }

    onSubmit(payload, { idempotencyKey: operationKey });
  }

  function handleRetryPendingOriginal() {
    if (!pendingRecovery || submitting) return;
    const restoredForm = pendingRecovery.form;
    setForm(restoredForm);
    setSelectedPropertyId(pendingRecovery.selectedPropertyId || '');
    setOperationKey(pendingRecovery.operationKey);
    const updatedPending = {
      ...pendingRecovery,
      modifiedAfterUncertain: false,
      updatedAt: new Date().toISOString(),
    };
    writePendingManualOp(updatedPending);
    setPendingRecovery(updatedPending);
    onSubmit(buildNormalizedSubmitPayload(restoredForm), {
      idempotencyKey: pendingRecovery.operationKey,
    });
  }

  function handleDiscardPendingRecovery() {
    writePendingManualOp(null);
    setPendingRecovery(null);
    setOperationKey(createOperationKey());
  }

  function handleReset() {
    writePendingManualOp(null);
    setPendingRecovery(null);
    setForm(getInitialState());
    setSelectedPropertyId('');
    setOperationKey(createOperationKey());
    setErrors({});
  }

  return (
    <form onSubmit={handleFormSubmit} noValidate className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A241E] tracking-tight">
            {editingReceipt ? `Edit Receipt ${editingReceipt.receipt_number}` : 'Create New Receipt'}
          </h1>
          <p className="text-sm text-[#5C6961] mt-0.5">
            Fill in customer, hotel, room, and billing details. Clicking Generate Receipt will save and download the PDF.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {editingReceipt ? (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-4 py-2 rounded-xl border border-[#DCD8CD] bg-white hover:bg-[#F4F3EE] text-sm font-semibold text-[#1A241E] cursor-pointer"
            >
              Cancel Edit
            </button>
          ) : (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#DCD8CD] bg-white hover:bg-[#F4F3EE] text-sm font-semibold text-[#4B5850] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Form
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-2xl bg-[#FEE2E2] border border-[#FECACA] px-4 py-3 flex items-center gap-2.5 text-sm text-[#991B1B]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!editingReceipt && pendingRecovery && (
        <div className="rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] p-4 space-y-3 text-sm text-[#92400E]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
            <div>
              <p className="font-bold">
                {pendingRecovery.modifiedAfterUncertain
                  ? 'Form edited after an uncertain submission'
                  : 'Previous receipt submission status is uncertain'}
              </p>
              <p className="text-xs mt-1">
                {pendingRecovery.modifiedAfterUncertain
                  ? 'To prevent creating a duplicate receipt if the previous request succeeded, the operation key was preserved. Restore & retry the original submission, or confirm in Receipt History before starting a new operation.'
                  : 'The previous request did not confirm whether the receipt was created (e.g., network timeout or page refresh). Retrying uses the same operation key to avoid duplicates.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleRetryPendingOriginal}
              className="px-3.5 py-2 rounded-xl bg-[#16422C] hover:bg-[#103221] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {pendingRecovery.modifiedAfterUncertain
                ? 'Restore & Retry Original Submission'
                : 'Retry Pending Submission'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleDiscardPendingRecovery}
              className="px-3.5 py-2 rounded-xl border border-[#D97706]/40 bg-white hover:bg-[#FAF8F2] text-[#92400E] text-xs font-semibold cursor-pointer"
            >
              Confirm Not Created — Start New Operation
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left 2 Columns: Form Sections */}
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Customer Information */}
          <SectionCard title="Customer Information" icon={User}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Customer Name" required error={errors.customer_name}>
                <input
                  type="text"
                  value={form.customer_name}
                  onChange={(e) => handleChange('customer_name', e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className={inputClass(errors.customer_name)}
                />
              </Field>

              <Field label="Customer Phone Number" required error={errors.customer_phone}>
                <input
                  type="tel"
                  value={form.customer_phone}
                  onChange={(e) => handleChange('customer_phone', e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                  className={inputClass(errors.customer_phone)}
                />
              </Field>

              <Field label="Number of Guests" required error={errors.num_guests}>
                <input
                  type="number"
                  min="1"
                  value={form.num_guests}
                  onChange={(e) => handleNumericChange('num_guests', e.target.value)}
                  className={inputClass(errors.num_guests)}
                />
              </Field>

              <Field label="Customer Address (Optional)">
                <input
                  type="text"
                  value={form.customer_address}
                  onChange={(e) => handleChange('customer_address', e.target.value)}
                  placeholder="City, State or full address"
                  className={inputClass()}
                />
              </Field>
            </div>
          </SectionCard>

          {/* 2. Hotel Information */}
          <SectionCard title="Hotel / Homestay Information" icon={Building2}>
            <div className="mb-4 pb-4 border-b border-[#F0EDE5]">
              <Field
                label="Select Saved Hotel or Homestay"
                hint={
                  properties.length === 0
                    ? 'No saved properties yet — add them on the Dashboard'
                    : 'Auto-fills name, phone, and address'
                }
              >
                <select
                  value={selectedPropertyId}
                  onChange={(e) => handleSelectProperty(e.target.value)}
                  className={inputClass()}
                >
                  <option value="">— Select a saved property (or enter manually below) —</option>
                  {savedHotels.length > 0 && (
                    <optgroup label="Hotels">
                      {savedHotels.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.phone}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {savedHomestays.length > 0 && (
                    <optgroup label="Homestays">
                      {savedHomestays.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.phone}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Hotel / Homestay Name" required error={errors.hotel_name}>
                <input
                  type="text"
                  value={form.hotel_name}
                  onChange={(e) => {
                    setSelectedPropertyId('');
                    handleChange('hotel_name', e.target.value);
                  }}
                  placeholder="e.g. Sri Venkateswara Residency"
                  className={inputClass(errors.hotel_name)}
                />
              </Field>

              <Field label="Hotel / Homestay Phone Number" required error={errors.hotel_phone}>
                <input
                  type="tel"
                  value={form.hotel_phone}
                  onChange={(e) => {
                    setSelectedPropertyId('');
                    handleChange('hotel_phone', e.target.value);
                  }}
                  placeholder="e.g. +91 877 224 5566"
                  className={inputClass(errors.hotel_phone)}
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Hotel / Homestay Address (Optional)">
                  <input
                    type="text"
                    value={form.hotel_address}
                    onChange={(e) => {
                      setSelectedPropertyId('');
                      handleChange('hotel_address', e.target.value);
                    }}
                    placeholder="Street, Area, City"
                    className={inputClass()}
                  />
                </Field>
              </div>
            </div>
          </SectionCard>

          {/* 3. Accommodation Details (Multi-Room Support) */}
          <SectionCard title="Accommodation Details" icon={CalendarClock}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Check-in Date" required error={errors.checkin_date}>
                <input
                  type="date"
                  value={form.checkin_date}
                  onChange={(e) => handleChange('checkin_date', e.target.value)}
                  className={inputClass(errors.checkin_date)}
                />
              </Field>

              <Field label="Check-in Time" required error={errors.checkin_time}>
                <input
                  type="time"
                  value={form.checkin_time}
                  onChange={(e) => handleChange('checkin_time', e.target.value)}
                  className={inputClass(errors.checkin_time)}
                />
              </Field>

              <Field label="Check-out Date" required error={errors.checkout_date}>
                <input
                  type="date"
                  value={form.checkout_date}
                  onChange={(e) => handleChange('checkout_date', e.target.value)}
                  className={inputClass(errors.checkout_date)}
                />
              </Field>

              <Field label="Check-out Time" required error={errors.checkout_time}>
                <input
                  type="time"
                  value={form.checkout_time}
                  onChange={(e) => handleChange('checkout_time', e.target.value)}
                  className={inputClass(errors.checkout_time)}
                />
              </Field>
            </div>

            {/* Multiple Rooms with Different Room Types */}
            <div className="mt-5 pt-5 border-t border-[#F0EDE5]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                    Rooms &amp; Room Types
                  </span>
                  <span className="ml-2 text-xs text-[#64726A]">
                    (Total: {totalRoomsCount} {totalRoomsCount === 1 ? 'Room' : 'Rooms'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddRoom}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E6F2EB] hover:bg-[#D5EAD9] text-[#16422C] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Room Type
                </button>
              </div>

              <div className="space-y-3">
                {form.rooms.map((room, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-2xl bg-[#FAF8F2] border border-[#EAE6DC] p-3"
                  >
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-[#4B5850] mb-1">
                        Room Type
                      </label>
                      <select
                        value={room.room_type}
                        onChange={(e) => handleRoomChange(idx, 'room_type', e.target.value)}
                        className={inputClass()}
                      >
                        {ROOM_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-[#4B5850] mb-1">
                        No. of Rooms
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={room.count}
                        onChange={(e) => handleRoomChange(idx, 'count', e.target.value)}
                        className={inputClass()}
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-[#4B5850] mb-1">
                        Room Charge (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={room.charge}
                        onChange={(e) => handleRoomChange(idx, 'charge', e.target.value)}
                        placeholder="Optional"
                        className={inputClass()}
                      />
                    </div>

                    <div className="sm:col-span-1 flex justify-end">
                      {form.rooms.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRoom(idx)}
                          title="Remove room type"
                          className="p-2.5 rounded-xl text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </SectionCard>

          {/* 4. Billing Details (No GST) */}
          <SectionCard title="Billing Details (₹)" icon={IndianRupee}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label={hasPerRoomCharges ? 'Total Room Charges (₹) (Auto-summed)' : 'Room Charges (₹)'}
                required={!hasPerRoomCharges}
                error={errors.room_charges}
              >
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={hasPerRoomCharges ? effectiveRoomCharges : form.room_charges}
                  readOnly={hasPerRoomCharges}
                  onChange={(e) => handleNumericChange('room_charges', e.target.value)}
                  placeholder="0.00"
                  className={`${inputClass(errors.room_charges)} ${
                    hasPerRoomCharges ? 'bg-[#F4F3EE] cursor-not-allowed' : ''
                  }`}
                />
              </Field>

              <Field label="Food Charges (₹) (Optional)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.food_charges}
                  onChange={(e) => handleNumericChange('food_charges', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </Field>

              <Field label="Additional Service Charges (₹) (Optional)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.service_charges}
                  onChange={(e) => handleNumericChange('service_charges', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </Field>

              <Field label="Other Charges (₹) (Optional)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.other_charges}
                  onChange={(e) => handleNumericChange('other_charges', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </Field>

              <Field label="Discount (₹) (Optional)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.discount}
                  onChange={(e) => handleNumericChange('discount', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </Field>

              <Field label="Advance Paid (₹) (Optional)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.advance_amount}
                  onChange={(e) => handleNumericChange('advance_amount', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </Field>

              <Field label="Earning Amount (₹)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.earning_amount}
                  onChange={(e) => handleNumericChange('earning_amount', e.target.value)}
                  placeholder="0.00"
                  className={inputClass()}
                />
              </Field>
            </div>
          </SectionCard>

          {/* 5. Additional Details */}
          <SectionCard title="Additional Details" icon={FileText}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label="Receipt Number"
                hint={editingReceipt ? undefined : 'Assigned atomically on save'}
              >
                <input
                  type="text"
                  value={editingReceipt ? form.receipt_number : ''}
                  placeholder={editingReceipt ? '' : 'Auto-assigned on save (SG-YYYYMM-XXXX)'}
                  readOnly
                  className={`${inputClass()} bg-[#F4F3EE] font-mono text-[#4B5850] cursor-not-allowed`}
                />
              </Field>

              <Field label="Receipt Generation Date">
                <input
                  type="date"
                  value={form.receipt_date}
                  onChange={(e) => handleChange('receipt_date', e.target.value)}
                  className={inputClass()}
                />
              </Field>

              <Field label="Payment Method">
                <select
                  value={form.payment_method}
                  onChange={(e) => handleChange('payment_method', e.target.value)}
                  className={inputClass()}
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Debit / Credit Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </Field>

              <Field label="Payment Status">
                <select
                  value={form.payment_status}
                  onChange={(e) => handleChange('payment_status', e.target.value)}
                  className={inputClass()}
                >
                  <option value="Paid">Paid</option>
                  <option value="Partial">Partial</option>
                  <option value="Pending">Pending</option>
                </select>
              </Field>

              <div className="sm:col-span-2">
                <Field label="Additional Notes (Optional)">
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => handleChange('notes', e.target.value)}
                    placeholder="e.g. Early check-in included, thank you for staying with us."
                    className={inputClass()}
                  />
                </Field>
              </div>
            </div>
          </SectionCard>
        </div>

        {/* Right Column: Live Billing Summary */}
        <div className="lg:sticky lg:top-24 space-y-4">
          <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm overflow-hidden">
            <div className="bg-[#16422C] text-white px-6 py-4">
              <div className="text-xs uppercase tracking-wider text-[#B6DEC6] font-semibold">
                Live Calculation
              </div>
              <div className="text-lg font-bold mt-0.5">Billing Summary</div>
            </div>

            <div className="p-6 space-y-3 text-sm">
              <SummaryRow label="Room Charges" value={formatINR(billing.roomCharges)} />
              <SummaryRow label="Food Charges" value={formatINR(billing.foodCharges)} />
              <SummaryRow label="Service Charges" value={formatINR(billing.serviceCharges)} />
              <SummaryRow label="Other Charges" value={formatINR(billing.otherCharges)} />

              <div className="border-t border-[#EAE6DC] pt-3 flex justify-between font-semibold text-[#1A241E]">
                <span>Subtotal</span>
                <span>{formatINR(billing.subtotal)}</span>
              </div>

              {billing.discount > 0 && (
                <SummaryRow
                  label="Discount"
                  value={`- ${formatINR(billing.discount)}`}
                  valueClass="text-[#15803D]"
                />
              )}

              <div className="border-t border-[#EAE6DC] pt-3 flex justify-between items-baseline">
                <span className="font-bold text-base text-[#1A241E]">Total Charges</span>
                <span className="font-extrabold text-xl text-[#16422C]">
                  {formatINR(billing.totalAmount)}
                </span>
              </div>

              <SummaryRow label="Advance Paid" value={formatINR(billing.advanceAmount)} />

              <div className="rounded-2xl bg-[#FAF8F2] border border-[#EAE6DC] p-3.5 flex justify-between items-center">
                <span className="font-bold text-[#1A241E]">Balance Due</span>
                <span
                  className={`font-extrabold text-base ${
                    billing.balanceDue > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
                  }`}
                >
                  {formatINR(billing.balanceDue)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting || (!editingReceipt && Boolean(pendingRecovery?.modifiedAfterUncertain))}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-[#16422C] hover:bg-[#103221] disabled:opacity-60 text-white font-bold text-sm shadow-sm transition-colors cursor-pointer"
              >
                {submitting ? (
                  'Generating Receipt...'
                ) : editingReceipt ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Update &amp; Download PDF
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#F2B84B]" />
                    Generate Receipt (PDF)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}

function SectionCard({ title, icon: Icon, children }) {
  return (
    <section className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-5 sm:p-6">
      <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-[#F0EDE5]">
        <div className="w-8 h-8 rounded-xl bg-[#E6F2EB] text-[#16422C] flex items-center justify-center">
          <Icon className="w-4 h-4" />
        </div>
        <h2 className="text-base font-bold text-[#1A241E]">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Field({ label, required, error, hint, children }) {
  return (
    <label className="block">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
        <span className="block text-xs font-semibold text-[#3C4841]">
          {label}
          {required && <span className="text-[#DC2626] ml-0.5">*</span>}
        </span>
        {hint && <span className="text-[11px] text-[#64726A]">{hint}</span>}
      </div>
      {children}
      {error && <span className="block text-xs text-[#DC2626] mt-1">{error}</span>}
    </label>
  );
}

function SummaryRow({ label, value, valueClass = 'text-[#1A241E]' }) {
  return (
    <div className="flex justify-between items-center text-[#5C6961]">
      <span>{label}</span>
      <span className={`font-semibold ${valueClass}`}>{value}</span>
    </div>
  );
}

function inputClass(hasError) {
  return `w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#1A241E] bg-white placeholder:text-[#9CA7A0] focus:outline-none focus:ring-2 transition-shadow ${
    hasError
      ? 'border-[#DC2626] focus:ring-[#DC2626]/20'
      : 'border-[#DCD8CD] focus:border-[#16422C] focus:ring-[#16422C]/15'
  }`;
}
