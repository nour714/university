import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorCourses } from '@/server/instructor/service';
import { DoctorSettingsView } from '@/components/doctor/DoctorSettingsView';

export const metadata = {
  title: 'الإعلانات والإعدادات | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorSettingsPage() {
  await connection();
  const instructor = await requireInstructor();
  const courses = await listInstructorCourses(instructor.accountId);

  return (
    <DoctorSettingsView
      instructor={instructor.instructorProfile}
      courses={courses}
    />
  );
}
