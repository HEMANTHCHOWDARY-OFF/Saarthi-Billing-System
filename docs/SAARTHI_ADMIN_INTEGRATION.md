# Saarthi Guide Admin Integration Handoff (`saarthi_rooms_admin`)

This standalone specification describes how the separate **Saarthi Guide** application (Next.js App Router, TypeScript, Cloudflare Workers via OpenNext, `/saarthihoteladmin`) must integrate with the **Saarthi Billing System** via secure server-to-server HTTPS calls.

> **Important Security Boundary**: Never call the Billing API from the Saarthi Guide browser, never embed `BILLING_API_SECRET` in client code or `NEXT_PUBLIC_*` variables, never connect to the billing Firestore database directly, and never permanently store generated PDF files in Saarthi Guide storage or Supabase.

---

## 1. Base URL & Authentication Configuration

Configure the following server-only secrets in Saarthi Guide (Cloudflare Workers / Next.js server runtime):

| Variable | Example / Placeholder | Notes |
| --- | --- | --- |
| `SAARTHI_BILLING_BASE_URL` | `https://your-billing-domain.vercel.app` | Base HTTPS URL of the deployed Saarthi Billing System (no trailing slash) |
| `SAARTHI_BILLING_API_SECRET` | `REPLACE_WITH_HIGH_ENTROPY_BILLING_API_SECRET` | Must match `BILLING_API_SECRET` on the billing server (`>= 32` chars) |

Every request to `/api/v1/*` must include:
```http
Authorization: Bearer <SAARTHI_BILLING_API_SECRET>
```

All `/api/v1/*` responses include `Cache-Control: no-store, no-cache, must-revalidate, private`.

---

## 2. Endpoints Overview

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/properties` | Fetch partner hotels and homestays from Firestore |
| `POST` | `/api/v1/invoices/validate` | Validate payload, resolve property snapshot, calculate totals, and return `preview_hash` |
| `POST` | `/api/v1/invoices` | Confirm and atomically create receipt (`Idempotency-Key` + `preview_hash` required) |
| `POST` | `/api/v1/invoices/lookup` | Batch lookup active receipts for up to 50 `external_booking_ids` |
| `GET` | `/api/v1/invoices/:id` | Retrieve full canonical receipt JSON |
| `GET` | `/api/v1/invoices/:id/pdf` | Stream A4 PDF binary on demand (`?download=1` for attachment) |

No editing or deletion endpoints exist on the integration API; receipt edits and deletions are performed exclusively inside the Saarthi Billing application.

Machine-readable OpenAPI 3.1 contract: [`docs/openapi.yaml`](openapi.yaml).

---

## 3. Property Selection Workflow

1. Server-side, fetch `GET /api/v1/properties` to populate the hotel/homestay selector in `/saarthihoteladmin`.
2. Let the admin pick the authoritative `property_id` (`Hotel` or `Homestay`).
3. Do **not** send custom `hotel_name`, `hotel_phone`, or `hotel_address` overrides—the billing server resolves those authoritatively from Firestore `properties` and stores a historical snapshot on the receipt.

**Example Response (`200 OK`)**:
```json
{
  "success": true,
  "properties": [
    {
      "id": "prop_example_01",
      "name": "Sample Residency",
      "type": "Hotel",
      "phone": "9876543210",
      "address": "Sample Street, Tirupati"
    }
  ]
}
```

---

## 4. Required & Optional Billing Fields and Validation Rules

### Required Fields (`POST /api/v1/invoices/validate` & `POST /api/v1/invoices`)
| Field | Type | Validation Rules |
| --- | --- | --- |
| `external_booking_id` | `string` | Non-empty, max 128 chars, no newlines (e.g. `notif_1780000000000_ab12`) |
| `external_source` | `string` | Must equal `"saarthi_rooms_admin"` |
| `property_id` | `string` | Non-empty Firestore property document ID (no `/`) |
| `customer_name` | `string` | Non-empty string, max 200 chars |
| `customer_phone` | `string` | String containing at least 7 numeric digits |
| `num_guests` | `integer` | Integer `>= 1` |
| `checkin_date` | `string` | Valid calendar date `YYYY-MM-DD` |
| `checkin_time` | `string` | Valid 24-hour time `HH:mm` |
| `checkout_date` | `string` | Valid calendar date `YYYY-MM-DD`, must be `>= checkin_date` |
| `checkout_time` | `string` | Valid 24-hour time `HH:mm` |
| `room_charges` or `rooms` | `number` / `array` | Either valid itemized `rooms` with unit charges OR flat `room_charges >= 0` |
| `advance_amount` | `number` | Explicitly required (`0` when unpaid), finite number `>= 0` and `<= total_amount` |
| `payment_status` | `string` | `"Paid"`, `"Partial"`, or `"Pending"` |
| `payment_method` | `string` | **Required** when `advance_amount > 0`: `"UPI"`, `"Cash"`, `"Card"`, or `"Bank Transfer"`. Omit or pass `""` when `advance_amount === 0` (never fabricated). |
| `preview_hash` | `string` | **Required for new creations** on `POST /api/v1/invoices` (via JSON `preview_hash` or `X-Preview-Hash` header). Obtained from `/api/v1/invoices/validate`. |

### Optional Fields
| Field | Type | Validation Rules / Default |
| --- | --- | --- |
| `customer_address` | `string` | Optional, default `""` |
| `receipt_date` | `string` | Optional `YYYY-MM-DD`, defaults to today in `Asia/Kolkata` |
| `rooms` | `array` | Non-empty array of `{ room_type, count, charge? }`. Allowed `room_type`: `"Standard Non-AC"`, `"Standard AC"`, `"Deluxe AC"`, `"Super Deluxe"`, `"Family Suite"`, `"Dormitory"`. `count`: integer `>= 1`. `charge`: `null` or `>= 0`. |
| `food_charges` | `number` | Finite number `>= 0`, default `0` |
| `service_charges` | `number` | Finite number `>= 0`, default `0` |
| `other_charges` | `number` | Finite number `>= 0`, default `0` |
| `discount` | `number` | Finite number `>= 0` and `<= subtotal`, default `0` |
| `earning_amount` | `number` | Finite number `>= 0`, default `0` (internal only; never printed on customer PDF) |
| `notes` | `string` | Optional, max 2000 chars, default `""` |

### Financial & Room Consistency Rules
- **No GST**: `gst_percent` and `gst_amount` are always `0`.
- **Itemized vs. Flat Room Charges**: If `rooms` contains itemized unit `charge > 0` (or explicit numeric charges on all rows), `room_charges = round2(sum(count * charge))`. If a flat `room_charges` is *also* supplied and does not equal the itemized sum, the API rejects with `422 VALIDATION_ERROR`.
- **Payment Consistency**:
  - `total_amount === 0` (zero-total receipt): `advance_amount` must be `0` and `payment_status` must be `"Paid"`.
  - `total_amount > 0`:
    - `"Pending"`: `advance_amount === 0`
    - `"Partial"`: `0 < advance_amount < total_amount`
    - `"Paid"`: `advance_amount === total_amount`

---

## 5. Preview Hash & Confirmation Flow

1. Before showing the final confirmation modal in `/saarthihoteladmin`, call `POST /api/v1/invoices/validate` with the booking payload.
2. Display the returned `property` snapshot and `calculated` totals (`subtotal`, `discount`, `total_amount`, `advance_amount`, `balance_due`) to the admin, and retain `preview_hash`.
3. Submit `POST /api/v1/invoices` with the exact validated payload + `preview_hash` + `Idempotency-Key`.
4. If the property or totals changed between `/validate` and `/invoices`, the API returns `409 PREVIEW_MISMATCH` containing the updated `property`, `calculated`, and new `preview_hash`. **Do not auto-resubmit**—render the updated values so the admin explicitly reviews and confirms again.

---

## 6. Idempotency Key Lifecycle & Recovery

Every intentional receipt creation operation must generate a unique `Idempotency-Key` (e.g., `crypto.randomUUID()`).

### Required Client/Server Recovery Behavior in Saarthi Guide
1. **Generate & Persist Before Sending**: Generate `operationKey` once when the admin initiates a new receipt creation, and persist `{ operationKey, payload, status: "pending" }` in Saarthi Guide before calling `POST /api/v1/invoices`.
2. **Retries & Network Timeouts**: On network error, timeout, or `5xx`, **reuse the exact same `operationKey` and payload**.
   - If the original request succeeded on the billing server, `POST /api/v1/invoices` returns `200 OK` with `"replayed": true` and the existing receipt—even if the property was subsequently edited or deleted.
3. **Page Refresh / Uncertain Outcome**: Restore the pending operation key and payload so the admin can retry safely. **Never silently rotate `operationKey` while the previous submission outcome is unknown.**
4. **Editing Details After an Uncertain Submission**: If the admin modifies fields after a timeout/uncertain response, prompt them to either retry the original operation or check `POST /api/v1/invoices/lookup` first before starting a new operation with a new `Idempotency-Key`.
5. **Definitive Pre-Transaction Errors (`400`, `401`, `403`, `422`)**: No receipt or idempotency record was created; safe to fix input and submit.
6. **Deleted Receipt Replay (`409 RECEIPT_DELETED`)**: If a receipt created by `operationKey` was later deleted in the billing desk, replaying `operationKey` returns `409 RECEIPT_DELETED`. Do not auto-generate a new key; inform the admin.

---

## 7. Multiple Receipts Per Booking & Batch Lookup

- `external_booking_id` is **not** unique—multiple receipts can intentionally belong to one booking by using distinct `Idempotency-Key` values.
- Use `POST /api/v1/invoices/lookup` (up to 50 unique `external_booking_ids` per request) to fetch all active receipts per booking, sorted newest-first:

**Request**:
```json
{
  "external_source": "saarthi_rooms_admin",
  "external_booking_ids": ["notif_1780000000000_ab12", "notif_1780000000001_cd34"]
}
```

**Response (`200 OK`)**:
```json
{
  "success": true,
  "results": {
    "notif_1780000000000_ab12": [
      {
        "id": "receipt_doc_1",
        "receipt_number": "SG-202612-0001",
        "receipt_date": "2026-12-05",
        "total_amount": 2800,
        "advance_amount": 1000,
        "balance_due": 1800,
        "payment_status": "Partial"
      }
    ],
    "notif_1780000000001_cd34": []
  }
}
```

---

## 8. Retrieving Receipt Details & PDFs

- **JSON**: `GET /api/v1/invoices/:id` returns `{ success: true, receipt: { ... } }` (`404` if missing or not owned by `saarthi_rooms_admin`).
- **PDF**: Proxy `GET /api/v1/invoices/:id/pdf` (inline preview) or `GET /api/v1/invoices/:id/pdf?download=1` (`Content-Disposition: attachment; filename="<receipt_number>.pdf"`) through an authenticated Saarthi Guide server route. Never expose `SAARTHI_BILLING_API_SECRET` to the browser and never persist PDF bytes.

---

## 9. HTTP Status & Error Codes

Error payload format:
```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Please complete the required billing details.",
  "missing_fields": ["preview_hash"],
  "field_errors": { "customer_phone": "Enter a valid phone number." }
}
```

- `200`: Validation OK, lookup/get/PDF OK, or idempotent replay (`replayed: true`)
- `201`: New receipt created (`replayed: false`)
- `400`: `MALFORMED_JSON`, `EMPTY_BODY`, `MISSING_IDEMPOTENCY_KEY`, `INVALID_IDEMPOTENCY_KEY`, `INVALID_RECEIPT_ID`
- `401`: `UNAUTHORIZED`
- `404`: `PROPERTY_NOT_FOUND`, `RECEIPT_NOT_FOUND`, `NOT_FOUND`
- `405`: `METHOD_NOT_ALLOWED`
- `409`: `IDEMPOTENCY_CONFLICT`, `RECEIPT_DELETED`, `PREVIEW_MISMATCH`
- `413`: `PAYLOAD_TOO_LARGE` (> 100 KB)
- `415`: `INVALID_CONTENT_TYPE` (requires `application/json`)
- `422`: `VALIDATION_ERROR`, `INVALID_PROPERTY`
- `500`: `INTERNAL_SERVER_ERROR`
- `503`: `SERVICE_UNAVAILABLE`

---

## 10. Known Limitations

- Partner properties stored only in a billing user's browser `localStorage` fallback are unavailable to `/api/v1/properties` until saved in Firestore `properties`.
- The A4 PDF template uses single-page fixed footer coordinates (`y = 276 mm`); unusually long notes or excessive room rows may approach the footer boundary.
- Receipt edits/deletions made in the billing desk are reflected on subsequent `GET` / `lookup` / `pdf` calls; there are no outbound webhooks back to Saarthi Guide.
