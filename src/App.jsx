import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import Header from './components/Header';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import CreateReceiptForm from './components/CreateReceiptForm';
import ReceiptPreview from './components/ReceiptPreview';
import ReceiptHistory from './components/ReceiptHistory';
import SaarthiLogo from './components/SaarthiLogo';
import {
  api,
  computeStatsFromReceipts,
  filterReceipts,
  nextReceiptNumberFromList,
} from './utils/api';
import { generateReceiptPdf } from './utils/generateReceiptPdf';

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'create' | 'history' | 'preview'
  const [previousTab, setPreviousTab] = useState('dashboard');
  const [allReceipts, setAllReceipts] = useState([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [properties, setProperties] = useState([]);
  const [propertiesLoading, setPropertiesLoading] = useState(true);
  const [propertiesError, setPropertiesError] = useState('');
  const [preselectedProperty, setPreselectedProperty] = useState(null);

  const [filters, setFilters] = useState({
    search: '',
    status: 'All',
    stayStatus: 'All',
    hotel: 'All',
    date: '',
  });

  const [editingReceipt, setEditingReceipt] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [justCreated, setJustCreated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    const handleWheel = () => {
      if (
        document.activeElement instanceof HTMLInputElement &&
        document.activeElement.type === 'number'
      ) {
        document.activeElement.blur();
      }
    };
    document.addEventListener('wheel', handleWheel, { capture: true, passive: true });
    return () => document.removeEventListener('wheel', handleWheel, { capture: true });
  }, []);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (!currentUser) {
        setAllReceipts([]);
        setProperties([]);
        setPropertiesError('');
        setPreselectedProperty(null);
        setSelectedReceipt(null);
        setEditingReceipt(null);
        setFormError('');
        setGlobalError('');
        setActiveTab('dashboard');
        setPreviousTab('dashboard');
      }
    });
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (!user) {
      setDbLoading(false);
      setPropertiesLoading(false);
      return undefined;
    }

    setDbLoading(true);
    const unsubscribeReceipts = api.subscribeReceipts(
      (list) => {
        setAllReceipts(list);
        setGlobalError('');
        setDbLoading(false);
      },
      (err) => {
        setGlobalError(
          err?.message ||
            'Unable to connect to Firebase Firestore. Check your connection and Firestore security rules.'
        );
        setDbLoading(false);
      }
    );

    setPropertiesLoading(true);
    const unsubscribeProperties = api.subscribeProperties(
      (list) => {
        setProperties(list);
        setPropertiesError('');
        setPropertiesLoading(false);
      },
      (err) => {
        setPropertiesError(
          err?.message ||
            'Unable to load hotels & homestays. Ensure Firestore rules allow access to the properties collection.'
        );
        setPropertiesLoading(false);
      }
    );

    return () => {
      unsubscribeReceipts();
      unsubscribeProperties();
    };
  }, [user]);

  const stats = useMemo(() => computeStatsFromReceipts(allReceipts), [allReceipts]);
  const nextReceiptNumber = useMemo(
    () => nextReceiptNumberFromList(allReceipts),
    [allReceipts]
  );
  const hotelOptions = useMemo(() => {
    const byKey = new Map();
    const normalize = (s) => (s || '').trim().replace(/\s+/g, ' ');

    // Prefer saved property casing when available
    for (const p of properties) {
      const clean = normalize(p.name);
      if (clean) {
        byKey.set(clean.toLowerCase(), clean);
      }
    }

    for (const r of allReceipts) {
      const clean = normalize(r.hotel_name);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, clean);
      } else {
        const existing = byKey.get(key);
        const existingUpper = (existing.match(/[A-Z]/g) || []).length;
        const cleanUpper = (clean.match(/[A-Z]/g) || []).length;
        // Prefer the variant with cleaner Title/proper capitalization (not all-lowercase)
        if (existingUpper < cleanUpper && !properties.some((p) => normalize(p.name).toLowerCase() === key)) {
          byKey.set(key, clean);
        }
      }
    }

    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }, [allReceipts, properties]);
  const receipts = useMemo(
    () => filterReceipts(allReceipts, filters),
    [allReceipts, filters]
  );

  function handleNavigate(tab) {
    setFormError('');
    if (tab !== 'create') {
      setEditingReceipt(null);
      setPreselectedProperty(null);
    }
    setActiveTab(tab);
  }

  function handleNewReceipt() {
    setEditingReceipt(null);
    setPreselectedProperty(null);
    setFormError('');
    setActiveTab('create');
  }

  function handleCreateReceiptWithProperty(property) {
    setEditingReceipt(null);
    setPreselectedProperty(property);
    setFormError('');
    setActiveTab('create');
  }

  function handleOpenReceipt(receipt) {
    setPreviousTab(activeTab === 'preview' ? previousTab : activeTab);
    setSelectedReceipt(receipt);
    setJustCreated(false);
    setActiveTab('preview');
  }

  function handleEditReceipt(receipt) {
    setEditingReceipt(receipt);
    setFormError('');
    setActiveTab('create');
  }

  async function handleSubmitReceipt(payload) {
    if (submitting) return;
    setSubmitting(true);
    setFormError('');
    try {
      let saved;
      if (editingReceipt) {
        const res = await api.updateReceipt(editingReceipt.id, payload);
        saved = res.receipt;
      } else {
        const res = await api.createReceipt(payload);
        saved = res.receipt;
      }
      setEditingReceipt(null);
      setPreselectedProperty(null);
      setSelectedReceipt(saved);
      setJustCreated(true);
      setPreviousTab('dashboard');
      setActiveTab('preview');
      try {
        await generateReceiptPdf(saved);
      } catch (pdfErr) {
        console.error('PDF generation failed:', pdfErr);
      }
    } catch (err) {
      setFormError(err.message || 'Failed to save receipt.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteReceipt(id) {
    try {
      await api.deleteReceipt(id);
      if (selectedReceipt?.id === id) {
        setSelectedReceipt(null);
      }
      setGlobalError('');
    } catch (err) {
      setGlobalError(err.message || 'Failed to delete receipt from database.');
    }
  }

  async function handleUpdateEarning(id, earningAmount) {
    try {
      await api.updateReceiptEarning(id, earningAmount);
      setGlobalError('');
    } catch (err) {
      setGlobalError(err.message || 'Failed to update earning amount.');
      throw err;
    }
  }

  async function handleSaveProperty(payload, existingId = null) {
    if (existingId) {
      await api.updateProperty(existingId, payload);
    } else {
      await api.createProperty(payload);
    }
    setPropertiesError('');
  }

  async function handleDeleteProperty(id) {
    try {
      await api.deleteProperty(id);
      setPropertiesError('');
    } catch (err) {
      setPropertiesError(err.message || 'Failed to delete property.');
    }
  }

  async function handleSignOut() {
    try {
      await signOut(auth);
    } catch (err) {
      setGlobalError(err?.message || 'Failed to sign out.');
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF8F2] px-4">
        <SaarthiLogo size={48} />
        <p className="mt-4 text-sm font-medium text-[#5C6961]">
          Verifying session...
        </p>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  const navHighlight = activeTab === 'preview' ? previousTab : activeTab;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2]">
      <Header
        activeTab={navHighlight}
        onNavigate={handleNavigate}
        onNewReceipt={handleNewReceipt}
        userEmail={user.email}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {globalError && (
          <div className="no-print mb-6 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {globalError}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <Dashboard
            stats={stats}
            receipts={allReceipts}
            loading={dbLoading}
            properties={properties}
            propertiesLoading={propertiesLoading}
            propertiesError={propertiesError}
            onSaveProperty={handleSaveProperty}
            onDeleteProperty={handleDeleteProperty}
            onCreateReceiptWithProperty={handleCreateReceiptWithProperty}
            onCreateNew={handleNewReceipt}
            onViewHistory={() => handleNavigate('history')}
            onOpenReceipt={handleOpenReceipt}
          />
        )}

        {activeTab === 'create' && (
          <CreateReceiptForm
            nextReceiptNumber={nextReceiptNumber}
            editingReceipt={editingReceipt}
            properties={properties}
            preselectedProperty={preselectedProperty}
            onCancelEdit={() => {
              setEditingReceipt(null);
              setPreselectedProperty(null);
              setActiveTab('history');
            }}
            onSubmit={handleSubmitReceipt}
            submitting={submitting}
            errorMessage={formError}
          />
        )}

        {activeTab === 'history' && (
          <ReceiptHistory
            receipts={receipts}
            hotelOptions={hotelOptions}
            loading={dbLoading}
            filters={filters}
            onFilterChange={setFilters}
            onOpenReceipt={handleOpenReceipt}
            onEditReceipt={handleEditReceipt}
            onDeleteReceipt={handleDeleteReceipt}
            onUpdateEarning={handleUpdateEarning}
            onCreateNew={handleNewReceipt}
          />
        )}

        {activeTab === 'preview' && (
          <ReceiptPreview
            receipt={selectedReceipt}
            justCreated={justCreated}
            onBack={() => setActiveTab(previousTab || 'dashboard')}
            onCreateAnother={handleNewReceipt}
            onEdit={handleEditReceipt}
          />
        )}
      </main>
    </div>
  );
}
