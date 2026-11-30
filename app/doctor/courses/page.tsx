import Link from 'next/link';
import { BookOpen, ArrowLeft, ArrowRight, Users, FileText, ClipboardCheck, Sparkles } from 'lucide-react';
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
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-l from-[#172554] via-blue-900 to-indigo-950 p-5 sm:p-6 text-white shadow-lg">
        <div
          className="absolute -left-10 -bottom-10 w-48 h-48 rounded-full bg-blue-500/10 blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 border border-blue-400/25 px-3 py-1 text-xs font-bold text-blue-100 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>إدارة المقررات والمحتوى الأكاديمي</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-amber-300 shrink-0" />
              <span>مقرراتي الدراسية</span>
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/85 mt-0.5">
              إدارة المحاضرات والملفات والوسائط لمقررات {instructor.instructorProfile.fullName}
            </p>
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
              className="group bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:border-blue-400 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between overflow-hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <div className="p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/60 text-xs font-extrabold">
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

              <div className="px-4 sm:px-5 py-3 bg-slate-50/60 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    {course.enrolledCount} طالب
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200">
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    {course.materialsCount} محتوى
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200">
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
