'use server';

import 'server-only';
import { revalidatePath } from 'next/cache';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import {
  generateCourseCodesBatch,
  revokeUnusedCourseCode,
} from '@/server/instructor/studentsService';
import { GeneratedCourseCodeItem } from '@/types/instructor';
import { toSafeErrorMessage } from '@/lib/errors';

export async function generateCodesBatchAction(input: {
  courseId: string;
  count: number;
  semester?: string;
}): Promise<{
  success: boolean;
  codes?: GeneratedCourseCodeItem[];
  error?: string;
}> {
  try {
    const instructor = await requireInstructorApi();
    const res = await generateCourseCodesBatch(instructor.accountId, input);
    revalidatePath('/doctor/students');
    return { success: true, codes: res.codes };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function revokeCourseCodeAction(
  courseId: string,
  codeId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await revokeUnusedCourseCode(instructor.accountId, courseId, codeId);
    revalidatePath('/doctor/students');
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}
