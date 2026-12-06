import Link from 'next/link';
import { connection } from 'next/server';
import { BookOpen, ArrowLeft, Users, FileText, ClipboardCheck, Sparkles, CheckCircle2 } from 'lucide-react';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorCourses } from '@/server/instructor/service';

function formatCount(count: number, singular: string, dual: string, plural: string, accusative: string): string {
  if (count === 0) return `0 ${plural}`;
  if (count === 1) return `1 ${singular}`;
  if (count === 2) return `2 ${dual}`;
  if (count <= 10) return `${count} ${plural}`;
  return `${count} ${accusative}`;
}

export const metadata = {
  title: 'مقرراتي | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorCoursesPage() {
  await connection();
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
              className="group bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:border-blue-400 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between overflow-hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <div>
                {/* Card Header & Badges */}
                <div className="p-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100/80 text-blue-600 flex items-center justify-center shrink-0 transition-all duration-300 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold tracking-wider mb-0.5 border border-slate-200/60">
                        {course.code}
                      </span>
                      <p className="text-[11px] text-slate-500 font-medium truncate">
                        {instructor.instructorProfile.department}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end shrink-0 gap-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/70 whitespace-nowrap">
                      <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                      <span>مقرر مُسند</span>
                    </span>
                    <span className="text-[10px] text-slate-500 font-semibold whitespace-nowrap">
                      المستوى {course.level} • {course.semester}
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 pt-3">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 group-hover:text-blue-600 transition-colors">
                    {course.title}
                  </h2>
                  {course.englishTitle && (
                    <p className="text-xs text-slate-500 font-medium mt-0.5 text-right" dir="ltr">
                      {course.englishTitle}
                    </p>
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="p-4 pt-3 bg-slate-50/60 border-t border-slate-100 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{formatCount(course.enrolledCount, 'طالب', 'طالبان', 'طلاب', 'طالباً')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    <span>{formatCount(course.materialsCount, 'محتوى', 'محتويان', 'محتويات', 'محتوى')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
                    <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />
                    <span>{formatCount(course.publishedExamsCount, 'امتحان', 'امتحانان', 'امتحانات', 'امتحاناً')}</span>
                  </span>
                </div>

                <div className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white group-hover:bg-blue-600 text-slate-800 group-hover:text-white border border-slate-200 group-hover:border-blue-600 text-xs sm:text-sm font-bold transition-all duration-200 group-hover:shadow-md min-h-[44px]">
                  <span>إدارة المحتوى</span>
                  <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
