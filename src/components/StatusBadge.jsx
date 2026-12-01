import React from 'react';

const STATUS_STYLES = {
  Paid: 'bg-[#E6F4EA] text-[#15803D] border-[#C3E6CD]',
  Partial: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
  Pending: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]',
};

export default function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.Pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}
