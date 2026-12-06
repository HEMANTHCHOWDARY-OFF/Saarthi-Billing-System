import { verifyAuthorizedBillingUser } from '../../../lib/server/auth.js';
import {
  getHeader,
  handleRouteError,
  readJsonBody,
  rejectUnsupportedMethod,
  sendJson,
} from '../../../lib/server/http.js';
import { createManualReceipt } from '../../../lib/server/receiptService.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return rejectUnsupportedMethod(res, ['POST']);
  }

  try {
    const user = await verifyAuthorizedBillingUser(req);
    const body = await readJsonBody(req);
    const idempotencyKey = getHeader(req, 'idempotency-key');

    const result = await createManualReceipt(body, idempotencyKey, user);

    return sendJson(res, result.replayed ? 200 : 201, {
      success: true,
      replayed: result.replayed,
      receipt: result.receipt,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
}
