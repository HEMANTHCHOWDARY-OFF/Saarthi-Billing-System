import { verifyBillingApiSecret } from '../../../../lib/server/auth.js';
import {
  applySecurityHeaders,
  extractInvoiceId,
  getQueryParam,
  handleRouteError,
  rejectUnsupportedMethod,
} from '../../../../lib/server/http.js';
import { generateReceiptPdfBuffer } from '../../../../lib/server/pdfNode.js';
import { getIntegrationReceiptById } from '../../../../lib/server/receiptService.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return rejectUnsupportedMethod(res, ['GET']);
  }

  try {
    const { externalSource } = verifyBillingApiSecret(req);
    const receiptId = extractInvoiceId(req, true);
    const receipt = await getIntegrationReceiptById(receiptId, externalSource);
    const pdfBuffer = generateReceiptPdfBuffer(receipt);

    const downloadParam = getQueryParam(req, 'download').toLowerCase();
    const isAttachment = downloadParam === '1' || downloadParam === 'true';
    const rawFileBase = String(receipt.receipt_number || 'saarthi-receipt').replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );

    applySecurityHeaders(res);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isAttachment ? 'attachment' : 'inline'}; filename="${rawFileBase}.pdf"`
    );
    res.setHeader('Content-Length', String(pdfBuffer.length));
    return res.end(pdfBuffer);
  } catch (err) {
    return handleRouteError(res, err);
  }
}
