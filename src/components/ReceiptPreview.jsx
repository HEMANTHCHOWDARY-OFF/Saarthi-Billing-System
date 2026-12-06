import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Printer,
  FilePlus2,
  ArrowLeft,
  Pencil,
  CheckCircle2,
} from 'lucide-react';
import SaarthiLogo from './SaarthiLogo';
import StatusBadge from './StatusBadge';
import { formatDate, formatINR, formatTime } from '../utils/format';
import { generateReceiptPdf } from '../utils/generateReceiptPdf';

export default function ReceiptPreview({
  receipt,
  justCreated,
  autoDownload,
  onAutoDownloaded,
  onBack,
  onCreateAnother,
  onEdit,
}) {
  const sheetRef = useRef(null);
  const autoTriggeredRef = useRef(null);
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const handleDownloadPdf = useCallback(async () => {
    if (!receipt) return;
    setDownloading(true);
    setPdfError('');
    try {
      await generateReceiptPdf(receipt);
    } catch (err) {
      setPdfError(err?.message || 'Could not generate PDF. You can use Print Receipt -> Save as PDF.');
    } finally {
      setDownloading(false);
    }
  }, [receipt]);

  useEffect(() => {
    if (
      autoDownload &&
      receipt &&
      autoTriggeredRef.current !== receipt.id
    ) {
      autoTriggeredRef.current = receipt.id;
      const timer = setTimeout(() => {
        handleDownloadPdf();
        if (onAutoDownloaded) onAutoDownloaded();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [autoDownload, receipt, handleDownloadPdf, onAutoDownloaded]);

  if (!receipt) return null;

  function handlePrint() {
    window.print();
  }

  const roomsList =
    Array.isArray(receipt.rooms) && receipt.rooms.length > 0
      ? receipt.rooms
      : receipt.room_type
      ? [{ room_type: receipt.room_type, count: receipt.num_rooms || 1, charge: null }]
      : [];

  const hasPerRoomCharges = roomsList.some((r) => r.charge != null && Number(r.charge) > 0);

  const lineItems = [
    ...(hasPerRoomCharges
      ? roomsList.map((r) => {
          const count = Math.max(1, parseInt(r.count, 10) || 1);
          const unitCharge = Math.max(0, Number(r.charge) || 0);
          return {
            label: `Room Charges — ${count} × ${r.room_type}`,
            amount: Math.round((count * unitCharge + Number.EPSILON) * 100) / 100,
            alwaysShow: true,
          };
        })
      : [{ label: 'Room Charges', amount: receipt.room_charges, alwaysShow: true }]),
    { label: 'Food Charges', amount: receipt.food_charges },
    { label: 'Additional Service Charges', amount: receipt.service_charges },
    { label: 'Other Charges', amount: receipt.other_charges },
  ].filter((item) => item.alwaysShow || Number(item.amount) > 0);

  return (
    <div className="space-y-5">
      {/* Top Action Bar (hidden when printing) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl border border-[#EAE6DC] p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCD8CD] hover:bg-[#F4F3EE] text-xs font-semibold text-[#1A241E] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#1A241E]">
                Receipt {receipt.receipt_number}
              </span>
              {justCreated && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] bg-[#E6F4EA] px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Saved &amp; PDF Ready
                </span>
              )}
            </div>
            <p className="text-xs text-[#64726A]">
              A4 Print-Ready Format • {receipt.customer_name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onEdit(receipt)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCD8CD] bg-white hover:bg-[#F4F3EE] text-xs font-semibold text-[#1A241E] cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#16422C] text-[#16422C] bg-[#E6F2EB]/60 hover:bg-[#E6F2EB] text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print Receipt
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16422C] hover:bg-[#103221] disabled:opacity-60 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button
            type="button"
            onClick={onCreateAnother}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F4F3EE] hover:bg-[#EAE7DF] text-[#1A241E] text-xs font-semibold border border-[#E2DFD5] cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            Create Another Receipt
          </button>
        </div>
      </div>

      {pdfError && (
        <div className="no-print rounded-xl bg-[#FEF3C7] border border-[#FDE68A] px-4 py-2.5 text-xs text-[#92400E]">
          {pdfError}
        </div>
      )}

      {/* Printable A4 Receipt Container */}
      <div className="print-only-container flex justify-center">
        <div
          ref={sheetRef}
          className="receipt-sheet w-full max-w-[794px] bg-white border border-[#DCD8CD] rounded-2xl shadow-sm overflow-hidden text-[#1A241E]"
        >
          {/* Receipt Header */}
          <div className="bg-[#16422C] text-white px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="bg-white rounded-2xl p-1.5 shadow-sm">
                <SaarthiLogo size={36} />
              </div>
              <div>
                <div className="text-xl font-extrabold tracking-tight">Saarthi Guide</div>
                <div className="text-xs text-[#B6DEC6] font-medium">
                  Hotel Billing &amp; Stay Receipt
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <div className="text-[11px] uppercase tracking-widest text-[#B6DEC6] font-semibold">
                Official Stay Receipt
              </div>
              <div className="text-lg font-mono font-bold mt-0.5">
                {receipt.receipt_number}
              </div>
              <div className="text-xs text-[#D9EFE2] mt-0.5">
                Date: {formatDate(receipt.receipt_date)}
              </div>
            </div>
          </div>

          <div className="relative p-6 sm:p-8 space-y-6 overflow-hidden">
            {/* Watermark Logo */}
            <img
              src="/saarthi-pin.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 object-contain opacity-[0.06]"
            />

            <div className="relative z-10 space-y-6">
              {/* Hotel & Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="rounded-2xl bg-[#FAF8F2] border border-[#EAE6DC] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#16422C] mb-2">
                  Hotel / Property Details
                </div>
                <div className="font-bold text-base text-[#1A241E]">
                  {receipt.hotel_name}
                </div>
                <div className="text-xs text-[#4B5850] mt-1">
                  Phone: {receipt.hotel_phone}
                </div>
                {receipt.hotel_address && (
                  <div className="text-xs text-[#4B5850] mt-0.5">
                    {receipt.hotel_address}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#FAF8F2] border border-[#EAE6DC] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#16422C] mb-2">
                  Billed To (Guest)
                </div>
                <div className="font-bold text-base text-[#1A241E]">
                  {receipt.customer_name}
                </div>
                <div className="text-xs text-[#4B5850] mt-1">
                  Phone: {receipt.customer_phone}
                </div>
                <div className="text-xs text-[#4B5850] mt-0.5">
                  Guests: {receipt.num_guests}
                </div>
                {receipt.customer_address && (
                  <div className="text-xs text-[#4B5850] mt-0.5">
                    {receipt.customer_address}
                  </div>
                )}
              </div>
            </div>

            {/* Stay Details Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-2xl border border-[#EAE6DC] p-4 bg-white">
              <div>
                <div className="text-[11px] font-semibold uppercase text-[#64726A]">
                  Check-in
                </div>
                <div className="text-sm font-bold mt-0.5">
                  {formatDate(receipt.checkin_date)}
                </div>
                <div className="text-xs text-[#64726A]">
                  {formatTime(receipt.checkin_time)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase text-[#64726A]">
                  Check-out
                </div>
                <div className="text-sm font-bold mt-0.5">
                  {formatDate(receipt.checkout_date)}
                </div>
                <div className="text-xs text-[#64726A]">
                  {formatTime(receipt.checkout_time)}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[11px] font-semibold uppercase text-[#64726A]">
                  Rooms &amp; Guests ({receipt.num_rooms || 1} Room(s) • {receipt.num_guests} Guest(s))
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {roomsList.length > 0 ? (
                    roomsList.map((rm, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E6F2EB] text-[#16422C]"
                      >
                        {rm.count} × {rm.room_type}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm font-bold">Standard</span>
                  )}
                </div>
              </div>
            </div>

            {/* Itemized Billing Table (No GST) */}
            <div className="rounded-2xl border border-[#EAE6DC] overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F4F3EE] text-[#3C4841] text-xs uppercase tracking-wider">
                    <th className="text-left py-3 px-4 font-bold">Description</th>
                    <th className="text-right py-3 px-4 font-bold">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE5]">
                  {lineItems.map((item) => (
                    <tr key={item.label}>
                      <td className="py-3 px-4 text-[#1A241E] font-medium">
                        {item.label}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {formatINR(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="bg-[#FAF8F2] border-t border-[#EAE6DC] px-4 py-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#4B5850]">
                  <span>Subtotal</span>
                  <span className="font-semibold text-[#1A241E]">
                    {formatINR(receipt.subtotal)}
                  </span>
                </div>
                {Number(receipt.discount) > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Discount</span>
                    <span className="font-semibold">
                      - {formatINR(receipt.discount)}
                    </span>
                  </div>
                )}
                <div className="border-t border-[#DCD8CD] pt-2.5 flex justify-between items-center text-base font-extrabold text-[#16422C]">
                  <span>Total Charges</span>
                  <span>{formatINR(receipt.total_amount)}</span>
                </div>
                <div className="flex justify-between text-[#4B5850] text-xs pt-1">
                  <span>Advance Paid</span>
                  <span className="font-semibold text-[#1A241E]">
                    {formatINR(receipt.advance_amount)}
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm font-bold pt-1">
                  <span>Balance Due</span>
                  <span
                    className={
                      Number(receipt.balance_due) > 0
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                    }
                  >
                    {formatINR(receipt.balance_due)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Info + Notes (No Authorized Signature) */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="px-3 py-1 rounded-full bg-[#F4F3EE] border border-[#E2DFD5] font-semibold text-[#3C4841]">
                  Payment Method: {receipt.payment_method || (receipt.source === 'admin_api' ? 'Not Paid' : 'Cash')}
                </span>
                <StatusBadge status={receipt.payment_status} />
              </div>

              {receipt.notes && (
                <div className="rounded-xl bg-[#FAF8F2] border border-[#EAE6DC] p-3 text-xs text-[#4B5850]">
                  <span className="font-bold text-[#1A241E]">Notes: </span>
                  {receipt.notes}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-[#EAE6DC] pt-4 text-center text-[11px] text-[#64726A]">
              This is a computer-generated receipt issued through Saarthi Guide Billing &amp; Receipts.
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
