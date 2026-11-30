'use server';

import 'server-only';
import { revalidatePath } from 'next/cache';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import {
  createInstructorExam,
  updateInstructorExam,
  extendExamEndDate,
  cancelInstructorExam,
  deleteInstructorExam,
} from '@/server/instructor/examsService';
import {
  getInstructorStudentAttempt,
  grantStudentExamRetake,
} from '@/server/instructor/resultsService';
import { InstructorStudentAttemptDetail } from '@/types/instructor';
import { toSafeErrorMessage } from '@/lib/errors';

export async function createExamAction(input: unknown): Promise<{
  success: boolean;
  examId?: string;
  notifiedStudentsCount?: number;
  error?: string;
}> {
  try {
    const instructor = await requireInstructorApi();
    const res = await createInstructorExam(instructor.accountId, input);
    revalidatePath('/doctor/exams');
    revalidatePath('/doctor');
    revalidatePath('/exams');
    return {
      success: true,
      examId: res.examId,
      notifiedStudentsCount: res.notifiedStudentsCount,
    };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function updateExamAction(
  examId: string,
  input: unknown
): Promise<{
  success: boolean;
  notifiedStudentsCount?: number;
  error?: string;
}> {
  try {
    const instructor = await requireInstructorApi();
    const res = await updateInstructorExam(instructor.accountId, examId, input);
    revalidatePath('/doctor/exams');
    revalidatePath(`/doctor/exams/${examId}/edit`);
    revalidatePath('/doctor');
    revalidatePath('/exams');
    return {
      success: true,
      notifiedStudentsCount: res.notifiedStudentsCount,
    };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function extendExamEndDateAction(
  examId: string,
  newEndDate: string
): Promise<{ success: boolean; endDate?: string; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    const res = await extendExamEndDate(instructor.accountId, examId, newEndDate);
    revalidatePath('/doctor/exams');
    revalidatePath(`/doctor/exams/${examId}/edit`);
    revalidatePath('/exams');
    return { success: true, endDate: res.endDate };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function cancelExamAction(
  examId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await cancelInstructorExam(instructor.accountId, examId);
    revalidatePath('/doctor/exams');
    revalidatePath(`/doctor/exams/${examId}/edit`);
    revalidatePath('/doctor');
    revalidatePath('/exams');
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function deleteExamAction(
  examId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await deleteInstructorExam(instructor.accountId, examId);
    revalidatePath('/doctor/exams');
    revalidatePath('/doctor');
    revalidatePath('/exams');
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function getStudentAttemptDetailAction(
  examId: string,
  submissionId: string
): Promise<{ success: true; detail: InstructorStudentAttemptDetail } | { success: false; error: string }> {
  try {
    const instructor = await requireInstructorApi();
    const detail = await getInstructorStudentAttempt(instructor.accountId, examId, submissionId);
    return { success: true, detail };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function grantExamRetakeAction(input: {
  examId: string;
  submissionId: string;
  reason: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await grantStudentExamRetake(instructor.accountId, input);
    revalidatePath(`/doctor/exams/${input.examId}/results`);
    revalidatePath('/doctor/exams');
    revalidatePath('/doctor');
    revalidatePath('/exams');
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}
