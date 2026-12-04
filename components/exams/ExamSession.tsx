'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Exam, ExamQuestion } from '@/types/exam';
import { startOrResumeExamSessionAction, saveExamAnswersAction } from '@/app/exams/actions';
import { isLatinText } from '@/lib/normalizeArabic';
import { 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  Flag, 
  ChevronRight, 
  ChevronLeft, 
  Send, 
  BookOpen, 
  ShieldCheck, 
  Info,
  ArrowRight
} from 'lucide-react';

interface ExamSessionProps {
  exam: Exam;
  isSubmitting?: boolean;
  submitError?: string | null;
  onFinishExam: (answers: Record<string, string>, isAutoSubmitted?: boolean) => Promise<boolean> | void;
}

export function ExamSession({
  exam,
  isSubmitting = false,
  submitError,
  onFinishExam,
}: ExamSessionProps) {
  const [questions, setQuestions] = useState<ExamQuestion[]>(exam.questions || []);
  const [isLoading, setIsLoading] = useState<boolean>(!exam.questions || exam.questions.length === 0);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [endTime, setEndTime] = useState<number>(0);
  const clockOffsetRef = useRef<number>(0);
  const autoSubmittedRef = useRef<boolean>(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const questionWorkspaceRef = useRef<HTMLDivElement>(null);

  const answersRef = useRef<Record<string, string>>(answers);
  const onFinishExamRef = useRef(onFinishExam);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    onFinishExamRef.current = onFinishExam;
  }, [onFinishExam]);

  // Warn student before closing/refreshing tab while session is active
  useEffect(() => {
    if (isLoading || sessionError || !endTime) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!autoSubmittedRef.current) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isLoading, sessionError, endTime]);

  // Close submit confirmation modal on Escape
  useEffect(() => {
    if (!showSubmitModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setShowSubmitModal(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showSubmitModal, isSubmitting]);

  // Cleanup debounced autosave timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Initialize or resume session strictly through server action (Finding E1)
  useEffect(() => {
    let isMounted = true;

    async function initSession() {
      try {
        const res = await startOrResumeExamSessionAction(exam.id);
        if (!isMounted) return;

        if (res.status === 'submitted') {
          await onFinishExamRef.current({}, false);
          return;
        }

        if (res.status === 'expired') {
          await onFinishExamRef.current(res.answers || {}, true);
          return;
        }

        if (res.status === 'active') {
          if (res.questions && res.questions.length > 0) {
            setQuestions(res.questions);
          }
          const serverAnswers = res.answers || {};
          // Merge any unsaved local sessionStorage draft answers if server has fewer keys
          let mergedAnswers = serverAnswers;
          if (typeof window !== 'undefined') {
            try {
              const draftRaw = sessionStorage.getItem(`exam_draft_${exam.id}`);
              if (draftRaw) {
                const parsedDraft = JSON.parse(draftRaw) as Record<string, string>;
                if (parsedDraft && typeof parsedDraft === 'object') {
                  mergedAnswers = { ...parsedDraft, ...serverAnswers };
                }
              }
            } catch {
              // Ignore malformed draft
            }
          }
          answersRef.current = mergedAnswers;
          setAnswers(mergedAnswers);
          clockOffsetRef.current = res.serverNow - Date.now();
          setEndTime(res.endAt);
          const initialRemaining = Math.max(0, Math.ceil((res.endAt - res.serverNow) / 1000));
          setTimeRemaining(initialRemaining);
          setIsLoading(false);
          return;
        }

        if (res.status === 'error') {
          if (res.reason === 'not_enrolled') {
            setSessionError('غير مصرح لك بدخول هذا الاختبار، يجب التسجيل وتفعيل كود المقرر أولاً.');
          } else if (res.reason === 'exam_not_started') {
            setSessionError('موعد الاختبار لم يبدأ بعد.');
          } else if (res.reason === 'exam_ended') {
            setSessionError('انتهى الموعد الرسمي للاختبار.');
          } else {
            setSessionError('تعذر بدء جلسة الاختبار.');
          }
          setIsLoading(false);
        }
      } catch {
        if (!isMounted) return;
        setSessionError('حدث خطأ في الاتصال بالخادم أثناء تهيئة الاختبار.');
        setIsLoading(false);
      }
    }

    initSession();

    return () => {
      isMounted = false;
    };
  }, [exam.id]);

  // Auto-submit handler (called when countdown hits zero) - single-flight protected (CRIT-01 / Finding E4)
  const handleAutoSubmit = useCallback(async () => {
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const ok = await onFinishExamRef.current(answersRef.current, true);
    if (ok === false) {
      autoSubmittedRef.current = false;
    } else if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(`exam_draft_${exam.id}`);
      } catch {
        // ignore
      }
    }
  }, [exam.id]);

  // Manual submit handler
  const handleManualSubmit = async () => {
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const ok = await onFinishExamRef.current(answersRef.current, false);
    if (ok === false) {
      autoSubmittedRef.current = false;
    } else if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(`exam_draft_${exam.id}`);
      } catch {
        // ignore
      }
    }
  };

  // Real-time authoritative Countdown timer
  useEffect(() => {
    if (isLoading || !endTime) return;

    const updateCountdown = () => {
      const nowAuthoritative = Date.now() + clockOffsetRef.current;
      const remaining = Math.max(0, Math.ceil((endTime - nowAuthoritative) / 1000));
      setTimeRemaining(remaining);

      if (remaining <= 0 && !autoSubmittedRef.current) {
        void handleAutoSubmit();
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);

    const handleVisibilityOrFocus = () => {
      updateCountdown();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [endTime, isLoading, handleAutoSubmit]);

  // Handle option select with persistent server auto-save (side-effect outside React state updater)
  const handleSelectOption = (optionId: string) => {
    if (!currentQuestion) return;
    const next = {
      ...answersRef.current,
      [currentQuestion.id]: optionId,
    };
    answersRef.current = next;
    setAnswers(next);
    setSaveStatus('saving');

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(`exam_draft_${exam.id}`, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    }

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveExamAnswersAction(exam.id, answersRef.current)
        .then((res) => {
          setSaveStatus(res?.success ? 'saved' : 'error');
        })
        .catch(() => {
          setSaveStatus('error');
        });
    }, 250);
  };

  // Toggle flag for current question
  const toggleFlag = (questionId: string) => {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
  };

  // Format time display
  const formatTimer = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    const pad = (n: number) => n.toString().padStart(2, '0');

    if (hrs > 0) {
      return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  };

  // Loading Screen
  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-center items-center p-4" dir="rtl">
        <div className="w-10 h-10 border-3 border-blue-500/30 border-t-blue-500 rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold text-slate-200">جارٍ تهيئة جلسة الاختبار والتحقق من الوقت المعتمد...</p>
        <p className="text-xs text-slate-400 mt-1">يتم التواصل مع خوادم الكلية لتأمين الامتحان</p>
      </div>
    );
  }

  // Error Screen
  if (sessionError) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-center items-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-slate-800 rounded-2xl p-6 text-center border border-slate-700 shadow-xl">
          <div className="w-12 h-12 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white mb-2">تعذر الدخول إلى الاختبار</h2>
          <p className="text-xs text-slate-300 mb-6">{sessionError}</p>
          <Link
            href="/exams"
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة لقائمة الاختبارات</span>
          </Link>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];

  if (!currentQuestion) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-4" dir="rtl">
        <div className="bg-slate-950/90 border border-slate-800 rounded-3xl p-6 sm:p-8 max-w-md w-full text-center shadow-2xl">
          <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-3" />
          <h2 className="text-lg font-extrabold text-white mb-2">لا توجد أسئلة متاحة حالياً</h2>
          <p className="text-xs text-slate-300 mb-6">تعذر تحميل أسئلة الاختبار. يرجى تحديث الصفحة أو التواصل مع أستاذ المقرر.</p>
          <Link
            href="/exams"
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة لقائمة الاختبارات</span>
          </Link>
        </div>
      </div>
    );
  }

  // Warning thresholds
  const isDangerTime = timeRemaining <= 60; // under 1 minute
  const isWarningTime = timeRemaining <= 300 && !isDangerTime; // under 5 minutes

  // Calculated metrics
  const answeredCount = Object.keys(answers).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const flaggedCount = flagged.size;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans select-none antialiased">
      {/* 1. Distraction-Free Top Bar */}
      <header className="sticky top-0 z-40 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-4">
        {/* Left/Start side: Course Code & Course Name */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 hidden xs:flex sm:flex items-center justify-center text-blue-400 shrink-0">
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <span className="text-[11px] sm:text-xs font-black px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-blue-900/70 text-blue-300 border border-blue-700/60 font-mono tracking-wider shrink-0">
                {exam.courseCode}
              </span>
              <h1 className="text-xs sm:text-base font-bold text-white truncate min-w-0">
                {exam.courseTitle}
              </h1>
            </div>
          </div>
        </div>

        {/* Center/End: Real-time Countdown Timer + Submit Button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Real-time Timer Badge */}
          <div
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-xl font-mono text-xs sm:text-base font-bold tracking-wider border transition-colors ${
              isDangerTime
                ? 'bg-rose-950/80 text-rose-300 border-rose-600 animate-pulse ring-2 ring-rose-500/50'
                : isWarningTime
                ? 'bg-amber-950/80 text-amber-300 border-amber-600 animate-pulse'
                : 'bg-slate-800/90 text-blue-300 border-slate-700'
            }`}
          >
            <Clock className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${isDangerTime ? 'text-rose-400' : isWarningTime ? 'text-amber-400' : 'text-blue-400'}`} />
            <span>{formatTimer(timeRemaining)}</span>
          </div>

          {/* Submit Action Button */}
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setShowSubmitModal(true)}
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[40px] rounded-xl text-xs sm:text-sm font-bold transition-all shadow-md shadow-emerald-950/40 shrink-0 ${
              isSubmitting
                ? 'bg-slate-700 text-slate-400 cursor-not-allowed opacity-70'
                : 'bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white cursor-pointer'
            }`}
          >
            <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="hidden sm:inline">{isSubmitting ? 'جاري التسليم...' : 'تسليم الامتحان'}</span>
            <span className="sm:hidden">{isSubmitting ? 'جاري...' : 'تسليم'}</span>
          </button>
        </div>
      </header>

      {/* 2. Main Workspace Layout: Navigator on the Right, English Questions on the Left */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        
        {/* Right Side in RTL: Question Navigator Map & Instructions (4 cols) */}
        <aside className="order-2 lg:order-1 lg:col-span-4 flex flex-col gap-4">
          
          {/* Question Grid Map */}
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xl">
            <h3 className="text-xs sm:text-sm font-bold text-white mb-3 flex items-center justify-between">
              <span>خريطة الأسئلة (Questions Map)</span>
              <span className="text-[11px] sm:text-xs text-slate-400 font-normal">
                {answeredCount}/{questions.length} مُجاب
              </span>
            </h3>

            {/* Grid of question buttons */}
            <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-4 gap-2 mb-4">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = !!answers[q.id];
                const isFlagged = flagged.has(q.id);

                let btnStyle = 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700';

                if (isCurrent) {
                  btnStyle = 'bg-blue-600 text-white border-blue-400 font-black ring-2 ring-blue-400/50';
                } else if (isFlagged) {
                  btnStyle = 'bg-amber-950/80 border-amber-500 text-amber-300 font-bold';
                } else if (isAnswered) {
                  btnStyle = 'bg-emerald-950/70 border-emerald-600/70 text-emerald-300 font-semibold';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      questionWorkspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`h-10 sm:h-11 rounded-xl border flex flex-col items-center justify-center text-xs relative transition-all active:scale-95 cursor-pointer ${btnStyle}`}
                  >
                    <span>{idx + 1}</span>
                    {isFlagged && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-slate-950" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Map Legend */}
            <div className="grid grid-cols-2 gap-2 text-[10px] sm:text-[11px] text-slate-400 pt-3 border-t border-slate-800/80">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 shrink-0" />
                <span>السؤال الحالي</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 shrink-0" />
                <span>تمت الإجابة ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 shrink-0" />
                <span>معلم للمراجعة ({flaggedCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-800 border border-slate-700 shrink-0" />
                <span>دون إجابة ({unansweredCount})</span>
              </div>
            </div>
          </div>

          {/* Quick Academic Exam Rules */}
          <div className="bg-slate-950/60 border border-slate-800/60 rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 text-xs text-slate-400 space-y-2">
            <div className="font-bold text-slate-200 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>إرشادات الجلسة الامتحانية</span>
            </div>
            <ul className="space-y-1.5 list-disc list-inside leading-relaxed text-slate-400 text-[11px] sm:text-xs">
              <li>الأسئلة والخيارات محررة باللغة الإنجليزية.</li>
              <li>يتم حفظ كل إجابة تختارها تلقائياً على خوادم الكلية.</li>
              <li>عند انتهاء العداد التنازلي، يتم تسليم الامتحان آلياً.</li>
            </ul>
          </div>
        </aside>

        {/* Left Side in RTL: Active English Question Workspace (8 cols) */}
        <section aria-label="مساحة السؤال" className="order-1 lg:order-2 lg:col-span-8 flex flex-col gap-4">
          {submitError && !showSubmitModal && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-950/80 border border-rose-600/60 text-rose-200 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{submitError}</span>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleManualSubmit}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'جاري الإرسال...' : 'إعادة محاولة التسليم'}
              </button>
            </div>
          )}
          
          {/* Question Card */}
          <div 
            ref={questionWorkspaceRef}
            className="bg-slate-950/70 border border-slate-800/80 rounded-2xl sm:rounded-3xl p-4 sm:p-7 shadow-2xl relative overflow-hidden"
          >
            {/* Subtle Top Glow */}
            <div className="absolute top-0 left-0 w-64 h-64 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

            {/* Question Header & Controls (English LTR layout) */}
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 pb-3.5 sm:pb-4 mb-4 sm:mb-5 border-b border-slate-800/70" dir="ltr">
              <div className="flex items-center gap-2 sm:gap-2.5">
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-blue-600 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center font-mono shrink-0">
                  {currentQuestion.number}
                </span>
                <span className="text-xs text-slate-300 font-bold font-sans">
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <span className="text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-md bg-slate-800 text-blue-300 border border-slate-700 font-mono">
                  {currentQuestion.points} Pts
                </span>
              </div>

              {/* Mark for review / Flag Button */}
              <button
                type="button"
                onClick={() => toggleFlag(currentQuestion.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer shrink-0 ${
                  flagged.has(currentQuestion.id)
                    ? 'bg-amber-950/80 text-amber-300 border-amber-600'
                    : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
              >
                <Flag className={`w-3.5 h-3.5 shrink-0 ${flagged.has(currentQuestion.id) ? 'fill-amber-400 text-amber-400' : ''}`} />
                <span className="hidden sm:inline">{flagged.has(currentQuestion.id) ? 'Marked for Review' : 'Mark for Review'}</span>
                <span className="sm:hidden">{flagged.has(currentQuestion.id) ? 'Marked' : 'Review'}</span>
              </button>
            </div>

            {/* Question Statement */}
            <div
              dir="auto"
              className={`mb-5 sm:mb-6 ${isLatinText(currentQuestion.questionText) ? 'text-left' : 'text-right'}`}
            >
              <h2 className="text-sm sm:text-lg lg:text-xl font-bold text-white leading-relaxed font-sans">
                {currentQuestion.questionText}
              </h2>
            </div>

            {/* Optional Code Snippet in English (LTR) */}
            {currentQuestion.codeSnippet && (
              <div className="bg-slate-900 border border-slate-800 p-3.5 sm:p-4 rounded-2xl text-xs sm:text-sm font-mono dir-ltr text-left overflow-x-auto mb-5 sm:mb-6 text-emerald-400" dir="ltr">
                <pre><code>{currentQuestion.codeSnippet}</code></pre>
              </div>
            )}

            {/* Options List */}
            <div className="space-y-2.5 sm:space-y-3" dir="ltr" role="radiogroup" aria-label="Question options">
              {currentQuestion.options.map((option, optIdx) => {
                const isSelected = answers[currentQuestion.id] === option.id;
                const letter =
                  (option as { label?: string }).label &&
                  (option as { label?: string }).label!.length === 1
                    ? (option as { label?: string }).label!.toUpperCase()
                    : ['A', 'B', 'C', 'D', 'E'][optIdx] || String.fromCharCode(65 + optIdx);

                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(option.id)}
                    className={`w-full text-left p-3 sm:p-4 min-h-[48px] rounded-2xl border transition-all flex items-start sm:items-center justify-between gap-3 sm:gap-4 group cursor-pointer ${
                      isSelected
                        ? 'bg-blue-900/30 border-blue-500 text-white shadow-lg shadow-blue-950/50 ring-1 ring-blue-500'
                        : 'bg-slate-900/60 border-slate-800/80 text-slate-200 hover:bg-slate-800/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <span className={`shrink-0 w-8 h-8 rounded-xl text-xs font-bold font-mono flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-800 text-slate-400 group-hover:bg-slate-700 group-hover:text-slate-200'
                      }`}>
                        {letter}
                      </span>
                      <span
                        dir="auto"
                        className={`text-xs sm:text-base font-medium leading-relaxed font-sans min-w-0 break-words flex-1 ${
                          isLatinText(option.text) ? 'text-left' : 'text-right'
                        }`}
                      >
                        {option.text}
                      </span>
                    </div>

                    <div className="shrink-0 mt-1 sm:mt-0">
                      <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'border-blue-400 bg-blue-500 text-white'
                          : 'border-slate-700 bg-slate-800'
                      }`}>
                        {isSelected && <div className="w-2 h-2 rounded-full bg-white" />}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Auto-save & Status indicator (LTR) */}
            <div className="mt-5 sm:mt-6 pt-3.5 sm:pt-4 border-t border-slate-800/60 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs text-slate-400" dir="ltr">
              <div className={`flex items-center gap-1.5 ${saveStatus === 'error' ? 'text-amber-400' : 'text-emerald-400'}`}>
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="text-[11px] sm:text-xs" role="status" aria-live="polite">
                  {saveStatus === 'saving'
                    ? 'Saving answer...'
                    : saveStatus === 'error'
                      ? 'Saved locally (offline — will submit on finish)'
                      : answers[currentQuestion.id]
                        ? 'Answer automatically saved'
                        : 'Select an option to save answer...'}
                </span>
              </div>
              <span className="text-slate-400 font-sans text-[11px] sm:text-xs">
                {unansweredCount} questions remaining
              </span>
            </div>
          </div>

          {/* Navigation Controls (Prev / Next in LTR) */}
          <div className="flex items-center justify-between gap-2.5 sm:gap-3" dir="ltr">
            <button
              type="button"
              onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
              disabled={currentIndex === 0}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-5 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                currentIndex === 0
                  ? 'opacity-40 cursor-not-allowed bg-slate-900 text-slate-500 border border-slate-800'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 active:scale-95'
              }`}
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Previous Question</span>
              <span className="sm:hidden">Previous</span>
            </button>

            {currentIndex === questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <span>Review & Submit</span>
                <Send className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-5 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <span className="hidden sm:inline">Next Question</span>
                <span className="sm:hidden">Next</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        </section>
      </div>

      {/* 3. Submit Confirmation Modal */}
      {showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-exam-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-7 shadow-2xl space-y-4 sm:space-y-5">
            <div className="flex items-center gap-3 text-emerald-400">
              <div className="w-12 h-12 rounded-2xl bg-emerald-950/80 border border-emerald-600/40 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 id="submit-exam-modal-title" className="text-lg font-bold text-white">تأكيد تسليم الامتحان</h3>
                <p className="text-xs text-slate-400">مراجعة الحالة النهائية قبل الإرسال النهائي</p>
              </div>
            </div>

            {/* Answer Summary Pills */}
            <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">الأسئلة المجاب عنها:</span>
                <strong className="text-emerald-400 font-mono text-sm">{answeredCount} من {questions.length}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">أسئلة متبقية دون إجابة:</span>
                <strong className={`font-mono text-sm ${unansweredCount > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                  {unansweredCount}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">أسئلة معلمة للمراجعة:</span>
                <strong className="text-amber-400 font-mono text-sm">{flaggedCount}</strong>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <span className="text-slate-400">الوقت المتبقي:</span>
                <strong className="text-blue-300 font-mono text-sm">{formatTimer(timeRemaining)}</strong>
              </div>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-600/50 text-rose-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{submitError}</span>
              </div>
            )}

            {unansweredCount > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-600/50 text-amber-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  تنبيه: يوجد لديك ({unansweredCount}) سؤال لم تقم باختيار إجابة له بعد. هل تريد الإرسال فعلاً؟
                </span>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSubmitModal(false)}
                className="flex-1 py-3 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                متابعة الحل
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleManualSubmit}
                className={`flex-1 py-3 min-h-[44px] rounded-xl font-bold text-xs sm:text-sm transition-colors shadow-lg shadow-emerald-950 ${
                  isSubmitting
                    ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                }`}
              >
                {isSubmitting ? 'جاري التسليم...' : 'تأكيد وتسليم الآن'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

