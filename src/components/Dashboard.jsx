import React from 'react';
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
  Phone,
} from 'lucide-react';
import { formatDate, formatINR, getGreeting } from '../utils/format';
import StatusBadge from './StatusBadge';

export default function Dashboard({
  stats,
  loading,
  onCreateNew,
  onViewHistory,
  onOpenReceipt,
}) {
  const greeting = getGreeting();
  const recentReceipts = Array.isArray(stats?.recentReceipts) ? stats.recentReceipts : [];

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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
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
          subtitle={`Generated on ${formatDate(new Date().toISOString().slice(0, 10))}`}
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
          label="Total Earnings"
          value={loading ? '...' : formatINR(stats.totalEarnings)}
          subtitle="Cumulative recorded earnings"
          icon={TrendingUp}
          accent="green"
        />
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
