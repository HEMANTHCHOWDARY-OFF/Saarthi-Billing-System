import React from 'react';
import { LayoutDashboard, FilePlus2, History, ReceiptText, LogOut } from 'lucide-react';
import SaarthiLogo from './SaarthiLogo';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'create', label: 'Create Receipt', icon: FilePlus2 },
  { id: 'history', label: 'Receipt History', icon: History },
];

export default function Header({
  activeTab,
  onNavigate,
  onNewReceipt,
  userEmail,
  onSignOut,
}) {
  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE6DC]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2.5 text-left focus:outline-none group"
        >
          <SaarthiLogo size={36} />
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5">
            <span className="text-lg font-bold tracking-tight text-[#16422C] group-hover:opacity-90">
              Saarthi Guide
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E6F2EB] text-[#16422C] border border-[#C6E2D1] w-fit">
              <ReceiptText className="w-3 h-3" />
              Billing &amp; Receipts
            </span>
          </div>
        </button>

        {/* Center Pill Navigation (Desktop & Tablet) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-1 bg-[#F3F2EC] p-1 rounded-full border border-[#E6E2D6]"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#16422C] text-white shadow-sm'
                    : 'text-[#4B5850] hover:text-[#16422C] hover:bg-white/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Primary Action & Sign Out */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNewReceipt}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#16422C] hover:bg-[#103221] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            <span className="hidden sm:inline">New Receipt</span>
            <span className="sm:hidden">New</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title={userEmail ? `Signed in as ${userEmail} — Sign out` : 'Sign out'}
            aria-label="Sign out"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#F4F3EE] hover:bg-[#EAE7DF] text-[#4B5850] hover:text-[#1A241E] text-sm font-semibold border border-[#E2DFD5] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden lg:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden flex items-center justify-around border-t border-[#EAE6DC] bg-[#FAF8F2] px-2 py-1.5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-[#16422C] text-white'
                  : 'text-[#4B5850] hover:text-[#16422C]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
