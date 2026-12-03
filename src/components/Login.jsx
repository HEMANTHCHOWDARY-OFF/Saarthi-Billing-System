import React, { useState } from 'react';
import {
  browserLocalPersistence,
  setPersistence,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { Lock, Mail, Eye, EyeOff, LogIn, ShieldCheck, ReceiptText } from 'lucide-react';
import { auth } from '../firebase';
import SaarthiLogo from './SaarthiLogo';

function getAuthErrorMessage(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your administrator.';
    case 'auth/too-many-requests':
      return 'Too many failed sign-in attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and try again.';
    default:
      return 'Unable to sign in. Please verify your email and password.';
  }
}

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await setPersistence(auth, browserLocalPersistence);
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF8F2] px-4 py-8">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="mb-3">
            <SaarthiLogo size={52} />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#16422C]">
              Saarthi Guide
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#E6F2EB] text-[#16422C] border border-[#C6E2D1]">
              <ReceiptText className="w-3 h-3" />
              Billing &amp; Receipts
            </span>
          </div>
          <p className="mt-1.5 text-sm text-[#5C6961]">
            Sign in to access the Billing Desk
          </p>
        </div>

        {/* Sign-In Card */}
        <div className="bg-white rounded-3xl border border-[#EAE6DC] shadow-sm p-6 sm:p-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FEF3C7]/80 border border-[#FDE68A] text-[#92400E] text-xs font-semibold mb-4">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D97706]" />
            Authorized Access Only
          </div>

          <h2 className="text-xl font-bold text-[#1A241E]">Sign In</h2>
          <p className="mt-1 text-sm text-[#5C6961]">
            Enter your email and password to continue.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[#4B5850] mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#7C8780] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="billing@saarthiguide.com"
                  disabled={submitting}
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#DCD8CC] bg-[#FAF8F2]/60 text-sm text-[#1A241E] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#16422C]/20 focus:border-[#16422C] transition-colors disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#4B5850] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7C8780] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  disabled={submitting}
                  className="w-full pl-10 pr-11 py-2.5 rounded-2xl border border-[#DCD8CC] bg-[#FAF8F2]/60 text-sm text-[#1A241E] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#16422C]/20 focus:border-[#16422C] transition-colors disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#7C8780] hover:text-[#16422C] focus:outline-none cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#16422C] hover:bg-[#103221] text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
