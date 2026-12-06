import { verifyBillingApiSecret } from '../../lib/server/auth.js';
import {
  handleRouteError,
  rejectUnsupportedMethod,
  sendJson,
} from '../../lib/server/http.js';
import { listAuthoritativeProperties } from '../../lib/server/receiptService.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return rejectUnsupportedMethod(res, ['GET']);
  }

  try {
    verifyBillingApiSecret(req);
    const properties = await listAuthoritativeProperties();
    return sendJson(res, 200, {
      success: true,
      properties,
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
}
