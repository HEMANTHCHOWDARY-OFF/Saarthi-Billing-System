export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function applySecurityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function sendJson(res, status, payload) {
  applySecurityHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function sendError(res, status, code, message, extra = {}) {
  return sendJson(res, status, {
    success: false,
    code,
    message,
    ...extra,
  });
}

export function getHeader(req, name) {
  const target = name.toLowerCase();
  const headers = req.headers || {};
  if (typeof headers.get === 'function') {
    return headers.get(target) || '';
  }
  const val = headers[target];
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

export async function readJsonBody(req, maxBytes = 100 * 1024) {
  const contentType = getHeader(req, 'content-type').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      415,
      'INVALID_CONTENT_TYPE',
      'Content-Type header must be application/json.'
    );
  }

  // If Vercel or middleware already parsed req.body
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit.');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new ApiError(400, 'MALFORMED_JSON', 'Invalid JSON request body.');
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit.');
      }
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new ApiError(400, 'MALFORMED_JSON', 'Invalid JSON request body.');
      }
    }
    if (typeof req.body === 'object') {
      const approxSize = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (approxSize > maxBytes) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit.');
      }
      return req.body;
    }
  }

  // Raw Node IncomingMessage stream
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(
          new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit.')
        );
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        reject(new ApiError(400, 'EMPTY_BODY', 'JSON request body is required.'));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new ApiError(400, 'MALFORMED_JSON', 'Invalid JSON request body.'));
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      reject(new ApiError(400, 'REQUEST_READ_ERROR', 'Unable to read request body.'));
    });
  });
}

export function handleRouteError(res, err) {
  if (err instanceof ApiError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }
  console.error('[Billing API Error]', err?.message || 'Unexpected error');
  return sendError(
    res,
    500,
    'INTERNAL_SERVER_ERROR',
    'An unexpected internal error occurred.'
  );
}

export function rejectUnsupportedMethod(res, allowedMethods) {
  res.setHeader('Allow', allowedMethods.join(', '));
  return sendError(
    res,
    405,
    'METHOD_NOT_ALLOWED',
    `Method not allowed. Allowed methods: ${allowedMethods.join(', ')}.`
  );
}

export function getQueryParam(req, name) {
  if (req.query && req.query[name] !== undefined) {
    const val = req.query[name];
    return Array.isArray(val) ? val[0] : String(val);
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get(name) || '';
  } catch {
    return '';
  }
}

export function extractInvoiceId(req, isPdfRoute = false) {
  if (req.query && req.query.id !== undefined) {
    const val = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
    return decodeURIComponent(String(val || '').trim());
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const segments = url.pathname.split('/').filter(Boolean);
    if (isPdfRoute) {
      // /api/v1/invoices/:id/pdf
      if (segments.length >= 2 && segments[segments.length - 1] === 'pdf') {
        return decodeURIComponent(segments[segments.length - 2] || '');
      }
      return '';
    }
    return decodeURIComponent(segments[segments.length - 1] || '');
  } catch {
    return '';
  }
}
