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
