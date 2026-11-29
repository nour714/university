import Link from 'next/link';
import { BookOpen, ArrowRight } from 'lucide-react';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorCourses } from '@/server/instructor/service';

export const metadata = {
  title: 'مقرراتي | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorCoursesPage() {
  const instructor = await requireInstructor();
  const courses = await listInstructorCourses(instructor.accountId);

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-gradient-to-l from-[#172554] to-blue-900 rounded-2xl p-5 sm:p-6 text-white shadow-lg">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h1 className="text-lg sm:text-2xl font-extrabold">مقرراتي الدراسية</h1>
              <p className="text-xs sm:text-sm text-blue-100">
                المقررات المسندة إلى {instructor.instructorProfile.fullName}
              </p>
            </div>
          </div>

          <Link
            href="/doctor"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-50"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة للرئيسية</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {courses.map((c) => (
          <div
            key={c.id}
            className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#172554] text-white text-xs font-bold">
                {c.code}
              </span>
              <span className="text-xs font-bold text-slate-600">
                {c.enrolledCount} طالب • {c.materialsCount} محتوى
              </span>
            </div>
            <h2 className="text-base font-extrabold text-slate-900">{c.title}</h2>
            <p className="text-xs text-slate-600">
              {c.department} • المستوى {c.level} • {c.semester}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
