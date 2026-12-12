import React, { useState } from 'react';
import {
  Search,
  Eye,
  Download,
  Pencil,
  Trash2,
  FilePlus2,
  ReceiptText,
  X,
  Check,
} from 'lucide-react';
import { formatDate, formatINR } from '../utils/format';
import { generateReceiptPdf } from '../utils/generateReceiptPdf';
import StatusBadge from './StatusBadge';

export default function ReceiptHistory({
  receipts,
  hotelOptions = [],
  loading,
  filters,
  onFilterChange,
  onOpenReceipt,
  onEditReceipt,
  onDeleteReceipt,
  onUpdateEarning,
  onCreateNew,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [earningDrafts, setEarningDrafts] = useState({});
  const [savingEarningId, setSavingEarningId] = useState(null);

  function getEarningValue(r) {
    if (Object.prototype.hasOwnProperty.call(earningDrafts, r.id)) {
      return earningDrafts[r.id];
    }
    return r.earning_amount ? String(r.earning_amount) : '';
  }

  function isEarningDirty(r) {
    if (!Object.prototype.hasOwnProperty.call(earningDrafts, r.id)) return false;
    const draftNum = Math.max(0, Number(earningDrafts[r.id]) || 0);
    const savedNum = Math.max(0, Number(r.earning_amount) || 0);
    return draftNum !== savedNum;
  }

  function handleEarningDraftChange(id, raw) {
    if (raw !== '' && Number(raw) < 0) return;
    setEarningDrafts((prev) => ({ ...prev, [id]: raw }));
  }

  async function handleSaveEarning(r) {
    if (!onUpdateEarning || savingEarningId === r.id) return;
    const raw = getEarningValue(r);
    setSavingEarningId(r.id);
    try {
      await onUpdateEarning(r.id, Number(raw) || 0);
      setEarningDrafts((prev) => {
        const next = { ...prev };
        delete next[r.id];
        return next;
      });
    } finally {
      setSavingEarningId(null);
    }
  }

  async function handleConfirmDelete(id) {
    setDeletingId(id);
    try {
      await onDeleteReceipt(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A241E] tracking-tight">
            Receipt History
          </h1>
          <p className="text-sm text-[#5C6961] mt-0.5">
            Search, filter, reopen, edit, or print previously generated receipts.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#16422C] hover:bg-[#103221] text-white text-sm font-semibold shadow-sm cursor-pointer w-fit"
        >
          <FilePlus2 className="w-4 h-4" />
          New Receipt
        </button>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="sm:col-span-2 lg:col-span-4 relative">
            <Search className="w-4 h-4 text-[#7B8780] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onFilterChange({ ...filters, search: e.target.value })}
              placeholder="Search by receipt #, customer, hotel, or phone..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#DCD8CD] text-sm bg-white focus:outline-none focus:border-[#16422C] focus:ring-2 focus:ring-[#16422C]/15"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={filters.status}
              onChange={(e) => onFilterChange({ ...filters, status: e.target.value })}
              aria-label="Filter by payment status"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCD8CD] text-sm bg-white focus:outline-none focus:border-[#16422C]"
            >
              <option value="All">All Payment Status</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Pending">Pending</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={filters.stayStatus || 'All'}
              onChange={(e) => onFilterChange({ ...filters, stayStatus: e.target.value })}
              aria-label="Filter by stay status"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCD8CD] text-sm bg-white focus:outline-none focus:border-[#16422C]"
            >
              <option value="All">All Stay Status</option>
              <option value="checked_out">Checked Out</option>
              <option value="checked_in">Checked In (Ongoing)</option>
              <option value="upcoming">Upcoming Check-in</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={filters.hotel || 'All'}
              onChange={(e) => onFilterChange({ ...filters, hotel: e.target.value })}
              aria-label="Filter by hotel name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCD8CD] text-sm bg-white focus:outline-none focus:border-[#16422C]"
            >
              <option value="All">All Hotels</option>
              {hotelOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-2">
            <input
              type="date"
              value={filters.date}
              onChange={(e) => onFilterChange({ ...filters, date: e.target.value })}
              aria-label="Filter by receipt date"
              className="w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#DCD8CD] text-sm bg-white focus:outline-none focus:border-[#16422C]"
            />
            {(filters.search ||
              filters.status !== 'All' ||
              (filters.stayStatus && filters.stayStatus !== 'All') ||
              (filters.hotel && filters.hotel !== 'All') ||
              filters.date) && (
              <button
                type="button"
                onClick={() =>
                  onFilterChange({
                    search: '',
                    status: 'All',
                    stayStatus: 'All',
                    hotel: 'All',
                    date: '',
                  })
                }
                title="Clear filters"
                className="p-2.5 shrink-0 rounded-xl border border-[#DCD8CD] hover:bg-[#F4F3EE] text-[#4B5850] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-[#64726A]">
            Loading receipts...
          </div>
        ) : receipts.length === 0 ? (
          <div className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EB] text-[#16422C] flex items-center justify-center mx-auto mb-3">
              <ReceiptText className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#1A241E]">No matching receipts found</h3>
            <p className="text-sm text-[#64726A] mt-1">
              Try adjusting your search or create a new receipt.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF8F2] border-b border-[#EAE6DC] text-left text-xs uppercase tracking-wider text-[#5C6961]">
                    <th className="py-3.5 px-5 font-bold">Receipt #</th>
                    <th className="py-3.5 px-4 font-bold">Customer</th>
                    <th className="py-3.5 px-4 font-bold">Hotel</th>
                    <th className="py-3.5 px-4 font-bold">Phone</th>
                    <th className="py-3.5 px-4 font-bold">Date</th>
                    <th className="py-3.5 px-4 font-bold text-right">Total</th>
                    <th className="py-3.5 px-4 font-bold">Earning (₹)</th>
                    <th className="py-3.5 px-4 font-bold">Status</th>
                    <th className="py-3.5 px-5 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE5]">
                  {receipts.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAF8F2]/60 transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-[#16422C]">
                        {r.receipt_number}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#1A241E]">
                        {r.customer_name}
                      </td>
                      <td className="py-3.5 px-4 text-[#4B5850]">{r.hotel_name}</td>
                      <td className="py-3.5 px-4 text-[#4B5850]">{r.customer_phone}</td>
                      <td className="py-3.5 px-4 text-[#4B5850]">
                        {formatDate(r.receipt_date)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#1A241E]">
                        {formatINR(r.total_amount)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={getEarningValue(r)}
                            onChange={(e) => handleEarningDraftChange(r.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && isEarningDirty(r)) {
                                e.preventDefault();
                                handleSaveEarning(r);
                              }
                            }}
                            placeholder="0.00"
                            aria-label={`Earning amount for ${r.receipt_number}`}
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-[#DCD8CD] bg-white text-xs text-right font-semibold text-[#1A241E] placeholder-[#9CA3AF] focus:outline-none focus:border-[#16422C] focus:ring-2 focus:ring-[#16422C]/15"
                          />
                          {isEarningDirty(r) && (
                            <button
                              type="button"
                              disabled={savingEarningId === r.id}
                              onClick={() => handleSaveEarning(r)}
                              title="Save Earning Amount"
                              aria-label="Save earning amount"
                              className="p-1.5 rounded-lg bg-[#16422C] hover:bg-[#103221] text-white cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={r.payment_status} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {confirmDeleteId === r.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === r.id}
                              onClick={() => handleConfirmDelete(r.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                            >
                              {deletingId === r.id ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg border border-[#DCD8CD] text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(r)}
                              title="Preview Receipt"
                              className="p-2 rounded-lg text-[#16422C] hover:bg-[#E6F2EB] cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => generateReceiptPdf(r)}
                              title="Download PDF"
                              className="p-2 rounded-lg text-[#16422C] hover:bg-[#E6F2EB] cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditReceipt(r)}
                              title="Edit Receipt"
                              className="p-2 rounded-lg text-[#4B5850] hover:bg-[#F4F3EE] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              title="Delete Receipt"
                              className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#F0EDE5]">
              {receipts.map((r) => (
                <div key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-[#1A241E]">
                        {r.customer_name}
                      </div>
                      <div className="text-xs font-mono text-[#16422C] mt-0.5">
                        {r.receipt_number}
                      </div>
                    </div>
                    <StatusBadge status={r.payment_status} />
                  </div>
                  <div className="text-xs text-[#4B5850] space-y-0.5">
                    <div>{r.hotel_name}</div>
                    <div>
                      {r.customer_phone} • {formatDate(r.receipt_date)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label
                      htmlFor={`mobile-earning-${r.id}`}
                      className="text-xs font-semibold text-[#5C6961]"
                    >
                      Earning (₹)
                    </label>
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        id={`mobile-earning-${r.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={getEarningValue(r)}
                        onChange={(e) => handleEarningDraftChange(r.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isEarningDirty(r)) {
                            e.preventDefault();
                            handleSaveEarning(r);
                          }
                        }}
                        placeholder="0.00"
                        className="w-28 px-2.5 py-1.5 rounded-lg border border-[#DCD8CD] bg-white text-xs text-right font-semibold text-[#1A241E] placeholder-[#9CA3AF] focus:outline-none focus:border-[#16422C]"
                      />
                      {isEarningDirty(r) && (
                        <button
                          type="button"
                          disabled={savingEarningId === r.id}
                          onClick={() => handleSaveEarning(r)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#16422C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {savingEarningId === r.id ? '...' : 'Save'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-bold text-sm text-[#16422C]">
                      {formatINR(r.total_amount)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(r)}
                        className="px-3 py-1.5 rounded-xl bg-[#16422C] text-white text-xs font-semibold"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => generateReceiptPdf(r)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#E6F2EB] text-[#16422C] text-xs font-semibold"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditReceipt(r)}
                        className="px-2.5 py-1.5 rounded-xl border border-[#DCD8CD] text-xs font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(r.id)}
                        className="p-1.5 rounded-xl text-[#B91C1C] border border-[#FECACA]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
