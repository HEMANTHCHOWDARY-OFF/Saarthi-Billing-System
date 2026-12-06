import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import Header from './components/Header';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import CreateReceiptForm, {
  PENDING_MANUAL_OP_STORAGE_KEY,
} from './components/CreateReceiptForm';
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

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_MANUAL_OP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.status === 'uncertain' && parsed?.operationKey) {
          return 'create';
        }
      }
    } catch {
      // ignore
    }
    return 'dashboard';
  }); // 'dashboard' | 'create' | 'history' | 'preview'
  const [previousTab, setPreviousTab] = useState('dashboard');
  const [allReceipts, setAllReceipts] = useState([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [properties, setProperties] = useState([]);
  const [propertiesLoading, setPropertiesLoading] = useState(true);
  const [propertiesError, setPropertiesError] = useState('');
  const [preselectedProperty, setPreselectedProperty] = useState(null);

  const [filters, setFilters] = useState({ search: '', status: 'All', date: '' });

  const [editingReceipt, setEditingReceipt] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [justCreated, setJustCreated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submissionOutcomeVersion, setSubmissionOutcomeVersion] = useState(0);
  const [lastSubmissionOutcome, setLastSubmissionOutcome] = useState(null);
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

  async function handleSubmitReceipt(payload, meta = {}) {
    if (submitting) return;
    setSubmitting(true);
    setFormError('');
    try {
      let saved;
      if (editingReceipt) {
        const res = await api.updateReceipt(editingReceipt.id, payload);
        saved = res.receipt;
      } else {
        const res = await api.createReceipt(payload, {
          idempotencyKey: meta.idempotencyKey,
        });
        saved = res.receipt;
      }
      setEditingReceipt(null);
      setPreselectedProperty(null);
      setLastSubmissionOutcome('succeeded');
      setSubmissionOutcomeVersion((v) => v + 1);
      try {
        sessionStorage.removeItem(PENDING_MANUAL_OP_STORAGE_KEY);
      } catch {
        // ignore
      }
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
      const isDefinitiveReject =
        err?.status === 400 ||
        err?.status === 401 ||
        err?.status === 403 ||
        err?.status === 422;
      setLastSubmissionOutcome(isDefinitiveReject ? 'definitive_reject' : 'uncertain');
      setSubmissionOutcomeVersion((v) => v + 1);
      if (isDefinitiveReject) {
        try {
          sessionStorage.removeItem(PENDING_MANUAL_OP_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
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
            submissionOutcomeVersion={submissionOutcomeVersion}
            lastSubmissionOutcome={lastSubmissionOutcome}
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
