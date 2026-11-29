'use server';

import 'server-only';
import { revalidatePath } from 'next/cache';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import {
  createCourseMaterial,
  updateCourseMaterial,
  setCourseMaterialArchived,
  deleteCourseMaterial,
  reorderCourseMaterials,
} from '@/server/instructor/coursesService';
import { toSafeErrorMessage } from '@/lib/errors';

export async function createMaterialAction(input: {
  courseId: string;
  title: string;
  description?: string;
  type: 'file' | 'image' | 'video' | 'link';
  format?: string;
  sizeLabel?: string;
  duration?: string;
  storageKey?: string;
  externalUrl?: string;
}): Promise<{
  success: boolean;
  contentId?: string;
  notifiedStudentsCount?: number;
  error?: string;
}> {
  try {
    const instructor = await requireInstructorApi();
    const res = await createCourseMaterial(instructor.accountId, input);
    revalidatePath(`/doctor/courses/${input.courseId}`);
    revalidatePath('/doctor/courses');
    revalidatePath('/doctor');
    revalidatePath(`/courses/${input.courseId}`);
    revalidatePath('/courses');
    return {
      success: true,
      contentId: res.contentId,
      notifiedStudentsCount: res.notifiedStudentsCount,
    };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function updateMaterialAction(input: {
  courseId: string;
  contentId: string;
  title: string;
  description?: string;
  duration?: string;
  externalUrl?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await updateCourseMaterial(instructor.accountId, input);
    revalidatePath(`/doctor/courses/${input.courseId}`);
    revalidatePath(`/courses/${input.courseId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function toggleArchiveMaterialAction(
  courseId: string,
  contentId: string,
  archived: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await setCourseMaterialArchived(instructor.accountId, courseId, contentId, archived);
    revalidatePath(`/doctor/courses/${courseId}`);
    revalidatePath('/doctor/courses');
    revalidatePath(`/courses/${courseId}`);
    revalidatePath('/courses');
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function deleteMaterialAction(
  courseId: string,
  contentId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await deleteCourseMaterial(instructor.accountId, courseId, contentId);
    revalidatePath(`/doctor/courses/${courseId}`);
    revalidatePath('/doctor/courses');
    revalidatePath('/doctor');
    revalidatePath(`/courses/${courseId}`);
    revalidatePath('/courses');
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}

export async function reorderMaterialsAction(
  courseId: string,
  orderedIds: string[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const instructor = await requireInstructorApi();
    await reorderCourseMaterials(instructor.accountId, courseId, orderedIds);
    revalidatePath(`/doctor/courses/${courseId}`);
    revalidatePath(`/courses/${courseId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}
