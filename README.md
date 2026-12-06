# Saarthi Guide — Billing & Receipts System

A web application for generating, archiving, and exporting print-ready A4 hotel and homestay stay receipts in INR (`₹`). Built with React, Vite, Tailwind CSS, jsPDF, and Firebase (Authentication & Cloud Firestore), with an optional local Node.js + SQLite server included in `server/`.

---

## Features

- **Authorized Access (Firebase Auth)**: Email/password sign-in (`Login.jsx`) with persistent browser sessions (`browserLocalPersistence`) protecting all billing operations.
- **Dashboard & KPIs**:
  - Live summary metrics: **Total Receipts Generated**, **Today's Receipts**, **Total Billing Amount**, **Total Amount Received**, **Total Amount Pending**, and **Total Earnings**.
  - **Hotels & Homestays Directory**: Save, edit, filter (`All`, `Hotels`, `Homestays`), and delete partner properties for one-click auto-fill when creating receipts. Falls back to `localStorage` if Firestore rules haven't been published for `properties`.
  - Quick-access list of recent receipts.
- **Create & Edit Receipts**:
  - Auto-incrementing monthly receipt numbers in `SG-YYYYMM-XXXX` format (with duplicate checks).
  - Partner property auto-fill or manual entry for hotel/homestay details.
  - Multi-room line items (`Standard Non-AC`, `Standard AC`, `Deluxe AC`, `Super Deluxe`, `Family Suite`, `Dormitory`) with per-room quantities and optional per-room unit charges (or a flat room charge).
  - Itemized billing for room, food, additional service, and other charges, plus discounts, advance payments, balance due, and internal earning tracking.
  - Payment methods (`UPI`, `Cash`, `Card`, `Bank Transfer`), payment statuses (`Paid`, `Partial`, `Pending`), and optional notes.
  - Live sticky **Billing Summary** calculation panel.
- **A4 Print & PDF Generation**:
  - Automatically downloads an A4 PDF receipt (`SG-YYYYMM-XXXX.pdf`) via `jsPDF` on creation or update, featuring Saarthi Guide branding and watermark.
  - Dedicated A4 preview screen with **Print Receipt** (`@media print` rules), **Download PDF**, and **Edit** actions.
- **Receipt History**:
  - Real-time synced list ordered by creation date.
  - Search by receipt number, customer name, hotel name, or phone number, and filter by payment status or receipt date.
  - Inline editing of per-receipt `Earning (₹)`, plus preview, edit, PDF download, and delete confirmation.

---

## Tech Stack

- **Frontend**: React 18, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **PDF Export**: `jspdf` (and `html2canvas`)
- **Backend / Cloud**: Firebase Authentication & Cloud Firestore (`firebase` v13)
- **Local Server (Optional / Legacy REST API)**: Node.js built-in `http` + `node:sqlite` (`DatabaseSync`)
- **Deployment**: Vercel (`vercel.json` SPA rewrites)

---

## Project Structure

```text
Saarthi-Billing-System/
├── public/
│   ├── saarthi-logo.png
│   └── saarthi-pin.png          # Brand mark used in UI & PDF header/watermark
├── server/
│   ├── db.js                    # SQLite schema & receipt CRUD helpers (node:sqlite)
│   └── index.js                 # Node HTTP server (/api/* + static dist serving on port 3001)
├── src/
│   ├── components/
│   │   ├── CreateReceiptForm.jsx
│   │   ├── Dashboard.jsx
│   │   ├── Header.jsx
│   │   ├── Login.jsx
│   │   ├── ReceiptHistory.jsx
│   │   ├── ReceiptPreview.jsx
│   │   ├── SaarthiLogo.jsx
│   │   └── StatusBadge.jsx
│   ├── utils/
│   │   ├── api.js               # Firestore real-time subscriptions, CRUD & local fallback
│   │   ├── format.js            # INR currency, date/time formatting & billing math
│   │   └── generateReceiptPdf.js# jsPDF A4 receipt generator
│   ├── App.jsx
│   ├── firebase.js              # Firebase app, Auth, Firestore & Analytics init
│   ├── index.css                # Tailwind v4 + A4 @media print styles
│   └── main.jsx
├── firestore.rules              # Firestore security rules for receipts & properties
├── index.html
├── package.json
├── vercel.json
└── vite.config.js
```

---

## Prerequisites

- **Node.js**: v22.5+ recommended if running the local `server/` (uses built-in `node:sqlite`). Standard frontend development works with any modern Node.js LTS supported by Vite 6.
- **Firebase Project**: A Firebase project with **Email/Password Authentication** and **Cloud Firestore** enabled.

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Firebase

The frontend connects to Firebase in [`src/firebase.js`](src/firebase.js). Ensure your Firebase project has:

1. **Authentication**: Email/Password sign-in provider enabled, with authorized user accounts created in the Firebase Console.
2. **Cloud Firestore**: Deploy or publish the rules in [`firestore.rules`](firestore.rules) so authenticated users can read and write `receipts` and `properties`:

```txt
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /receipts/{receiptId} {
      allow read, write: if request.auth != null;
    }

    match /properties/{propertyId} {
      allow read, write: if request.auth != null;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

### 3. Run the Application

**Development (Vite + Local Server concurrently):**

```bash
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Local Node/SQLite API server: `http://localhost:3001` (Vite proxies `/api` requests to `http://localhost:3001`)

> **Note:** The active React client (`src/utils/api.js`) reads and writes directly to **Firebase Firestore**. The `server/` directory provides a standalone Node + SQLite REST API (`/api/health`, `/api/stats`, `/api/receipts`, `/api/receipts/next-number`) and static file server for `dist/`.

**Production Build:**

```bash
npm run build
```

Outputs static assets to `dist/`.

**Serve Built App with the Node Server:**

```bash
npm start
```

---

## Available Scripts

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `concurrently "node server/index.js" "vite"` | Starts both the local Node API server and Vite dev server |
| `server` | `node server/index.js` | Starts only the local Node/SQLite server on port `3001` |
| `build` | `vite build` | Builds the production frontend bundle into `dist/` |
| `start` | `node server/index.js` | Runs the Node server (serves `dist/` if built) |

---

## Deployment (Vercel)

[`vercel.json`](vercel.json) is pre-configured for SPA hosting:

- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Rewrites**: Routes all non-`/api/` paths to `/index.html`

---

## License

Private project (`"private": true` in `package.json`).
