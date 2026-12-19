import { backendApi } from './apiClient';
import {
  BASELINE_ADDITIONAL_USERS,
  INITIAL_STUDENT_ACCURACY,
  INITIAL_STUDENT_ATTEMPTS_COUNT,
  INITIAL_SYLLABUS_READINESS_PERCENT,
  MAX_SCHOOLS_CAP,
  MAX_USERS_CAP,
  MOCK_ACTIVITY_EVENTS,
  MOCK_AUDIT_LOGS,
  MOCK_BANK_QUESTIONS,
  MOCK_DUPLICATE_PAIRS,
  MOCK_GRANTS,
  MOCK_HOD_SUBMISSIONS,
  MOCK_INITIAL_LIVE_ANSWERS,
  MOCK_INITIAL_LIVE_MARKED,
  MOCK_NOTIFICATIONS,
  MOCK_SCHOOLS,
  MOCK_SCHOOL_CONTENT,
  MOCK_STUDENT_AI_RECOMMENDATIONS,
  MOCK_STUDENT_ATTEMPTS,
  MOCK_STUDENT_EXAMS,
  MOCK_STUDENT_MASTERY,
  MOCK_STUDENT_PRACTICE_QUESTIONS,
  MOCK_STUDENT_WEAK_TOPICS,
  MOCK_SUBJECTIVE_SCRIPTS,
  MOCK_SUBJECT_PERFORMANCE,
  MOCK_SYSTEM_HEALTH,
  MOCK_TAKEDOWNS,
  MOCK_TEACHER_EXAMS,
  MOCK_TEACHER_PAPERS,
  MOCK_TOPIC_GAPS,
  MOCK_USERS,
  TEACHER_ADDITIONAL_EXAMS,
  TEACHER_ADDITIONAL_PAPERS,
  TEACHER_ADDITIONAL_REJECTED,
  TEACHER_ADDITIONAL_SCRIPTS,
} from '../data/mockData';
import type {
  ActivityEvent,
  AuditActionType,
  AuditLogEntry,
  BankQuestionItem,
  BoardType,
  ContentGrant,
  DuplicatePair,
  HodSubmission,
  NotificationItem,
  School,
  SchoolContentItem,
  StudentAiRecommendation,
  StudentAssignedExam,
  StudentAttemptRecord,
  StudentPracticeQuestion,
  StudentSubjectMastery,
  StudentWeakTopic,
  SubjectPerformanceMetric,
  SubjectiveScriptRecord,
  SystemHealthMetrics,
  TakedownRequest,
  TeacherExamRecord,
  TeacherExtractedItem,
  TeacherPaperRecord,
  TopicGapRecord,
  User,
  UserRole,
  UserStatus,
  WorkflowStatus,
} from '../types/academia';

const STORAGE_KEY = 'academia_batch1_state_v1';

// Seeded baseline only (2 schools: DPA & SXH; 8 demo users). Mock datasets removed.
const INITIAL_STATE: PersistedState = {
  schools: [
    {
      id: 'sch-dpa',
      name: 'Delhi Public Academy',
      code: 'DPA',
      board: 'CBSE',
      classes: [10, 12],
      students: 0,
      status: 'Active',
    },
    {
      id: 'sch-sxh',
      name: "St. Xavier's High School",
      code: 'SXH',
      board: 'CBSE',
      classes: [10, 12],
      students: 0,
      status: 'Active',
    },
  ],
  users: [
    { id: 'u-dpa-admin', name: 'Arjun Kulkarni', email: 'admin@dpa-cbse.edu.in', schoolId: 'sch-dpa', schoolName: 'Delhi Public Academy', role: 'Admin', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-dpa-hod', name: 'Dr. Kavita Rao', email: 'hod@dpa-cbse.edu.in', schoolId: 'sch-dpa', schoolName: 'Delhi Public Academy', role: 'HOD', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-dpa-teacher', name: 'Priya Sharma', email: 'teacher@dpa-cbse.edu.in', schoolId: 'sch-dpa', schoolName: 'Delhi Public Academy', role: 'Teacher', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-dpa-student', name: 'Rohan Das', email: 'student@dpa-cbse.edu.in', schoolId: 'sch-dpa', schoolName: 'Delhi Public Academy', role: 'Student', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-sxh-admin', name: 'Vikram Mehta', email: 'admin@sxh.edu.in', schoolId: 'sch-sxh', schoolName: "St. Xavier's High School", role: 'Admin', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-sxh-hod', name: 'Dr. Meera Nair', email: 'm.nair@sxh.edu.in', schoolId: 'sch-sxh', schoolName: "St. Xavier's High School", role: 'HOD', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-sxh-teacher', name: 'Rohan Verma', email: 'r.verma@sxh.edu.in', schoolId: 'sch-sxh', schoolName: "St. Xavier's High School", role: 'Teacher', status: 'Active', lastLogin: 'Seeded' },
    { id: 'u-sxh-student', name: 'Ananya Iyer', email: 'a.iyer@sxh.edu.in', schoolId: 'sch-sxh', schoolName: "St. Xavier's High School", role: 'Student', status: 'Active', lastLogin: 'Seeded' },
  ],
  takedowns: [],
  grants: [],
  contentItems: [],
  auditLogs: [],
  activities: [],
  notifications: [],
  systemHealth: MOCK_SYSTEM_HEALTH,
  nextAuditNumber: 1,
  hodSubmissions: [],
  duplicatePairs: [],
  subjectPerformance: [],
  topicGaps: [],
  syllabusReadinessPercent: 0,
  teacherPapers: [],
  bankQuestions: [],
  teacherExams: [],
  subjectiveScripts: [],
  studentExams: [],
  studentAttempts: [],
  studentPracticeQuestions: [],
  studentMastery: [],
  studentWeakTopics: [],
  studentAiRecommendations: [],
  studentOverallAccuracy: 0,
  studentTotalAttempts: 0,
  studentLiveAnswers: {},
  studentLiveMarked: {},
};

export interface PersistedState {
  schools: School[];
  users: User[];
  takedowns: TakedownRequest[];
  grants: ContentGrant[];
  contentItems: SchoolContentItem[];
  auditLogs: AuditLogEntry[];
  activities: ActivityEvent[];
  notifications: NotificationItem[];
  systemHealth: SystemHealthMetrics;
  nextAuditNumber: number;
  hodSubmissions: HodSubmission[];
  duplicatePairs: DuplicatePair[];
  subjectPerformance: SubjectPerformanceMetric[];
  topicGaps: TopicGapRecord[];
  syllabusReadinessPercent: number;
  teacherPapers: TeacherPaperRecord[];
  bankQuestions: BankQuestionItem[];
  teacherExams: TeacherExamRecord[];
  subjectiveScripts: SubjectiveScriptRecord[];
  studentExams: StudentAssignedExam[];
  studentAttempts: StudentAttemptRecord[];
  studentPracticeQuestions: StudentPracticeQuestion[];
  studentMastery: StudentSubjectMastery[];
  studentWeakTopics: StudentWeakTopic[];
  studentAiRecommendations: StudentAiRecommendation[];
  studentOverallAccuracy: number;
  studentTotalAttempts: number;
  studentLiveAnswers: Record<string, Record<string, string>>;
  studentLiveMarked: Record<string, string[]>;
}

function createInitialState(): PersistedState {
  return {
    schools: structuredClone(MOCK_SCHOOLS),
    users: structuredClone(MOCK_USERS),
    takedowns: structuredClone(MOCK_TAKEDOWNS),
    grants: structuredClone(MOCK_GRANTS),
    contentItems: structuredClone(MOCK_SCHOOL_CONTENT),
    auditLogs: structuredClone(MOCK_AUDIT_LOGS),
    activities: structuredClone(MOCK_ACTIVITY_EVENTS),
    notifications: structuredClone(MOCK_NOTIFICATIONS),
    systemHealth: structuredClone(MOCK_SYSTEM_HEALTH),
    nextAuditNumber: 98413,
    hodSubmissions: structuredClone(MOCK_HOD_SUBMISSIONS),
    duplicatePairs: structuredClone(MOCK_DUPLICATE_PAIRS),
    subjectPerformance: structuredClone(MOCK_SUBJECT_PERFORMANCE),
    topicGaps: structuredClone(MOCK_TOPIC_GAPS),
    syllabusReadinessPercent: INITIAL_SYLLABUS_READINESS_PERCENT,
    teacherPapers: structuredClone(MOCK_TEACHER_PAPERS),
    bankQuestions: structuredClone(MOCK_BANK_QUESTIONS),
    teacherExams: structuredClone(MOCK_TEACHER_EXAMS),
    subjectiveScripts: structuredClone(MOCK_SUBJECTIVE_SCRIPTS),
    studentExams: structuredClone(MOCK_STUDENT_EXAMS),
    studentAttempts: structuredClone(MOCK_STUDENT_ATTEMPTS),
    studentPracticeQuestions: structuredClone(MOCK_STUDENT_PRACTICE_QUESTIONS),
    studentMastery: structuredClone(MOCK_STUDENT_MASTERY),
    studentWeakTopics: structuredClone(MOCK_STUDENT_WEAK_TOPICS),
    studentAiRecommendations: structuredClone(MOCK_STUDENT_AI_RECOMMENDATIONS),
    studentOverallAccuracy: INITIAL_STUDENT_ACCURACY,
    studentTotalAttempts: INITIAL_STUDENT_ATTEMPTS_COUNT,
    studentLiveAnswers: {
      'stu-exam-phy-3': structuredClone(MOCK_INITIAL_LIVE_ANSWERS),
    },
    studentLiveMarked: {
      'stu-exam-phy-3': structuredClone(MOCK_INITIAL_LIVE_MARKED),
    },
  };
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const defaults = createInitialState();
    const merged: PersistedState = {
      ...defaults,
      ...parsed,
      hodSubmissions:
        Array.isArray(parsed.hodSubmissions) && parsed.hodSubmissions.length > 0
          ? parsed.hodSubmissions
          : defaults.hodSubmissions,
      duplicatePairs:
        Array.isArray(parsed.duplicatePairs) && parsed.duplicatePairs.length > 0
          ? parsed.duplicatePairs
          : defaults.duplicatePairs,
      subjectPerformance:
        Array.isArray(parsed.subjectPerformance) &&
        parsed.subjectPerformance.length > 0
          ? parsed.subjectPerformance
          : defaults.subjectPerformance,
      topicGaps:
        Array.isArray(parsed.topicGaps) && parsed.topicGaps.length > 0
          ? parsed.topicGaps
          : defaults.topicGaps,
      syllabusReadinessPercent:
        typeof parsed.syllabusReadinessPercent === 'number'
          ? parsed.syllabusReadinessPercent
          : defaults.syllabusReadinessPercent,
      teacherPapers:
        Array.isArray(parsed.teacherPapers) && parsed.teacherPapers.length > 0
          ? parsed.teacherPapers
          : defaults.teacherPapers,
      bankQuestions:
        Array.isArray(parsed.bankQuestions) && parsed.bankQuestions.length > 0
          ? parsed.bankQuestions
          : defaults.bankQuestions,
      teacherExams:
        Array.isArray(parsed.teacherExams) && parsed.teacherExams.length > 0
          ? parsed.teacherExams
          : defaults.teacherExams,
      subjectiveScripts:
        Array.isArray(parsed.subjectiveScripts) &&
        parsed.subjectiveScripts.length > 0
          ? parsed.subjectiveScripts
          : defaults.subjectiveScripts,
      studentExams:
        Array.isArray(parsed.studentExams) && parsed.studentExams.length > 0
          ? parsed.studentExams
          : defaults.studentExams,
      studentAttempts:
        Array.isArray(parsed.studentAttempts) &&
        parsed.studentAttempts.length > 0
          ? parsed.studentAttempts
          : defaults.studentAttempts,
      studentPracticeQuestions:
        Array.isArray(parsed.studentPracticeQuestions) &&
        parsed.studentPracticeQuestions.length > 0
          ? parsed.studentPracticeQuestions
          : defaults.studentPracticeQuestions,
      studentMastery:
        Array.isArray(parsed.studentMastery) &&
        parsed.studentMastery.length > 0
          ? parsed.studentMastery
          : defaults.studentMastery,
      studentWeakTopics:
        Array.isArray(parsed.studentWeakTopics) &&
        parsed.studentWeakTopics.length > 0
          ? parsed.studentWeakTopics
          : defaults.studentWeakTopics,
      studentAiRecommendations:
        Array.isArray(parsed.studentAiRecommendations) &&
        parsed.studentAiRecommendations.length > 0
          ? parsed.studentAiRecommendations
          : defaults.studentAiRecommendations,
      studentOverallAccuracy:
        typeof parsed.studentOverallAccuracy === 'number'
          ? parsed.studentOverallAccuracy
          : defaults.studentOverallAccuracy,
      studentTotalAttempts:
        typeof parsed.studentTotalAttempts === 'number'
          ? parsed.studentTotalAttempts
          : defaults.studentTotalAttempts,
      studentLiveAnswers:
        parsed.studentLiveAnswers && typeof parsed.studentLiveAnswers === 'object'
          ? parsed.studentLiveAnswers
          : defaults.studentLiveAnswers,
      studentLiveMarked:
        parsed.studentLiveMarked && typeof parsed.studentLiveMarked === 'object'
          ? parsed.studentLiveMarked
          : defaults.studentLiveMarked,
    };
    return merged;
  } catch {
    return createInitialState();
  }
}

function saveState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

function nowTimeString(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

function appendAudit(
  state: PersistedState,
  params: {
    actor: string;
    actorRole: UserRole | 'System';
    school: string;
    action: AuditActionType;
    targetResource: string;
    httpStatus?: string;
    isError?: boolean;
  }
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `AUD-${state.nextAuditNumber}`,
    timestamp: nowTimeString(),
    date: 'Dec 17, 2026',
    actor: params.actor,
    actorRole: params.actorRole,
    school: params.school,
    action: params.action,
    targetResource: params.targetResource,
    ipAddress: '103.42.18.2',
    httpStatus: params.httpStatus ?? '200 OK',
    isError: params.isError ?? false,
  };
  state.nextAuditNumber += 1;
  state.auditLogs = [entry, ...state.auditLogs];
  return entry;
}

function appendActivity(state: PersistedState, description: string): void {
  state.activities = [
    {
      id: `act-${Date.now()}`,
      description,
      timeAgo: 'Just now',
    },
    ...state.activities.slice(0, 5),
  ];
}

export const mockApi = {
  async authenticate(
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; email: string; role?: UserRole; error?: string }> {
    const cleanId = identifier.trim().toLowerCase();
    if (!cleanId || password.trim().length < 6) {
      return {
        ok: false,
        email: identifier,
        error: 'Invalid credentials. Please check your email and password.',
      };
    }

    const isAdmin =
      cleanId === 'admin@dpa-cbse.edu.in' ||
      cleanId === 'arjun.kulkarni' ||
      cleanId === 'admin';
    const isHod =
      cleanId === 'm.nair@sxh.edu.in' ||
      cleanId === 'm.nair@dpa-cbse.edu.in' ||
      cleanId === 'hod@sxh.edu.in' ||
      cleanId === 'meera.nair' ||
      cleanId === 'hod';
    const isTeacher =
      cleanId === 'r.verma@sxh.edu.in' ||
      cleanId === 'teacher@sxh.edu.in' ||
      cleanId === 'rohan.verma' ||
      cleanId === 'teacher';
    const isStudent =
      cleanId === 'a.iyer@sxh.edu.in' ||
      cleanId === 'student@sxh.edu.in' ||
      cleanId === 'ananya.iyer' ||
      cleanId === 'student';

    if (!isAdmin && !isHod && !isTeacher && !isStudent) {
      return {
        ok: false,
        email: identifier,
        error: 'Invalid credentials. Please check your email and password.',
      };
    }

    const role: UserRole = isStudent
      ? 'Student'
      : isTeacher
        ? 'Teacher'
        : isHod
          ? 'HOD'
          : 'Admin';
    const state = loadState();
    appendAudit(state, {
      actor: isStudent
        ? 'Ananya Iyer (Student)'
        : isTeacher
          ? 'Rohan Verma (Teacher)'
          : isHod
            ? 'Dr. Meera Nair (HOD)'
            : 'Arjun Kulkarni (Admin)',
      actorRole: role,
      school:
        isHod || isTeacher || isStudent
          ? "St. Xavier's High School"
          : 'Delhi Public Academy',
      action: 'LOGIN',
      targetResource: isStudent
        ? 'student_portal_session'
        : isTeacher
          ? 'teacher_portal_session'
          : isHod
            ? 'hod_portal_session'
            : 'admin_console_session',
    });
    saveState(state);

    return { ok: true, email: identifier.trim(), role };
  },

  async getSnapshot(): Promise<{
    state: PersistedState;
    totalUsersCount: number;
    pendingTakedownsCount: number;
    pendingSubmissionsCount: number;
    pendingDuplicatesCount: number;
    uploadedPapersCount: number;
    rejectedPapersCount: number;
    publishedExamsCount: number;
    pendingScriptsCount: number;
    activeStudentExamsCount: number;
  }> {
    const state = loadState();
    const totalUsersCount = Math.min(
      MAX_USERS_CAP,
      BASELINE_ADDITIONAL_USERS + state.users.length
    );
    const pendingTakedownsCount = state.takedowns.filter(
      (t) => t.status === 'Pending'
    ).length;
    const pendingSubmissionsCount = state.hodSubmissions.filter(
      (s) => s.status === 'Submitted' || s.status === 'Resubmitted'
    ).length;
    const pendingDuplicatesCount = state.duplicatePairs.filter(
      (p) => p.status === 'Pending'
    ).length;

    const uploadedPapersCount =
      TEACHER_ADDITIONAL_PAPERS + state.teacherPapers.length;
    const rejectedPapersCount =
      TEACHER_ADDITIONAL_REJECTED +
      state.teacherPapers.filter((p) => p.status === 'Rejected').length;
    const publishedExamsCount =
      TEACHER_ADDITIONAL_EXAMS +
      state.teacherExams.filter(
        (e) => e.status === 'Published' || e.status === 'Results Published'
      ).length;
    const unevaluatedLocalScripts = state.subjectiveScripts.filter(
      (s) => !s.evaluated
    ).length;
    const pendingScriptsCount = Math.max(
      0,
      TEACHER_ADDITIONAL_SCRIPTS + unevaluatedLocalScripts
    );
    const activeStudentExamsCount = state.studentExams.filter(
      (e) => e.status === 'Live Now' || e.status === 'Upcoming'
    ).length;

    return {
      state,
      totalUsersCount,
      pendingTakedownsCount,
      pendingSubmissionsCount,
      pendingDuplicatesCount,
      uploadedPapersCount,
      rejectedPapersCount,
      publishedExamsCount,
      pendingScriptsCount,
      activeStudentExamsCount,
    };
  },

  async saveSchool(input: {
    id?: string;
    name: string;
    code: string;
    board: BoardType;
    classes: (10 | 12)[];
  }): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanName = input.name.trim();
    const cleanCode = input.code.trim().toUpperCase();

    if (!cleanName) {
      return { ok: false, error: 'School name is required.', state };
    }
    if (!cleanCode) {
      return { ok: false, error: 'School code is required.', state };
    }
    if (input.classes.length === 0) {
      return {
        ok: false,
        error: 'Select at least one enabled class cohort (Class 10 or Class 12).',
        state,
      };
    }

    const duplicateCode = state.schools.find(
      (s) => s.code.toUpperCase() === cleanCode && s.id !== input.id
    );
    if (duplicateCode) {
      return {
        ok: false,
        error: `School code ${cleanCode} is already registered to ${duplicateCode.name}.`,
        state,
      };
    }

    if (input.id) {
      state.schools = state.schools.map((s) =>
        s.id === input.id
          ? {
              ...s,
              name: cleanName,
              code: cleanCode,
              board: input.board,
              classes: input.classes,
            }
          : s
      );
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: cleanName,
        action: 'SCHOOL_UPDATE',
        targetResource: `school_${cleanCode.toLowerCase()}`,
      });
      appendActivity(state, `${cleanName} · Configuration updated (${cleanCode})`);
    } else {
      if (state.schools.length >= MAX_SCHOOLS_CAP) {
        return {
          ok: false,
          error: `Platform cap of ${MAX_SCHOOLS_CAP} schools reached.`,
          state,
        };
      }
      const newSchool: School = {
        id: `sch-${Date.now()}`,
        name: cleanName,
        code: cleanCode,
        board: input.board,
        classes: input.classes,
        students: 0,
        status: 'Active',
      };
      state.schools = [...state.schools, newSchool];
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: cleanName,
        action: 'SCHOOL_REGISTER',
        targetResource: `school_${cleanCode.toLowerCase()}`,
        httpStatus: '201 Created',
      });
      appendActivity(state, `${cleanName} · Registered on ${input.board} (${cleanCode})`);
    }

    saveState(state);
    return { ok: true, state };
  },

  async toggleSchoolStatus(schoolId: string): Promise<PersistedState> {
    const state = loadState();
    let updatedSchool: School | undefined;
    state.schools = state.schools.map((s) => {
      if (s.id !== schoolId) return s;
      updatedSchool = {
        ...s,
        status: s.status === 'Active' ? 'Inactive' : 'Active',
      };
      return updatedSchool;
    });
    if (updatedSchool) {
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: updatedSchool.name,
        action: 'SCHOOL_UPDATE',
        targetResource: `school_${updatedSchool.code.toLowerCase()}_${updatedSchool.status.toLowerCase()}`,
      });
      appendActivity(
        state,
        `${updatedSchool.name} · Marked ${updatedSchool.status}`
      );
    }
    saveState(state);
    return state;
  },

  async saveUser(input: {
    id?: string;
    name: string;
    email: string;
    schoolId: string;
    role: UserRole;
    tempPassword?: string;
  }): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanName = input.name.trim();
    const cleanEmail = input.email.trim().toLowerCase();

    if (!cleanName) {
      return { ok: false, error: 'Full name is required.', state };
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, error: 'Enter a valid institutional email address.', state };
    }
    const duplicateEmail = state.users.find(
      (u) => u.email.toLowerCase() === cleanEmail && u.id !== input.id
    );
    if (duplicateEmail) {
      return {
        ok: false,
        error: `An account with ${cleanEmail} already exists.`,
        state,
      };
    }

    const school =
      state.schools.find((s) => s.id === input.schoolId) ?? state.schools[0];

    if (input.id) {
      state.users = state.users.map((u) =>
        u.id === input.id
          ? {
              ...u,
              name: cleanName,
              email: cleanEmail,
              schoolId: school.id,
              schoolName: school.name,
              role: input.role,
            }
          : u
      );
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: school.name,
        action: 'USER_UPDATE',
        targetResource: `user_${cleanEmail}`,
      });
      appendActivity(state, `${school.name} · Updated ${cleanName} (${input.role})`);
    } else {
      if (!input.tempPassword || input.tempPassword.trim().length < 6) {
        return {
          ok: false,
          error: 'Temporary password must be at least 6 characters.',
          state,
        };
      }
      const newUser: User = {
        id: `usr-${Date.now()}`,
        name: cleanName,
        email: cleanEmail,
        schoolId: school.id,
        schoolName: school.name,
        role: input.role,
        status: 'Active',
        lastLogin: 'Never',
      };
      state.users = [newUser, ...state.users];
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: school.name,
        action: 'USER_CREATE',
        targetResource: `user_${cleanEmail}`,
        httpStatus: '201 Created',
      });
      appendActivity(state, `${school.name} · Provisioned ${cleanName} (${input.role})`);
    }

    saveState(state);
    return { ok: true, state };
  },

  async toggleUserStatus(userId: string): Promise<PersistedState> {
    const state = loadState();
    let updated: User | undefined;
    state.users = state.users.map((u) => {
      if (u.id !== userId) return u;
      const nextStatus: UserStatus = u.status === 'Active' ? 'Suspended' : 'Active';
      updated = { ...u, status: nextStatus };
      return updated;
    });
    if (updated) {
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: updated.schoolName,
        action: 'USER_UPDATE',
        targetResource: `user_${updated.email}_${updated.status.toLowerCase()}`,
      });
      appendActivity(
        state,
        `${updated.schoolName} · ${updated.name} ${updated.status.toLowerCase()}`
      );
    }
    saveState(state);
    return state;
  },

  async bulkImportUsers(csvText: string): Promise<{
    ok: boolean;
    importedCount: number;
    error?: string;
    state: PersistedState;
  }> {
    const state = loadState();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return { ok: false, importedCount: 0, error: 'CSV payload is empty.', state };
    }

    const startIdx = lines[0].toLowerCase().includes('email') ? 1 : 0;
    const rows = lines.slice(startIdx);
    if (rows.length === 0) {
      return {
        ok: false,
        importedCount: 0,
        error: 'No user rows found below header line.',
        state,
      };
    }

    const added: User[] = [];
    for (const row of rows) {
      const [nameRaw, emailRaw, schoolRaw, roleRaw] = row
        .split(',')
        .map((c) => c.trim());
      if (!nameRaw || !emailRaw || !emailRaw.includes('@')) continue;

      const exists =
        state.users.some((u) => u.email.toLowerCase() === emailRaw.toLowerCase()) ||
        added.some((u) => u.email.toLowerCase() === emailRaw.toLowerCase());
      if (exists) continue;

      const matchedSchool =
        state.schools.find(
          (s) =>
            s.name.toLowerCase() === (schoolRaw ?? '').toLowerCase() ||
            s.code.toLowerCase() === (schoolRaw ?? '').toLowerCase()
        ) ?? state.schools[0];

      const validRole: UserRole =
        roleRaw === 'Admin' ||
        roleRaw === 'HOD' ||
        roleRaw === 'Teacher' ||
        roleRaw === 'Student'
          ? roleRaw
          : 'Student';

      added.push({
        id: `usr-csv-${Date.now()}-${added.length}`,
        name: nameRaw,
        email: emailRaw.toLowerCase(),
        schoolId: matchedSchool.id,
        schoolName: matchedSchool.name,
        role: validRole,
        status: 'Active',
        lastLogin: 'Never',
      });
    }

    if (added.length === 0) {
      return {
        ok: false,
        importedCount: 0,
        error: 'No valid new user rows could be parsed. Expected: Name,Email,School,Role',
        state,
      };
    }

    state.users = [...added, ...state.users];
    appendAudit(state, {
      actor: 'Arjun Kulkarni (Admin)',
      actorRole: 'Admin',
      school: added[0].schoolName,
      action: 'USER_CREATE',
      targetResource: `bulk_csv_import_${added.length}_users`,
      httpStatus: '201 Created',
    });
    appendActivity(
      state,
      `${added[0].schoolName} · ${added.length} accounts imported via CSV`
    );

    saveState(state);
    return { ok: true, importedCount: added.length, state };
  },

  async resolveTakedown(
    takedownId: string,
    decision: 'Approved' | 'Dismissed'
  ): Promise<PersistedState> {
    const state = loadState();
    let target: TakedownRequest | undefined;

    state.takedowns = state.takedowns.map((t) => {
      if (t.id !== takedownId) return t;
      target = { ...t, status: decision };
      return target;
    });

    if (target) {
      state.contentItems = state.contentItems.map((item) => {
        if (!item.title.includes(target!.shortTitle)) return item;
        const nextStatus: WorkflowStatus =
          decision === 'Approved' ? 'Rejected' : 'Approved';
        return {
          ...item,
          status: nextStatus,
          flagState: decision === 'Approved' ? 'Taken Down' : 'None',
          updatedAt: 'Just now',
        };
      });

      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: target.sourceSchool,
        action: decision === 'Approved' ? 'TAKEDOWN_APPROVE' : 'TAKEDOWN_DISMISS',
        targetResource: target.id,
      });
      appendActivity(
        state,
        `${target.sourceSchool} · Takedown ${decision.toLowerCase()} for ${target.shortTitle}`
      );
    }

    saveState(state);
    return state;
  },

  async createGrant(input: {
    sourceSchool: string;
    targetSchool: string;
    resourceTitle: string;
    expiresAt: string;
  }): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    if (!input.resourceTitle.trim()) {
      return { ok: false, error: 'Resource title is required.', state };
    }
    if (input.sourceSchool === input.targetSchool) {
      return {
        ok: false,
        error: 'Source and target schools must be different.',
        state,
      };
    }

    const newGrant: ContentGrant = {
      id: `gr-${Date.now()}`,
      sourceSchool: input.sourceSchool,
      targetSchool: input.targetSchool,
      resourceTitle: input.resourceTitle.trim(),
      grantedBy: 'Arjun Kulkarni',
      expiresAt: input.expiresAt.trim() || 'Dec 2027',
      active: true,
    };

    state.grants = [newGrant, ...state.grants];
    appendAudit(state, {
      actor: 'Arjun Kulkarni (Admin)',
      actorRole: 'Admin',
      school: input.targetSchool,
      action: 'GRANT_CREATE',
      targetResource: `grant_${input.sourceSchool.slice(0, 3).toLowerCase()}_to_${input.targetSchool.slice(0, 3).toLowerCase()}`,
      httpStatus: '201 Created',
    });
    appendActivity(
      state,
      `Cross-school grant created: ${input.sourceSchool} → ${input.targetSchool}`
    );

    saveState(state);
    return { ok: true, state };
  },

  async revokeGrant(grantId: string): Promise<PersistedState> {
    const state = loadState();
    const target = state.grants.find((g) => g.id === grantId);
    state.grants = state.grants.filter((g) => g.id !== grantId);

    if (target) {
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: target.targetSchool,
        action: 'GRANT_REVOKE',
        targetResource: target.id,
      });
      appendActivity(
        state,
        `Grant revoked: ${target.sourceSchool} → ${target.targetSchool}`
      );
    }

    saveState(state);
    return state;
  },

  async updateContentStatus(
    contentId: string,
    nextStatus: WorkflowStatus
  ): Promise<PersistedState> {
    const state = loadState();
    let target: SchoolContentItem | undefined;
    state.contentItems = state.contentItems.map((item) => {
      if (item.id !== contentId) return item;
      target = {
        ...item,
        status: nextStatus,
        flagState: nextStatus === 'Rejected' ? 'Taken Down' : 'None',
        updatedAt: 'Just now',
      };
      return target;
    });
    if (target) {
      appendAudit(state, {
        actor: 'Arjun Kulkarni (Admin)',
        actorRole: 'Admin',
        school: target.school,
        action: 'PAPER_APPROVE',
        targetResource: `${target.id}_${nextStatus.toLowerCase()}`,
      });
    }
    saveState(state);
    return state;
  },

  async markAllNotificationsRead(): Promise<PersistedState> {
    const state = loadState();
    state.notifications = state.notifications.map((n) => ({
      ...n,
      unread: false,
    }));
    saveState(state);
    return state;
  },

  exportAuditLogsCsv(logs: AuditLogEntry[]): void {
    const headers = [
      'Log ID',
      'Date',
      'Timestamp',
      'Actor',
      'Role',
      'School',
      'Action',
      'Target Resource',
      'IP Address',
      'Status',
    ];
    const rows = logs.map((l) => [
      l.id,
      l.date,
      l.timestamp,
      l.actor,
      l.actorRole,
      l.school,
      l.action,
      l.targetResource,
      l.ipAddress,
      l.httpStatus,
    ]);
    const csvContent = [headers, ...rows]
      .map((r) =>
        r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'academia_rls_audit_logs.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  async approveHodSubmission(submissionId: string): Promise<PersistedState> {
    const state = loadState();
    let target: HodSubmission | undefined;
    state.hodSubmissions = state.hodSubmissions.map((sub) => {
      if (sub.id !== submissionId) return sub;
      target = { ...sub, status: 'Approved' };
      return target;
    });
    if (target) {
      state.syllabusReadinessPercent = Math.min(
        100,
        state.syllabusReadinessPercent + 2
      );
      appendAudit(state, {
        actor: 'Dr. Meera Nair (HOD)',
        actorRole: 'HOD',
        school: target.schoolName,
        action: 'PAPER_APPROVE',
        targetResource: target.id,
      });
      appendActivity(
        state,
        `${target.schoolName} · Approved ${target.title} (${target.questionCount} Qs)`
      );
    }
    saveState(state);
    return state;
  },

  async rejectHodSubmission(
    submissionId: string,
    feedback: string
  ): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanFeedback = feedback.trim();
    if (!cleanFeedback) {
      return {
        ok: false,
        error: 'Provide actionable correction feedback before rejecting the paper.',
        state,
      };
    }

    let target: HodSubmission | undefined;
    state.hodSubmissions = state.hodSubmissions.map((sub) => {
      if (sub.id !== submissionId) return sub;
      target = {
        ...sub,
        status: 'Rejected',
        rejectionFeedback: cleanFeedback,
      };
      return target;
    });

    if (target) {
      appendAudit(state, {
        actor: 'Dr. Meera Nair (HOD)',
        actorRole: 'HOD',
        school: target.schoolName,
        action: 'TAKEDOWN_FLAG',
        targetResource: `${target.id}_rejected`,
      });
      appendActivity(
        state,
        `${target.schoolName} · Returned ${target.title} to ${target.uploadedBy}`
      );
    }

    saveState(state);
    return { ok: true, state };
  },

  async flagHodQuestion(
    submissionId: string,
    questionId: string,
    reason: string
  ): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanReason = reason.trim();
    if (!cleanReason) {
      return { ok: false, error: 'Enter a flag note for the question.', state };
    }

    state.hodSubmissions = state.hodSubmissions.map((sub) => {
      if (sub.id !== submissionId) return sub;
      return {
        ...sub,
        questions: sub.questions.map((q) =>
          q.id === questionId ? { ...q, flagged: true, flagReason: cleanReason } : q
        ),
      };
    });

    appendAudit(state, {
      actor: 'Dr. Meera Nair (HOD)',
      actorRole: 'HOD',
      school: "St. Xavier's High School",
      action: 'TAKEDOWN_FLAG',
      targetResource: `${submissionId}_${questionId}`,
    });

    saveState(state);
    return { ok: true, state };
  },

  async resolveDuplicatePair(
    pairId: string,
    decision: 'Retained' | 'Flagged'
  ): Promise<PersistedState> {
    const state = loadState();
    let target: DuplicatePair | undefined;
    state.duplicatePairs = state.duplicatePairs.map((pair) => {
      if (pair.id !== pairId) return pair;
      target = { ...pair, status: decision };
      return target;
    });

    if (target) {
      appendAudit(state, {
        actor: 'Dr. Meera Nair (HOD)',
        actorRole: 'HOD',
        school: "St. Xavier's High School",
        action: decision === 'Flagged' ? 'TAKEDOWN_FLAG' : 'PAPER_APPROVE',
        targetResource: `dup_${target.existingId}_${target.submittedId}`,
      });
      appendActivity(
        state,
        `St. Xavier's High School · ${
          decision === 'Retained' ? 'Retained both' : 'Flagged'
        } (${target.existingId} / ${target.submittedId})`
      );
    }

    saveState(state);
    return state;
  },

  exportAcademicReportCsv(
    classFilter: string,
    subjectFilter: string,
    rows: TopicGapRecord[]
  ): void {
    const headers = [
      'Class',
      'Subject',
      'Chapter',
      'Topic',
      'Attempts',
      'Avg Accuracy (%)',
      'Weak Students',
      'Trend',
      'Severity',
    ];
    const dataRows = rows.map((r) => [
      `Class ${r.classLevel}`,
      r.subject,
      r.chapter,
      r.topic,
      r.attempts,
      `${r.avgAccuracy}%`,
      r.weakStudents,
      r.trend,
      r.severity,
    ]);
    const csvContent = [headers, ...dataRows]
      .map((r) =>
        r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = `${classFilter}_${subjectFilter}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    link.setAttribute('download', `academia_academic_report_${slug}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  async createTeacherPaperUpload(input: {
    board: BoardType;
    classLevel: 10 | 12;
    subject: string;
    chapter: string;
    topic?: string;
    resourceType:
      | 'Previous Year Paper'
      | 'Sample Paper'
      | 'Important Questions'
      | 'Study Resource';
    year: string;
    filename: string;
    fileSizeLabel: string;
  }): Promise<{ ok: boolean; paperId: string; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanSubject = input.subject.trim();
    const cleanChapter = input.chapter.trim();
    if (!cleanSubject || !cleanChapter) {
      return {
        ok: false,
        paperId: '',
        error: 'Subject and Chapter are required before processing.',
        state,
      };
    }

    const paperId = `tp-${Date.now()}`;
    const title = `Class ${input.classLevel} ${cleanSubject} · ${cleanChapter} (${input.year || '2026'})`;
    const newPaper: TeacherPaperRecord = {
      id: paperId,
      title,
      board: input.board,
      classLevel: input.classLevel,
      subject: cleanSubject,
      chapter: cleanChapter,
      topic: input.topic?.trim() || undefined,
      resourceType: input.resourceType,
      year: input.year.trim() || '2026',
      filename: input.filename,
      fileSizeLabel: input.fileSizeLabel,
      questionCount: 3,
      status: 'Draft',
      updatedAt: 'Just now',
      totalPages: 2,
      pages: [
        {
          pageNumber: 1,
          sectionTitle: `Section A — ${cleanSubject} Core Questions`,
          snippets: [
            {
              questionLabel: 'Q1',
              text: `Explain the fundamental principles of ${cleanChapter} with a balanced or labelled illustration. [3 Marks]`,
            },
            {
              questionLabel: 'Q2',
              text: `Solve a standard board-pattern numerical or application problem from ${cleanChapter}. [5 Marks]`,
            },
          ],
        },
        {
          pageNumber: 2,
          sectionTitle: `Section B — ${cleanSubject} Case Study`,
          snippets: [
            {
              questionLabel: 'Q3',
              text: `Analyze the experimental observations related to ${input.topic?.trim() || cleanChapter} and justify your conclusion. [4 Marks]`,
            },
          ],
        },
      ],
      extractedItems: [
        {
          id: `teq-${Date.now()}-1`,
          label: 'Q1',
          pageNumber: 1,
          sectionLabel: 'Page 1, Sec A',
          marks: 3,
          confidence: 95,
          stem: `Explain the fundamental principles of ${cleanChapter} with a balanced or labelled illustration.`,
          subject: cleanSubject,
          subjectConfidence: 97,
          chapter: cleanChapter,
          chapterConfidence: 91,
          topic: input.topic?.trim() || cleanChapter,
          topicConfidence: 84,
          difficulty: 'Medium',
        },
        {
          id: `teq-${Date.now()}-2`,
          label: 'Q2',
          pageNumber: 1,
          sectionLabel: 'Page 1, Sec A',
          marks: 5,
          confidence: 92,
          stem: `Solve a standard board-pattern numerical or application problem from ${cleanChapter}.`,
          subject: cleanSubject,
          subjectConfidence: 96,
          chapter: cleanChapter,
          chapterConfidence: 89,
          topic: input.topic?.trim() || cleanChapter,
          topicConfidence: 82,
          difficulty: 'Hard',
        },
        {
          id: `teq-${Date.now()}-3`,
          label: 'Q3',
          pageNumber: 2,
          sectionLabel: 'Page 2, Sec B',
          marks: 4,
          confidence: 90,
          stem: `Analyze the experimental observations related to ${input.topic?.trim() || cleanChapter} and justify your conclusion.`,
          subject: cleanSubject,
          subjectConfidence: 95,
          chapter: cleanChapter,
          chapterConfidence: 88,
          topic: input.topic?.trim() || cleanChapter,
          topicConfidence: 80,
          difficulty: 'Medium',
        },
      ],
    };

    state.teacherPapers = [newPaper, ...state.teacherPapers];
    appendAudit(state, {
      actor: 'Rohan Verma (Teacher)',
      actorRole: 'Teacher',
      school: "St. Xavier's High School",
      action: 'PAPER_APPROVE',
      targetResource: `${paperId}_ocr_extracted`,
      httpStatus: '201 Created',
    });
    appendActivity(
      state,
      `St. Xavier's High School · Uploaded ${input.filename} for OCR extraction`
    );

    saveState(state);
    return { ok: true, paperId, state };
  },

  async saveExtractedQuestion(
    paperId: string,
    updated: TeacherExtractedItem
  ): Promise<PersistedState> {
    const state = loadState();
    state.teacherPapers = state.teacherPapers.map((p) => {
      if (p.id !== paperId) return p;
      return {
        ...p,
        updatedAt: 'Just now',
        extractedItems: p.extractedItems.map((item) =>
          item.id === updated.id ? { ...updated } : item
        ),
      };
    });
    saveState(state);
    return state;
  },

  async addMissingExtractedQuestion(
    paperId: string,
    input: {
      label: string;
      marks: number;
      pageNumber: number;
      stem: string;
      subject: string;
      chapter: string;
      topic: string;
      difficulty: 'Easy' | 'Medium' | 'Hard';
    }
  ): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    if (!input.stem.trim()) {
      return { ok: false, error: 'Question stem cannot be empty.', state };
    }
    const newItem: TeacherExtractedItem = {
      id: `teq-${Date.now()}`,
      label: input.label.trim() || 'Q9',
      pageNumber: input.pageNumber,
      sectionLabel: `Page ${input.pageNumber}, Manual`,
      marks: input.marks,
      confidence: 100,
      stem: input.stem.trim(),
      subject: input.subject.trim() || 'Physics',
      subjectConfidence: 100,
      chapter: input.chapter.trim() || 'General',
      chapterConfidence: 100,
      topic: input.topic.trim() || 'Manual Entry',
      topicConfidence: 100,
      difficulty: input.difficulty,
    };
    state.teacherPapers = state.teacherPapers.map((p) => {
      if (p.id !== paperId) return p;
      return {
        ...p,
        questionCount: p.questionCount + 1,
        updatedAt: 'Just now',
        extractedItems: [...p.extractedItems, newItem],
      };
    });
    saveState(state);
    return { ok: true, state };
  },

  async submitTeacherPaperToHod(paperId: string): Promise<PersistedState> {
    const state = loadState();
    let submittedPaper: TeacherPaperRecord | undefined;
    state.teacherPapers = state.teacherPapers.map((p) => {
      if (p.id !== paperId) return p;
      submittedPaper = {
        ...p,
        status: 'Submitted',
        hodFeedback: undefined,
        updatedAt: 'Just now',
      };
      return submittedPaper;
    });

    if (submittedPaper) {
      const existingSub = state.hodSubmissions.find(
        (s) => s.title === submittedPaper!.title
      );
      if (existingSub) {
        state.hodSubmissions = state.hodSubmissions.map((s) =>
          s.id === existingSub.id ? { ...s, status: 'Resubmitted' } : s
        );
      } else {
        state.hodSubmissions = [
          {
            id: `sub-${Date.now()}`,
            title: submittedPaper.title,
            reviewTitle: submittedPaper.title,
            uploadedBy: 'Rohan Verma',
            schoolName: "St. Xavier's High School",
            board: submittedPaper.board,
            classLevel: submittedPaper.classLevel,
            subject: submittedPaper.subject,
            submittedDate: 'Dec 17, 2026',
            questionCount: submittedPaper.questionCount,
            aiConfidence: 93,
            duplicateCount: 0,
            status: 'Submitted',
            pdfFilename: submittedPaper.filename,
            totalPages: submittedPaper.totalPages,
            pages: submittedPaper.pages,
            questions: submittedPaper.extractedItems.map((eq) => ({
              id: eq.id,
              label: eq.label,
              pageNumber: eq.pageNumber,
              marks: eq.marks,
              confidence: eq.confidence,
              stem: eq.stem,
              subject: eq.subject,
              chapter: eq.chapter,
              topic: eq.topic,
              difficulty: eq.difficulty,
            })),
          },
          ...state.hodSubmissions,
        ];
      }

      appendAudit(state, {
        actor: 'Rohan Verma (Teacher)',
        actorRole: 'Teacher',
        school: "St. Xavier's High School",
        action: 'PAPER_APPROVE',
        targetResource: `${submittedPaper.id}_submitted_to_hod`,
      });
      appendActivity(
        state,
        `St. Xavier's High School · Rohan Verma submitted ${submittedPaper.title} to HOD`
      );
    }

    saveState(state);
    return state;
  },

  async requestBankQuestionTakedown(
    questionId: string,
    reason: string
  ): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanReason = reason.trim();
    if (!cleanReason) {
      return {
        ok: false,
        error: 'Provide a reason for the takedown request.',
        state,
      };
    }

    let target: BankQuestionItem | undefined;
    state.bankQuestions = state.bankQuestions.map((bq) => {
      if (bq.id !== questionId) return bq;
      target = { ...bq, takedownRequested: true };
      return target;
    });

    if (target) {
      const td: TakedownRequest = {
        id: `td-${Date.now()}`,
        title: `Class ${target.classLevel} ${target.subject} · ${target.chapter}`,
        shortTitle: `Class ${target.classLevel} ${target.subject}`,
        sourceSchool: "St. Xavier's High School",
        uploader: 'Rohan Verma',
        reason: cleanReason,
        status: 'Pending',
        reportedAt: nowTimeString(),
      };
      state.takedowns = [td, ...state.takedowns];
      appendAudit(state, {
        actor: 'Rohan Verma (Teacher)',
        actorRole: 'Teacher',
        school: "St. Xavier's High School",
        action: 'TAKEDOWN_FLAG',
        targetResource: target.id,
        httpStatus: '201 Created',
      });
    }

    saveState(state);
    return { ok: true, state };
  },

  async saveOrPublishTeacherExam(input: {
    title: string;
    classLevel: 10 | 12;
    subject: string;
    totalMarks: number;
    durationMinutes: number;
    sections: TeacherExamRecord['sections'];
    publish: boolean;
  }): Promise<{ ok: boolean; examId: string; error?: string; state: PersistedState }> {
    const state = loadState();
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      return {
        ok: false,
        examId: '',
        error: 'Examination title is required.',
        state,
      };
    }
    const examId = `exam-${Date.now()}`;
    const newExam: TeacherExamRecord = {
      id: examId,
      title: cleanTitle,
      classLevel: input.classLevel,
      subject: input.subject,
      totalMarks: input.totalMarks,
      durationMinutes: input.durationMinutes,
      status: input.publish ? 'Published' : 'Draft',
      evaluatedCount: 0,
      totalScripts: 24,
      sections: input.sections,
    };
    state.teacherExams = [newExam, ...state.teacherExams];
    appendAudit(state, {
      actor: 'Rohan Verma (Teacher)',
      actorRole: 'Teacher',
      school: "St. Xavier's High School",
      action: 'PAPER_APPROVE',
      targetResource: `${examId}_${input.publish ? 'published' : 'draft'}`,
      httpStatus: '201 Created',
    });
    if (input.publish) {
      appendActivity(
        state,
        `St. Xavier's High School · Published ${cleanTitle}`
      );
    }
    saveState(state);
    return { ok: true, examId, state };
  },

  async saveSubjectiveGrade(input: {
    scriptId: string;
    marksAwarded: number;
    teacherRemarks: string;
  }): Promise<{ ok: boolean; error?: string; state: PersistedState }> {
    const state = loadState();
    const target = state.subjectiveScripts.find((s) => s.id === input.scriptId);
    if (!target) {
      return { ok: false, error: 'Student script not found.', state };
    }
    if (
      Number.isNaN(input.marksAwarded) ||
      input.marksAwarded < 0 ||
      input.marksAwarded > target.maxMarks
    ) {
      return {
        ok: false,
        error: `Marks must be between 0 and ${target.maxMarks}.`,
        state,
      };
    }

    const wasEvaluated = target.evaluated;
    state.subjectiveScripts = state.subjectiveScripts.map((s) =>
      s.id === input.scriptId
        ? {
            ...s,
            marksAwarded: input.marksAwarded,
            teacherRemarks: input.teacherRemarks.trim(),
            evaluated: true,
          }
        : s
    );

    if (!wasEvaluated) {
      state.teacherExams = state.teacherExams.map((ex) =>
        ex.id === target.examId
          ? {
              ...ex,
              evaluatedCount: Math.min(ex.totalScripts, ex.evaluatedCount + 1),
            }
          : ex
      );
    }

    appendAudit(state, {
      actor: 'Rohan Verma (Teacher)',
      actorRole: 'Teacher',
      school: "St. Xavier's High School",
      action: 'EXAM_SUBMIT',
      targetResource: `${target.examId}_${target.id}`,
    });

    saveState(state);
    return { ok: true, state };
  },

  async finalizeExamResults(examId: string): Promise<PersistedState> {
    const state = loadState();
    let examTitle = 'Examination';
    state.teacherExams = state.teacherExams.map((ex) => {
      if (ex.id !== examId) return ex;
      examTitle = ex.title;
      return {
        ...ex,
        status: 'Results Published',
        evaluatedCount: ex.totalScripts,
      };
    });
    state.subjectiveScripts = state.subjectiveScripts.map((s) =>
      s.examId === examId ? { ...s, evaluated: true } : s
    );
    appendAudit(state, {
      actor: 'Rohan Verma (Teacher)',
      actorRole: 'Teacher',
      school: "St. Xavier's High School",
      action: 'EXAM_SUBMIT',
      targetResource: `${examId}_results_published`,
    });
    appendActivity(
      state,
      `St. Xavier's High School · Published results for ${examTitle}`
    );
    saveState(state);
    return state;
  },

  async saveLiveExamProgress(input: {
    examId: string;
    answers: Record<string, string>;
    markedIds: string[];
  }): Promise<PersistedState> {
    const state = loadState();
    state.studentLiveAnswers = {
      ...state.studentLiveAnswers,
      [input.examId]: { ...input.answers },
    };
    state.studentLiveMarked = {
      ...state.studentLiveMarked,
      [input.examId]: [...input.markedIds],
    };
    saveState(state);
    return state;
  },

  async submitStudentExamAttempt(input: {
    examId: string;
    answers: Record<string, string>;
    elapsedMinutes: number;
  }): Promise<{ ok: boolean; attemptId: string; state: PersistedState }> {
    const state = loadState();
    const exam = state.studentExams.find((e) => e.id === input.examId);
    if (!exam) {
      return { ok: false, attemptId: '', state };
    }

    let objectiveScore = 0;
    let objectiveMax = 0;
    let subjectiveScore = 0;
    let subjectiveMax = 0;
    const chapterTotals: Record<string, { earned: number; max: number }> = {};

    const reviews = exam.questions.map((q) => {
      const resp = (input.answers[q.id] ?? '').trim();
      let awarded = 0;
      if (q.type === 'MCQ') {
        objectiveMax += q.marks;
        if (resp && resp === q.correctOption) {
          awarded = q.marks;
          objectiveScore += q.marks;
        }
      } else {
        subjectiveMax += q.marks;
        if (resp.length >= 25) {
          awarded = q.marks;
        } else if (resp.length > 0) {
          awarded = Math.max(1, Math.floor(q.marks / 2));
        }
        subjectiveScore += awarded;
      }

      if (!chapterTotals[q.chapter]) {
        chapterTotals[q.chapter] = { earned: 0, max: 0 };
      }
      chapterTotals[q.chapter].earned += awarded;
      chapterTotals[q.chapter].max += q.marks;

      const status: 'Correct' | 'Partial' | 'Incorrect' =
        awarded === q.marks ? 'Correct' : awarded > 0 ? 'Partial' : 'Incorrect';

      return {
        id: `rev-${q.id}`,
        label: `Q${String(q.number).padStart(2, '0')}`,
        topic: `${q.chapter} · ${q.topic}`,
        marksAwarded: awarded,
        maxMarks: q.marks,
        status,
        solution: q.solution,
      };
    });

    const totalScore = objectiveScore + subjectiveScore;
    const maxScore = Math.max(1, objectiveMax + subjectiveMax);
    const pct = Math.round((totalScore / maxScore) * 100);
    const attemptId = `att-${Date.now()}`;

    const chapterBreakdown = Object.entries(chapterTotals)
      .slice(0, 4)
      .map(([chapter, val]) => {
        const chPct = val.max > 0 ? Math.round((val.earned / val.max) * 100) : 0;
        return {
          chapter,
          percent: chPct,
          isWeak: chPct < 60,
        };
      });

    const newAttempt: StudentAttemptRecord = {
      id: attemptId,
      examId: exam.id,
      title: `${exam.title} — Attempt #1`,
      shortTitle: exam.title,
      subject: exam.subject,
      submittedAt: '17 Dec 2026, ' + nowTimeString().slice(0, 5) + ' IST',
      timeTakenMinutes: Math.max(1, input.elapsedMinutes),
      totalScore,
      maxScore,
      objectiveScore,
      objectiveMax,
      subjectiveScore,
      subjectiveMax,
      chapterBreakdown,
      questionReviews: reviews.slice(0, 8),
    };

    state.studentAttempts = [newAttempt, ...state.studentAttempts];
    state.studentExams = state.studentExams.map((ex) =>
      ex.id === exam.id
        ? {
            ...ex,
            status: 'Submitted',
            dueLabel: 'Submitted Today',
            attemptId,
            scoreSummary: `${totalScore} / ${maxScore} (${pct}%)`,
            timeTakenMinutes: Math.max(1, input.elapsedMinutes),
          }
        : ex
    );

    const prevTotal = state.studentTotalAttempts;
    state.studentOverallAccuracy = Math.round(
      (state.studentOverallAccuracy * prevTotal + pct) / (prevTotal + 1)
    );
    state.studentTotalAttempts = prevTotal + 1;

    appendAudit(state, {
      actor: 'Ananya Iyer (Student)',
      actorRole: 'Student',
      school: "St. Xavier's High School",
      action: 'EXAM_SUBMIT',
      targetResource: `${exam.id}_${attemptId}`,
      httpStatus: '201 Created',
    });
    appendActivity(
      state,
      `St. Xavier's High School · Ananya Iyer submitted ${exam.title} (${pct}%)`
    );

    saveState(state);
    return { ok: true, attemptId, state };
  },

  async recordStudentPracticeCheck(input: {
    subject: string;
    isCorrect: boolean;
  }): Promise<PersistedState> {
    const state = loadState();
    state.studentMastery = state.studentMastery.map((m) => {
      if (!m.subject.toLowerCase().startsWith(input.subject.toLowerCase())) {
        return m;
      }
      const delta = input.isCorrect ? 1 : 0;
      const nextPct = Math.min(100, m.percent + delta);
      return {
        ...m,
        percent: nextPct,
        tone: nextPct >= 80 ? 'success' : 'accent',
      };
    });
    saveState(state);
    return state;
  },
};

