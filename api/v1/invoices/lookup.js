import { verifyBillingApiSecret } from '../../../lib/server/auth.js';
import {
  handleRouteError,
  readJsonBody,
  rejectUnsupportedMethod,
  sendJson,
} from '../../../lib/server/http.js';
import { batchLookupIntegrationReceipts } from '../../../lib/server/receiptService.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return rejectUnsupportedMethod(res, ['POST']);
  }

  try {
    verifyBillingApiSecret(req);
    const body = await readJsonBody(req);
    const results = await batchLookupIntegrationReceipts(body);
    return sendJson(res, 200, {
      success: true,
      results,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
}
