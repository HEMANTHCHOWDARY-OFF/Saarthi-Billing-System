import { verifyBillingApiSecret } from '../../../lib/server/auth.js';
import {
  extractInvoiceId,
  handleRouteError,
  rejectUnsupportedMethod,
  sendJson,
} from '../../../lib/server/http.js';
import { getIntegrationReceiptById } from '../../../lib/server/receiptService.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return rejectUnsupportedMethod(res, ['GET']);
  }

  try {
    const { externalSource } = verifyBillingApiSecret(req);
    const receiptId = extractInvoiceId(req, false);
    const receipt = await getIntegrationReceiptById(receiptId, externalSource);
    return sendJson(res, 200, {
      success: true,
      receipt,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
}
