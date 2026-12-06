import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReceiptPdfDocument } from '../../shared/pdfTemplate.js';

let cachedLogoDataUrl = null;

function loadLogoDataUrl() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;

  const candidates = [
    path.join(process.cwd(), 'public', 'saarthi-pin.png'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/saarthi-pin.png'),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const bytes = fs.readFileSync(candidate);
        cachedLogoDataUrl = `data:image/png;base64,${bytes.toString('base64')}`;
        return cachedLogoDataUrl;
      }
    } catch {
      // try next path
    }
  }
  return null;
}

export function generateReceiptPdfBuffer(receipt) {
  const logoDataUrl = loadLogoDataUrl();
  const pdf = buildReceiptPdfDocument(receipt, logoDataUrl);
  const arrayBuffer = pdf.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
