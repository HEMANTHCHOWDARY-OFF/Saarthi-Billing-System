import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getFirestore } from 'firebase/firestore';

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
const db = getFirestore(app);

let analytics = null;
if (typeof window !== 'undefined') {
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

export { app, db, analytics };
