import { jsPDF } from 'jspdf';
import { formatDate, formatTime } from './format';

let cachedLogoDataUrl = null;

async function getLogoDataUrl() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch('/saarthi-pin.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

function formatPdfINR(amount) {
  const num = Number(amount) || 0;
  return (
    'Rs. ' +
    new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num)
  );
}

export async function generateReceiptPdf(receipt) {
  const logoDataUrl = await getLogoDataUrl();

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm
  const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Colors (Saarthi Guide Forest Green & Cream)
  const GREEN = [22, 66, 44]; // #16422C
  const LIGHT_MINT = [230, 242, 235]; // #E6F2EB
  const CREAM = [250, 248, 242]; // #FAF8F2
  const BORDER = [220, 216, 205]; // #DCD8CD
  const TEXT_DARK = [26, 36, 30]; // #1A241E
  const TEXT_MUTED = [92, 105, 97]; // #5C6961

  // Watermark Logo in center of receipt body (drawn first so it sits behind content)
  if (logoDataUrl) {
    try {
      pdf.saveGraphicsState();
      pdf.setGState(new pdf.GState({ opacity: 0.06 }));
      const wmSize = 86;
      pdf.addImage(
        logoDataUrl,
        'PNG',
        (pageWidth - wmSize) / 2,
        (pageHeight - wmSize) / 2 + 10,
        wmSize,
        wmSize
      );
      pdf.restoreGraphicsState();
    } catch {
      // ignore if GState unavailable
    }
  }

  // Header Banner
  pdf.setFillColor(...GREEN);
  pdf.roundedRect(margin, y, contentWidth, 28, 3, 3, 'F');

  // Official Saarthi Guide Logo Badge
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(margin + 6, y + 6, 16, 16, 3, 3, 'F');
  if (logoDataUrl) {
    pdf.addImage(logoDataUrl, 'PNG', margin + 7.5, y + 7.5, 13, 13);
  }

  // Brand Title
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text('Saarthi Guide', margin + 26, y + 13);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(182, 222, 198);
  pdf.text('Hotel Billing & Stay Receipt', margin + 26, y + 19.5);

  // Receipt Meta (Right side of header)
  pdf.setTextColor(182, 222, 198);
  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.text('OFFICIAL STAY RECEIPT', pageWidth - margin - 6, y + 9, { align: 'right' });

  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(12);
  pdf.text(String(receipt.receipt_number || ''), pageWidth - margin - 6, y + 16, {
    align: 'right',
  });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(217, 239, 226);
  pdf.text(`Date: ${formatDate(receipt.receipt_date)}`, pageWidth - margin - 6, y + 22, {
    align: 'right',
  });

  y += 34;

  // Hotel & Customer Cards Side-by-Side
  const colGap = 5;
  const colWidth = (contentWidth - colGap) / 2;
  const cardHeight = 34;

  // Hotel Card
  pdf.setFillColor(...CREAM);
  pdf.setDrawColor(...BORDER);
  pdf.roundedRect(margin, y, colWidth, cardHeight, 2.5, 2.5, 'FD');

  pdf.setTextColor(...GREEN);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('HOTEL / PROPERTY DETAILS', margin + 4, y + 6);

  pdf.setTextColor(...TEXT_DARK);
  pdf.setFontSize(11);
  pdf.text(String(receipt.hotel_name || ''), margin + 4, y + 13, {
    maxWidth: colWidth - 8,
  });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text(`Phone: ${receipt.hotel_phone || ''}`, margin + 4, y + 19.5);
  if (receipt.hotel_address) {
    pdf.text(String(receipt.hotel_address), margin + 4, y + 25, {
      maxWidth: colWidth - 8,
    });
  }

  // Customer Card
  const rightX = margin + colWidth + colGap;
  pdf.setFillColor(...CREAM);
  pdf.setDrawColor(...BORDER);
  pdf.roundedRect(rightX, y, colWidth, cardHeight, 2.5, 2.5, 'FD');

  pdf.setTextColor(...GREEN);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('BILLED TO (GUEST)', rightX + 4, y + 6);

  pdf.setTextColor(...TEXT_DARK);
  pdf.setFontSize(11);
  pdf.text(String(receipt.customer_name || ''), rightX + 4, y + 13, {
    maxWidth: colWidth - 8,
  });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text(`Phone: ${receipt.customer_phone || ''}`, rightX + 4, y + 19.5);
  pdf.text(`Guests: ${receipt.num_guests || 1}`, rightX + 4, y + 24.5);
  if (receipt.customer_address) {
    pdf.text(String(receipt.customer_address), rightX + 4, y + 29.5, {
      maxWidth: colWidth - 8,
    });
  }

  y += cardHeight + 5;

  // Stay Details Strip
  const roomsList =
    Array.isArray(receipt.rooms) && receipt.rooms.length > 0
      ? receipt.rooms
      : receipt.room_type
      ? [{ room_type: receipt.room_type, count: receipt.num_rooms || 1, charge: null }]
      : [{ room_type: 'Standard', count: receipt.num_rooms || 1, charge: null }];

  const roomsText = roomsList.map((r) => `${r.count} x ${r.room_type}`).join(', ');
  const stayHeight = 20;

  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(...BORDER);
  pdf.roundedRect(margin, y, contentWidth, stayHeight, 2.5, 2.5, 'FD');

  const q1 = margin + 4;
  const q2 = margin + 46;
  const q3 = margin + 90;

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text('CHECK-IN', q1, y + 6);
  pdf.text('CHECK-OUT', q2, y + 6);
  pdf.text(
    `ROOMS & GUESTS (${receipt.num_rooms || 1} Room(s) • ${receipt.num_guests || 1} Guest(s))`,
    q3,
    y + 6
  );

  pdf.setFontSize(9.5);
  pdf.setTextColor(...TEXT_DARK);
  pdf.text(formatDate(receipt.checkin_date), q1, y + 11.5);
  pdf.text(formatDate(receipt.checkout_date), q2, y + 11.5);
  pdf.setTextColor(...GREEN);
  pdf.text(roomsText, q3, y + 11.5, { maxWidth: contentWidth - 94 });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text(formatTime(receipt.checkin_time), q1, y + 16.5);
  pdf.text(formatTime(receipt.checkout_time), q2, y + 16.5);

  y += stayHeight + 6;

  // Itemized Billing Table
  const hasPerRoomCharges = roomsList.some((r) => r.charge != null && Number(r.charge) > 0);
  const lineItems = [
    ...(hasPerRoomCharges
      ? roomsList.map((r) => {
          const count = Math.max(1, parseInt(r.count, 10) || 1);
          const unitCharge = Math.max(0, Number(r.charge) || 0);
          return {
            label: `Room Charges - ${count} x ${r.room_type}`,
            amount: Math.round((count * unitCharge + Number.EPSILON) * 100) / 100,
            alwaysShow: true,
          };
        })
      : [{ label: 'Room Charges', amount: receipt.room_charges, alwaysShow: true }]),
    { label: 'Food Charges', amount: receipt.food_charges },
    { label: 'Additional Service Charges', amount: receipt.service_charges },
    { label: 'Other Charges', amount: receipt.other_charges },
  ].filter((item) => item.alwaysShow || Number(item.amount) > 0);

  // Table Header
  pdf.setFillColor(244, 243, 238);
  pdf.setDrawColor(...BORDER);
  pdf.rect(margin, y, contentWidth, 9, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(60, 72, 65);
  pdf.text('DESCRIPTION', margin + 4, y + 6);
  pdf.text('AMOUNT (INR)', pageWidth - margin - 4, y + 6, { align: 'right' });
  y += 9;

  // Table Rows
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  for (const item of lineItems) {
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(240, 237, 229);
    pdf.rect(margin, y, contentWidth, 9, 'FD');

    pdf.setTextColor(...TEXT_DARK);
    pdf.text(item.label, margin + 4, y + 6);
    pdf.setFont('helvetica', 'bold');
    pdf.text(formatPdfINR(item.amount), pageWidth - margin - 4, y + 6, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    y += 9;
  }

  // Totals Box
  const hasDiscount = Number(receipt.discount) > 0;
  const totalsHeight = hasDiscount ? 38 : 31;
  pdf.setFillColor(...CREAM);
  pdf.setDrawColor(...BORDER);
  pdf.rect(margin, y, contentWidth, totalsHeight, 'FD');

  let ty = y + 6.5;
  pdf.setFontSize(9);
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text('Subtotal', margin + 4, ty);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...TEXT_DARK);
  pdf.text(formatPdfINR(receipt.subtotal), pageWidth - margin - 4, ty, { align: 'right' });

  if (hasDiscount) {
    ty += 6.5;
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(21, 128, 61);
    pdf.text('Discount', margin + 4, ty);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`- ${formatPdfINR(receipt.discount)}`, pageWidth - margin - 4, ty, {
      align: 'right',
    });
  }

  ty += 7.5;
  pdf.setDrawColor(...BORDER);
  pdf.line(margin + 4, ty - 4.5, pageWidth - margin - 4, ty - 4.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.setTextColor(...GREEN);
  pdf.text('Total Charges', margin + 4, ty);
  pdf.text(formatPdfINR(receipt.total_amount), pageWidth - margin - 4, ty, { align: 'right' });

  ty += 6.5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text('Advance Paid', margin + 4, ty);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...TEXT_DARK);
  pdf.text(formatPdfINR(receipt.advance_amount), pageWidth - margin - 4, ty, { align: 'right' });

  ty += 6.5;
  pdf.setFontSize(9.5);
  pdf.text('Balance Due', margin + 4, ty);
  if (Number(receipt.balance_due) > 0) {
    pdf.setTextColor(180, 83, 9);
  } else {
    pdf.setTextColor(21, 128, 61);
  }
  pdf.text(formatPdfINR(receipt.balance_due), pageWidth - margin - 4, ty, { align: 'right' });

  y += totalsHeight + 8;

  // Payment Info & Notes (No Authorized Signature)
  pdf.setFillColor(...LIGHT_MINT);
  pdf.roundedRect(margin, y, 58, 8, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...GREEN);
  pdf.text(`Payment: ${receipt.payment_method || 'Cash'}`, margin + 3, y + 5.3);

  pdf.setFillColor(244, 243, 238);
  pdf.roundedRect(margin + 62, y, 36, 8, 2, 2, 'F');
  pdf.setTextColor(...TEXT_DARK);
  pdf.text(`Status: ${receipt.payment_status || 'Paid'}`, margin + 65, y + 5.3);

  if (receipt.notes) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...TEXT_MUTED);
    pdf.text(`Notes: ${receipt.notes}`, margin, y + 15, { maxWidth: contentWidth });
  }

  // Footer
  pdf.setDrawColor(...BORDER);
  pdf.line(margin, 276, pageWidth - margin, 276);
  pdf.setFontSize(8);
  pdf.setTextColor(...TEXT_MUTED);
  pdf.text(
    'This is a computer-generated receipt issued through Saarthi Guide Billing & Receipts.',
    pageWidth / 2,
    282,
    { align: 'center' }
  );

  pdf.save(`${receipt.receipt_number || 'saarthi-receipt'}.pdf`);
}
