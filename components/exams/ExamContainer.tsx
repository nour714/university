'use client';

import { useState, useRef, useCallback } from 'react';
import { Exam, GradeResult, ExamReviewData } from '@/types/exam';
import { ExamSession } from '@/components/exams/ExamSession';
import { ExamResultView } from '@/components/exams/ExamResultView';
import { gradeExam } from '@/app/exams/actions';
import { markSubmitted } from '@/lib/repos/examSessionRepo';

function formatCairoTime(input?: string | Date): string {
  const date = input ? new Date(input) : new Date();
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' && input.trim() ? input : '--:--';
  }
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Cairo',
  }).format(date);
}

interface ExamContainerProps {
  exam: Exam;
  initialView?: 'session' | 'result';
  initialResult?: GradeResult;
  initialReview?: ExamReviewData;
}

export function ExamContainer({ exam, initialView, initialResult, initialReview }: ExamContainerProps) {
  // If exam was completed previously or explicitly opened as result
  const defaultView = initialView || (exam.submission ? 'result' : 'session');
  const [view, setView] = useState<'session' | 'result'>(defaultView);
  const [gradeResult, setGradeResult] = useState<GradeResult | null>(initialResult ?? null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [isAutoSubmitted, setIsAutoSubmitted] = useState<boolean>(
    Boolean(initialResult?.autoSubmitted)
  );
  const [submissionTime, setSubmissionTime] = useState<string>(() => {
    if (exam.submission?.submittedAt) {
      return formatCairoTime(exam.submission.submittedAt);
    }
    return '';
  });

  // Single-flight guard (Finding E4): prevents multiple concurrent submit attempts
  const isSubmittingRef = useRef<boolean>(false);

  const submitWithRetry = useCallback(async (
    answersToSubmit: Record<string, string>,
    isAuto: boolean,
    maxAttempts: number
  ): Promise<boolean> => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await gradeExam(exam.id, answersToSubmit);
        if ('error' in res) {
          if (isAuto && attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
            continue;
          }
          setSubmitError(res.error || 'تعذر تسليم الاختبار، يرجى المحاولة مرة أخرى.');
          return false;
        }

        setGradeResult(res);
        markSubmitted(exam.id);
        setIsAutoSubmitted(Boolean(res.autoSubmitted ?? isAuto));
        setSubmissionTime(formatCairoTime(new Date()));
        setSubmitError(null);
        setView('result');
        return true;
      } catch {
        if (isAuto && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
          continue;
        }
        setSubmitError('حدث خطأ في الاتصال بالخادم، يرجى إعادة المحاولة.');
        return false;
      }
    }
    return false;
  }, [exam.id]);

  const handleFinishExam = useCallback(async (
    answersToSubmit: Record<string, string>,
    isAuto: boolean = false
  ): Promise<boolean> => {
    if (isSubmittingRef.current) {
      return false;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      return await submitWithRetry(answersToSubmit, isAuto, isAuto ? 3 : 1);
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  }, [submitWithRetry]);

  if (view === 'result' && gradeResult) {
    return (
      <div className="w-full min-h-[100dvh] bg-[#f8fafc] text-slate-900 flex flex-col justify-start sm:justify-center items-center p-3 sm:p-6 lg:p-8">
        <ExamResultView
          exam={exam}
          result={gradeResult}
          isAutoSubmitted={isAutoSubmitted}
          submissionTime={submissionTime}
          initialReview={initialReview}
        />
      </div>
    );
  }

  return (
    <ExamSession
      exam={exam}
      isSubmitting={isSubmitting}
      submitError={submitError}
      onFinishExam={handleFinishExam}
    />
  );
}
