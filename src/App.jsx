import React, { useEffect, useMemo, useState } from 'react';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import CreateReceiptForm from './components/CreateReceiptForm';
import ReceiptPreview from './components/ReceiptPreview';
import ReceiptHistory from './components/ReceiptHistory';
import {
  api,
  computeStatsFromReceipts,
  filterReceipts,
  nextReceiptNumberFromList,
} from './utils/api';
import { generateReceiptPdf } from './utils/generateReceiptPdf';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'create' | 'history' | 'preview'
  const [previousTab, setPreviousTab] = useState('dashboard');
  const [allReceipts, setAllReceipts] = useState([]);
  const [dbLoading, setDbLoading] = useState(true);

  const [filters, setFilters] = useState({ search: '', status: 'All', date: '' });

  const [editingReceipt, setEditingReceipt] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [justCreated, setJustCreated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    setDbLoading(true);
    const unsubscribe = api.subscribeReceipts(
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

    return () => unsubscribe();
  }, []);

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
    }
    setActiveTab(tab);
  }

  function handleNewReceipt() {
    setEditingReceipt(null);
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

  const navHighlight = activeTab === 'preview' ? previousTab : activeTab;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2]">
      <Header
        activeTab={navHighlight}
        onNavigate={handleNavigate}
        onNewReceipt={handleNewReceipt}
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
            onCreateNew={handleNewReceipt}
            onViewHistory={() => handleNavigate('history')}
            onOpenReceipt={handleOpenReceipt}
          />
        )}

        {activeTab === 'create' && (
          <CreateReceiptForm
            nextReceiptNumber={nextReceiptNumber}
            editingReceipt={editingReceipt}
            onCancelEdit={() => {
              setEditingReceipt(null);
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
