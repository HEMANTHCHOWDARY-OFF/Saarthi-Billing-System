import { createRequire } from 'node:module';
import { ApiError } from './http.js';

const require = createRequire(import.meta.url);
const { cert, getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

const APP_NAME = 'saarthi-billing-server';

function normalizePrivateKey(raw) {
  let key = String(raw || '').trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n').trim();
}

function getOrInitAdminApp() {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) {
    return existing;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  const emulatorHost = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();

  if (emulatorHost && (!clientEmail || !privateKey)) {
    return initializeApp(
      {
        projectId: projectId || 'saarthi-billing-test',
      },
      APP_NAME
    );
  }

  if (!projectId || !clientEmail || !privateKey) {
    throw new ApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'Billing database service is not configured.'
    );
  }

  return initializeApp(
    {
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
    },
    APP_NAME
  );
}

export function getAdminFirestore() {
  if (process.env.NODE_ENV === 'test' && globalThis.__SAARTHI_TEST_FIRESTORE__) {
    return globalThis.__SAARTHI_TEST_FIRESTORE__;
  }
  return getFirestore(getOrInitAdminApp());
}

export async function getAdminAuth() {
  if (process.env.NODE_ENV === 'test' && globalThis.__SAARTHI_TEST_AUTH__) {
    return globalThis.__SAARTHI_TEST_AUTH__;
  }
  return getAuth(getOrInitAdminApp());
}
