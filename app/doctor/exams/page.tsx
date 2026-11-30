import Link from 'next/link';
import { connection } from 'next/server';
import { ClipboardCheck, Plus, ArrowRight, Edit3, Lock, Users, Sparkles } from 'lucide-react';
import { requireInstructor } from '@/server/auth/requireAuth';
import { listInstructorExams } from '@/server/instructor/examsService';

export const metadata = {
  title: 'الامتحانات | بوابة أعضاء هيئة التدريس',
};

const TYPE_LABELS: Record<string, string> = {
  quiz: 'كويز دوري',
  midterm: 'ميدتيرم فصلي',
  practical: 'اختبار عملي',
  final: 'امتحان نهائي',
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
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-extrabold shadow-sm shadow-blue-600/20 transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>إنشاء امتحان جديد</span>
            </Link>

            <Link
              href="/doctor"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-50 active:scale-95 transition-all shadow-xs"
            >
              <ArrowRight className="w-4 h-4" />
              <span>الرئيسية</span>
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
        <div className="space-y-3.5">
          {exams.map((exam) => {
            const statusMeta =
              exam.status === 'draft'
                ? { label: 'مسودة', cls: 'bg-slate-100 text-slate-800 border-slate-300' }
                : exam.status === 'cancelled'
                ? { label: 'ملغى', cls: 'bg-rose-50 text-rose-800 border-rose-200' }
                : { label: 'منشور', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };

            return (
              <div
                key={exam.id}
                className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:border-blue-400 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#172554] text-white text-xs font-extrabold">
                      {exam.courseCode}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.cls}`}>
                      {exam.status === 'published' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                      )}
                      {statusMeta.label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold">
                      {TYPE_LABELS[exam.type] || exam.type}
                    </span>
                    {exam.isLocked && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold">
                        <Lock className="w-3 h-3" />
                        مقفل
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-extrabold text-slate-900 truncate">{exam.title}</h2>
                  <p className="text-xs text-slate-600 flex items-center gap-3 flex-wrap">
                    <span>{exam.questionsCount} سؤال</span>
                    <span>• {exam.totalMarks} درجة</span>
                    <span>• {exam.durationMinutes} دقيقة</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {exam.submissionsCount} تسليم / {exam.attemptsCount} محاولة
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Link
                    href={`/doctor/exams/${exam.id}/results`}
                    className="min-h-[44px] px-4 rounded-xl bg-blue-50 hover:bg-blue-100 active:scale-95 text-blue-800 border border-blue-200 text-xs font-extrabold inline-flex items-center gap-1.5 transition-all"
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
