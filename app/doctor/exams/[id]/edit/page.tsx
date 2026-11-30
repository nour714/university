import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorCourses } from '@/server/instructor/service';
import { getInstructorExamDetail } from '@/server/instructor/examsService';
import { ExamBuilderForm } from '@/components/doctor/ExamBuilderForm';
import { AppError } from '@/lib/errors';

interface EditDoctorExamPageProps {
  params: Promise<{
    id: string;
  }>;
}

export const metadata = {
  title: 'تعديل الامتحان | بوابة أعضاء هيئة التدريس',
};

export default async function EditDoctorExamPage({ params }: EditDoctorExamPageProps) {
  await connection();
  const instructor = await requireInstructor();
  const { id } = await params;

  const courses = await listInstructorCourses(instructor.accountId);

  let exam;
  try {
    exam = await getInstructorExamDetail(instructor.accountId, id);
  } catch (err) {
    if (err instanceof AppError) {
      if (err.statusCode === 403) {
        redirect('/doctor/exams');
      }
      if (err.statusCode === 404) {
        notFound();
      }
    }
    throw err;
  }

  return <ExamBuilderForm courses={courses} initialExam={exam} />;
}
