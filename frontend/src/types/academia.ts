export type UserRole = 'Admin' | 'HOD' | 'Teacher' | 'Student';

export type BoardType = 'CBSE' | 'ICSE';

export type SchoolStatus = 'Active' | 'Inactive';

export type UserStatus = 'Active' | 'Suspended';

export type WorkflowStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected';

export interface School {
  id: string;
  name: string;
  code: string;
  board: BoardType;
  classes: (10 | 12)[];
  students: number;
  status: SchoolStatus;
}

export interface User {
  id: string;
  name: string;
  email: string;
  schoolId: string;
  schoolName: string;
  role: UserRole;
  classLevel?: number | null;
  section?: string | null;
  subject?: string | null;
  status: UserStatus;
  lastLogin: string;
}

export interface Paper {
  id: string;
  title: string;
  schoolId: string;
  schoolName: string;
  board: BoardType;
  classLevel: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  questionCount: number;
  status: WorkflowStatus;
  uploadedBy: string;
  updatedAt: string;
}

export interface Question {
  id: string;
  paperId: string;
  stem: string;
  board: BoardType;
  classLevel: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  marks: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  confidence: number;
  status: WorkflowStatus;
  options?: string[];
  aiExplanation?: string;
}

export interface Exam {
  id: string;
  title: string;
  schoolId: string;
  classLevel: 10 | 12;
  subject: string;
  durationMinutes: number;
  totalMarks: number;
  activeTakers: number;
  status: 'Scheduled' | 'Live' | 'Completed';
}

export interface Attempt {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  startedAt: string;
  submittedAt?: string;
  score?: number;
  maxScore: number;
  status: 'In Progress' | 'Submitted' | 'Evaluated';
}

export interface Recommendation {
  id: string;
  studentId: string;
  subject: string;
  chapter: string;
  topic: string;
  masteryPercent: number;
  priority: 'High' | 'Medium' | 'Low';
  actionNote: string;
}

export type TakedownStatus = 'Pending' | 'Approved' | 'Dismissed';

export interface TakedownRequest {
  id: string;
  title: string;
  shortTitle: string;
  sourceSchool: string;
  uploader: string;
  reason: string;
  status: TakedownStatus;
  reportedAt: string;
}

export interface ContentGrant {
  id: string;
  sourceSchool: string;
  targetSchool: string;
  resourceTitle: string;
  grantedBy: string;
  expiresAt: string;
  active: boolean;
}

export interface SchoolContentItem {
  id: string;
  title: string;
  school: string;
  board: BoardType;
  classLevel: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  questionCount: number;
  status: WorkflowStatus;
  flagState: 'None' | 'Flagged' | 'Taken Down';
  updatedAt: string;
}

export type AuditActionType =
  | 'PAPER_APPROVE'
  | 'GRANT_CREATE'
  | 'GRANT_REVOKE'
  | 'CROSS_TENANT_READ'
  | 'EXAM_SUBMIT'
  | 'TAKEDOWN_FLAG'
  | 'TAKEDOWN_APPROVE'
  | 'TAKEDOWN_DISMISS'
  | 'LOGIN'
  | 'SCHOOL_REGISTER'
  | 'SCHOOL_UPDATE'
  | 'USER_CREATE'
  | 'USER_UPDATE';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  date: string;
  actor: string;
  actorRole: UserRole | 'System';
  school: string;
  action: AuditActionType;
  targetResource: string;
  ipAddress: string;
  httpStatus: string;
  isError?: boolean;
}

export interface ActivityEvent {
  id: string;
  description: string;
  timeAgo: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timeAgo: string;
  path: string;
  unread: boolean;
}

export interface SystemHealthMetrics {
  apiLatencyMs: number;
  apiAvgResponseMs: number;
  celeryWorkersOnline: number;
  celeryWorkersTotal: number;
  celeryQueueJobs: number;
  dbConnectionsActive: number;
  dbConnectionsPool: number;
  errorRatePercent: number;
  postgresRlsStatus: 'Active' | 'Degraded';
  activeConcurrentExams: number;
  activeExamTakers: number;
  concurrentTakersCap: number;
}

export interface AdminTelemetryResponse {
  db_healthy: boolean;
  redis_healthy: boolean;
  api_latency_ms: number;
  api_avg_response_ms: number;
  postgres_rls_status: string;
  error_rate_percent: number;
  counts: {
    schools: number;
    users: number;
    papers: number;
    questions: number;
    attempts: number;
    active_concurrent_exams: number;
    active_exam_takers: number;
    concurrent_takers_cap: number;
  };
  recent_activities: Array<{
    id: string;
    description: string;
    time_ago: string;
    timestamp: string;
    source: string;
  }>;
}

export type HodSubmissionStatus =
  | 'Submitted'
  | 'Resubmitted'
  | 'Approved'
  | 'Rejected';

export interface HodPdfPageSnippet {
  questionLabel: string;
  text: string;
}

export interface HodPdfPage {
  pageNumber: number;
  sectionTitle: string;
  snippets: HodPdfPageSnippet[];
}

export interface HodExtractedQuestion {
  id: string;
  label: string;
  pageNumber: number;
  marks: number;
  confidence: number;
  stem: string;
  subject: string;
  chapter: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  potentialDuplicate?: boolean;
  flagged?: boolean;
  flagReason?: string;
}

export interface HodSubmission {
  id: string;
  title: string;
  reviewTitle: string;
  uploadedBy: string;
  schoolName: string;
  board: BoardType;
  classLevel: 10 | 12;
  subject: string;
  submittedDate: string;
  questionCount: number;
  aiConfidence: number;
  duplicateCount: number;
  status: HodSubmissionStatus;
  pdfFilename: string;
  totalPages: number;
  rejectionFeedback?: string;
  pages: HodPdfPage[];
  questions: HodExtractedQuestion[];
}

export interface SimilarQuestionRef {
  id: string;
  source: string;
  stem: string;
  similarity: number;
}

export interface DuplicatePair {
  id: string;
  similarityPercent: number;
  matchLabel: string;
  classSubjectLabel: string;
  existingId: string;
  existingMarks: number;
  existingStem: string;
  existingSource: string;
  submittedId: string;
  submittedMarks: number;
  submittedStem: string;
  submittedUploader: string;
  submittedConfidence: number;
  relatedQuestions: SimilarQuestionRef[];
  status: 'Pending' | 'Retained' | 'Flagged' | 'TeacherReview' | 'TeacherKept' | 'Removed' | 'Variant';
  hodNote?: string;
  teacherNote?: string;
}

export interface SubjectPerformanceMetric {
  classLevel: 10 | 12;
  subject: string;
  averagePercent: number;
}

export interface TopicGapRecord {
  id: string;
  classLevel: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  heatmapLabel: string;
  attempts: number;
  avgAccuracy: number;
  weakStudents: number;
  trend: string;
  severity: 'Critical Gap' | 'Moderate Gap' | 'On Track';
}

export interface TeacherExtractedItem {
  id: string;
  label: string;
  pageNumber: number;
  sectionLabel: string;
  marks: number;
  confidence: number;
  stem: string;
  subject: string;
  subjectConfidence: number;
  chapter: string;
  chapterConfidence: number;
  topic: string;
  topicConfidence: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
}

export interface TeacherPaperRecord {
  id: string;
  title: string;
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
  questionCount: number;
  status: WorkflowStatus;
  hodFeedback?: string;
  updatedAt: string;
  totalPages: number;
  pages: HodPdfPage[];
  extractedItems: TeacherExtractedItem[];
}

export interface BankQuestionItem {
  id: string;
  stem: string;
  board: BoardType;
  classLevel: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  marks: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  isPyq: boolean;
  isImportant: boolean;
  importance?: 'High' | 'Medium' | 'Low' | null;
  paperYear?: string | number | null;
  pyqLabel?: string;
  sourcePaper: string;
  approvedAt: string;
  aiConfidence: number;
  takedownRequested?: boolean;
}

export interface ExamSectionItem {
  id: string;
  sectionCode: 'A' | 'B' | 'C' | 'D';
  sectionTitle: string;
  marks: number;
  questions: { id: string; label: string; stem: string; marks: number }[];
}

export interface TeacherExamRecord {
  id: string;
  title: string;
  classLevel: 10 | 12;
  subject: string;
  totalMarks: number;
  durationMinutes: number;
  status: 'Draft' | 'Published' | 'Results Published';
  evaluatedCount: number;
  totalScripts: number;
  sections: ExamSectionItem[];
}

export interface SubjectiveScriptRecord {
  id: string;
  examId: string;
  studentIndex: number;
  totalStudents: number;
  studentName: string;
  questionLabel: string;
  maxMarks: number;
  questionPrompt: string;
  rubricPoints: string[];
  objectiveScore: number;
  objectiveMax: number;
  studentResponse: string;
  marksAwarded: number;
  teacherRemarks: string;
  evaluated: boolean;
}

export interface StudentExamQuestion {
  id: string;
  number: number;
  marks: number;
  type: 'MCQ' | 'Subjective';
  stem: string;
  options?: { key: 'A' | 'B' | 'C' | 'D'; text: string }[];
  correctOption?: 'A' | 'B' | 'C' | 'D';
  topic: string;
  chapter: string;
  solution: string;
}

export interface StudentAssignedExam {
  id: string;
  title: string;
  subject: string;
  classLevel: 10 | 12;
  board: BoardType;
  status: 'Live Now' | 'Upcoming' | 'Submitted';
  dueLabel: string;
  totalMarks: number;
  durationMinutes: number;
  questionCount: number;
  startsInLabel?: string;
  attemptId?: string;
  scoreSummary?: string;
  timeTakenMinutes?: number;
  questions: StudentExamQuestion[];
}

export interface StudentAttemptQuestionReview {
  id: string;
  label: string;
  stem?: string;
  kind?: 'mcq' | 'short' | 'detailed';
  attempted?: boolean;
  topic: string;
  marksAwarded: number;
  maxMarks: number;
  status: 'Correct' | 'Partial' | 'Incorrect';
  teacherRemark?: string;
  solution: string;
}

export interface StudentAttemptChapterBreakdown {
  chapter: string;
  percent: number;
  isWeak?: boolean;
}

export interface StudentAttemptRecord {
  id: string;
  examId: string;
  title: string;
  shortTitle: string;
  subject: string;
  submittedAt: string;
  submittedAtIso?: string;
  status?: 'Submitted' | 'Evaluated';
  studentConfirmed?: boolean;
  appealStatus?: 'None' | 'Appealed' | 'Resolved' | 'Confirmed';
  appealQuestionIds?: string[];
  appealReason?: string;
  teacherRemarks?: string;
  timeTakenMinutes: number;
  totalScore: number;
  maxScore: number;
  objectiveScore: number;
  objectiveMax: number;
  subjectiveScore: number;
  subjectiveMax: number;
  chapterBreakdown: StudentAttemptChapterBreakdown[];
  questionReviews: StudentAttemptQuestionReview[];
}

export interface StudentPracticeQuestion {
  id: string;
  subject: string;
  chapter: string;
  topic: string;
  sourceLabel: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  marks: number;
  type: 'MCQ' | 'Subjective';
  isPyq: boolean;
  isImportant: boolean;
  stem: string;
  options?: string[];
  correctOptionIndex?: number;
  explanation: string;
}

export interface StudentSubjectMastery {
  subject: string;
  percent: number;
  tone: 'accent' | 'success';
}

export interface StudentWeakTopic {
  id: string;
  topic: string;
  boardWeightagePercent: number;
  accuracyPercent: number;
  severity: 'error' | 'warning';
}

export interface StudentAiRecommendation {
  id: string;
  priorityRank: number;
  subject: string;
  chapter: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  marksSet: number;
  accuracyPercent: number;
  boardWeightagePercent: number;
  reasonText: string;
  historyDetail: string;
  approvedQuestionsCount: number;
  tagLabel: string;
  tagTone: 'warning' | 'error' | 'accent';
}

