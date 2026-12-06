import { verifyBillingApiSecret } from '../../../lib/server/auth.js';
import {
  getHeader,
  handleRouteError,
  readJsonBody,
  rejectUnsupportedMethod,
  sendJson,
} from '../../../lib/server/http.js';
import { createIntegrationInvoice } from '../../../lib/server/receiptService.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return rejectUnsupportedMethod(res, ['POST']);
  }

  try {
    verifyBillingApiSecret(req);
    const body = await readJsonBody(req);
    const idempotencyKey = getHeader(req, 'idempotency-key');
    const previewHashHeader = getHeader(req, 'x-preview-hash');

    const result = await createIntegrationInvoice(body, idempotencyKey, {
      previewHashHeader,
    });

    return sendJson(res, result.replayed ? 200 : 201, {
      success: true,
      replayed: result.replayed,
      receipt: result.receipt,
      pdf_url: `/api/v1/invoices/${encodeURIComponent(result.receipt.id)}/pdf`,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
}
