'use server';

import 'server-only';
import { revalidatePath } from 'next/cache';
import { requireInstructorApi } from '@/server/auth/requireAuth';
import { sendCourseAnnouncement } from '@/server/instructor/announcementsService';
import { toSafeErrorMessage } from '@/lib/errors';

export async function sendCourseAnnouncementAction(input: {
  courseId: string;
  title: string;
  body: string;
}): Promise<{
  success: boolean;
  notifiedStudentsCount?: number;
  error?: string;
}> {
  try {
    const instructor = await requireInstructorApi();
    const res = await sendCourseAnnouncement(instructor.accountId, input);
    revalidatePath('/doctor/settings');
    return {
      success: true,
      notifiedStudentsCount: res.notifiedStudentsCount,
    };
  } catch (err) {
    return { success: false, error: toSafeErrorMessage(err) };
  }
}
