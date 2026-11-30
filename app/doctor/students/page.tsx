import { connection } from 'next/server';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorCourses } from '@/server/instructor/service';
import {
  listInstructorCourseCodes,
  listInstructorEnrolledStudents,
} from '@/server/instructor/studentsService';
import { StudentsAndCodesView } from '@/components/doctor/StudentsAndCodesView';

export const metadata = {
  title: 'الطلاب والأكواد | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorStudentsPage() {
  await connection();
  const instructor = await requireInstructor();

  const [courses, students, codes] = await Promise.all([
    listInstructorCourses(instructor.accountId),
    listInstructorEnrolledStudents(instructor.accountId),
    listInstructorCourseCodes(instructor.accountId),
  ]);

  return (
    <StudentsAndCodesView
      courses={courses}
      initialStudents={students}
      initialCodes={codes}
    />
  );
}
