import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CreateStudentAccount,
  type ClassOption,
  type SchoolOption,
  type StudentRegistrationPayload,
  type TeacherOption,
} from '../create-student-account';
import { apiRequest } from '../services/apiClient';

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
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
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
        const data = await apiRequest<{
          schools: { id: string; name: string; code: string }[];
          teachers: { id: string; name: string; school_id: string }[];
        }>('/auth/registration-options');
        const mappedSchools = data.schools.map((s) => ({ id: s.id, name: s.name, board: s.code }));
        setSchoolOptions(mappedSchools);
        if (mappedSchools.length > 0) {
          setSelectedSchoolId((prev) => prev || mappedSchools[0].id);
        }
      } catch (err) {
        setError(`Could not load the school list. ${(err as Error).message}`);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedSchoolId) {
      setTeacherOptions([]);
      return;
    }
    void (async () => {
      try {
        const data = await apiRequest<{
          schools: { id: string; name: string; code: string }[];
          teachers: { id: string; name: string; school_id: string }[];
        }>(`/auth/registration-options?school_id=${encodeURIComponent(selectedSchoolId)}`);
        setTeacherOptions(
          data.teachers.map((t) => ({
            id: t.id,
            name: t.name,
            subject: 'Faculty',
            schoolId: t.school_id,
          }))
        );
      } catch {
        setTeacherOptions([]);
      }
    })();
  }, [selectedSchoolId]);

  const handleSendOtp = async (email: string) => {
    setError(null);
    setIsSendingOtp(true);
    try {
      await apiRequest('/auth/send-otp', { method: 'POST', body: JSON.stringify({ email }) });
      setIsOtpSent(true);
      setIsOtpVerified(false);
      setOtpToken(null);
      setResendCooldown(30);
      setOtpHelperText('A 6-digit verification code has been sent to your email.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (email: string, otp: string) => {
    setError(null);
    setIsVerifyingOtp(true);
    try {
      const data = await apiRequest<{ otp_token: string }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email, otp }),
      });
      setOtpToken(data.otp_token);
      setIsOtpVerified(true);
      setOtpHelperText(null);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleSubmit = async (payload: StudentRegistrationPayload): Promise<boolean> => {
    if (!otpToken) {
      setIsOtpVerified(false);
      setIsOtpSent(false);
      setError('Your OTP verification is missing or expired. Please verify your email with a new OTP above.');
      return false;
    }
    setError(null);
    setIsLoading(true);
    try {
      await apiRequest('/auth/request-account', {
        method: 'POST',
        body: JSON.stringify({
          otp_token: otpToken,
          role: payload.role,
          name: payload.fullName,
          roll_no: payload.rollNo || '',
          class_grade: Number(payload.classValue) || 10,
          section: payload.role === 'Student' ? (payload.section || null) : null,
          subject: payload.role === 'Teacher' || payload.role === 'HOD' ? (payload.subjectHandled || null) : null,
          school_id: payload.schoolId,
          teacher_id: payload.role === 'Student' && payload.teacherId ? payload.teacherId : null,
          password: payload.password,
        }),
      });
      setIsSubmitted(true);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit registration request.';
      if (/invalid or expired otp/i.test(msg)) {
        // Require re-verification in Step 1 while keeping Step 2 profile inputs intact.
        setIsOtpVerified(false);
        setOtpToken(null);
        setIsOtpSent(false);
        setOtpHelperText(null);
        setResendCooldown(0);
        setError(
          'Your OTP verification expired (valid for 15 minutes). Please click "Send OTP" above to re-verify your email, then submit again — your profile details are preserved.'
        );
      } else {
        setError(msg);
      }
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <CreateStudentAccount
      schools={schoolOptions}
      teachers={teacherOptions}
      onSchoolChange={setSelectedSchoolId}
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
