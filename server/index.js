import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createReceipt,
  deleteReceipt,
  generateNextReceiptNumber,
  getReceiptById,
  getStats,
  listReceipts,
  updateReceipt,
} from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT) || 3001;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function validateReceiptPayload(body) {
  const required = [
    ['customer_name', 'Customer Name'],
    ['customer_phone', 'Customer Phone Number'],
    ['num_guests', 'Number of Guests'],
    ['hotel_name', 'Hotel Name'],
    ['hotel_phone', 'Hotel Phone Number'],
    ['checkin_date', 'Check-in Date'],
    ['checkin_time', 'Check-in Time'],
    ['checkout_date', 'Check-out Date'],
    ['checkout_time', 'Check-out Time'],
  ];

  for (const [key, label] of required) {
    if (body[key] === undefined || body[key] === null || String(body[key]).trim() === '') {
      return `${label} is required.`;
    }
  }

  if (Number(body.num_guests) < 1) {
    return 'Number of Guests must be at least 1.';
  }

  const numericFields = [
    'room_charges',
    'food_charges',
    'service_charges',
    'other_charges',
    'discount',
    'gst_percent',
    'advance_amount',
  ];
  for (const field of numericFields) {
    if (body[field] !== undefined && body[field] !== '' && Number(body[field]) < 0) {
      return `${field.replace('_', ' ')} cannot be negative.`;
    }
  }

  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  try {
    // API routes
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/stats' && req.method === 'GET') {
      return sendJson(res, 200, getStats());
    }

    if (pathname === '/api/receipts/next-number' && req.method === 'GET') {
      return sendJson(res, 200, { receiptNumber: generateNextReceiptNumber() });
    }

    if (pathname === '/api/receipts' && req.method === 'GET') {
      const search = url.searchParams.get('search') || '';
      const status = url.searchParams.get('status') || '';
      const date = url.searchParams.get('date') || '';
      return sendJson(res, 200, { receipts: listReceipts({ search, status, date }) });
    }

    if (pathname === '/api/receipts' && req.method === 'POST') {
      const body = await readBody(req);
      const error = validateReceiptPayload(body);
      if (error) return sendJson(res, 400, { error });
      const created = createReceipt(body);
      return sendJson(res, 201, { receipt: created });
    }

    const receiptMatch = pathname.match(/^\/api\/receipts\/([^/]+)$/);
    if (receiptMatch) {
      const id = decodeURIComponent(receiptMatch[1]);

      if (req.method === 'GET') {
        const receipt = getReceiptById(id);
        if (!receipt) return sendJson(res, 404, { error: 'Receipt not found.' });
        return sendJson(res, 200, { receipt });
      }

      if (req.method === 'PUT') {
        const body = await readBody(req);
        const error = validateReceiptPayload(body);
        if (error) return sendJson(res, 400, { error });
        const updated = updateReceipt(id, body);
        if (!updated) return sendJson(res, 404, { error: 'Receipt not found.' });
        return sendJson(res, 200, { receipt: updated });
      }

      if (req.method === 'DELETE') {
        const deleted = deleteReceipt(id);
        if (!deleted) return sendJson(res, 404, { error: 'Receipt not found.' });
        return sendJson(res, 200, { ok: true });
      }
    }

    // Serve built frontend in production
    if (fs.existsSync(DIST_DIR)) {
      let filePath = path.join(DIST_DIR, pathname === '/' ? 'index.html' : pathname);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      return fs.createReadStream(filePath).pipe(res);
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const status = err.statusCode || 500;
    return sendJson(res, status, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`Saarthi Guide Billing server running on http://localhost:${PORT}`);
});
