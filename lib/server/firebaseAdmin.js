import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { ApiError } from './http.js';

const APP_NAME = 'saarthi-billing-server';

function getOrInitAdminApp() {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) {
    return existing;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY || '';
  const privateKey = privateKeyRaw.replace(/\\n/g, '\n').trim();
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
  const { getAuth } = await import('firebase-admin/auth');
  return getAuth(getOrInitAdminApp());
}
