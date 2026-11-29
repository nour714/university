import { requireInstructor } from '@/server/auth/requireAuth';
import { DoctorShell } from '@/components/doctor/DoctorShell';

export default async function DoctorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const instructor = await requireInstructor();

  return (
    <DoctorShell instructor={instructor.instructorProfile}>
      {children}
    </DoctorShell>
  );
}
