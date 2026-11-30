import Link from 'next/link';
import { BookOpen, ArrowLeft, ArrowRight, Users, FileText, ClipboardCheck } from 'lucide-react';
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
      <div className="relative overflow-hidden rounded-[24px] sm:rounded-[28px] bg-gradient-to-br from-[#0b1329] via-[#172554] to-[#1e1b4b] p-5 sm:p-6 text-white shadow-xl border border-blue-800/40">
        <div
          className="absolute -top-20 -left-20 w-64 h-64 rounded-full bg-blue-500/15 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h1 className="text-lg sm:text-2xl font-extrabold">مقرراتي الدراسية</h1>
              <p className="text-xs sm:text-sm text-blue-100">
                إدارة المحاضرات والملفات والوسائط لمقررات {instructor.instructorProfile.fullName}
              </p>
            </div>
          </div>

          <Link
            href="/doctor"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-50 transition-colors shadow-xs"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة للرئيسية</span>
          </Link>
        </div>
      </div>

      {courses.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-sm text-slate-600">
          لا توجد مقررات مسندة حالياً إلى هذا الحساب.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {courses.map((course) => (
            <Link
              key={course.id}
              href={`/doctor/courses/${course.id}`}
              className="group bg-white rounded-[24px] p-5 sm:p-6 border border-slate-200/90 shadow-md shadow-slate-200/40 hover:border-blue-400 hover:shadow-xl transition-all flex flex-col justify-between gap-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-xl bg-[#172554] text-white text-xs font-extrabold">
                    {course.code}
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    المستوى {course.level} • {course.semester}
                  </span>
                </div>

                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 group-hover:text-blue-700 transition-colors">
                    {course.title}
                  </h2>
                  {course.englishTitle && (
                    <p className="text-xs text-slate-500 font-medium mt-0.5" dir="ltr">
                      {course.englishTitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    {course.enrolledCount} طالب
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200">
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    {course.materialsCount} محتوى
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 border border-slate-200">
                    <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />
                    {course.publishedExamsCount} امتحان
                  </span>
                </div>

                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 group-hover:translate-x-[-2px] transition-transform min-h-[44px] px-1">
                  <span>إدارة المحتوى</span>
                  <ArrowLeft className="w-4 h-4" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
