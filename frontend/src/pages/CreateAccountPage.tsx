import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CreateStudentAccount,
  type ClassOption,
  type SchoolOption,
  type StudentRegistrationPayload,
  type TeacherOption,
} from '../create-student-account';

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1';

interface CreateAccountPageProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

const CLASS_OPTIONS: ClassOption[] = [
  { value: '10', label: 'Class 10' },
  { value: '12', label: 'Class 12' },
];

export const CreateAccountPage: React.FC<CreateAccountPageProps> = ({
  isDark,
  onToggleTheme,
}) => {
  const navigate = useNavigate();
  const [schoolOptions, setSchoolOptions] = useState<SchoolOption[]>([]);
  const [teacherOptions, setTeacherOptions] = useState<TeacherOption[]>([]);
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpHelperText, setOtpHelperText] = useState<string | null>(null);
  const [otpToken, setOtpToken] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/registration-options`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          schools: { id: string; name: string; code: string }[];
          teachers: { id: string; name: string; school_id: string }[];
        };
        setSchoolOptions(
          data.schools.map((s) => ({ id: s.id, name: s.name, board: s.code }))
        );
        setTeacherOptions(
          data.teachers.map((t) => ({
            id: t.id,
            name: t.name,
            subject: 'Faculty',
            schoolId: t.school_id,
          }))
        );
      } catch {
        // Handled gracefully if backend is waking up
      }
    })();
  }, []);

  const handleSendOtp = async (email: string) => {
    setError(null);
    setIsSendingOtp(true);
    try {
      const res = await fetch(`${API_BASE}/auth/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setError(err.detail ?? 'Failed to send OTP.');
        return;
      }
      setIsOtpSent(true);
      setIsOtpVerified(false);
      setOtpToken(null);
      setResendCooldown(30);
      setOtpHelperText('A 6-digit verification code has been sent to your email.');
    } catch {
      setError('Network error while sending OTP.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (email: string, otp: string) => {
    setError(null);
    setIsVerifyingOtp(true);
    try {
      const res = await fetch(`${API_BASE}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setError(err.detail ?? 'Invalid or expired OTP.');
        return false;
      }
      const data = (await res.json()) as { otp_token: string };
      setOtpToken(data.otp_token);
      setIsOtpVerified(true);
      setOtpHelperText(null);
      return true;
    } catch {
      setError('Network error while verifying OTP.');
      return false;
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleSubmit = async (payload: StudentRegistrationPayload) => {
    if (!otpToken) {
      setError('Please verify your email OTP first.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/request-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otp_token: otpToken,
          role: payload.role,
          name: payload.fullName,
          roll_no: payload.rollNo || '',
          class_grade: Number(payload.classValue) || 10,
          school_id: payload.schoolId,
          teacher_id: null,
          password: payload.password,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        setError(err.detail ?? 'Failed to submit registration request.');
        return;
      }
      setIsSubmitted(true);
    } catch {
      setError('Network error while submitting request.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <CreateStudentAccount
      schools={schoolOptions}
      teachers={teacherOptions}
      classOptions={CLASS_OPTIONS}
      isDark={isDark}
      onToggleTheme={onToggleTheme}
      isOtpSent={isOtpSent}
      isOtpVerified={isOtpVerified}
      isSendingOtp={isSendingOtp}
      resendCooldown={resendCooldown}
      isVerifyingOtp={isVerifyingOtp}
      isLoading={isLoading}
      isSubmitted={isSubmitted}
      error={error}
      otpHelperText={
        resendCooldown > 0 && !isOtpVerified
          ? `Resend available in ${resendCooldown}s`
          : otpHelperText
      }
      onSendOtp={handleSendOtp}
      onVerifyOtp={handleVerifyOtp}
      onSubmitRequest={handleSubmit}
      onBackToLogin={() => navigate('/login')}
    />
  );
};
