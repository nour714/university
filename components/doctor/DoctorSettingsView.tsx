'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Megaphone,
  Lock,
  LogOut,
  ArrowRight,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';
import { InstructorCourseSummary, InstructorProfile } from '@/types/instructor';
import { sendCourseAnnouncementAction } from '@/app/doctor/settings/actions';
import { changePasswordAction, logoutAction } from '@/app/auth/actions';
import { clearSession } from '@/lib/repos/sessionRepo';
import { useNotifications } from '@/context/NotificationContext';

interface DoctorSettingsViewProps {
  instructor: InstructorProfile;
  courses: InstructorCourseSummary[];
}

export function DoctorSettingsView({ instructor, courses }: DoctorSettingsViewProps) {
  const router = useRouter();
  const { resetAll } = useNotifications();

  // Announcement state
  const [courseId, setCourseId] = useState(courses[0]?.id || '');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSending, setAnnSending] = useState(false);
  const [annFeedback, setAnnFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [loggingOut, setLoggingOut] = useState(false);

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnFeedback(null);
    setAnnSending(true);
    try {
      const res = await sendCourseAnnouncementAction({
        courseId,
        title: annTitle,
        body: annBody,
      });

      if (!res.success) {
        setAnnFeedback({ type: 'error', text: res.error || 'تعذر إرسال الإعلان.' });
        return;
      }

      setAnnTitle('');
      setAnnBody('');
      setAnnFeedback({
        type: 'success',
        text: `تم إرسال الإعلان بنجاح إلى ${res.notifiedStudentsCount ?? 0} طالب مسجل بالمقرر.`,
      });
    } finally {
      setAnnSending(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwFeedback(null);
    if (newPassword !== confirmPassword) {
      setPwFeedback({ type: 'error', text: 'كلمة المرور الجديدة وتأكيدها غير متطابقين.' });
      return;
    }

    setPwSaving(true);
    try {
      const res = await changePasswordAction(currentPassword, newPassword);
      if (!res.success) {
        setPwFeedback({ type: 'error', text: res.error || 'تعذر تحديث كلمة المرور.' });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwFeedback({ type: 'success', text: 'تم تحديث كلمة المرور وتأمين الجلسة بنجاح.' });
    } finally {
      setPwSaving(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutAction();
    } finally {
      clearSession();
      resetAll();
      setLoggingOut(false);
      router.push('/login?reason=logged_out');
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
              <span>الإعلانات الأكاديمية وأمان الحساب</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-amber-300 shrink-0" />
              <span>الإعلانات والإعدادات</span>
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/85 mt-0.5">
              {instructor.fullName} • {instructor.title}
            </p>
          </div>

          <Link
            href="/doctor"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-50 transition-colors shadow-xs"
          >
            <ArrowRight className="w-4 h-4" />
            <span>الرئيسية</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Course Announcements Form */}
        <section className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center border border-blue-200">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#172554]">إرسال إعلان لطلاب المقرر</h2>
              <p className="text-xs text-slate-600">الحد الأقصى 5 إعلانات لكل مقرر في الساعة.</p>
            </div>
          </div>

          {annFeedback && (
            <div
              role={annFeedback.type === 'error' ? 'alert' : 'status'}
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 animate-slideIn ${
                annFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {annFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{annFeedback.text}</span>
            </div>
          )}

          <form onSubmit={handleSendAnnouncement} className="space-y-4">
            <div>
              <label htmlFor="announcementCourse" className="block text-xs font-bold text-slate-700 mb-1.5">
                المقرر الدراسي
              </label>
              <select
                id="announcementCourse"
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-bold"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="announcementTitle" className="block text-xs font-bold text-slate-700 mb-1.5">
                عنوان الإعلان <span className="text-rose-500">*</span>
              </label>
              <input
                id="announcementTitle"
                type="text"
                required
                minLength={3}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="مثال: موعد المحاضرة الإضافية ومناقشة المشروع"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
              />
            </div>

            <div>
              <label htmlFor="announcementBody" className="block text-xs font-bold text-slate-700 mb-1.5">
                نص الإعلان <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="announcementBody"
                rows={4}
                required
                minLength={5}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="اكتب نص الإعلان الموجه لطلاب المقرر..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
              />
            </div>

            <button
              type="submit"
              disabled={annSending || courses.length === 0}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {annSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>إرسال الإعلان للطلاب</span>
            </button>
          </form>
        </section>

        {/* 2. Password & Session Security */}
        <section className="space-y-6">
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#172554]">تغيير كلمة المرور</h2>
                  <p className="text-xs text-slate-600">تحديث آمن بتشفير Argon2id وتجديد الجلسة.</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label={showPass ? 'إخفاء كلمات المرور' : 'إظهار كلمات المرور'}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {pwFeedback && (
              <div
                role={pwFeedback.type === 'error' ? 'alert' : 'status'}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 animate-slideIn ${
                  pwFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {pwFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{pwFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label htmlFor="docCurrentPassword" className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور الحالية
                </label>
                <input
                  id="docCurrentPassword"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="docNewPassword" className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور الجديدة (10 أحرف على الأقل)
                </label>
                <input
                  id="docNewPassword"
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="docConfirmPassword" className="block text-xs font-bold text-slate-700 mb-1">
                  تأكيد كلمة المرور الجديدة
                </label>
                <input
                  id="docConfirmPassword"
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={10}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={pwSaving}
                className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs sm:text-sm font-extrabold shadow-sm shadow-blue-600/20 transition-all cursor-pointer disabled:opacity-60"
              >
                {pwSaving ? 'جارٍ التحديث...' : 'تحديث كلمة المرور'}
              </button>
            </form>
          </div>

          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-rose-200 shadow-xs flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">إنهاء الجلسة الحالية</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                تسجيل الخروج الآمن من بوابة أعضاء هيئة التدريس.
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-4 h-4 -scale-x-100" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
