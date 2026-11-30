import Link from 'next/link';
import { connection } from 'next/server';
import { ClipboardCheck, Plus, Edit3, Lock, Users, Sparkles, Clock, HelpCircle, Award } from 'lucide-react';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorExams } from '@/server/instructor/examsService';

export const metadata = {
  title: 'الامتحانات | بوابة أعضاء هيئة التدريس',
};

const TYPE_BADGES: Record<string, { label: string; cls: string }> = {
  quiz: { label: 'كويز دوري', cls: 'bg-amber-50 text-amber-700 border-amber-200/60' },
  midterm: { label: 'ميدتيرم فصلي', cls: 'bg-blue-50 text-blue-700 border-blue-200/60' },
  practical: { label: 'اختبار عملي', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/60' },
  final: { label: 'امتحان نهائي', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/60' },
};

export default async function DoctorExamsPage() {
  await connection();
  const instructor = await requireInstructor();
  const exams = await listInstructorExams(instructor.accountId);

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
              <span>منصة الاختبارات وبنوك الأسئلة</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-amber-300 shrink-0" />
              <span>إدارة الامتحانات</span>
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/85 mt-0.5">
              إنشاء ونشر الامتحانات وبنوك الأسئلة لمقررات {instructor.instructorProfile.fullName}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/doctor/exams/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-white hover:bg-slate-50 active:scale-95 text-slate-900 text-xs font-extrabold shadow-sm transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>إنشاء امتحان جديد</span>
            </Link>
          </div>
        </div>
      </div>

      {exams.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-3">
          <p className="text-sm font-bold text-slate-800">لا توجد امتحانات مسجلة في مقرراتك بعد.</p>
          <Link
            href="/doctor/exams/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-extrabold"
          >
            <Plus className="w-4 h-4" />
            <span>أنشئ أول امتحان</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {exams.map((exam) => {
            const statusMeta =
              exam.status === 'draft'
                ? { label: 'مسودة', cls: 'bg-slate-100 text-slate-800 border-slate-300' }
                : exam.status === 'cancelled'
                ? { label: 'ملغى', cls: 'bg-rose-50 text-rose-800 border-rose-200' }
                : { label: 'منشور', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };

            const typeBadge = TYPE_BADGES[exam.type] || { label: exam.type, cls: 'bg-slate-50 text-slate-700 border-slate-200' };

            return (
              <div
                key={exam.id}
                className="group bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:border-blue-400 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                {/* Card Header */}
                <div>
                  <div className="p-4 sm:p-5 pb-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-bold tracking-wider shrink-0">
                        {exam.courseCode}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5 justify-end">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${typeBadge.cls}`}>
                          {typeBadge.label}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.cls}`}>
                          {exam.status === 'published' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                          )}
                          {statusMeta.label}
                        </span>
                        {exam.isLocked && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold">
                            <Lock className="w-3 h-3" />
                            مقفل
                          </span>
                        )}
                      </div>
                    </div>

                    <h2 className="text-sm sm:text-lg font-extrabold text-slate-900 leading-snug">{exam.title}</h2>
                  </div>

                  {/* Metrics Grid */}
                  <div className="mx-4 sm:mx-5 mb-4 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 py-2.5 sm:py-3 px-3 sm:px-3.5 rounded-xl bg-slate-50/80 border border-slate-100 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-blue-100/70 text-blue-700 flex items-center justify-center shrink-0">
                        <HelpCircle className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] text-slate-600">الأسئلة</p>
                        <p className="font-bold text-slate-800 truncate">{exam.questionsCount} سؤال</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-indigo-100/70 text-indigo-700 flex items-center justify-center shrink-0">
                        <Award className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] text-slate-600">الدرجة</p>
                        <p className="font-bold text-slate-800 truncate">{exam.totalMarks} درجة</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-amber-100/70 text-amber-700 flex items-center justify-center shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] text-slate-600">المدة</p>
                        <p className="font-bold text-slate-800 truncate">{exam.durationMinutes} دقيقة</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-emerald-100/70 text-emerald-700 flex items-center justify-center shrink-0">
                        <Users className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] text-slate-600">التسليمات</p>
                        <p className="font-bold text-slate-800 truncate">{exam.submissionsCount} / {exam.attemptsCount}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="px-4 sm:px-5 py-3 bg-slate-50/60 border-t border-slate-100 flex items-center justify-end gap-2 flex-wrap">
                  <Link
                    href={`/doctor/exams/${exam.id}/results`}
                    className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-blue-50 active:scale-95 text-blue-700 border border-slate-200 hover:border-blue-300 text-xs font-extrabold inline-flex items-center gap-1.5 transition-all"
                  >
                    <Users className="w-4 h-4" />
                    <span>النتائج والتحليلات</span>
                  </Link>

                  <Link
                    href={`/doctor/exams/${exam.id}/edit`}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-blue-700 active:scale-95 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>{exam.isLocked ? 'إدارة الموعد' : 'تعديل الامتحان'}</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
