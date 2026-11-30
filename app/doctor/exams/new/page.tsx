import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorCourses } from '@/server/instructor/service';
import { ExamBuilderForm } from '@/components/doctor/ExamBuilderForm';

export const metadata = {
  title: 'إنشاء امتحان جديد | بوابة أعضاء هيئة التدريس',
};

export default async function NewDoctorExamPage() {
  await connection();
  const instructor = await requireInstructor();
  const courses = await listInstructorCourses(instructor.accountId);

  return <ExamBuilderForm courses={courses} />;
}
