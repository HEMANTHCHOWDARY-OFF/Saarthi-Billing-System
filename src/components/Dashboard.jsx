import React, { useMemo, useState } from 'react';
import {
  FilePlus2,
  ReceiptText,
  CalendarCheck,
  IndianRupee,
  TrendingUp,
  CheckCircle2,
  Clock,
  ArrowRight,
  Eye,
  Printer,
  Building2,
  Home,
  Phone,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import { formatDate, formatINR, getGreeting } from '../utils/format';
import StatusBadge from './StatusBadge';
import EarningsCharts from './EarningsCharts';

export default function Dashboard({
  stats,
  receipts = [],
  loading,
  properties = [],
  propertiesLoading = false,
  propertiesError = '',
  onSaveProperty,
  onDeleteProperty,
  onCreateReceiptWithProperty,
  onCreateNew,
  onViewHistory,
  onOpenReceipt,
}) {
  const greeting = getGreeting();
  const recentReceipts = Array.isArray(stats?.recentReceipts) ? stats.recentReceipts : [];

  const [propertyFilter, setPropertyFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const hotelCount = useMemo(
    () => properties.filter((p) => p.type !== 'Homestay').length,
    [properties]
  );
  const homestayCount = useMemo(
    () => properties.filter((p) => p.type === 'Homestay').length,
    [properties]
  );

  const filteredProperties = useMemo(() => {
    if (propertyFilter === 'Hotel') return properties.filter((p) => p.type !== 'Homestay');
    if (propertyFilter === 'Homestay') return properties.filter((p) => p.type === 'Homestay');
    return properties;
  }, [properties, propertyFilter]);

  function openAddModal() {
    setEditingProperty(null);
    setModalOpen(true);
  }

  function openEditModal(property) {
    setEditingProperty(property);
    setModalOpen(true);
  }

  return (
    <div className="space-y-6">
      {/* Hero / Welcome Banner inspired by Saarthi Guide */}
      <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FEF3C7]/80 border border-[#FDE68A] text-[#92400E] text-xs font-semibold mb-3">
            <span className="w-2 h-2 rounded-full bg-[#D97706]" />
            Saarthi Guide Billing Desk
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A241E]">
            {greeting}, <span className="text-[#16422C]">Billing Desk</span>
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-[#5C6961] max-w-2xl">
            Generate accurate, print-ready hotel stay receipts in seconds. Enter guest, hotel, and billing details to create and archive A4 invoices.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#16422C] hover:bg-[#103221] text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            Create New Receipt
          </button>
          <button
            type="button"
            onClick={onViewHistory}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#F4F3EE] hover:bg-[#EAE7DF] text-[#1A241E] font-semibold text-sm border border-[#E2DFD5] transition-colors cursor-pointer"
          >
            View History
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <StatCard
          label="Total Receipts Generated"
          value={loading ? '...' : String(stats.totalReceipts)}
          subtitle="All-time archived receipts"
          icon={ReceiptText}
          accent="green"
        />
        <StatCard
          label="Today's Receipts"
          value={loading ? '...' : String(stats.todaysReceipts)}
          subtitle={`Generated on ${formatDate(
            `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
          )}`}
          icon={CalendarCheck}
          accent="amber"
        />
        <StatCard
          label="Total Billing Amount"
          value={loading ? '...' : formatINR(stats.totalBillingAmount)}
          subtitle="Cumulative billed value"
          icon={IndianRupee}
          accent="dark"
        />
        <StatCard
          label="Total Earnings"
          value={loading ? '...' : formatINR(stats.totalEarnings)}
          subtitle="Cumulative recorded earnings"
          icon={TrendingUp}
          accent="green"
        />
        <StatCard
          label="Total Amount Received"
          value={loading ? '...' : formatINR(stats.totalAmountReceived)}
          subtitle="Cumulative advance received"
          icon={CheckCircle2}
          accent="green"
        />
        <StatCard
          label="Total Amount Pending"
          value={loading ? '...' : formatINR(stats.totalAmountPending)}
          subtitle="Cumulative remaining balance"
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Total Earnings Received"
          value={loading ? '...' : formatINR(stats.totalEarningsReceived)}
          subtitle="Checked out on or before today"
          icon={CheckCircle2}
          accent="green"
        />
        <StatCard
          label="Total Earnings Pending"
          value={loading ? '...' : formatINR(stats.totalEarningsPending)}
          subtitle="Check-out date after today"
          icon={Clock}
          accent="amber"
        />
      </div>

      {/* Earnings Trend Graphs */}
      <EarningsCharts receipts={receipts} loading={loading} />

      {/* Hotels & Homestays Directory */}
      <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-[#EAE6DC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-[#1A241E]">Hotels &amp; Homestays</h2>
              {!propertiesLoading && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F4F3EE] text-[#4B5850] border border-[#E6E2D6]">
                  {hotelCount} {hotelCount === 1 ? 'Hotel' : 'Hotels'} · {homestayCount}{' '}
                  {homestayCount === 1 ? 'Homestay' : 'Homestays'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#64726A] mt-0.5">
              Manage partner properties for instant auto-fill when generating receipts
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center bg-[#F4F3EE] p-1 rounded-xl border border-[#E6E2D6]">
              {['All', 'Hotel', 'Homestay'].map((tab) => {
                const label = tab === 'All' ? 'All' : tab === 'Hotel' ? 'Hotels' : 'Homestays';
                const active = propertyFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPropertyFilter(tab)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#16422C] text-white shadow-xs'
                        : 'text-[#4B5850] hover:text-[#1A241E]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16422C] hover:bg-[#103221] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Hotel / Homestay
            </button>
          </div>
        </div>

        {propertiesError && (
          <div
            className={`mx-6 mt-5 rounded-2xl border px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm ${
              propertiesError.includes('saved locally')
                ? 'bg-[#FEF3C7]/70 border-[#FDE68A] text-[#92400E]'
                : 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{propertiesError}</span>
          </div>
        )}

        {propertiesLoading ? (
          <div className="p-8 text-center text-sm text-[#64726A]">
            Loading hotels &amp; homestays...
          </div>
        ) : filteredProperties.length === 0 ? (
          <div className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EB] text-[#16422C] flex items-center justify-center mx-auto mb-3">
              <Building2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#1A241E]">
              {properties.length === 0
                ? 'No hotels or homestays added yet'
                : `No ${propertyFilter.toLowerCase()}s found`}
            </h3>
            <p className="text-sm text-[#64726A] mt-1 max-w-md mx-auto">
              Add your partner hotels and homestays here so their name, phone number, and address auto-fill in the receipt form.
            </p>
            {properties.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16422C] hover:bg-[#103221] text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add First Property
              </button>
            )}
          </div>
        ) : (
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProperties.map((p) => {
              const isHomestay = p.type === 'Homestay';
              const isConfirming = confirmDeleteId === p.id;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[#EAE6DC] bg-[#FAF8F2]/60 hover:bg-white hover:shadow-sm transition-all p-4 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isHomestay
                            ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
                            : 'bg-[#E6F2EB] text-[#16422C] border-[#C6E2D1]'
                        }`}
                      >
                        {isHomestay ? (
                          <Home className="w-3 h-3" />
                        ) : (
                          <Building2 className="w-3 h-3" />
                        )}
                        {isHomestay ? 'Homestay' : 'Hotel'}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          title="Edit property"
                          className="p-1.5 rounded-lg text-[#5C6961] hover:text-[#16422C] hover:bg-[#E6F2EB] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProperty?.(p.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 rounded-lg bg-[#EAE6DC] text-[#1A241E] text-[11px] font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            title="Delete property"
                            className="p-1.5 rounded-lg text-[#5C6961] hover:text-[#DC2626] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <h3 className="mt-2.5 text-sm font-bold text-[#1A241E] leading-snug">
                      {p.name}
                    </h3>

                    <div className="mt-2 space-y-1.5 text-xs text-[#5C6961]">
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-[#16422C] shrink-0" />
                        <span className="font-medium text-[#1A241E]">{p.phone}</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#64726A] shrink-0 mt-0.5" />
                        <span className={p.address ? '' : 'italic text-[#94A39B]'}>
                          {p.address || 'No address saved'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCreateReceiptWithProperty?.(p)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCD8CD] bg-white hover:bg-[#16422C] hover:text-white hover:border-[#16422C] text-xs font-semibold text-[#16422C] transition-colors cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Generate Receipt
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Receipts */}
      <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-[#EAE6DC] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1A241E]">Recent Receipts</h2>
            <p className="text-xs text-[#64726A] mt-0.5">
              Latest generated hotel billing receipts
            </p>
          </div>
          <button
            type="button"
            onClick={onViewHistory}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#16422C] hover:underline cursor-pointer"
          >
            View All
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-[#64726A]">Loading recent receipts...</div>
        ) : recentReceipts.length === 0 ? (
          <div className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EB] text-[#16422C] flex items-center justify-center mx-auto mb-3">
              <ReceiptText className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#1A241E]">No receipts generated yet</h3>
            <p className="text-sm text-[#64726A] mt-1 max-w-md mx-auto">
              Create your first hotel billing receipt to see it listed here with instant preview and PDF export.
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16422C] hover:bg-[#103221] text-white text-sm font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              Create First Receipt
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F0EDE5]">
            {recentReceipts.map((r) => (
              <div
                key={r.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF8F2]/70 transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#E6F2EB] text-[#16422C] flex items-center justify-center shrink-0 font-bold text-xs">
                    SG
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[#1A241E]">
                        {r.customer_name}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-[#F4F3EE] text-[#4B5850] border border-[#E6E2D6]">
                        {r.receipt_number}
                      </span>
                      <StatusBadge status={r.payment_status} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64726A]">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5" />
                        {r.hotel_name}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {r.customer_phone}
                      </span>
                      <span>{formatDate(r.receipt_date)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="text-sm font-bold text-[#16422C]">
                      {formatINR(r.total_amount)}
                    </div>
                    {r.balance_due > 0 && (
                      <div className="text-[11px] text-[#B45309] font-medium">
                        Due: {formatINR(r.balance_due)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenReceipt(r)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCD8CD] bg-white hover:bg-[#16422C] hover:text-white hover:border-[#16422C] text-xs font-semibold text-[#1A241E] transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                    <Printer className="w-3.5 h-3.5 ml-0.5 opacity-70" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {modalOpen && (
        <PropertyModal
          initialProperty={editingProperty}
          onClose={() => setModalOpen(false)}
          onSave={onSaveProperty}
        />
      )}
    </div>
  );
}

function PropertyModal({ initialProperty, onClose, onSave }) {
  const isEditing = Boolean(initialProperty);
  const [type, setType] = useState(initialProperty?.type === 'Homestay' ? 'Homestay' : 'Hotel');
  const [name, setName] = useState(initialProperty?.name || '');
  const [phone, setPhone] = useState(initialProperty?.phone || '');
  const [address, setAddress] = useState(initialProperty?.address || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Property name is required.');
      return;
    }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 7) {
      setError('Enter a valid phone number.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          type,
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
        },
        initialProperty?.id || null
      );
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to save property.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="property-modal-title"
    >
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#EAE6DC] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAE6DC] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E6F2EB] text-[#16422C] flex items-center justify-center">
              {type === 'Homestay' ? (
                <Home className="w-4 h-4" />
              ) : (
                <Building2 className="w-4 h-4" />
              )}
            </div>
            <h3 id="property-modal-title" className="text-base font-bold text-[#1A241E]">
              {isEditing ? 'Edit Property' : 'Add Hotel / Homestay'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64726A] hover:text-[#1A241E] hover:bg-[#F4F3EE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-xl bg-[#FEE2E2] border border-[#FECACA] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#991B1B]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C4A41] mb-1.5">
              Property Type <span className="text-[#DC2626]">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: 'Hotel', label: 'Hotel', Icon: Building2 },
                { value: 'Homestay', label: 'Homestay', Icon: Home },
              ].map(({ value, label, Icon }) => {
                const active = type === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setType(value)}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#16422C] text-white border-[#16422C]'
                        : 'bg-[#FAF8F2] text-[#4B5850] border-[#DCD8CD] hover:bg-[#F0EDE5]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3C4A41] mb-1.5">
              {type} Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                type === 'Homestay'
                  ? 'e.g. Green Valley Homestay'
                  : 'e.g. Sri Venkateswara Residency'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCD8CD] bg-white text-sm text-[#1A241E] placeholder:text-[#9AA59F] focus:outline-none focus:ring-2 focus:ring-[#16422C]/20 focus:border-[#16422C]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3C4A41] mb-1.5">
              Phone Number <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +91 877 224 5566"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCD8CD] bg-white text-sm text-[#1A241E] placeholder:text-[#9AA59F] focus:outline-none focus:ring-2 focus:ring-[#16422C]/20 focus:border-[#16422C]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3C4A41] mb-1.5">
              Address (Optional)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, Area, City"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCD8CD] bg-white text-sm text-[#1A241E] placeholder:text-[#9AA59F] focus:outline-none focus:ring-2 focus:ring-[#16422C]/20 focus:border-[#16422C]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#DCD8CD] bg-white hover:bg-[#F4F3EE] text-sm font-semibold text-[#4B5850] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#16422C] hover:bg-[#103221] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Property'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function StatCard({ label, value, subtitle, icon: Icon, accent }) {
  if (accent === 'dark') {
    return (
      <div className="rounded-3xl bg-[#16422C] text-white p-6 shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#B6DEC6]">
            {label}
          </span>
          <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
            <Icon className="w-5 h-5 text-[#F2B84B]" />
          </div>
        </div>
        <div className="mt-4">
          <div className="text-2xl sm:text-3xl font-extrabold tracking-tight">{value}</div>
          <p className="text-xs text-[#C8E4D3] mt-1">{subtitle}</p>
        </div>
      </div>
    );
  }

  const iconBox =
    accent === 'amber'
      ? 'bg-[#FEF3C7] text-[#B45309]'
      : 'bg-[#E6F2EB] text-[#16422C]';

  return (
    <div className="rounded-3xl bg-white border border-[#EAE6DC] p-6 shadow-sm flex flex-col justify-between">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#64726A]">
          {label}
        </span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${iconBox}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <div className="mt-4">
        <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A241E]">
          {value}
        </div>
        <p className="text-xs text-[#64726A] mt-1">{subtitle}</p>
      </div>
    </div>
  );
}
