'use server';

import 'server-only';
import { requireStudent } from '@/server/auth/requireAuth';
import {
  listNotificationsForStudent,
  markNotificationReadForStudent,
  markAllNotificationsReadForStudent,
  deleteNotificationForStudent,
} from '@/server/notifications/service';
import { AcademicNotification } from '@/types/notification';

export async function listNotificationsAction(): Promise<AcademicNotification[]> {
  const student = await requireStudent();
  return listNotificationsForStudent(student.accountId);
}

export async function markNotificationReadAction(id: string): Promise<void> {
  const student = await requireStudent();
  await markNotificationReadForStudent(student.accountId, id);
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const student = await requireStudent();
  await markAllNotificationsReadForStudent(student.accountId);
}

export async function deleteNotificationAction(id: string): Promise<void> {
  const student = await requireStudent();
  await deleteNotificationForStudent(student.accountId, id);
}
