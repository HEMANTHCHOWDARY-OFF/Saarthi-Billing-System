# Saarthi Billing System — Server-to-Server API Integration Guide

## 1. Integration Architecture

The Saarthi Billing System acts as the single source of truth for all receipts, financial totals, receipt numbering, partner properties, and earnings (`earning_amount`).

- **Frontend SPA (`src/`)**: React 18 + Vite 6 + Tailwind CSS v4 hosted on Vercel. Authenticated billing users sign in via Firebase Auth and read/edit/delete receipts via Firestore real-time listeners. New manual receipts are created via `POST /api/manual/receipts` (verified with the user's Firebase ID Token).
- **Serverless Backend (`api/`, `lib/server/`)**: Vercel Node.js Serverless Functions using `firebase-admin` to write directly to Cloud Firestore (`saarthi-billing-system`) with atomic transactions.
- **Shared Core (`shared/`)**: Pure ESM modules (`shared/billing.js`, `shared/formatters.js`, `shared/pdfTemplate.js`) used identically by both the browser SPA and the Node.js serverless endpoints.
- **External Consumer (Saarthi Guide Admin Panel)**: Calls `/api/v1/*` exclusively from its server runtime (Cloudflare Workers / Next.js server actions/routes) using `Authorization: Bearer <BILLING_API_SECRET>`. The Saarthi Guide browser and server never connect directly to Firestore and never permanently store PDF files.

---

## 2. Final API Contract

All `/api/v1/*` endpoints require `Authorization: Bearer <BILLING_API_SECRET>` and return `Cache-Control: no-store`.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/v1/properties` | `GET` | Retrieve partner hotels & homestays from Firestore |
| `/api/v1/invoices/validate` | `POST` | Validate input, resolve property, calculate totals, return `preview_hash` (read-only) |
| `/api/v1/invoices` | `POST` | Idempotently create a receipt atomically (`Idempotency-Key` required) |
| `/api/v1/invoices/lookup` | `POST` | Batch lookup active receipts for up to 50 `external_booking_ids` |
| `/api/v1/invoices/:id` | `GET` | Retrieve canonical receipt JSON (scoped to `saarthi_rooms_admin`) |
| `/api/v1/invoices/:id/pdf` | `GET` | Stream A4 PDF binary on demand (`?download=1` for attachment) |
| `/api/manual/receipts` | `POST` | Internal billing-desk endpoint (Firebase ID Token + `Idempotency-Key`) |

Machine-readable specification: [`docs/openapi.yaml`](openapi.yaml).

---

## 3. Request & Response Schemas (Examples)

### `GET /api/v1/properties`

```bash
curl -X GET "https://billing.example.com/api/v1/properties" \
  -H "Authorization: Bearer REPLACE_WITH_BILLING_API_SECRET"
```

Response (`200 OK`):
```json
{
  "success": true,
  "properties": [
    {
      "id": "prop_abc123",
      "name": "Sample Residency",
      "type": "Hotel",
      "phone": "9876543210",
      "address": "Sample Address"
    }
  ]
}
```

### `POST /api/v1/invoices/validate`

```bash
curl -X POST "https://billing.example.com/api/v1/invoices/validate" \
  -H "Authorization: Bearer REPLACE_WITH_BILLING_API_SECRET" \
  -H "Content-Type: application/json" \
  -d '{
    "external_booking_id": "notif_1780000000000_ab12",
    "external_source": "saarthi_rooms_admin",
    "property_id": "prop_abc123",
    "customer_name": "Sample Customer",
    "customer_phone": "9876543210",
    "num_guests": 4,
    "customer_address": "",
    "checkin_date": "2026-12-10",
    "checkin_time": "12:00",
    "checkout_date": "2026-12-11",
    "checkout_time": "11:00",
    "rooms": [{ "room_type": "Standard AC", "count": 2, "charge": 1250 }],
    "food_charges": 400,
    "service_charges": 0,
    "other_charges": 0,
    "discount": 100,
    "advance_amount": 1000,
    "earning_amount": 350,
    "payment_method": "UPI",
    "payment_status": "Partial",
    "notes": "",
    "receipt_date": "2026-12-05"
  }'
```

Response (`200 OK`):
```json
{
  "success": true,
  "valid": true,
  "property": {
    "id": "prop_abc123",
    "name": "Sample Residency",
    "type": "Hotel",
    "phone": "9876543210",
    "address": "Sample Address"
  },
  "calculated": {
    "room_charges": 2500,
    "subtotal": 2900,
    "discount": 100,
    "gst_percent": 0,
    "gst_amount": 0,
    "total_amount": 2800,
    "advance_amount": 1000,
    "balance_due": 1800,
    "earning_amount": 350
  },
  "preview_hash": "8f2b...sha256"
}
```

### `POST /api/v1/invoices`

Include `Idempotency-Key` and **required** `preview_hash` (in the JSON body or `X-Preview-Hash` header) from `/validate` to guarantee the property snapshot and calculated totals match what the admin previewed. New creations without `preview_hash` fail with `422 VALIDATION_ERROR` (`missing_fields: ["preview_hash"]`), while idempotent replays of completed operations succeed (`200 OK`, `replayed: true`) even if the property later changed or was deleted.

```bash
curl -X POST "https://billing.example.com/api/v1/invoices" \
  -H "Authorization: Bearer REPLACE_WITH_BILLING_API_SECRET" \
  -H "Idempotency-Key: op_notif_1780000000000_ab12_1" \
  -H "Content-Type: application/json" \
  -d '{ ...same payload + "preview_hash": "8f2b...sha256" }'
```

- **Zero-total receipt rule**: When `total_amount === 0`, `advance_amount` must be `0`, `payment_status` must be `"Paid"`, and `payment_method` may be `""` (not fabricated).
- **Payment consistency**:
  - `"Pending"`: `advance_amount === 0` (`payment_method` optional/empty; never fabricated).
  - `"Partial"`: `0 < advance_amount < total_amount` (`payment_method` required).
  - `"Paid"`: `advance_amount === total_amount` (`payment_method` required when `total_amount > 0`).
- **Preview consistency**: If property details (`name`, `type`, `phone`, `address`), normalized fields, or totals change between `/validate` and `POST /api/v1/invoices`, the API returns `409 PREVIEW_MISMATCH` with the updated `property`, `calculated`, and new `preview_hash` so the admin must review before confirming again.

### `POST /api/v1/invoices/lookup`

Supports up to 50 unique `external_booking_ids`, chunked internally into Firestore `in` queries of 30 items, sorted newest-first per booking.

---

## 4. Authentication Configuration

- **External Integration (`/api/v1/*`)**: `Authorization: Bearer <BILLING_API_SECRET>`. Validated in `lib/server/auth.js` using SHA-256 + `crypto.timingSafeEqual`. Fails closed (`503`) if `BILLING_API_SECRET` is unset.
- **Manual Billing Desk (`/api/manual/receipts`)**: `Authorization: Bearer <Firebase ID Token>`. Verified via `verifyIdToken(token, true)` + `getUser(uid)` (rejects revoked, disabled, or anonymous accounts, and enforces optional `BILLING_ALLOWED_EMAILS`, `BILLING_ALLOWED_UIDS`, or `BILLING_REQUIRE_CUSTOM_CLAIM`).

---

## 5. Required Environment Variables

See [`.env.example`](../.env.example). Configure all variables in Vercel **Server Environment Variables** (never `VITE_*`):

| Variable | Required | Description |
| --- | --- | --- |
| `BILLING_API_SECRET` | Yes | High-entropy random secret (>= 32 chars) shared with Saarthi Guide backend |
| `FIREBASE_PROJECT_ID` | Yes | Firebase project ID (`saarthi-billing-system`) |
| `FIREBASE_CLIENT_EMAIL` | Yes | Firebase Admin service account email |
| `FIREBASE_PRIVATE_KEY` | Yes | Firebase Admin service account private key (`\n`-escaped) |
| `BILLING_ALLOWED_EMAILS` | Optional | Comma-separated allowlist for manual billing users |
| `BILLING_ALLOWED_UIDS` | Optional | Comma-separated UID allowlist for manual billing users |
| `BILLING_REQUIRE_CUSTOM_CLAIM` | Optional | Set `"true"` to require `billing_authorized: true` custom claim |

Required Firebase Service Account IAM permissions: **Cloud Datastore User** (or `roles/datastore.user` for Firestore read/write/transactions) and **Firebase Authentication Viewer** (`roles/firebaseauth.viewer` for `verifyIdToken` / `getUser`).

---

## 6. Firestore Document Changes

- **`receipts` (existing)**: Integration receipts add backward-compatible fields: `external_booking_id`, `external_source` (`"saarthi_rooms_admin"`), `idempotency_key`, `source` (`"admin_api"` or `"manual_web"`), and `property_id`. Historical manual receipts remain compatible and editable.
- **`receipt_counters` (new)**: Doc ID `SG-YYYYMM` (`Asia/Kolkata`). Stores `{ month_key, last_seq, initialized_from_existing, updated_at }`.
- **`idempotency_records` (new)**: Doc ID = `sha256(namespace + ":" + idempotency_key)`. Stores `{ idempotency_key, external_source, external_booking_id, request_hash, receipt_id, receipt_number, created_at }`.

---

## 7. Firestore Indexes

Defined in [`firestore.indexes.json`](../firestore.indexes.json):
- Collection `receipts`: composite index on `external_source (ASC)`, `external_booking_id (ASC)`.

---

## 8. Receipt Numbering Mechanism

- Format: `SG-YYYYMM-XXXX` (using `Asia/Kolkata` timezone; sequences >= 10000 expand naturally).
- Allocated atomically inside Firestore `db.runTransaction` via `receipt_counters/SG-YYYYMM`.
- On first allocation in a month, existing `receipts` matching `SG-YYYYMM-*` are scanned inside the transaction to initialize `last_seq` above any existing historical sequence. Historical duplicates are logged as warnings without mutating existing documents.
- Deleted receipts never decrement counters; numbers are never reused.

---

## 9. Idempotency Mechanism

- `POST /api/v1/invoices` and `POST /api/manual/receipts` require `Idempotency-Key`.
- Inside the transaction, `idempotency_records` is checked **first**:
  - Same key + same normalized payload hash -> returns existing saved receipt (`200 OK`, `replayed: true`), even if the partner property was later edited or deleted.
  - Same key + different payload hash -> `409 IDEMPOTENCY_CONFLICT`.
  - Same key + deleted receipt -> `409 RECEIPT_DELETED` (never silently recreates or reallocates).
  - Editing an existing receipt preserves `idempotency_key` and external metadata, so subsequent replays return the current edited receipt.

---

## 10. Multiple-Receipt Behavior

`external_booking_id` has **no uniqueness constraint**. An external booking (`notif_<timestamp>_<random>`) can intentionally generate multiple receipts by sending a distinct `Idempotency-Key` for each operation. `POST /api/v1/invoices/lookup` returns all active receipts for each booking sorted newest-first.

---

## 11. Error Codes

Standardized JSON shape: `{ success: false, code, message, missing_fields?, field_errors? }`.

| HTTP | Code | Meaning |
| --- | --- | --- |
| `400` | `MISSING_IDEMPOTENCY_KEY`, `INVALID_IDEMPOTENCY_KEY`, `MALFORMED_JSON`, `EMPTY_BODY`, `INVALID_RECEIPT_ID` | Malformed request or missing required header |
| `401` | `UNAUTHORIZED` | Missing or invalid Bearer secret or Firebase ID token |
| `403` | `FORBIDDEN` | Authenticated Firebase user is disabled or not in billing allowlist |
| `404` | `PROPERTY_NOT_FOUND`, `RECEIPT_NOT_FOUND`, `NOT_FOUND` | Resource missing or belongs to another source |
| `405` | `METHOD_NOT_ALLOWED` | Wrong HTTP method |
| `409` | `IDEMPOTENCY_CONFLICT`, `RECEIPT_DELETED`, `PREVIEW_MISMATCH` | Key/payload conflict, deleted replay, or stale preview |
| `413` | `PAYLOAD_TOO_LARGE` | Body exceeds 100 KB |
| `415` | `INVALID_CONTENT_TYPE` | Missing `application/json` |
| `422` | `VALIDATION_ERROR`, `INVALID_PROPERTY` | Missing/invalid fields or contradictory financial state |
| `500` | `INTERNAL_SERVER_ERROR` | Sanitized unexpected server error |
| `503` | `SERVICE_UNAVAILABLE` | Missing server env configuration |

---

## 12. PDF Retrieval

`GET /api/v1/invoices/:id/pdf` loads the canonical receipt from Firestore, renders the A4 PDF in memory via `shared/pdfTemplate.js` + `public/saarthi-pin.png`, and streams `application/pdf` with `Cache-Control: no-store`. Pass `?download=1` for `Content-Disposition: attachment; filename="<receipt_number>.pdf"` or omit for `inline`. `earning_amount` and internal metadata never appear on the PDF.

---

## 13. Local Testing Instructions

- **Unit, PDF, Bundle & Mock HTTP Contract Tests**:
  ```bash
  npm test
  ```
- **Firestore Emulator Integration Tests**:
  Start the Firebase Firestore Emulator (e.g., on `127.0.0.1:8080`) and run:
  ```bash
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm test
  ```
- **Local Full-Stack Dev (Vite + Serverless API Handlers)**:
  Configure `.env.local` (for test Firebase / Emulator) and run:
  ```bash
  npm run dev:fullstack
  ```
  (Existing `npm run dev` remains untouched for the legacy local setup.)

---

## 14. Vercel Deployment & Cutover Instructions

1. Add all required server environment variables in Vercel Project Settings (Production & Preview).
2. Deploy the updated application to Vercel (`vercel.json` builds `dist/` and bundles `public/saarthi-pin.png` with `api/**/*.js`).
3. Verify manual receipt creation (`/api/manual/receipts`), editing, deletion, and `/api/v1/*` endpoints against the deployed app.
4. **Cutover Firestore**:
   - Deploy `firestore.indexes.json` via `firebase deploy --only firestore:indexes` (or create composite index in Firebase Console).
   - Deploy `firestore.rules` via `firebase deploy --only firestore:rules` (or publish in Firebase Console) **only after** confirming all active billing users have refreshed onto the new frontend!
   - Note: Any partner properties previously saved only in a user's browser `localStorage` fallback cannot be seen by `/api/v1/properties`; ensure `properties` rules are published and properties are saved in Firestore.

---

## 15. Rollback Strategy

- **Application Rollback**: If an issue occurs after deploying the app (before or after rules cutover), revert to the previous Vercel deployment.
- **Rules Compatibility**: If `firestore.rules` has already been updated to `allow create: if false` on `receipts`, **first** restore `allow read, write: if request.auth != null;` on `receipts` in `firestore.rules` before rolling back the frontend to a pre-`/api/manual/receipts` version—otherwise the old browser frontend would receive `permission-denied` on manual receipt creation. Keep `receipt_counters` and `idempotency_records` locked (`allow read, write: if false`).

---

## 16. Connecting the Saarthi Guide Admin Panel

1. Store `SAARTHI_BILLING_BASE_URL` (e.g., `https://your-billing-domain.vercel.app`) and `SAARTHI_BILLING_API_SECRET` (`BILLING_API_SECRET`) strictly in Saarthi Guide's server/Worker secrets (Cloudflare Workers / Next.js server-only env—never `NEXT_PUBLIC_*`).
2. In `/saarthihoteladmin` server actions / API routes:
   - Fetch properties from `GET /api/v1/properties` to populate the property selector.
   - Before showing the confirmation modal, call `POST /api/v1/invoices/validate` and keep the returned `preview_hash`.
   - Generate a unique `operationKey` (`crypto.randomUUID()`) per intentional receipt-creation click; reuse that same `Idempotency-Key` across automatic retries of the same operation, and generate a new key for additional receipts on the same booking.
   - Submit `POST /api/v1/invoices` with `preview_hash`. If `409 PREVIEW_MISMATCH` is returned, display the updated totals/property details to the admin for re-confirmation.
   - Use `POST /api/v1/invoices/lookup` on booking lists to show all generated receipts (`receipt_number`, `total_amount`, `balance_due`, `payment_status`).
   - Proxy PDF previews/downloads through a Saarthi Guide authenticated server route calling `GET /api/v1/invoices/:id/pdf` with the Bearer secret—never expose `BILLING_API_SECRET` to the admin browser and never store PDF files permanently.
