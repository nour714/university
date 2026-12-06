'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Plus,
  Trash2,
  Upload,
  CheckCircle2,
  AlertCircle,
  Lock,
  Clock,
  Ban,
  Save,
  Send,
  X,
  Sparkles,
  FileText,
  PenLine,
  ChevronDown,
  Loader2,
  AlertTriangle,
  HelpCircle,
} from 'lucide-react';
import {
  InstructorCourseSummary,
  InstructorExamDetail,
  InstructorExamQuestionDraft,
} from '@/types/instructor';
import { parseExamQuestionsImport } from '@/lib/instructor/examImport';
import {
  createExamAction,
  updateExamAction,
  extendExamEndDateAction,
  cancelExamAction,
  deleteExamAction,
} from '@/app/doctor/exams/actions';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { CustomDateTimePicker } from '@/components/ui/CustomDateTimePicker';

interface ExamBuilderFormProps {
  courses: InstructorCourseSummary[];
  initialExam?: InstructorExamDetail;
}

const OPTION_IDS = ['opt_a', 'opt_b', 'opt_c', 'opt_d', 'opt_e', 'opt_f'] as const;
const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
const EXAM_TYPE_LABELS: Record<'quiz' | 'midterm' | 'practical' | 'final', string> = {
  quiz: 'كويز دوري',
  midterm: 'ميدتيرم فصلي',
  practical: 'اختبار عملي',
  final: 'امتحان نهائي',
};

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultEndDateInput(): string {
  return toLocalDateTimeInput(new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString());
}

function makeEmptyMcqQuestion(): InstructorExamQuestionDraft {
  return {
    questionType: 'mcq',
    questionText: '',
    codeSnippet: '',
    options: [
      { id: 'opt_a', text: '' },
      { id: 'opt_b', text: '' },
      { id: 'opt_c', text: '' },
      { id: 'opt_d', text: '' },
    ],
    correctOptionId: 'opt_a',
    points: 1,
    explanation: '',
  };
}

function makeEmptyTfQuestion(): InstructorExamQuestionDraft {
  return {
    questionType: 'true_false',
    questionText: '',
    codeSnippet: '',
    options: [
      { id: 'opt_a', text: 'صح' },
      { id: 'opt_b', text: 'خطأ' },
    ],
    correctOptionId: 'opt_a',
    points: 1,
    explanation: '',
  };
}

function SectionTogglePill({ isOpen }: { isOpen: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
        isOpen
          ? 'bg-blue-50 text-blue-700'
          : 'bg-slate-100 text-slate-700 group-hover:bg-blue-50 group-hover:text-blue-700'
      }`}
    >
      <span>{isOpen ? 'إخفاء' : 'إظهار'}</span>
      <ChevronDown
        className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
      />
    </span>
  );
}

export function ExamBuilderForm({ courses, initialExam }: ExamBuilderFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialExam);
  const isLocked = Boolean(initialExam?.isLocked);
  const isCancelled = initialExam?.status === 'cancelled';

  const [courseId, setCourseId] = useState(initialExam?.courseId || courses[0]?.id || '');
  const [title, setTitle] = useState(initialExam?.title || '');
  const [description, setDescription] = useState(initialExam?.description || '');
  const [type, setType] = useState<'quiz' | 'midterm' | 'practical' | 'final'>(
    initialExam?.type || 'quiz'
  );
  const [durationMinutes, setDurationMinutes] = useState(
    String(initialExam?.durationMinutes || 30)
  );
  const [startDate, setStartDate] = useState(
    toLocalDateTimeInput(initialExam?.startDate)
  );
  const [endDate, setEndDate] = useState(
    initialExam ? toLocalDateTimeInput(initialExam.endDate) : defaultEndDateInput()
  );
  const [passingMarks, setPassingMarks] = useState(
    initialExam ? String(initialExam.passingMarks) : ''
  );
  const [questions, setQuestions] = useState<InstructorExamQuestionDraft[]>(
    initialExam?.questions && initialExam.questions.length > 0
      ? initialExam.questions
      : [makeEmptyMcqQuestion()]
  );

  // Two-mode question creation state:
  // Option 1: PDF solved exam upload; Option 2: Manual question builder (collapsed by default on new exams)
  const [isBasicInfoOpen, setIsBasicInfoOpen] = useState(!isLocked);
  const [isQuestionsSectionOpen, setIsQuestionsSectionOpen] = useState(!isLocked);
  const [isManualEditorOpen, setIsManualEditorOpen] = useState(isEditing);
  const [pdfParsing, setPdfParsing] = useState(false);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [pdfWarnings, setPdfWarnings] = useState<string[]>([]);
  const [pdfPendingQuestions, setPdfPendingQuestions] = useState<InstructorExamQuestionDraft[] | null>(null);
  const [showPdfTips, setShowPdfTips] = useState(false);
  const [isPdfDragging, setIsPdfDragging] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Bulk import state
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'json' | 'csv'>('json');
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<InstructorExamQuestionDraft[] | null>(null);
  const [importError, setImportError] = useState('');

  // Extend deadline & cancel state (for locked exams)
  const [extendEndInput, setExtendEndInput] = useState(
    initialExam ? toLocalDateTimeInput(initialExam.endDate) : ''
  );

  const [submitting, setSubmitting] = useState(false);
  const [confirmDestructiveAction, setConfirmDestructiveAction] = useState<'cancel' | 'delete' | null>(null);

  useEffect(() => {
    if (!isImportOpen && !confirmDestructiveAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        if (confirmDestructiveAction) setConfirmDestructiveAction(null);
        else if (isImportOpen) setIsImportOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isImportOpen, confirmDestructiveAction, submitting]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const totalPoints = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0),
    [questions]
  );

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === courseId),
    [courses, courseId]
  );

  const updateQuestion = (index: number, patch: Partial<InstructorExamQuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  };

  const updateOptionText = (qIdx: number, optIdx: number, text: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = q.options.map((o, oi) => (oi === optIdx ? { ...o, text } : o));
        return { ...q, options: nextOpts };
      })
    );
  };

  const addOptionToQuestion = (qIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length >= 6) return q;
        const nextId = OPTION_IDS[q.options.length];
        return { ...q, options: [...q.options, { id: nextId, text: '' }] };
      })
    );
  };

  const removeOptionFromQuestion = (qIdx: number, optIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length <= 2) return q;
        const filtered = q.options
          .filter((_, oi) => oi !== optIdx)
          .map((o, idx) => ({ id: OPTION_IDS[idx], text: o.text }));
        const hasCorrect = filtered.some((o) => o.id === q.correctOptionId);
        return {
          ...q,
          options: filtered,
          correctOptionId: hasCorrect ? q.correctOptionId : filtered[0].id,
        };
      })
    );
  };

  const handleSave = async (targetStatus: 'draft' | 'published') => {
    setFeedback(null);
    const parsedStart = new Date(startDate);
    const parsedEnd = new Date(endDate);
    if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
      setIsBasicInfoOpen(true);
      setFeedback({ type: 'error', text: 'يرجى تحديد تاريخ بداية ونهاية صالحين للامتحان.' });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        courseId,
        title: title.trim(),
        description: description.trim(),
        type,
        durationMinutes: Number(durationMinutes),
        passingMarks: passingMarks.trim() ? Number(passingMarks) : undefined,
        startDate: parsedStart.toISOString(),
        endDate: parsedEnd.toISOString(),
        status: targetStatus,
        questions: questions.map((q) => ({
          questionType: q.questionType,
          questionText: q.questionText.trim(),
          codeSnippet: q.codeSnippet?.trim() || '',
          options: q.options.map((o) => ({ id: o.id, text: o.text.trim() })),
          correctOptionId: q.correctOptionId,
          points: Number(q.points) || 1,
          explanation: q.explanation?.trim() || '',
        })),
      };

      if (isEditing && initialExam) {
        const res = await updateExamAction(initialExam.id, payload);
        if (!res.success) {
          setIsBasicInfoOpen(true);
          setIsQuestionsSectionOpen(true);
          setFeedback({ type: 'error', text: res.error || 'تعذر تحديث الامتحان.' });
          return;
        }
        setFeedback({
          type: 'success',
          text:
            targetStatus === 'published'
              ? `تم حفظ ونشر الامتحان بنجاح${res.notifiedStudentsCount ? ` (تم إشعار ${res.notifiedStudentsCount} طالب)` : ''}.`
              : 'تم حفظ المسودة بنجاح.',
        });
        router.refresh();
      } else {
        const res = await createExamAction(payload);
        if (!res.success || !res.examId) {
          setIsBasicInfoOpen(true);
          setIsQuestionsSectionOpen(true);
          setFeedback({ type: 'error', text: res.error || 'تعذر إنشاء الامتحان.' });
          return;
        }
        router.push('/doctor/exams');
        router.refresh();
      }
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء حفظ الامتحان.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExtendEndDate = async () => {
    if (!initialExam) return;
    setFeedback(null);
    const parsedExtend = new Date(extendEndInput);
    if (Number.isNaN(parsedExtend.getTime())) {
      setFeedback({ type: 'error', text: 'يرجى تحديد تاريخ تمديد صالح.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await extendExamEndDateAction(
        initialExam.id,
        parsedExtend.toISOString()
      );
      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'تعذر تمديد موعد الإغلاق.' });
        return;
      }
      setFeedback({ type: 'success', text: 'تم تمديد موعد إغلاق الامتحان بنجاح.' });
      router.refresh();
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء تمديد الموعد.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelExam = async () => {
    if (!initialExam) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await cancelExamAction(initialExam.id);
      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'تعذر إلغاء الامتحان.' });
        return;
      }
      setConfirmDestructiveAction(null);
      setFeedback({ type: 'success', text: 'تم إلغاء الامتحان بنجاح.' });
      router.refresh();
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء إلغاء الامتحان.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteExam = async () => {
    if (!initialExam) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await deleteExamAction(initialExam.id);
      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'تعذر حذف الامتحان.' });
        return;
      }
      setConfirmDestructiveAction(null);
      router.push('/doctor/exams');
      router.refresh();
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء حذف الامتحان.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewImport = () => {
    setImportError('');
    const result = parseExamQuestionsImport(importFormat, importText);
    if (!result.success) {
      setImportPreview(null);
      setImportError(result.error);
      return;
    }
    setImportPreview(result.questions);
  };

  const handleApplyImport = (mode: 'append' | 'replace') => {
    if (!importPreview || importPreview.length === 0) return;
    if (mode === 'replace') {
      setQuestions(importPreview);
    } else {
      setQuestions((prev) => [
        ...prev.filter((q) => q.questionText.trim().length > 0),
        ...importPreview,
      ]);
    }
    setIsImportOpen(false);
    setImportPreview(null);
    setImportText('');
    setIsManualEditorOpen(true);
    setFeedback({
      type: 'success',
      text: `تم استيراد ${importPreview.length} سؤال إلى منشئ الامتحان.`,
    });
  };

  const applyPdfQuestions = (
    parsed: InstructorExamQuestionDraft[],
    mode: 'replace' | 'append',
    warningsList: string[]
  ) => {
    if (parsed.length === 0) return;
    if (mode === 'replace') {
      setQuestions(parsed);
    } else {
      setQuestions((prev) => [
        ...prev.filter((q) => q.questionText.trim().length > 0),
        ...parsed,
      ]);
    }
    setPdfPendingQuestions(null);
    setIsManualEditorOpen(true);
    setFeedback({
      type: 'success',
      text:
        warningsList.length > 0
          ? `تم استخراج ${parsed.length} سؤال من ملف PDF بنجاح. يرجى مراجعة الأسئلة المحددة أدناه قبل النشر.`
          : `تم استخراج ${parsed.length} سؤال وإجاباتها من ملف PDF تلقائياً بنجاح.`,
    });
  };

  const handlePdfUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setPdfError('');
    setPdfWarnings([]);
    setPdfPendingQuestions(null);
    setPdfFileName(file.name);
    setPdfParsing(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/doctor/exams/parse-pdf', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !Array.isArray(data.questions)) {
        setPdfError(data?.error || 'تعذر استخراج الأسئلة من ملف PDF.');
        return;
      }

      const extracted: InstructorExamQuestionDraft[] = data.questions;
      const warningsList: string[] = Array.isArray(data.warnings) ? data.warnings : [];
      setPdfWarnings(warningsList);

      const hasExistingContent = questions.some(
        (q) => q.questionText.trim().length > 0
      );

      if (hasExistingContent) {
        setPdfPendingQuestions(extracted);
      } else {
        applyPdfQuestions(extracted, 'replace', warningsList);
      }
    } catch {
      setPdfError('حدث خطأ في الاتصال أثناء تحليل ملف PDF.');
    } finally {
      setPdfParsing(false);
      if (pdfInputRef.current) {
        pdfInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-6">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-l from-[#172554] via-blue-900 to-indigo-950 p-5 sm:p-6 text-white shadow-lg">
        <div
          className="absolute -left-10 -bottom-10 w-48 h-48 rounded-full bg-blue-500/10 blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 border border-blue-400/25 px-3 py-1 text-xs font-bold text-blue-100 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{isEditing ? 'محرر الامتحانات وبنك الأسئلة' : 'إنشاء وتجهيز امتحان جديد'}</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold">
              {isEditing ? `تعديل الامتحان: ${initialExam?.title}` : 'إنشاء امتحان جديد'}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/85 mt-1">
              {isEditing
                ? `الحالة الحالية: ${
                    initialExam?.status === 'draft'
                      ? 'مسودة'
                      : initialExam?.status === 'published'
                      ? 'منشور'
                      : 'ملغى'
                  } • مجموع الدرجات: ${totalPoints}`
                : 'إعداد الأسئلة ومفاتيح الإجابة الآمنة (تُحفظ في المخطط الخاص)'}
            </p>
          </div>

          <Link
            href="/doctor/exams"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-50 transition-colors shadow-xs"
          >
            <ArrowRight className="w-4 h-4" />
            <span>قائمة الامتحانات</span>
          </Link>
        </div>
      </div>

      {/* Immutability Lock Notice */}
      {isLocked && (
        <div
          role="status"
          className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 space-y-4"
        >
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-extrabold">
                الامتحان مقفل لضمان نزاهة التقييم
              </h2>
              <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                {isCancelled
                  ? 'تم إلغاء هذا الامتحان ولا يمكن تعديله.'
                  : `بدأ الطلاب بالفعل في المحاولة أو انطلقت نافذة الامتحان (${initialExam?.attemptsCount} محاولة). يُمنع تعديل الأسئلة أو الإجابات أو حذفه، ويُسمح فقط بتمديد موعد الإغلاق أو إلغاء الامتحان.`}
              </p>
            </div>
          </div>

          {!isCancelled && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 pt-2 border-t border-amber-200">
              <div className="flex-1">
                <label
                  htmlFor="extendEndDateInput"
                  className="block text-xs font-bold text-amber-950 mb-1"
                >
                  تمديد موعد الإغلاق إلى
                </label>
                <CustomDateTimePicker
                  id="extendEndDateInput"
                  value={extendEndInput}
                  onChange={setExtendEndInput}
                  triggerClassName="w-full h-11 px-3.5 rounded-xl bg-white border border-amber-300 hover:border-amber-400 text-right flex items-center justify-between gap-2 transition-all outline-hidden cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={handleExtendEndDate}
                disabled={submitting}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Clock className="w-4 h-4" />
                <span>تمديد الموعد</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmDestructiveAction('cancel')}
                disabled={submitting}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Ban className="w-4 h-4" />
                <span>إلغاء الامتحان</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Feedback */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2 animate-slideIn ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Exam Metadata Card */}
      <section className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs">
        <h2 className="m-0">
          <button
            type="button"
            onClick={() => setIsBasicInfoOpen((prev) => !prev)}
            aria-expanded={isBasicInfoOpen}
            aria-controls="exam-basic-info-fields"
            className="group w-full min-h-[44px] flex items-center justify-between gap-3 text-start cursor-pointer"
          >
            <span className="min-w-0 block">
              <span className="block text-base font-extrabold text-[#172554]">
                البيانات الأساسية للامتحان
              </span>
              {!isBasicInfoOpen && (
                <span className="block text-xs font-medium text-slate-500 mt-1 truncate">
                  {selectedCourse
                    ? `${selectedCourse.code} — ${selectedCourse.title}`
                    : 'لم يُحدد المقرر'}
                  {' • '}
                  {EXAM_TYPE_LABELS[type]}
                  {' • '}
                  {durationMinutes || 0} دقيقة
                </span>
              )}
            </span>

            <SectionTogglePill isOpen={isBasicInfoOpen} />
          </button>
        </h2>

        {isBasicInfoOpen && (
          <div
            id="exam-basic-info-fields"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-100 animate-fadeIn"
          >
            <div>
              <label htmlFor="examCourse" className="block text-xs font-bold text-slate-700 mb-1.5">
                المقرر الدراسي <span className="text-rose-500">*</span>
              </label>
              <CustomSelect
                id="examCourse"
                disabled={isLocked}
                value={courseId}
                onChange={setCourseId}
                options={courses.map((c) => ({
                  value: c.id,
                  label: c.title,
                  badge: c.code,
                }))}
              />
            </div>

            <div>
              <label htmlFor="examType" className="block text-xs font-bold text-slate-700 mb-1.5">
                نوع التقييم
              </label>
              <CustomSelect
                id="examType"
                disabled={isLocked}
                value={type}
                onChange={(val) => setType(val as typeof type)}
                options={(Object.entries(EXAM_TYPE_LABELS) as Array<[typeof type, string]>).map(
                  ([value, label]) => ({ value, label })
                )}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="examTitle" className="block text-xs font-bold text-slate-700 mb-1.5">
                عنوان الامتحان <span className="text-rose-500">*</span>
              </label>
              <input
                id="examTitle"
                type="text"
                disabled={isLocked}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: كويز 1 — الشبكات العصبية"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="examDesc" className="block text-xs font-bold text-slate-700 mb-1.5">
                وصف وتعليمات الامتحان
              </label>
              <textarea
                id="examDesc"
                rows={2}
                disabled={isLocked}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="تعليمات مختصرة للطلاب..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="examStart" className="block text-xs font-bold text-slate-700 mb-1.5">
                موعد الفتح <span className="text-rose-500">*</span>
              </label>
              <CustomDateTimePicker
                id="examStart"
                disabled={isLocked}
                value={startDate}
                onChange={setStartDate}
              />
            </div>

            <div>
              <label htmlFor="examEnd" className="block text-xs font-bold text-slate-700 mb-1.5">
                موعد الإغلاق <span className="text-rose-500">*</span>
              </label>
              <CustomDateTimePicker
                id="examEnd"
                disabled={isLocked}
                value={endDate}
                onChange={setEndDate}
              />
            </div>

            <div>
              <label htmlFor="examDuration" className="block text-xs font-bold text-slate-700 mb-1.5">
                المدة (بالدقائق)
              </label>
              <input
                id="examDuration"
                type="number"
                min={5}
                max={300}
                disabled={isLocked}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="examPassing" className="block text-xs font-bold text-slate-700 mb-1.5">
                درجة النجاح (اختياري — افتراضياً 50% من {totalPoints})
              </label>
              <input
                id="examPassing"
                type="number"
                min={1}
                max={Math.max(1, totalPoints)}
                disabled={isLocked}
                value={passingMarks}
                onChange={(e) => setPassingMarks(e.target.value)}
                placeholder={String(Math.max(1, Math.ceil(totalPoints * 0.5)))}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 disabled:opacity-60"
              />
            </div>
          </div>
        )}
      </section>

      {/* Questions Section */}
      <section className="space-y-4">
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs">
          <h2 className="m-0">
            <button
              type="button"
              onClick={() => setIsQuestionsSectionOpen((prev) => !prev)}
              aria-expanded={isQuestionsSectionOpen}
              aria-controls="exam-questions-content"
              className="group w-full min-h-[44px] flex items-center justify-between gap-3 text-start cursor-pointer"
            >
              <span className="min-w-0 block">
                <span className="block text-base font-extrabold text-[#172554]">
                  إعداد أسئلة الامتحان
                </span>
                <span className="block text-xs font-medium text-slate-500 mt-1 truncate">
                  {isQuestionsSectionOpen && !isLocked
                    ? 'اختر استيراد امتحان محلول بصيغة PDF تلقائياً أو افتح المحرر اليدوي لكتابة الأسئلة'
                    : `${questions.length} سؤال • ${totalPoints} درجة`}
                </span>
              </span>

              <span className="inline-flex items-center gap-2 shrink-0">
                {isQuestionsSectionOpen && (
                  <span className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs font-extrabold text-slate-800">
                    <span className="text-[#172554]">{questions.length} سؤال</span>
                    <span className="text-slate-300">•</span>
                    <span className="text-blue-700">{totalPoints} درجة</span>
                  </span>
                )}
                <SectionTogglePill isOpen={isQuestionsSectionOpen} />
              </span>
            </button>
          </h2>
        </div>

        {isQuestionsSectionOpen && (
          <div id="exam-questions-content" className="space-y-4 animate-fadeIn">

        {/* Two-Mode World-Class Bento Grid */}
        {!isLocked && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              {/* Option 1: Interactive PDF Dropzone Card */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!pdfParsing) setIsPdfDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setIsPdfDragging(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsPdfDragging(false);
                  if (pdfParsing) return;
                  const droppedFile = e.dataTransfer.files?.[0];
                  if (droppedFile) handlePdfUpload(droppedFile);
                }}
                className={`group relative overflow-hidden rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 shadow-xs transition-all duration-200 ${
                  isPdfDragging
                    ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30'
                    : 'border-slate-200/90 hover:border-blue-400/80 hover:shadow-md'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md shadow-blue-500/20 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          استيراد من PDF محلول
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-800 border border-blue-300/60 text-[10px] font-bold">
                          تلقائي
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        يستخرج الأسئلة والخيارات والإجابات الصحيحة فورياً
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPdfTips((v) => !v)}
                    aria-expanded={showPdfTips}
                    aria-label="عرض تنسيق PDF المدعوم"
                    title="تنسيق PDF المدعوم"
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      showPdfTips
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                    }`}
                  >
                    <HelpCircle className="w-4 h-4" />
                  </button>
                </div>

                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={pdfParsing}
                  onChange={(e) => handlePdfUpload(e.target.files?.[0])}
                  className="sr-only peer"
                  id="examPdfUploadInput"
                />

                <label
                  htmlFor="examPdfUploadInput"
                  className={`relative rounded-xl border-2 border-dashed px-4 py-5 text-center transition-all flex flex-col items-center justify-center gap-2 cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 ${
                    pdfParsing
                      ? 'border-blue-300 bg-blue-50/50 pointer-events-none'
                      : isPdfDragging
                      ? 'border-blue-500 bg-blue-50/80 scale-[1.01]'
                      : 'border-slate-200 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-white border border-slate-200/90 shadow-2xs flex items-center justify-center text-blue-600 group-hover:scale-105 transition-transform">
                    {pdfParsing ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Upload className="w-5 h-5" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                      {pdfParsing
                        ? 'جاري قراءة وتحليل ملف الامتحان...'
                        : 'اسحب ملف PDF المحلول هنا أو اضغط للاختيار'}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500">
                      ملف PDF نصي (حتى 10MB) • يدعم العربية والإنجليزية والـ Answer Key
                    </p>
                  </div>

                  {pdfFileName && !pdfParsing && (
                    <span
                      className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-blue-200 text-blue-800 text-[11px] font-bold shadow-2xs max-w-full truncate"
                      dir="ltr"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{pdfFileName}</span>
                    </span>
                  )}
                </label>

                {showPdfTips && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1 animate-fadeIn">
                    <p className="font-bold text-slate-900">الصيغ المدعومة للاستخراج التلقائي:</p>
                    <p>• ترقيم الأسئلة: <code className="font-mono bg-white px-1 rounded border border-slate-200">1.</code> أو <code className="font-mono bg-white px-1 rounded border border-slate-200">Q1:</code> أو <code className="font-mono bg-white px-1 rounded border border-slate-200">س1:</code></p>
                    <p>• الخيارات: <code className="font-mono bg-white px-1 rounded border border-slate-200">A) B) C) D)</code> أو <code className="font-mono bg-white px-1 rounded border border-slate-200">أ) ب) ج) د)</code></p>
                    <p>• الإجابة الصحيحة: بسطر <code className="font-mono bg-white px-1 rounded border border-slate-200">Answer: B</code> / <code className="font-mono bg-white px-1 rounded border border-slate-200">الإجابة: ب</code>، أو علامة <code className="font-mono bg-white px-1 rounded border border-slate-200">*</code> / <code className="font-mono bg-white px-1 rounded border border-slate-200">✓</code>، أو <code className="font-mono bg-white px-1 rounded border border-slate-200">Answer Key</code>.</p>
                  </div>
                )}
              </div>

              {/* Option 2: Manual Question Builder Card (Collapsed by default, opens on click) */}
              <button
                type="button"
                aria-expanded={isManualEditorOpen}
                onClick={() => setIsManualEditorOpen((prev) => !prev)}
                className={`group relative overflow-hidden text-start rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 shadow-xs transition-all duration-200 cursor-pointer ${
                  isManualEditorOpen
                    ? 'border-blue-500 ring-2 ring-blue-500/15 bg-gradient-to-b from-blue-50/25 to-white shadow-sm'
                    : 'border-slate-200/90 hover:border-slate-400 hover:-translate-y-0.5 hover:shadow-md'
                }`}
              >
                <span className="flex items-start justify-between gap-3 w-full">
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-11 h-11 rounded-2xl text-white shadow-md flex items-center justify-center shrink-0 transition-all ${
                        isManualEditorOpen
                          ? 'bg-gradient-to-br from-blue-600 to-indigo-700 shadow-blue-500/20'
                          : 'bg-gradient-to-br from-slate-800 to-slate-950 shadow-slate-900/15'
                      }`}
                    >
                      <PenLine className="w-5 h-5" />
                    </span>
                    <span className="min-w-0 block">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-slate-900">
                          كتابة الأسئلة واختيار الإجابات يدوياً
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            isManualEditorOpen
                              ? 'bg-emerald-500/10 text-emerald-800 border-emerald-300/60'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isManualEditorOpen ? 'مفتوح الآن' : 'مخفي حتى الضغط'}
                        </span>
                      </span>
                      <span className="text-xs text-slate-600 mt-0.5 block">
                        أنشئ الأسئلة بنفسك وحدد الخيارات والإجابات الصحيحة بالتفصيل
                      </span>
                    </span>
                  </span>
                </span>

                <span className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3.5 grid grid-cols-2 gap-2.5 w-full text-[11px] font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>اختيار من متعدد (MCQ)</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>أسئلة صح / خطأ</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>مقاطع كود وشرح للإجابة</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>استيراد JSON / CSV</span>
                  </span>
                </span>

                <span className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-bold text-slate-600">
                    {isManualEditorOpen ? 'اضغط لإخفاء محرر الأسئلة' : 'اضغط لفتح محرر الأسئلة'}
                  </span>
                  <span
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                      isManualEditorOpen
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-900 text-white group-hover:bg-blue-600'
                    }`}
                  >
                    <span>{isManualEditorOpen ? 'إخفاء المحرر' : 'فتح المحرر اليدوي'}</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isManualEditorOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </span>
              </button>
            </div>

            {/* PDF Parse Feedback / Warnings / Conflict Resolution */}
            {pdfError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2 animate-fadeIn"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{pdfError}</span>
              </div>
            )}

            {pdfWarnings.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1 animate-fadeIn">
                <p className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>ملاحظات للمراجعة ({pdfWarnings.length}):</span>
                </p>
                <ul className="list-disc list-inside space-y-0.5 font-medium">
                  {pdfWarnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {pdfPendingQuestions && (
              <div className="p-4 rounded-2xl bg-blue-50/90 border border-blue-200 flex items-center justify-between gap-3 flex-wrap animate-fadeIn">
                <p className="text-xs sm:text-sm font-extrabold text-blue-950">
                  تم استخراج {pdfPendingQuestions.length} سؤال من الملف. لديك أسئلة مكتوبة حالياً، كيف تريد إضافتها؟
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => applyPdfQuestions(pdfPendingQuestions, 'append', pdfWarnings)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-slate-50 text-blue-800 border border-blue-300 text-xs font-extrabold cursor-pointer"
                  >
                    إضافة للأسئلة الحالية
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPdfQuestions(pdfPendingQuestions, 'replace', pdfWarnings)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    استبدال الأسئلة الحالية
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {(isManualEditorOpen || isLocked) && (
          <div className="space-y-4 animate-fadeIn">
            {!isLocked && (
              <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-xs flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                  أدوات المحرر ({questions.length} سؤال)
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setImportError('');
                      setImportPreview(null);
                      setIsImportOpen(true);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>استيراد سريع (JSON / CSV)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyMcqQuestion()])}
                    className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة اختيار من متعدد</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyTfQuestion()])}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة صح / خطأ</span>
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {questions.map((q, qIdx) => (
                <div
                  key={qIdx}
                  className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[#172554] text-white text-xs font-extrabold">
                    سؤال {qIdx + 1}
                  </span>
                  <span className="text-xs font-bold text-slate-600">
                    {q.questionType === 'true_false' ? 'صح / خطأ' : 'اختيار من متعدد'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <span>الدرجة:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      disabled={isLocked}
                      value={q.points}
                      onChange={(e) =>
                        updateQuestion(qIdx, { points: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-16 h-10 px-2 rounded-lg bg-slate-50 border border-slate-200 text-base sm:text-sm text-center font-bold"
                    />
                  </label>

                  {!isLocked && questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))
                      }
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center cursor-pointer"
                      aria-label={`حذف السؤال ${qIdx + 1}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  نص السؤال <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  disabled={isLocked}
                  value={q.questionText}
                  onChange={(e) => updateQuestion(qIdx, { questionText: e.target.value })}
                  dir="auto"
                  placeholder="اكتب نص السؤال هنا..."
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  مقطع كود برمجي (اختياري)
                </label>
                <textarea
                  rows={2}
                  dir="ltr"
                  disabled={isLocked}
                  value={q.codeSnippet || ''}
                  onChange={(e) => updateQuestion(qIdx, { codeSnippet: e.target.value })}
                  placeholder="// Optional code snippet..."
                  className="w-full p-3 rounded-xl bg-slate-900 text-slate-100 border border-slate-700 font-mono text-base sm:text-sm disabled:opacity-60"
                />
              </div>

              {/* Options */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    الخيارات (اختر الإجابة الصحيحة)
                  </span>
                  {!isLocked && q.questionType === 'mcq' && q.options.length < 6 && (
                    <button
                      type="button"
                      onClick={() => addOptionToQuestion(qIdx)}
                      className="text-xs font-bold text-blue-700 hover:text-blue-900 min-h-[44px] px-2 cursor-pointer"
                    >
                      + إضافة خيار
                    </button>
                  )}
                </div>

                {q.options.map((opt, optIdx) => {
                  const isCorrect = q.correctOptionId === opt.id;
                  return (
                    <div key={opt.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateQuestion(qIdx, { correctOptionId: opt.id })}
                        aria-label={`تحديد الخيار ${OPTION_LETTERS[optIdx]} كإجابة صحيحة للسؤال ${qIdx + 1}`}
                        className={`min-w-[44px] min-h-[44px] rounded-xl font-extrabold text-xs border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isCorrect
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {OPTION_LETTERS[optIdx]}
                      </button>

                      <input
                        type="text"
                        disabled={isLocked}
                        value={opt.text}
                        onChange={(e) => updateOptionText(qIdx, optIdx, e.target.value)}
                        dir="auto"
                        placeholder={`نص الخيار ${OPTION_LETTERS[optIdx]}`}
                        className="flex-1 h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium disabled:opacity-60"
                      />

                      {!isLocked && q.questionType === 'mcq' && q.options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeOptionFromQuestion(qIdx, optIdx)}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 flex items-center justify-center cursor-pointer shrink-0"
                          aria-label={`حذف الخيار ${OPTION_LETTERS[optIdx]}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تفسير الإجابة (يُعرض للطلاب بعد انتهاء موعد الامتحان)
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={q.explanation || ''}
                  onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                  dir="auto"
                  placeholder="توضيح مختصر سبب صحة الإجابة..."
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium disabled:opacity-60"
                />
              </div>
            </div>
          ))}
            </div>
          </div>
        )}
          </div>
        )}
      </section>

      {/* Action Footer */}
      {!isLocked && (
        <div className="flex items-center gap-3 flex-wrap pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave('draft')}
            className="min-h-[44px] px-5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>حفظ كمسودة</span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave('published')}
            className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            <span>نشر الامتحان للطلاب</span>
          </button>

          {isEditing && initialExam && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmDestructiveAction('delete')}
              className="min-h-[44px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer ms-auto disabled:opacity-60"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف الامتحان</span>
            </button>
          )}
        </div>
      )}

      {/* Destructive Action Confirmation Modal (Portaled to document.body) */}
      {confirmDestructiveAction && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmExamDestructiveTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200/90 space-y-4 animate-slideIn" dir="rtl">
            <div className="flex items-center justify-between gap-2">
              <h2 id="confirmExamDestructiveTitle" className="text-lg font-extrabold text-slate-900">
                {confirmDestructiveAction === 'cancel' ? 'تأكيد إلغاء الامتحان' : 'تأكيد حذف الامتحان'}
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmDestructiveAction(null)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-50"
                aria-label="إغلاق نافذة التأكيد"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {confirmDestructiveAction === 'cancel'
                ? 'هل أنت متأكد من إلغاء هذا الامتحان؟ هذا الإجراء دائم ولا يمكن التراجع عنه.'
                : 'هل أنت متأكد من حذف هذا الامتحان وجميع أسئلته نهائياً؟ لا يمكن استرجاعه بعد الحذف.'}
            </p>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={confirmDestructiveAction === 'cancel' ? handleCancelExam : handleDeleteExam}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{confirmDestructiveAction === 'cancel' ? 'تأكيد الإلغاء' : 'تأكيد الحذف النهائي'}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmDestructiveAction(null)}
                className="px-4 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                تراجع
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Bulk JSON/CSV Import Modal (Portaled to document.body to bypass .animate-fadeIn transform stacking) */}
      {isImportOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulkImportTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200/90 max-h-[90vh] overflow-y-auto space-y-4 animate-slideIn" dir="rtl">
            <div className="flex items-center justify-between gap-2">
              <h2 id="bulkImportTitle" className="text-lg font-extrabold text-slate-900">
                الاستيراد السريع لبنك الأسئلة (JSON / CSV)
              </h2>
              <button
                type="button"
                onClick={() => setIsImportOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق نافذة الاستيراد"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportFormat('json')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold border cursor-pointer ${
                  importFormat === 'json'
                    ? 'bg-[#172554] text-white border-[#172554]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                JSON
              </button>
              <button
                type="button"
                onClick={() => setImportFormat('csv')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-extrabold border cursor-pointer ${
                  importFormat === 'csv'
                    ? 'bg-[#172554] text-white border-[#172554]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                CSV
              </button>
              <label className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ms-auto">
                <Upload className="w-4 h-4" />
                <span>اختيار ملف</span>
                <input
                  type="file"
                  accept=".json,.csv,text/csv,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    setImportText(text);
                    if (file.name.toLowerCase().endsWith('.csv')) setImportFormat('csv');
                    if (file.name.toLowerCase().endsWith('.json')) setImportFormat('json');
                  }}
                />
              </label>
            </div>

            <div>
              <label htmlFor="bulkImportText" className="block text-xs font-bold text-slate-700 mb-1">
                {importFormat === 'json'
                  ? 'الصق مصفوفة JSON للأسئلة'
                  : 'الصق CSV بالعناوين: questionText,type,option1,option2,option3,option4,correctOption,points,explanation'}
              </label>
              <textarea
                id="bulkImportText"
                rows={7}
                dir="ltr"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={
                  importFormat === 'json'
                    ? '[{"questionText":"What is ReLU?","options":["Activation","Optimizer"],"correctIndex":0,"points":5}]'
                    : 'questionText,type,option1,option2,correctOption,points\n"2+2=?",mcq,3,4,2,5'
                }
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-base sm:text-sm text-slate-900"
              />
            </div>

            {importError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                {importError}
              </div>
            )}

            {importPreview && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <p className="text-xs font-extrabold text-emerald-900">
                  معاينة صالحة: {importPreview.length} سؤال جاهز للاستيراد
                </p>
                <ul className="space-y-1 text-xs text-emerald-950 max-h-40 overflow-y-auto">
                  {importPreview.map((q, idx) => (
                    <li key={idx}>
                      {idx + 1}. {q.questionText} ({q.options.length} خيارات • {q.points} درجة)
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={handlePreviewImport}
                className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
              >
                فحص ومعاينة
              </button>

              {importPreview && (
                <>
                  <button
                    type="button"
                    onClick={() => handleApplyImport('append')}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    إضافة للأسئلة الحالية
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyImport('replace')}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    استبدال الأسئلة
                  </button>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
