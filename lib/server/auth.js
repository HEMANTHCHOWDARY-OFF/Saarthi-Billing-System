import crypto from 'node:crypto';
import { getAdminAuth } from './firebaseAdmin.js';
import { ApiError, getHeader } from './http.js';

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

export function verifyBillingApiSecret(req) {
  const configuredSecret = (process.env.BILLING_API_SECRET || '').trim();
  if (!configuredSecret) {
    throw new ApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'Billing integration authentication is not configured.'
    );
  }

  const authHeader = getHeader(req, 'authorization').trim();
  if (!authHeader) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Missing Authorization header.');
  }

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid Authorization header format.');
  }

  const providedToken = match[1].trim();
  const expectedDigest = sha256Buffer(configuredSecret);
  const providedDigest = sha256Buffer(providedToken);

  if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid API credentials.');
  }

  return {
    externalSource: 'saarthi_rooms_admin',
  };
}

function parseAllowlist(envValue) {
  if (!envValue || typeof envValue !== 'string') return [];
  return envValue
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export async function verifyAuthorizedBillingUser(req) {
  const authHeader = getHeader(req, 'authorization').trim();
  if (!authHeader) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid authentication token format.');
  }

  const idToken = match[1].trim();
  const adminAuth = await getAdminAuth();

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired authentication session.');
  }

  if (!decoded?.uid || decoded?.firebase?.sign_in_provider === 'anonymous') {
    throw new ApiError(403, 'FORBIDDEN', 'Account is not authorized for billing operations.');
  }

  let userRecord;
  try {
    userRecord = await adminAuth.getUser(decoded.uid);
  } catch {
    throw new ApiError(403, 'FORBIDDEN', 'Account is not authorized for billing operations.');
  }

  if (userRecord.disabled) {
    throw new ApiError(403, 'FORBIDDEN', 'Account has been disabled.');
  }

  const allowedEmails = parseAllowlist(process.env.BILLING_ALLOWED_EMAILS);
  if (allowedEmails.length > 0) {
    const email = (userRecord.email || '').trim().toLowerCase();
    if (!email || !allowedEmails.includes(email)) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Account email is not authorized for billing operations.'
      );
    }
  }

  const allowedUids = parseAllowlist(process.env.BILLING_ALLOWED_UIDS);
  if (allowedUids.length > 0) {
    if (!allowedUids.includes(userRecord.uid.toLowerCase())) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Account UID is not authorized for billing operations.'
      );
    }
  }

  if ((process.env.BILLING_REQUIRE_CUSTOM_CLAIM || '').trim().toLowerCase() === 'true') {
    const hasClaim =
      decoded.billing_authorized === true ||
      userRecord.customClaims?.billing_authorized === true;
    if (!hasClaim) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Account lacks required billing authorization claim.'
      );
    }
  }

  return {
    uid: userRecord.uid,
    email: userRecord.email || '',
  };
}
