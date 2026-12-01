export function formatINR(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(timeStr) {
  if (!timeStr) return '—';
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${mStr || '00'} ${period}`;
}

export function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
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

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
