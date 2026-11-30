import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { getInstructorExamResults } from '@/server/instructor/resultsService';
import { ExamResultsView } from '@/components/doctor/ExamResultsView';
import { AppError } from '@/lib/errors';

interface DoctorExamResultsPageProps {
  params: Promise<{
    id: string;
  }>;
}

export const metadata = {
  title: 'نتائج وتحليلات الامتحان | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorExamResultsPage({ params }: DoctorExamResultsPageProps) {
  await connection();
  const instructor = await requireInstructor();
  const { id } = await params;

  let resultsData;
  try {
    resultsData = await getInstructorExamResults(instructor.accountId, id);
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

  return <ExamResultsView initialData={resultsData} />;
}
