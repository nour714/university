'use server';

import 'server-only';
import { z } from 'zod';
import { appSql } from '@/lib/db/app.server';
import { requireStudent } from '@/server/auth/requireAuth';
import { checkRateLimit } from '@/server/security/rateLimit';
import { logger } from '@/lib/log';

const SupportTicketSchema = z.object({
  category: z.enum(['technical', 'academic', 'codes', 'inquiry', 'complaint', 'code', 'exam', 'account', 'other']),
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(10, 'تفاصيل التذكرة يجب أن لا تقل عن 10 أحرف').max(2000),
  priority: z.enum(['low', 'medium', 'normal', 'high', 'urgent']).optional(),
});

export async function submitSupportTicketAction(
  category: string,
  subject: string,
  message: string,
  priority?: string
): Promise<{ success: boolean; ticketNo?: string; error?: string }> {
  const student = await requireStudent();

  const parsed = SupportTicketSchema.safeParse({ category, subject, message, priority });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'البيانات المدخلة غير صالحة' };
  }

  // Rate limit: 5 tickets per hour per student
  const rateLimit = await checkRateLimit(student.accountId, 'ticket', 5, 3600);
  if (!rateLimit.allowed) {
    return { success: false, error: 'تم تجاوز الحد الأقصى لإرسال تذاكر الدعم (5 تذاكر في الساعة). يرجى المحاولة لاحقاً.' };
  }

  // Map category aliases to database enum if needed
  let dbCategory = parsed.data.category;
  if (dbCategory === 'code') dbCategory = 'codes';
  if (dbCategory === 'exam') dbCategory = 'academic';
  if (dbCategory === 'account') dbCategory = 'technical';
  if (dbCategory === 'other') dbCategory = 'inquiry';

  let dbPriority: 'low' | 'medium' | 'high' = 'medium';
  if (parsed.data.priority === 'low') dbPriority = 'low';
  else if (parsed.data.priority === 'high' || parsed.data.priority === 'urgent') dbPriority = 'high';

  try {
    const [ticket] = await appSql`
      INSERT INTO public.academic_support_tickets (
        student_id, category, subject, message, status, priority
      ) VALUES (
        ${student.accountId}, ${dbCategory}, ${parsed.data.subject},
        ${parsed.data.message}, 'open', ${dbPriority}
      ) RETURNING ticket_no;
    `;

    await appSql`
      INSERT INTO public.academic_notifications (
        student_id, title, message, type, action_url, action_label
      ) VALUES (
        ${student.accountId},
        'تم استلام تذكرة الدعم بنجاح',
        ${'تم تسجيل تذكرتك رقم ' + ticket.ticket_no + ' وسيقوم فريق الدعم بمراجعتها والتواصل معك.'},
        'system',
        '/settings',
        'عرض التذكرة'
      )
    `;

    return { success: true, ticketNo: ticket.ticket_no };
  } catch (err) {
    logger.error('Failed to submit support ticket:', err);
    return { success: false, error: 'حدث خطأ أثناء حفظ التذكرة. يرجى المحاولة لاحقاً.' };
  }
}
