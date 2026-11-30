export interface InstructorProfile {
  id: string;
  fullName: string;
  title: string;
  email: string;
  department: string;
  faculty: string;
  avatarUrl: string | null;
  assignedCoursesCount: number;
}

export interface InstructorCourseSummary {
  id: string;
  code: string;
  title: string;
  englishTitle: string | null;
  department: string;
  semester: string;
  level: number;
  creditHours: number;
  enrolledCount: number;
  materialsCount: number;
  examsCount: number;
  publishedExamsCount: number;
}

export interface InstructorRecentSubmission {
  submissionId: string;
  examId: string;
  examTitle: string;
  courseId: string;
  courseCode: string;
  studentName: string;
  studentCode: string;
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  submittedAt: string;
}

export interface InstructorDashboardData {
  assignedCoursesCount: number;
  totalEnrolledStudents: number;
  activeOrUpcomingExamsCount: number;
  totalSubmissionsCount: number;
  courses: InstructorCourseSummary[];
  latestSubmissions: InstructorRecentSubmission[];
}

export interface InstructorCourseContentItem {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  type: 'file' | 'video' | 'image' | 'link';
  format: string;
  sizeLabel: string;
  duration: string | null;
  dateLabel: string;
  storageKey: string | null;
  externalUrl: string | null;
  sortOrder: number;
  isArchived: boolean;
  uploadedAt: string;
}

export interface InstructorCourseDetail extends InstructorCourseSummary {
  description: string;
  contents: InstructorCourseContentItem[];
}

export type InstructorExamLifecycleStatus = 'draft' | 'published' | 'cancelled';

export interface InstructorExamSummary {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  description: string;
  type: 'midterm' | 'quiz' | 'final' | 'practical';
  status: InstructorExamLifecycleStatus;
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number;
  startDate: string;
  endDate: string;
  questionsCount: number;
  attemptsCount: number;
  submissionsCount: number;
  isLocked: boolean;
}

export interface InstructorExamQuestionDraft {
  id?: string;
  questionType: 'mcq' | 'true_false';
  questionText: string;
  codeSnippet?: string;
  options: { id: string; text: string }[];
  correctOptionId: string;
  points: number;
  explanation?: string;
}

export interface InstructorExamDetail extends InstructorExamSummary {
  instructions: string[];
  questions: InstructorExamQuestionDraft[];
}


