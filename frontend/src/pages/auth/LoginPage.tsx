import React, { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { apiRequest, backendApi, consumeAuthNotice } from '../../services/apiClient';
import { Modal } from '../../components/common/Modal';

import type { UserRole } from '../../types/academia';

interface LoginPageProps {
  onLoginSuccess: (email: string, role: UserRole) => void;
  onCreateAccount?: () => void;
  initialShowForgotPassword?: boolean;
}

const PORTAL_PLACEHOLDERS: Record<UserRole, string> = {
  Admin: 'Enter your email address',
  HOD: 'Enter your email address',
  Teacher: 'Enter your email address',
  Student: 'Enter your email address',
};

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onCreateAccount,
  initialShowForgotPassword = false,
}) => {
  const forgotEmailId = useId();
  const [selectedPortal, setSelectedPortal] = useState<UserRole>('Admin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => consumeAuthNotice());
  const [verifiedBanner, setVerifiedBanner] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showForgotModal, setShowForgotModal] = useState(initialShowForgotPassword);
  useEffect(() => {
    if (initialShowForgotPassword) {
      setShowForgotModal(true);
    }
  }, [initialShowForgotPassword]);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

  const openForgotModal = () => {
    const trimmed = identifier.trim();
    const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    setForgotEmail(looksLikeEmail ? trimmed : '');
    setForgotMessage(null);
    setForgotError(null);
    setShowForgotModal(true);
  };

  const closeForgotModal = () => {
    setShowForgotModal(false);
    setForgotEmail('');
    setForgotMessage(null);
    setForgotError(null);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotSending(true);
    setForgotError(null);
    try {
      const data = await apiRequest<{ detail: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      setForgotMessage(data.detail);
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Could not send the reset link. Try again.');
    } finally {
      setForgotSending(false);
    }
  };

  const handlePortalSelect = (portal: UserRole) => {
    setSelectedPortal(portal);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = identifier.trim();
    if (!trimmedEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address (for example, name@school.edu.in).');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }
    setSubmitting(true);
    setVerifiedBanner(null);
    try {
      const data = await backendApi.login(trimmedEmail, password);
      setErrorMsg(null);
      if (data.role !== selectedPortal) {
        setSelectedPortal(data.role);
        setVerifiedBanner(`Verified as ${data.role} · Redirecting...`);
        await new Promise((resolve) => window.setTimeout(resolve, 450));
      }
      setSubmitting(false);
      onLoginSuccess(trimmedEmail, data.role);
    } catch (err) {
      setSubmitting(false);
      setErrorMsg(err instanceof Error ? err.message : 'Invalid credentials. Please check your email and password.');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body">
      {/* Mobile Brand Header (< lg) */}
      <header className="lg:hidden bg-light-primary text-light-on-primary border-b-2 border-light-accent px-gutter-md py-3 sm:py-gutter-lg flex flex-col gap-2 sm:gap-gutter-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-8 h-8 rounded bg-light-accent text-light-on-accent flex items-center justify-center">
              <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <span className="font-headline text-headline-sm tracking-tight">Academia</span>
          </div>
          <span className="font-label text-label-md text-dark-accent">Classes 10 &amp; 12</span>
        </div>

        <h1 className="font-title text-title-md sm:font-display sm:text-display-lg-mobile text-balance">
          Secure Board-Pattern Question Bank &amp; Intelligent Practice
        </h1>

        <div className="hidden sm:flex flex-wrap gap-gutter-sm">
          <span className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-dark-surface-container border border-dark-outline text-dark-on-surface font-label text-label-md">
            <ShieldCheck className="w-3.5 h-3.5 text-dark-accent" aria-hidden="true" />
            <span>School-Isolated Vault</span>
          </span>
          <span className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-dark-surface-container border border-dark-outline text-dark-on-surface font-label text-label-md">
            <Sparkles className="w-3.5 h-3.5 text-dark-accent" aria-hidden="true" />
            <span>AI Extraction</span>
          </span>
          <span className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-dark-surface-container border border-dark-outline text-dark-on-surface font-label text-label-md">
            <Timer className="w-3.5 h-3.5 text-dark-accent" aria-hidden="true" />
            <span>Timed Mock Exams</span>
          </span>
        </div>
      </header>

      {/* Desktop Left Panel: 45% Carbon Ink Surface */}
      <aside className="hidden lg:flex w-[45%] min-h-screen bg-light-primary text-light-on-primary border-r-2 border-light-accent p-gutter-xl flex-col justify-between">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-9 h-9 rounded bg-light-accent text-light-on-accent flex items-center justify-center">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="font-headline text-headline-md tracking-tight">Academia</span>
        </div>

        <div className="flex flex-col gap-gutter-xl max-w-md">
          <div className="flex flex-col gap-gutter-md">
            <span className="font-label text-label-md text-dark-accent tracking-wider uppercase">
              Classes 10 &amp; 12 · Board Exam Platform
            </span>
            <h1 className="font-display text-display-lg text-balance">
              Secure Board-Pattern Question Bank &amp; Intelligent Practice
            </h1>
          </div>

          <ul className="flex flex-col gap-gutter-lg border-t border-dark-outline pt-gutter-lg">
            <li className="flex items-start gap-gutter-md">
              <ShieldCheck className="w-5 h-5 text-dark-accent mt-0.5 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-primary">
                  School-Isolated Vault
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Row-level PostgreSQL isolation with cross-school grant governance.
                </span>
              </div>
            </li>
            <li className="flex items-start gap-gutter-md">
              <Sparkles className="w-5 h-5 text-dark-accent mt-0.5 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-primary">
                  AI Extraction &amp; Classification
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Automated OCR, chapter tagging, and semantic duplicate detection.
                </span>
              </div>
            </li>
            <li className="flex items-start gap-gutter-md">
              <Timer className="w-5 h-5 text-dark-accent mt-0.5 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-primary">
                  Timed Board Mock Exams
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Server-synchronized timers, autosave, and rubric-based evaluation.
                </span>
              </div>
            </li>
          </ul>
        </div>

        <p className="font-body text-body-sm text-dark-on-surface-variant">
          Academia Academic Infrastructure · Multi-School Edition
        </p>
      </aside>

      {/* Right Panel: 55% Raw Plaster Canvas with Centered Pebble Card */}
      <main className="flex-1 lg:w-[55%] bg-light-surface dark:bg-dark-surface flex items-center justify-center p-3 sm:p-gutter-md lg:p-gutter-xl">
        <section className="w-full max-w-[440px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-4 sm:p-gutter-lg lg:p-gutter-xl flex flex-col gap-4 sm:gap-gutter-lg">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Sign in to Academia
            </h2>
            <p className="font-body text-body-sm lg:text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-balance">
              Access your school&apos;s Admin, HOD, Teacher, or Student portal
            </p>
          </header>

          <div className="flex flex-col gap-1.5">
            <div
              role="tablist"
              aria-label="Select portal"
              className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
            >
              {(['Admin', 'HOD', 'Teacher', 'Student'] as const).map((portalKey) => (
                <button
                  key={portalKey}
                  type="button"
                  role="tab"
                  aria-selected={selectedPortal === portalKey}
                  onClick={() => handlePortalSelect(portalKey)}
                  className={`whitespace-nowrap py-1.5 px-1.5 sm:px-2.5 rounded-md font-label text-label-md text-center transition-colors duration-state-change cursor-pointer ${
                    selectedPortal === portalKey
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  {portalKey}
                </button>
              ))}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
              Auto-routed by account role — sign in from any tab.
            </p>
          </div>

          {verifiedBanner && (
            <div
              role="status"
              className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-accent-tint dark:bg-dark-accent-tint border border-light-accent/30 dark:border-dark-accent/30 text-light-on-accent-tint dark:text-dark-on-accent-tint"
            >
              <ShieldCheck
                className="w-[18px] h-[18px] text-light-accent dark:text-dark-accent shrink-0"
                aria-hidden="true"
              />
              <span className="font-label text-label-md">{verifiedBanner}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 dark:border-dark-error/40 text-light-on-error-tint dark:text-dark-on-error-tint"
            >
              <AlertCircle
                className="w-[18px] h-[18px] text-light-error dark:text-dark-error mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span className="font-body text-body-sm">{errorMsg}</span>
            </div>
          )}

          <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Email Address
              </span>
              <input
                type="text"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={PORTAL_PLACEHOLDERS[selectedPortal]}
                autoComplete="username"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-accent focus:ring-2 focus:ring-light-accent/25 transition-colors duration-state-change"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Password
              </span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline pl-gutter-md pr-10 py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-accent focus:ring-2 focus:ring-light-accent/25 transition-colors duration-state-change"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-accent rounded p-1 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-gutter-xs inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-accent focus-visible:ring-offset-2 focus-visible:ring-offset-light-surface-container transition-all duration-state-change cursor-pointer disabled:opacity-60"
            >
              <span className="font-label text-label-lg whitespace-nowrap">
                {submitting ? 'Signing in...' : 'Login'}
              </span>
            </button>

            {onCreateAccount && (
              <button
                type="button"
                onClick={onCreateAccount}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center px-gutter-md py-2.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-accent transition-colors duration-state-change cursor-pointer disabled:opacity-60"
              >
                <span className="font-label text-label-lg whitespace-nowrap">
                  Create Account
                </span>
              </button>
            )}
          </form>

          <footer className="flex flex-col items-center gap-gutter-md pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={openForgotModal}
              className="font-label text-label-lg text-light-accent dark:text-dark-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-accent rounded px-1 cursor-pointer"
            >
              Forgot Password
            </button>
            <div className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-body text-body-sm">
                Protected by Argon2 &amp; School-Scoped Access Control
              </span>
            </div>
          </footer>
        </section>
      </main>

      <Modal
        isOpen={showForgotModal}
        title="Forgot your password?"
        subtitle="Password recovery"
        onClose={closeForgotModal}
      >
        {forgotMessage ? (
          <div className="flex flex-col gap-gutter-md">
            <p role="status" className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              {forgotMessage}
            </p>
            <button
              type="button"
              onClick={closeForgotModal}
              className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
            >
              Return to Sign In
            </button>
          </div>
        ) : (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleForgotSubmit}>
            <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              Enter your account email and we will send you a link to choose a new password.
            </p>
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor={forgotEmailId}
                className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
              >
                Email Address
              </label>
              <input
                id={forgotEmailId}
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => {
                  setForgotEmail(e.target.value);
                  if (forgotError) setForgotError(null);
                }}
                placeholder="name@school.edu.in"
                autoComplete="email"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-accent focus:ring-2 focus:ring-light-accent/25"
              />
            </div>
            {forgotError && (
              <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                {forgotError}
              </p>
            )}
            <button
              type="submit"
              disabled={forgotSending}
              className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer disabled:opacity-60"
            >
              {forgotSending ? 'Sending...' : 'Send reset link'}
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
};
