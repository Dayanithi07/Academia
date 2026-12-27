import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Loader2,
  MailCheck,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';

export interface SchoolOption {
  id: string;
  name: string;
  board?: string;
}

export interface ClassOption {
  value: string;
  label: string;
}

export interface TeacherOption {
  id: string;
  name: string;
  subject?: string;
  schoolId?: string;
}

export interface StudentRegistrationPayload {
  role: 'Student' | 'Teacher' | 'HOD';
  email: string;
  otp: string;
  schoolId: string;
  fullName: string;
  rollNo: string;
  classValue: string;
  section?: string;
  subjectHandled?: string;
  teacherId?: string;
  password: string;
  confirmPassword: string;
}

export interface CreateStudentAccountProps {
  /** Available schools populated by the host application. */
  schools: SchoolOption[];
  /** Available class/grade options (e.g. Class 10, Class 12). */
  classOptions: ClassOption[];
  /** Available teachers; automatically filtered by schoolId when provided. */
  teachers: TeacherOption[];
  /** Called when the selected school changes so the host can fetch school-scoped teachers. */
  onSchoolChange?: (schoolId: string) => void;
  /** Called when the user clicks "Send OTP". */
  onSendOtp: (email: string) => void | Promise<void>;
  /** Called when the user clicks "Verify OTP". Return false to reject the code. */
  onVerifyOtp: (email: string, otp: string) => void | boolean | Promise<void | boolean>;
  /** Called when the user submits the full Step 2 registration request. Return false to keep the form open on failure. */
  onSubmitRequest: (payload: StudentRegistrationPayload) => void | boolean | Promise<void | boolean>;
  /** Called when the user clicks "Back to Login". */
  onBackToLogin: () => void;
  /** Optional theme state & toggle handler for Light / Dark mode button. */
  isDark?: boolean;
  onToggleTheme?: () => void;
  /** Controlled OTP workflow states. */
  isOtpSent?: boolean;
  isOtpVerified?: boolean;
  isSendingOtp?: boolean;
  resendCooldown?: number;
  isVerifyingOtp?: boolean;
  /** Optional helper/status message displayed beneath the OTP input. */
  otpHelperText?: string | null;
  /** General loading & submission states for the form CTA. */
  isLoading?: boolean;
  isSubmitted?: boolean;
  /** External error banner message (API errors, invalid OTP, etc.). */
  error?: string | null;
  /** Optional initial values for prefilling form fields. */
  initialValues?: Partial<Omit<StudentRegistrationPayload, 'password' | 'confirmPassword'>>;
  /** Optional branding overrides. */
  brandName?: string;
  footerText?: string;
  className?: string;
}

export function CreateStudentAccount(props: CreateStudentAccountProps) {
  const {
    schools,
    classOptions,
    teachers,
    onSchoolChange,
    onSendOtp,
    onVerifyOtp,
    onSubmitRequest,
    onBackToLogin,
    isDark = false,
    onToggleTheme,
    isOtpSent: controlledOtpSent,
    isOtpVerified: controlledOtpVerified,
    isSendingOtp = false,
    resendCooldown = 0,
    isVerifyingOtp = false,
    otpHelperText = null,
    isLoading = false,
    isSubmitted = false,
    error = null,
    initialValues,
    brandName = 'Academia',
    footerText = 'Academia Academic Infrastructure · Multi-School Edition',
    className = '',
  } = props;

  const baseId = useId();
  const emailId = `${baseId}-email`;
  const otpId = `${baseId}-otp`;
  const schoolIdField = `${baseId}-school`;
  const fullNameId = `${baseId}-fullname`;
  const rollNoId = `${baseId}-rollno`;
  const classFieldId = `${baseId}-class`;
  const teacherFieldId = `${baseId}-teacher`;
  const passwordId = `${baseId}-password`;
  const confirmPasswordId = `${baseId}-confirm-password`;

  const [role, setRole] = useState<'Student' | 'Teacher' | 'HOD'>('Student');
  const [subjectHandled, setSubjectHandled] = useState('Mathematics');
  const [email, setEmail] = useState(initialValues?.email ?? '');
  const [otp, setOtp] = useState(initialValues?.otp ?? '');
  const [schoolId, setSchoolId] = useState(initialValues?.schoolId ?? schools[0]?.id ?? '');
  const [fullName, setFullName] = useState(initialValues?.fullName ?? '');
  const [rollNo, setRollNo] = useState(initialValues?.rollNo ?? '');
  const [classValue, setClassValue] = useState(
    initialValues?.classValue ?? classOptions[0]?.value ?? ''
  );
  const [section, setSection] = useState('A');
  const [teacherId, setTeacherId] = useState(initialValues?.teacherId ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [localOtpSent, setLocalOtpSent] = useState(false);
  const [localOtpVerified, setLocalOtpVerified] = useState(false);
  const [emailLocalError, setEmailLocalError] = useState<string | null>(null);
  const [otpLocalError, setOtpLocalError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [localSubmitted, setLocalSubmitted] = useState(false);

  const effectiveOtpSent = controlledOtpSent ?? localOtpSent;
  const effectiveOtpVerified = controlledOtpVerified ?? localOtpVerified;
  const effectiveSubmitted = isSubmitted || localSubmitted;
  const busy = isLoading || localSubmitting;
  const otpError = !effectiveOtpVerified ? (otpLocalError ?? error) : null;
  const activeError = effectiveOtpVerified ? (localError ?? error) : localError;

  const filteredTeachers = useMemo(() => {
    if (!schoolId) return teachers;
    const hasScoped = teachers.some((t) => Boolean(t.schoolId));
    if (!hasScoped) return teachers;
    return teachers.filter((t) => !t.schoolId || t.schoolId === schoolId);
  }, [teachers, schoolId]);

  useEffect(() => {
    if (!schoolId && schools.length > 0) {
      const firstId = schools[0].id;
      setSchoolId(firstId);
      onSchoolChange?.(firstId);
    }
  }, [schoolId, schools, onSchoolChange]);

  useEffect(() => {
    if (!classValue && classOptions.length > 0) {
      setClassValue(classOptions[0].value);
    }
  }, [classValue, classOptions]);

  useEffect(() => {
    if (filteredTeachers.length === 0) {
      if (teacherId) setTeacherId('');
      return;
    }
    if (teacherId && !filteredTeachers.some((t) => t.id === teacherId)) {
      setTeacherId('');
    }
  }, [filteredTeachers, teacherId]);

  const handleSendOtpClick = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailLocalError('Please enter a valid email address.');
      return;
    }
    setEmailLocalError(null);
    setOtpLocalError(null);
    setLocalError(null);
    if (controlledOtpVerified === undefined) {
      setLocalOtpVerified(false);
    }
    await onSendOtp(trimmedEmail);
    if (controlledOtpSent === undefined) {
      setLocalOtpSent(true);
    }
  };

  const handleVerifyOtpClick = async () => {
    const trimmedEmail = email.trim();
    const cleanedOtp = otp.replace(/\D/g, '').slice(0, 6);
    if (!trimmedEmail) {
      setEmailLocalError('Enter your email address before verifying the OTP.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailLocalError('Please enter a valid email address before verifying the OTP.');
      return;
    }
    if (cleanedOtp.length !== 6) {
      setOtpLocalError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    setEmailLocalError(null);
    setOtpLocalError(null);
    setLocalError(null);
    const result = await onVerifyOtp(trimmedEmail, cleanedOtp);
    if (controlledOtpVerified === undefined) {
      setLocalOtpVerified(result !== false);
    }
    if (result === false) {
      setOtpLocalError('Invalid OTP code. Please check your inbox and try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);

    if (!effectiveOtpVerified) {
      setLocalError('Verify your email via OTP before submitting your request.');
      return;
    }
    if (!schoolId) {
      setLocalError('Please select your school.');
      return;
    }
    if (!fullName.trim()) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (role === 'Student' && !rollNo.trim()) {
      setLocalError('Please enter your roll number.');
      return;
    }
    if (!classValue) {
      setLocalError('Please select your class.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    setLocalSubmitting(true);
    setLocalError(null);
    try {
      const ok = await onSubmitRequest({ role, subjectHandled, email: email.trim(),
        otp: otp.replace(/\D/g, '').slice(0, 6),
        schoolId,
        fullName: fullName.trim(),
        rollNo: rollNo.trim(),
        classValue,
        section: role === 'Student' ? section : undefined,
        teacherId,
        password,
        confirmPassword,
      });
      if (ok !== false && !isSubmitted) {
        setLocalSubmitted(true);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to submit registration request.');
    } finally {
      setLocalSubmitting(false);
    }
  };

  const selectedSchoolLabel =
    schools.find((s) => s.id === schoolId)?.name ?? 'your school';

  const inputBaseClass =
    'w-full min-h-[40px] rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus-visible:border-light-accent dark:focus-visible:border-dark-accent focus-visible:ring-2 focus-visible:ring-light-accent/25 dark:focus-visible:ring-dark-accent/25 disabled:opacity-60 disabled:cursor-not-allowed transition-colors';

  const labelClass =
    'font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant';

  return (
    <div
      className={`min-h-screen w-full flex flex-col lg:flex-row bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body ${className}`}
    >
      {/* Mobile Header (< lg) */}
      <header className="lg:hidden bg-light-primary dark:bg-dark-surface-container text-light-on-primary border-b border-dark-outline px-5 py-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-light-accent text-light-on-accent flex items-center justify-center shrink-0">
              <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <span className="font-headline text-headline-sm tracking-tight text-light-on-primary">
              {brandName}
            </span>
          </div>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 rounded-lg bg-dark-surface-container dark:bg-dark-surface border border-dark-outline text-light-on-primary hover:bg-dark-surface-container-hover flex items-center justify-center transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="font-display text-display-lg-mobile text-light-on-primary tracking-tight">
            Create Account
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            OTP verification &amp; school admin approval for Classes 10 &amp; 12
          </p>
        </div>
      </header>

      {/* Desktop Left Panel */}
      <aside className="hidden lg:flex lg:w-[45%] min-h-screen bg-light-primary dark:bg-dark-surface-container text-light-on-primary border-r border-dark-outline p-8 xl:p-10 flex-col justify-between">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-light-accent text-light-on-accent flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="font-headline text-headline-md tracking-tight text-light-on-primary">
              {brandName}
            </span>
          </div>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 rounded-lg bg-dark-surface-container dark:bg-dark-surface border border-dark-outline text-light-on-primary hover:bg-dark-surface-container-hover flex items-center justify-center transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-6 max-w-md">
          <div className="flex flex-col gap-3">
            <span className="font-label text-label-md text-dark-accent tracking-wider uppercase">
              {role} Onboarding · Classes 10 &amp; 12
            </span>
            <h1 className="font-display text-display-lg text-light-on-primary leading-tight">
              Request Your School-Verified Academia Account
            </h1>
          </div>

          <ol className="flex flex-col gap-5 border-t border-dark-outline pt-6">
            <li className="flex items-start gap-3.5">
              <MailCheck
                className="w-5 h-5 text-dark-accent mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-primary">
                  1. Email OTP Verification
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Verify your email address with a one-time 6-digit code.
                </span>
              </div>
            </li>

            <li className="flex items-start gap-3.5">
              <IdCard
                className="w-5 h-5 text-dark-accent mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-primary">
                  2. School &amp; Class Mapping
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  {role === 'Student'
                    ? 'Select your school, Class 10 or 12, roll number, and teacher.'
                    : role === 'Teacher'
                    ? 'Select your school, subject handled, and class level.'
                    : 'Select your school and department class level.'}
                </span>
              </div>
            </li>

            <li className="flex items-start gap-3.5">
              <ShieldCheck
                className="w-5 h-5 text-dark-accent mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-light-on-primary">
                  3. Pending Admin Approval
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Your school administrator reviews and activates your account.
                </span>
              </div>
            </li>
          </ol>
        </div>

        <p className="font-body text-body-sm text-dark-on-surface-variant">
          {footerText}
        </p>
      </aside>

      {/* Main Content / Form Card */}
      <main className="flex-1 lg:w-[55%] bg-light-surface dark:bg-dark-surface flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <section className="w-full max-w-[460px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-xl p-5 sm:p-7 flex flex-col gap-5">
          {/* Desktop Card Heading */}
          <header className="hidden lg:flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                Create Account
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-light-accent-tint dark:bg-dark-accent-tint text-light-accent dark:text-dark-accent border border-light-accent/20 dark:border-dark-accent/20 font-mono text-mono-sm whitespace-nowrap">
                Step 1 &amp; 2
              </span>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {effectiveOtpVerified
                ? `Complete your ${role.toLowerCase()} profile below for admin approval.`
                : 'Request an account in two quick steps.'}
            </p>
          </header>

          {effectiveSubmitted ? (
            <div className="flex flex-col items-center text-center gap-4 py-4">
              <div className="w-12 h-12 rounded-full bg-light-success-tint dark:bg-dark-success-tint border border-light-success/30 dark:border-dark-success/30 flex items-center justify-center">
                <CheckCircle2
                  className="w-6 h-6 text-light-success dark:text-dark-success"
                  aria-hidden="true"
                />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                  Request Sent to Admin
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Your account request for <span className="font-medium text-light-on-surface dark:text-dark-on-surface">{selectedSchoolLabel}</span> has been submitted. You will receive access once your school administrator approves it.
                </p>
              </div>
              <button
                type="button"
                onClick={onBackToLogin}
                className="w-full px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-lg transition-opacity cursor-pointer"
              >
                Back to Login
              </button>
            </div>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
              {!effectiveOtpVerified && (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant px-3 py-2 rounded-lg bg-light-surface dark:bg-dark-surface border border-light-outline/60 dark:border-dark-outline/60">
                  Step 1 of 2: Verify your email above to unlock school, profile, and password fields.
                </p>
              )}
              {/* Step 1: Email & OTP */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor={emailId} className={labelClass}>
                    Email Address
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      id={emailId}
                      type="email"
                      value={email}
                      disabled={busy || isSendingOtp || resendCooldown > 0}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailLocalError) setEmailLocalError(null);
                        if (otpLocalError) setOtpLocalError(null);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="name@school.edu.in"
                      autoComplete="email"
                      className={inputBaseClass}
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendOtpClick()}
                      disabled={busy || isSendingOtp || resendCooldown > 0}
                      className="min-h-[40px] w-full sm:w-auto px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                    >
                      {isSendingOtp && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>{effectiveOtpSent ? 'Resend OTP' : 'Send OTP'}</span>
                    </button>
                  </div>
                  {emailLocalError && (
                    <p role="alert" className="font-body text-body-sm text-red-600 dark:text-red-400">
                      {emailLocalError}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor={otpId} className={labelClass}>
                    6-Digit OTP
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      id={otpId}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      disabled={busy || isVerifyingOtp || effectiveOtpVerified}
                      onChange={(e) => {
                        setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (otpLocalError) setOtpLocalError(null);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="000000"
                      className={`${inputBaseClass} font-mono tracking-[0.2em] tabular-nums`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleVerifyOtpClick()}
                      disabled={
                        busy ||
                        isVerifyingOtp ||
                        effectiveOtpVerified ||
                        !effectiveOtpSent ||
                        otp.replace(/\D/g, '').length !== 6
                      }
                      className="min-h-[40px] w-full sm:w-auto px-4 py-2 rounded-lg bg-light-accent dark:bg-dark-accent text-light-on-accent dark:text-dark-on-accent hover:opacity-90 font-label text-label-md whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                    >
                      {isVerifyingOtp && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>{effectiveOtpVerified ? 'Verified' : 'Verify OTP'}</span>
                    </button>
                  </div>
                  {otpHelperText && !effectiveOtpVerified && (
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {otpHelperText}
                    </span>
                  )}
                  {otpError && (
                    <p role="alert" className="font-body text-body-sm text-red-600 dark:text-red-400">
                      {otpError}
                    </p>
                  )}
                </div>

                {effectiveOtpVerified && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-light-success-tint dark:bg-dark-success-tint border border-light-success/30 dark:border-dark-success/30 text-light-on-success-tint dark:text-dark-on-success-tint"
                  >
                    <CheckCircle2
                      className="w-4 h-4 text-light-success dark:text-dark-success shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-label text-label-md">
                      OTP Verified · Step 2 unlocked
                    </span>
                  </div>
                )}
              </div>

              <hr className="border-light-outline dark:border-dark-outline" />

              {/* Step 2: Profile & Class Mapping */}
              <fieldset
                disabled={!effectiveOtpVerified || busy}
                aria-disabled={!effectiveOtpVerified}
                className={`flex flex-col gap-3.5 transition-opacity ${
                  effectiveOtpVerified ? 'opacity-100' : 'opacity-60'
                }`}
              >
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low p-1 border border-light-outline-variant dark:border-dark-outline-variant">
                  {(['Student', 'Teacher', 'HOD'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className={`py-1.5 rounded-md font-label text-label-md transition-colors cursor-pointer ${
                        role === r
                          ? 'bg-light-on-surface text-light-surface dark:bg-dark-on-surface dark:text-dark-surface'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={schoolIdField} className={labelClass}>
                    School
                  </label>
                  <div className="relative">
                    <select
                      id={schoolIdField}
                      value={schoolId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSchoolId(nextId);
                        onSchoolChange?.(nextId);
                      }}
                      className={`${inputBaseClass} appearance-none pr-9`}
                    >
                      {schools.length === 0 ? (
                        <option value="">No schools available</option>
                      ) : (
                        <>
                          <option value="">Select school</option>
                          {schools.map((school) => (
                            <option key={school.id} value={school.id}>
                              {school.board ? `${school.name} · ${school.board}` : school.name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <ChevronDown
                      className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor={fullNameId} className={labelClass}>
                    Full Name
                  </label>
                  <input
                    id={fullNameId}
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    className={inputBaseClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(role === 'Teacher' || role === 'HOD') && (
                    <div className="flex flex-col gap-1 min-w-0">
                      <label className={labelClass}>Primary Subject</label>
                      <div className="relative">
                        <select
                          value={subjectHandled}
                          onChange={(e) => setSubjectHandled(e.target.value)}
                          className={`${inputBaseClass} appearance-none pr-9`}
                        >
                          <option value="Mathematics">Mathematics</option>
                          <option value="Science">Science</option>
                          <option value="Physics">Physics</option>
                          <option value="Chemistry">Chemistry</option>
                          <option value="Biology">Biology</option>
                          <option value="English">English</option>
                          <option value="Social Science">Social Science</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  )}
                  {role === 'Student' && (
                    <>
                      <div className="flex flex-col gap-1 min-w-0">
                        <label htmlFor={rollNoId} className={labelClass}>
                          Roll No
                        </label>
                        <input
                          id={rollNoId}
                          type="text"
                          value={rollNo}
                          onChange={(e) => setRollNo(e.target.value)}
                          placeholder="12A-042"
                          className={`${inputBaseClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div className="flex flex-col gap-1 min-w-0">
                        <label className={labelClass}>Section</label>
                        <div className="relative">
                          <select
                            value={section}
                            onChange={(e) => setSection(e.target.value)}
                            className={`${inputBaseClass} appearance-none pr-9`}
                          >
                            <option value="A">Section A</option>
                            <option value="B">Section B</option>
                            <option value="C">Section C</option>
                          </select>
                          <ChevronDown
                            className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex flex-col gap-1 min-w-0">
                    <label htmlFor={classFieldId} className={labelClass}>
                      Class
                    </label>
                    <div className="relative">
                      <select
                        id={classFieldId}
                        value={classValue}
                        onChange={(e) => setClassValue(e.target.value)}
                        className={`${inputBaseClass} appearance-none pr-9`}
                      >
                        {classOptions.length === 0 ? (
                          <option value="">Select class</option>
                        ) : (
                          classOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))
                        )}
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                {role === 'Student' && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor={teacherFieldId} className={labelClass}>
                      Class Teacher <span className="opacity-70">(Optional)</span>
                    </label>
                    <div className="relative">
                      <select
                        id={teacherFieldId}
                        value={teacherId}
                        onChange={(e) => setTeacherId(e.target.value)}
                        className={`${inputBaseClass} appearance-none pr-9`}
                      >
                        <option value="">None / Skip (Optional)</option>
                        {filteredTeachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <label htmlFor={passwordId} className={labelClass}>
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id={passwordId}
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••"
                        autoComplete="new-password"
                        className={`${inputBaseClass} pr-9`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface p-0.5 rounded cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 min-w-0">
                    <label htmlFor={confirmPasswordId} className={labelClass}>
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        id={confirmPasswordId}
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••••"
                        autoComplete="new-password"
                        className={`${inputBaseClass} pr-9`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface p-0.5 rounded cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {password.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {[
                      { ok: password.length >= 8, label: '8+ chars' },
                      { ok: /[A-Za-z]/.test(password), label: '1 letter' },
                      { ok: /\d/.test(password), label: '1 number' },
                      { ok: password === confirmPassword && confirmPassword.length > 0, label: 'Passwords match' },
                    ].map((rule) => (
                      <span
                        key={rule.label}
                        className={rule.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}
                      >
                        {rule.ok ? '✓' : '○'} {rule.label}
                      </span>
                    ))}
                  </div>
                )}
              </fieldset>

              {activeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 px-3 py-2 rounded-lg bg-light-error-tint dark:bg-dark-error-tint border border-light-error/35 dark:border-dark-error/35 text-light-on-error-tint dark:text-dark-on-error-tint"
                >
                  <AlertCircle
                    className="w-4 h-4 text-light-error dark:text-dark-error mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-body text-body-sm">{activeError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy || !effectiveOtpVerified}
                className="w-full min-h-[40px] mt-1 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-lg inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                {busy && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{busy ? 'Sending Request...' : 'Send Request to Admin'}</span>
              </button>

              <footer className="flex items-center justify-between gap-3 pt-1">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Already registered?
                </span>
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-accent dark:focus-visible:ring-dark-accent rounded px-1 cursor-pointer"
                >
                  Back to Login
                </button>
              </footer>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
