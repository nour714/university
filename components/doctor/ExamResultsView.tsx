'use client';

import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Download,
  Users,
  TrendingUp,
  Award,
  AlertTriangle,
  Search,
  Eye,
  RotateCcw,
  X,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  InstructorExamResultsData,
  InstructorExamSubmissionRow,
  InstructorStudentAttemptDetail,
} from '@/types/instructor';
import { getGradeLabel } from '@/lib/exams/grade';
import {
  getStudentAttemptDetailAction,
  grantExamRetakeAction,
} from '@/app/doctor/exams/actions';
import { CustomSelect } from '@/components/ui/CustomSelect';

interface ExamResultsViewProps {
  initialData: InstructorExamResultsData;
}

type SortField = 'submittedAt' | 'score' | 'percentage' | 'name';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export function ExamResultsView({ initialData }: ExamResultsViewProps) {
  const router = useRouter();
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const submissions = useMemo(
    () => initialData.submissions.filter((s) => !removedIds.has(s.submissionId)),
    [initialData.submissions, removedIds]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('submittedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Review modal state
  const [reviewDetail, setReviewDetail] = useState<InstructorStudentAttemptDetail | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);

  // Retake modal state
  const [retakeTarget, setRetakeTarget] = useState<InstructorExamSubmissionRow | null>(null);
  const [retakeReason, setRetakeReason] = useState('');
  const [retakeSubmitting, setRetakeSubmitting] = useState(false);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { exam, analytics } = initialData;

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? submissions.filter(
          (s) =>
            s.studentName.toLowerCase().includes(q) ||
            s.studentCode.toLowerCase().includes(q)
        )
      : [...submissions];

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'score') cmp = a.score - b.score;
      else if (sortField === 'percentage') cmp = a.percentage - b.percentage;
      else if (sortField === 'name') cmp = a.studentName.localeCompare(b.studentName, 'ar');
      else cmp = new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [submissions, searchQuery, sortField, sortDir]);

  const handleOpenReview = async (row: InstructorExamSubmissionRow) => {
    setBanner(null);
    setLoadingReview(true);
    try {
      const res = await getStudentAttemptDetailAction(exam.id, row.submissionId);
      if (!res.success) {
        setBanner({ type: 'error', text: res.error });
        return;
      }
      setReviewDetail(res.detail);
    } catch {
      setBanner({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء تحميل ورقة الطالب.' });
    } finally {
      setLoadingReview(false);
    }
  };

  useEffect(() => {
    if (!reviewDetail && !retakeTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !retakeSubmitting) {
        if (retakeTarget) setRetakeTarget(null);
        else if (reviewDetail) setReviewDetail(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [reviewDetail, retakeTarget, retakeSubmitting]);

  const handleGrantRetake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retakeTarget) return;

    const cleanReason = retakeReason.trim();
    if (cleanReason.length < 10) {
      setBanner({
        type: 'error',
        text: 'يجب كتابة سبب واضح لا يقل عن 10 أحرف لمنح المحاولة الاستثنائية.',
      });
      return;
    }

    setRetakeSubmitting(true);
    setBanner(null);
    try {
      const res = await grantExamRetakeAction({
        examId: exam.id,
        submissionId: retakeTarget.submissionId,
        reason: cleanReason,
      });

      if (!res.success) {
        setBanner({ type: 'error', text: res.error || 'تعذر منح المحاولة الاستثنائية.' });
        return;
      }

      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.add(retakeTarget.submissionId);
        return next;
      });
      setBanner({
        type: 'success',
        text: `تم منح محاولة استثنائية للطالب ${retakeTarget.studentName} وتوثيق السبب في سجل المراجعة.`,
      });
      setRetakeTarget(null);
      setRetakeReason('');
      router.refresh();
    } catch {
      setBanner({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء منح المحاولة الاستثنائية.' });
    } finally {
      setRetakeSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-l from-[#172554] via-blue-900 to-indigo-950 p-5 sm:p-6 text-white shadow-lg">
        <div
          className="absolute -left-10 -bottom-10 w-48 h-48 rounded-full bg-blue-500/10 blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 border border-blue-400/25 px-3 py-1 text-xs font-bold text-blue-100">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{exam.courseCode}</span>
              </span>
              <span className="text-xs text-blue-100/85 font-semibold">{exam.courseTitle}</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold truncate">
              نتائج وتحليلات: {exam.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <a
              href={`/api/doctor/exams/${exam.id}/export`}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm shadow-blue-600/20 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>تصدير CSV</span>
            </a>

            <Link
              href="/doctor/exams"
              className="min-h-[44px] px-3.5 rounded-xl bg-white text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 transition-colors shadow-xs"
            >
              <ArrowRight className="w-4 h-4" />
              <span>الامتحانات</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-2 animate-slideIn ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Analytics KPI Cards */}
      <section aria-label="إحصائيات الامتحان" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-[22px] p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">التسليمات / المسجلين</span>
            <Users className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-[#172554]">
            {submissions.length} / {analytics.totalEnrolled}
          </p>
          <p className="text-xs text-slate-600 font-medium">طالب أتم التسليم</p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">متوسط الدرجات</span>
            <TrendingUp className="w-5 h-5 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-[#172554]">
            {analytics.averageScore} / {exam.totalMarks}
          </p>
          <p className="text-xs text-slate-600 font-medium">
            متوسط النسبة: {analytics.averagePercentage}%
          </p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">أعلى وأقل درجة</span>
            <Award className="w-5 h-5 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-[#172554]">
            {analytics.highestScore} / {analytics.lowestScore}
          </p>
          <p className="text-xs text-slate-600 font-medium">
            نسبة النجاح (&ge; 50%): {analytics.passRate}%
          </p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-slate-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">أصعب سؤال</span>
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          {analytics.hardestQuestion ? (
            <>
              <p className="text-lg font-black text-[#172554]">
                سؤال {analytics.hardestQuestion.number} ({analytics.hardestQuestion.errorRate}% خطأ)
              </p>
              <p className="text-xs text-slate-600 truncate" dir="auto">
                {analytics.hardestQuestion.questionText}
              </p>
            </>
          ) : (
            <p className="text-sm font-bold text-slate-500">لا توجد بيانات كافية بعد</p>
          )}
        </div>
      </section>

      {/* Search & Sort Controls */}
      <section className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الطالب أو الرقم الأكاديمي..."
              aria-label="بحث في نتائج الطلاب"
              className="w-full h-11 ps-10 pe-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-44">
              <CustomSelect
                ariaLabel="ترتيب النتائج حسب"
                value={sortField}
                onChange={(val) => setSortField(val as SortField)}
                options={[
                  { value: 'submittedAt', label: 'وقت التسليم' },
                  { value: 'score', label: 'الدرجة' },
                  { value: 'percentage', label: 'النسبة المئوية' },
                  { value: 'name', label: 'اسم الطالب' },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold cursor-pointer"
            >
              {sortDir === 'desc' ? 'تنازلي' : 'تصاعدي'}
            </button>
          </div>
        </div>

        {/* Roster List */}
        {filteredSubmissions.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-50 border border-slate-200 text-center text-sm font-bold text-slate-600">
            لا توجد تسليمات مطابقة لبحثك حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-extrabold text-slate-600">
                  <th className="py-3 px-3">الطالب</th>
                  <th className="py-3 px-3">الرقم الأكاديمي</th>
                  <th className="py-3 px-3">الدرجة</th>
                  <th className="py-3 px-3">النسبة</th>
                  <th className="py-3 px-3">التقدير</th>
                  <th className="py-3 px-3">وقت التسليم</th>
                  <th className="py-3 px-3">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {filteredSubmissions.map((row) => {
                  const grade = getGradeLabel(row.percentage, row.passed);
                  return (
                    <tr
                      key={row.submissionId}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {row.studentName}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {row.studentCode}
                      </td>
                      <td className="py-3 px-3 font-extrabold text-[#172554] whitespace-nowrap">
                        {row.score} / {row.totalMarks}
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-800 whitespace-nowrap">
                        {row.percentage}%
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${grade.badgeClass}`}
                        >
                          {grade.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(row.submittedAt).toLocaleString('ar-EG')}
                        {row.autoSubmitted && (
                          <span className="ms-1.5 text-[10px] font-bold text-amber-700">
                            (تلقائي)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenReview(row)}
                            disabled={loadingReview}
                            className="min-h-[44px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>الورقة</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setRetakeTarget(row);
                              setRetakeReason('');
                            }}
                            className="min-h-[44px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>إعادة</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* STUDENT PAPER REVIEW MODAL (Portaled to document.body) */}
      {reviewDetail && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="attemptReviewTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200/90 max-h-[90vh] overflow-y-auto space-y-5 animate-slideIn" dir="rtl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="attemptReviewTitle" className="text-lg font-extrabold text-slate-900">
                  ورقة إجابة الطالب: {reviewDetail.studentName}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  الرقم الأكاديمي: {reviewDetail.studentCode} • الدرجة: {reviewDetail.score} /{' '}
                  {reviewDetail.totalMarks} ({reviewDetail.percentage}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewDetail(null)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق ورقة الإجابة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {reviewDetail.questions.map((q) => (
                <div
                  key={q.id}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    q.isCorrect
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : 'bg-rose-50/40 border-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-[#172554]">
                      سؤال {q.number}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-extrabold ${
                        q.isCorrect ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {q.isCorrect ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>
                        {q.earnedPoints} / {q.points}
                      </span>
                    </span>
                  </div>

                  <p dir="auto" className="text-sm font-bold text-slate-900">
                    {q.questionText}
                  </p>

                  {q.codeSnippet && (
                    <pre
                      dir="ltr"
                      className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto"
                    >
                      {q.codeSnippet}
                    </pre>
                  )}

                  <div className="space-y-1.5">
                    {q.options.map((opt, idx) => {
                      const isSelected = q.selectedOptionId === opt.id;
                      const isCorrectOpt = q.correctOptionId === opt.id;

                      let rowCls = 'bg-white border-slate-200 text-slate-800';
                      let badgeCls = 'bg-slate-100 text-slate-700';

                      if (isCorrectOpt) {
                        rowCls = 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold';
                        badgeCls = 'bg-emerald-600 text-white';
                      } else if (isSelected && !isCorrectOpt) {
                        rowCls = 'bg-rose-50 border-rose-400 text-rose-950 font-bold';
                        badgeCls = 'bg-rose-600 text-white';
                      }

                      return (
                        <div
                          key={opt.id}
                          className={`p-2.5 rounded-xl border text-xs sm:text-sm flex items-center gap-2.5 ${rowCls}`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg font-extrabold text-xs flex items-center justify-center shrink-0 ${badgeCls}`}
                          >
                            {OPTION_LETTERS[idx] || idx + 1}
                          </span>
                          <span dir="auto" className="flex-1">
                            {opt.text}
                          </span>
                          {isSelected && (
                            <span className="text-[11px] font-extrabold shrink-0">
                              (إجابة الطالب)
                            </span>
                          )}
                          {isCorrectOpt && (
                            <span className="text-[11px] font-extrabold text-emerald-700 shrink-0">
                              (الصحيحة)
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <p dir="auto" className="text-xs text-slate-700 bg-white/80 p-2.5 rounded-xl border border-slate-200">
                      <strong>التوضيح:</strong> {q.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* AUDITED RETAKE MODAL (Portaled to document.body) */}
      {retakeTarget && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="grantRetakeTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
        >
          <form
            onSubmit={handleGrantRetake}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200/90 space-y-4 animate-slideIn"
            dir="rtl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="grantRetakeTitle" className="text-lg font-extrabold text-slate-900">
                منح محاولة استثنائية
              </h2>
              <button
                type="button"
                onClick={() => setRetakeTarget(null)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق نافذة المحاولة الاستثنائية"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">
              سيتم حذف التسليم الحالي للطالب <strong>{retakeTarget.studentName}</strong> (الدرجة
              السابقة: {retakeTarget.score} / {retakeTarget.totalMarks}) وإعادة فتح الامتحان له، مع
              توثيق العملية في سجل التدقيق.
            </p>

            <div>
              <label htmlFor="retakeReasonInput" className="block text-xs font-bold text-slate-700 mb-1.5">
                سبب منح المحاولة الاستثنائية (10 أحرف على الأقل) <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="retakeReasonInput"
                rows={3}
                required
                minLength={10}
                value={retakeReason}
                onChange={(e) => setRetakeReason(e.target.value)}
                placeholder="مثال: انقطاع الكهرباء والإنترنت أثناء أداء الامتحان وفقاً لتقرير المراقب..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={retakeSubmitting}
                className="flex-1 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {retakeSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RotateCcw className="w-4 h-4" />
                )}
                <span>تأكيد منح المحاولة</span>
              </button>

              <button
                type="button"
                onClick={() => setRetakeTarget(null)}
                className="px-4 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
