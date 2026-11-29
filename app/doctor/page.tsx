import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { getInstructorDashboard } from '@/server/instructor/service';
import { DoctorDashboardView } from '@/components/doctor/DoctorDashboardView';

export const maxDuration = 60;

export const metadata: Metadata = {
  title: 'الرئيسية | بوابة أعضاء هيئة التدريس - كلية الذكاء الاصطناعي',
  description: 'لوحة تحكم عضو هيئة التدريس لإدارة المقررات والمحتوى والاختبارات والطلاب.',
};

export default async function DoctorDashboardPage() {
  await connection();
  const instructor = await requireInstructor();
  const dashboard = await getInstructorDashboard(instructor.accountId);

  return (
    <DoctorDashboardView
      instructor={instructor.instructorProfile}
      dashboard={dashboard}
    />
  );
}
