import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyBO2Q84_aN-OjxOvijN0pvIrqwJJZHG14g',
  authDomain: 'saarthi-billing-system.firebaseapp.com',
  projectId: 'saarthi-billing-system',
  storageBucket: 'saarthi-billing-system.firebasestorage.app',
  messagingSenderId: '463760351214',
  appId: '1:463760351214:web:064494806fc0494610b8ff',
  measurementId: 'G-GEWLP6QSXH',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

if (
  import.meta.env.DEV &&
  import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true'
) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

let analytics = null;
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback to default persistence if storage is restricted
  });
  isSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {
      // Analytics is optional; ignore if unsupported in this environment
    });
}

export { app, auth, db, analytics };
