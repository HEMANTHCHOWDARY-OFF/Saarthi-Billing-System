import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import propertiesHandler from '../api/v1/properties.js';
import validateHandler from '../api/v1/invoices/validate.js';
import createInvoiceHandler from '../api/v1/invoices/index.js';
import lookupHandler from '../api/v1/invoices/lookup.js';
import getInvoiceHandler from '../api/v1/invoices/[id].js';
import getInvoicePdfHandler from '../api/v1/invoices/[id]/pdf.js';
import manualReceiptsHandler from '../api/manual/receipts/index.js';
import { sendError } from '../lib/server/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

for (const envFile of ['.env.local', '.env']) {
  const fullPath = path.join(ROOT_DIR, envFile);
  if (fs.existsSync(fullPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(fullPath);
  }
}

const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);

export function createApiServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = url.pathname;
    req.query = Object.fromEntries(url.searchParams.entries());

    if (pathname === '/api/v1/properties') {
      return propertiesHandler(req, res);
    }
    if (pathname === '/api/v1/invoices/validate') {
      return validateHandler(req, res);
    }
    if (pathname === '/api/v1/invoices/lookup') {
      return lookupHandler(req, res);
    }
    if (pathname === '/api/v1/invoices') {
      return createInvoiceHandler(req, res);
    }

    const pdfMatch = pathname.match(/^\/api\/v1\/invoices\/([^/]+)\/pdf$/);
    if (pdfMatch) {
      req.query.id = decodeURIComponent(pdfMatch[1]);
      return getInvoicePdfHandler(req, res);
    }

    const singleMatch = pathname.match(/^\/api\/v1\/invoices\/([^/]+)$/);
    if (singleMatch) {
      req.query.id = decodeURIComponent(singleMatch[1]);
      return getInvoiceHandler(req, res);
    }

    if (pathname === '/api/manual/receipts') {
      return manualReceiptsHandler(req, res);
    }

    return sendError(res, 404, 'NOT_FOUND', 'API route not found.');
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createApiServer();
  server.listen(PORT, () => {
    console.log(`Saarthi Billing Serverless API dev server running on http://localhost:${PORT}`);
  });
}
