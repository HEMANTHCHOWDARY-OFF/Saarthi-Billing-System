import { buildReceiptPdfDocument } from '../../shared/pdfTemplate.js';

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

export async function generateReceiptPdf(receipt) {
  const logoDataUrl = await getLogoDataUrl();
  const pdf = buildReceiptPdfDocument(receipt, logoDataUrl);
  pdf.save(`${receipt.receipt_number || 'saarthi-receipt'}.pdf`);
}
