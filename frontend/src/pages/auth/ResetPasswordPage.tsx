import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, GraduationCap } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';

interface ResetPasswordPageProps {
  /** Called instead of a full page load when the user goes back to sign in. */
  onBackToLogin?: () => void;
}

// Same rule as the server (validate_password_strength): 8+ characters with a letter and a digit.
const passwordProblem = (value: string): string | null =>
  value.length < 8 || !/[A-Za-z]/.test(value) || !/\d/.test(value)
    ? 'Use at least 8 characters, with at least one letter and one digit.'
    : null;

const inputClass =
  'w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline pl-gutter-md pr-10 py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-accent focus:ring-2 focus:ring-light-accent/25';

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({ onBackToLogin }) => {
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const strengthError = touched ? passwordProblem(password) : null;
  const mismatch = touched && confirm !== password ? 'The two passwords do not match.' : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (passwordProblem(password) || confirm !== password) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const data = await apiRequest<{ detail: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(data.detail);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not reset the password. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const backToLogin = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onBackToLogin) {
      e.preventDefault();
      onBackToLogin();
    }
  };

  return (
    <main className="min-h-screen w-full flex items-center justify-center p-gutter-md bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body">
      <section className="w-full max-w-[440px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex flex-col gap-gutter-lg">
        <header className="flex items-center gap-gutter-sm">
          <div className="w-8 h-8 rounded bg-light-accent text-light-on-accent flex items-center justify-center">
            <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
          </div>
          <h1 className="font-headline text-headline-md">Choose a new password</h1>
        </header>

        {done ? (
          <div className="flex flex-col gap-gutter-md">
            <div role="status" className="flex items-start gap-gutter-sm">
              <CheckCircle2 className="w-[18px] h-[18px] mt-0.5 shrink-0 text-light-accent dark:text-dark-accent" aria-hidden="true" />
              <span className="font-body text-body-sm">{done}</span>
            </div>
            <a
              href="/"
              onClick={backToLogin}
              className="font-label text-label-lg text-light-accent dark:text-dark-accent hover:underline"
            >
              Back to sign in
            </a>
          </div>
        ) : !token ? (
          <div role="alert" className="flex flex-col gap-gutter-md">
            <span className="font-body text-body-sm">
              This reset link is incomplete. Request a new one from the sign-in page.
            </span>
            <a href="/" onClick={backToLogin} className="font-label text-label-lg text-light-accent dark:text-dark-accent hover:underline">
              Back to sign in
            </a>
          </div>
        ) : (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit} noValidate>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md">New password</span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  aria-invalid={strengthError ? true : undefined}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 p-1 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" /> : <Eye className="w-[18px] h-[18px]" aria-hidden="true" />}
                </button>
              </div>
              <span className={`font-body text-body-sm ${strengthError ? 'text-light-error dark:text-dark-error' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}`}>
                Use at least 8 characters, with at least one letter and one digit.
              </span>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md">Confirm new password</span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                aria-invalid={mismatch ? true : undefined}
                className={inputClass}
              />
              {mismatch && (
                <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">{mismatch}</span>
              )}
            </label>

            {serverError && (
              <div role="alert" className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 dark:border-dark-error/40 text-light-on-error-tint dark:text-dark-on-error-tint">
                <AlertCircle className="w-[18px] h-[18px] mt-0.5 shrink-0 text-light-error dark:text-dark-error" aria-hidden="true" />
                <span className="font-body text-body-sm">{serverError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full px-gutter-md py-2.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Reset password'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
};
