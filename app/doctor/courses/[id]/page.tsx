import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { getInstructorCourseDetail } from '@/server/instructor/coursesService';
import { CourseContentManager } from '@/components/doctor/CourseContentManager';
import { AppError } from '@/lib/errors';

interface DoctorCourseDetailPageProps {
  params: Promise<{
    id: string;
  }>;
}

export const metadata = {
  title: 'إدارة محتوى المقرر | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorCourseDetailPage({ params }: DoctorCourseDetailPageProps) {
  await connection();
  const instructor = await requireInstructor();
  const { id } = await params;

  let course;
  try {
    course = await getInstructorCourseDetail(instructor.accountId, id);
  } catch (err) {
    if (err instanceof AppError) {
      if (err.statusCode === 403) {
        redirect('/doctor/courses');
      }
      if (err.statusCode === 404) {
        notFound();
      }
    }
    throw err;
  }

  return <CourseContentManager course={course} />;
}
