import React, { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatINR } from '../utils/format';

function getLocalTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function formatShortDay(dateStr) {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function formatCompactINR(value) {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  return `₹${Math.round(value)}`;
}

function getTrendBadge(current, previous) {
  if (previous <= 0 && current <= 0) {
    return { label: '0%', direction: 'flat' };
  }
  if (previous <= 0 && current > 0) {
    return { label: 'New', direction: 'up' };
  }
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 0.05) {
    return { label: '0%', direction: 'flat' };
  }
  return {
    label: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`,
    direction: pct > 0 ? 'up' : 'down',
  };
}

function TrendPill({ current, previous, compareLabel }) {
  const { label, direction } = getTrendBadge(current, previous);
  const styles =
    direction === 'up'
      ? 'bg-[#E6F2EB] text-[#16422C] border-[#C6E2D1]'
      : direction === 'down'
      ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]'
      : 'bg-[#F4F3EE] text-[#5C6961] border-[#E2DFD5]';
  const Icon = direction === 'up' ? TrendingUp : direction === 'down' ? TrendingDown : Minus;

  return (
    <span
      title={compareLabel}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${styles}`}
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
    </span>
  );
}

export default function EarningsCharts({ receipts = [], loading = false }) {
  const [rangeDays, setRangeDays] = useState(14);
  const [hoveredDayIdx, setHoveredDayIdx] = useState(null);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(null);

  const today = useMemo(() => getLocalTodayISO(), []);

  // Build daily earnings series (based on checkout_date) + comparison vs previous window
  const dailyData = useMemo(() => {
    const startDate = addDays(today, -(rangeDays - 1));
    const prevStartDate = addDays(startDate, -rangeDays);
    const prevEndDate = addDays(startDate, -1);

    const byDate = new Map();
    let prevTotal = 0;

    for (const r of receipts) {
      const date = r.checkout_date || '';
      const earning = Number(r.earning_amount) || 0;
      if (!date || earning <= 0) continue;

      if (date >= startDate && date <= today) {
        const existing = byDate.get(date) || { total: 0, count: 0 };
        existing.total += earning;
        existing.count += 1;
        byDate.set(date, existing);
      } else if (date >= prevStartDate && date <= prevEndDate) {
        prevTotal += earning;
      }
    }

    const points = [];
    let currentTotal = 0;
    for (let i = 0; i < rangeDays; i++) {
      const date = addDays(startDate, i);
      const entry = byDate.get(date) || { total: 0, count: 0 };
      currentTotal += entry.total;
      points.push({
        date,
        label: formatShortDay(date),
        total: Math.round(entry.total * 100) / 100,
        count: entry.count,
      });
    }

    return {
      points,
      currentTotal: Math.round(currentTotal * 100) / 100,
      prevTotal: Math.round(prevTotal * 100) / 100,
    };
  }, [receipts, rangeDays, today]);

  // Build 6-month breakdown (Received vs Pending by checkout_date)
  const monthlyData = useMemo(() => {
    const now = new Date();
    const months = [];
    const byMonth = new Map();

    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const entry = {
        key,
        label: formatMonthLabel(key),
        received: 0,
        pending: 0,
        total: 0,
        count: 0,
      };
      months.push(entry);
      byMonth.set(key, entry);
    }

    for (const r of receipts) {
      const date = r.checkout_date || '';
      const earning = Number(r.earning_amount) || 0;
      if (!date || earning <= 0) continue;
      const ym = date.slice(0, 7);
      const bucket = byMonth.get(ym);
      if (!bucket) continue;

      if (date <= today) {
        bucket.received += earning;
      } else {
        bucket.pending += earning;
      }
      bucket.total += earning;
      bucket.count += 1;
    }

    for (const m of months) {
      m.received = Math.round(m.received * 100) / 100;
      m.pending = Math.round(m.pending * 100) / 100;
      m.total = Math.round(m.total * 100) / 100;
    }

    const curr = months[months.length - 1]?.total || 0;
    const prev = months[months.length - 2]?.total || 0;
    const sixMonthTotal = Math.round(months.reduce((s, m) => s + m.total, 0) * 100) / 100;

    return {
      months,
      currentMonthTotal: curr,
      prevMonthTotal: prev,
      sixMonthTotal,
    };
  }, [receipts, today]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-6 h-72 animate-pulse" />
        <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-6 h-72 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
      {/* Graph 1: Daily Earnings Trend */}
      <DailyEarningsCard
        data={dailyData}
        rangeDays={rangeDays}
        onRangeChange={(d) => {
          setRangeDays(d);
          setHoveredDayIdx(null);
        }}
        hoveredIdx={hoveredDayIdx}
        onHover={setHoveredDayIdx}
      />

      {/* Graph 2: Monthly Earnings (Received vs Pending) */}
      <MonthlyEarningsCard
        data={monthlyData}
        hoveredIdx={hoveredMonthIdx}
        onHover={setHoveredMonthIdx}
      />
    </div>
  );
}

function DailyEarningsCard({ data, rangeDays, onRangeChange, hoveredIdx, onHover }) {
  const { points, currentTotal, prevTotal } = data;
  const maxVal = Math.max(100, ...points.map((p) => p.total));
  const yMax = Math.ceil(maxVal / 500) * 500 || 500;

  const width = 560;
  const height = 210;
  const pad = { top: 18, right: 16, bottom: 30, left: 50 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const stepX = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const getX = (i) => pad.left + i * stepX;
  const getY = (val) => pad.top + plotH - (val / yMax) * plotH;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.total).toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${getX(points.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.5, 1].map((t) => Math.round(yMax * t));
  const xLabelStep = rangeDays <= 7 ? 1 : rangeDays <= 14 ? 2 : 5;
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-5 sm:p-6 flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-[#1A241E]">
              Earnings Trend
            </h2>
            <TrendPill
              current={currentTotal}
              previous={prevTotal}
              compareLabel={`Compared to previous ${rangeDays} days (${formatINR(prevTotal)})`}
            />
          </div>
          <p className="text-xs text-[#64726A] mt-0.5">
            {formatINR(currentTotal)} in the last {rangeDays} days (by check-out date)
          </p>
        </div>

        <div className="inline-flex items-center bg-[#F4F3EE] p-1 rounded-xl border border-[#E6E2D6]">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onRangeChange(d)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                rangeDays === d
                  ? 'bg-[#16422C] text-white shadow-xs'
                  : 'text-[#4B5850] hover:text-[#1A241E]'
              }`}
            >
              {d}D
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 relative flex-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="Daily earnings trend line chart"
          onMouseLeave={() => onHover(null)}
        >
          <defs>
            <linearGradient id="saarthiEarningsArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16422C" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#16422C" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines & Y labels */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#EFECE4"
                  strokeDasharray={tick === 0 ? undefined : '4 4'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#7B8780] text-[10px] font-medium"
                >
                  {formatCompactINR(tick)}
                </text>
              </g>
            );
          })}

          {/* Area & Line */}
          {areaPath && <path d={areaPath} fill="url(#saarthiEarningsArea)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#16422C"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Hover vertical guide */}
          {hoveredIdx !== null && (
            <line
              x1={getX(hoveredIdx)}
              y1={pad.top}
              x2={getX(hoveredIdx)}
              y2={pad.top + plotH}
              stroke="#16422C"
              strokeOpacity="0.25"
              strokeDasharray="3 3"
            />
          )}

          {/* Points & hover hit areas */}
          {points.map((p, i) => {
            const cx = getX(i);
            const cy = getY(p.total);
            const isHovered = hoveredIdx === i;
            const showXLabel = i % xLabelStep === 0 || i === points.length - 1;
            const hitW = Math.max(12, stepX);

            return (
              <g key={p.date}>
                {showXLabel && (
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[#7B8780] text-[10px] font-medium"
                  >
                    {p.label}
                  </text>
                )}

                {(p.total > 0 || isHovered) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 5 : 3}
                    className="fill-[#16422C] stroke-white"
                    strokeWidth="2"
                  />
                )}

                <rect
                  x={cx - hitW / 2}
                  y={pad.top}
                  width={hitW}
                  height={plotH + 10}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => onHover(i)}
                />
              </g>
            );
          })}
        </svg>

        {activePoint && (
          <div className="pointer-events-none absolute top-1 right-2 bg-[#1A241E] text-white text-xs rounded-xl px-3 py-2 shadow-md">
            <div className="font-semibold text-[#C8E4D3]">{activePoint.label}</div>
            <div className="font-bold text-sm mt-0.5">{formatINR(activePoint.total)}</div>
            <div className="text-[10px] text-[#C8E4D3]/80">
              {activePoint.count} {activePoint.count === 1 ? 'check-out' : 'check-outs'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MonthlyEarningsCard({ data, hoveredIdx, onHover }) {
  const { months, currentMonthTotal, prevMonthTotal, sixMonthTotal } = data;
  const maxVal = Math.max(100, ...months.map((m) => m.total));
  const yMax = Math.ceil(maxVal / 1000) * 1000 || 1000;

  const width = 560;
  const height = 210;
  const pad = { top: 18, right: 16, bottom: 30, left: 50 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const slotW = plotW / months.length;
  const barW = Math.min(44, slotW * 0.56);
  const yTicks = [0, 0.5, 1].map((t) => Math.round(yMax * t));
  const getY = (val) => pad.top + plotH - (val / yMax) * plotH;

  const activeMonth = hoveredIdx !== null ? months[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-5 sm:p-6 flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-[#1A241E]">
              Monthly Earnings
            </h2>
            <TrendPill
              current={currentMonthTotal}
              previous={prevMonthTotal}
              compareLabel={`This month (${formatINR(currentMonthTotal)}) vs last month (${formatINR(prevMonthTotal)})`}
            />
          </div>
          <p className="text-xs text-[#64726A] mt-0.5">
            {formatINR(sixMonthTotal)} across last 6 months (received vs pending)
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-semibold text-[#5C6961]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#16422C]" />
            Received
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" />
            Pending
          </span>
        </div>
      </div>

      <div className="mt-4 relative flex-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="Monthly earnings received and pending bar chart"
          onMouseLeave={() => onHover(null)}
        >
          {/* Gridlines & Y labels */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#EFECE4"
                  strokeDasharray={tick === 0 ? undefined : '4 4'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#7B8780] text-[10px] font-medium"
                >
                  {formatCompactINR(tick)}
                </text>
              </g>
            );
          })}

          {/* Stacked Bars */}
          {months.map((m, i) => {
            const centerX = pad.left + slotW * i + slotW / 2;
            const x = centerX - barW / 2;
            const isHovered = hoveredIdx === i;

            const recH = (m.received / yMax) * plotH;
            const pendH = (m.pending / yMax) * plotH;
            const recY = pad.top + plotH - recH;
            const pendY = recY - pendH;

            return (
              <g key={m.key}>
                {isHovered && (
                  <rect
                    x={pad.left + slotW * i + 4}
                    y={pad.top}
                    width={slotW - 8}
                    height={plotH}
                    rx="10"
                    fill="#FAF8F2"
                  />
                )}

                {recH > 0 && (
                  <rect
                    x={x}
                    y={recY}
                    width={barW}
                    height={Math.max(2, recH)}
                    rx={pendH > 0 ? '2' : '6'}
                    fill="#16422C"
                    opacity={hoveredIdx === null || isHovered ? 1 : 0.65}
                  />
                )}

                {pendH > 0 && (
                  <rect
                    x={x}
                    y={pendY}
                    width={barW}
                    height={Math.max(2, pendH)}
                    rx="6"
                    fill="#F59E0B"
                    opacity={hoveredIdx === null || isHovered ? 1 : 0.65}
                  />
                )}

                {m.total > 0 && (
                  <text
                    x={centerX}
                    y={Math.max(pad.top - 4, (pendH > 0 ? pendY : recY) - 6)}
                    textAnchor="middle"
                    className="fill-[#4B5850] text-[10px] font-semibold"
                  >
                    {formatCompactINR(m.total)}
                  </text>
                )}

                <text
                  x={centerX}
                  y={height - 8}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${
                    isHovered ? 'fill-[#16422C] font-bold' : 'fill-[#7B8780]'
                  }`}
                >
                  {m.label}
                </text>

                <rect
                  x={pad.left + slotW * i}
                  y={pad.top}
                  width={slotW}
                  height={plotH + 20}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => onHover(i)}
                />
              </g>
            );
          })}
        </svg>

        {activeMonth && (
          <div className="pointer-events-none absolute top-1 right-2 bg-[#1A241E] text-white text-xs rounded-xl px-3 py-2 shadow-md space-y-0.5">
            <div className="font-semibold text-[#C8E4D3]">{activeMonth.label}</div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#C8E4D3]/80">Received:</span>
              <span className="font-semibold">{formatINR(activeMonth.received)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#FDE68A]/90">Pending:</span>
              <span className="font-semibold">{formatINR(activeMonth.pending)}</span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1 mt-1 border-t border-white/15">
              <span className="text-white/80">Total:</span>
              <span className="font-bold">{formatINR(activeMonth.total)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
