'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Megaphone,
  Lock,
  LogOut,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  Sparkles,
  ShieldCheck,
  KeyRound,
  BookOpen,
  Check,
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
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [loggingOut, setLoggingOut] = useState(false);
  const [activeTab, setActiveTab] = useState<'announcements' | 'security'>('announcements');

  // Password validation checks (minimum 10 characters)
  const hasMinLength = newPassword.length >= 10;
  const hasLetters = /[a-zA-Z\u0600-\u06FF]/.test(newPassword);
  const hasNumbers = /[0-9]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const getPasswordStrength = () => {
    if (!newPassword) {
      return { percent: 0, label: '', barColor: 'bg-slate-200', textColor: 'text-slate-600' };
    }
    let score = 0;
    if (hasMinLength) score++;
    if (hasLetters) score++;
    if (hasNumbers) score++;
    if (passwordsMatch) score++;

    if (score <= 1) {
      return { percent: 25, label: 'ضعيفة', barColor: 'bg-rose-500', textColor: 'text-rose-600' };
    }
    if (score <= 3) {
      return { percent: 65, label: 'جيدة ومقبولة', barColor: 'bg-amber-500', textColor: 'text-amber-600' };
    }
    return { percent: 100, label: 'قوية وممتازة', barColor: 'bg-emerald-500', textColor: 'text-emerald-600' };
  };

  const strength = getPasswordStrength();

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
    if (!currentPassword) {
      setPwFeedback({ type: 'error', text: 'يرجى كتابة كلمة المرور الحالية.' });
      return;
    }
    if (!hasMinLength || !hasLetters || !hasNumbers) {
      setPwFeedback({
        type: 'error',
        text: 'كلمة المرور الجديدة يجب أن تحتوي على 10 خانات على الأقل وتجمع بين الحروف والأرقام.',
      });
      return;
    }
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
    <div className="space-y-4 sm:space-y-6 animate-fadeIn pb-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-l from-[#172554] via-blue-900 to-indigo-950 p-5 sm:p-6 text-white shadow-lg">
        <div
          className="absolute -left-10 -bottom-10 w-48 h-48 rounded-full bg-blue-500/10 blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 border border-blue-400/25 px-3 py-1 text-xs font-bold text-blue-100 mb-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>الإعلانات الأكاديمية وأمان الحساب</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-amber-300 shrink-0" />
            <span>الإعلانات والإعدادات</span>
          </h1>
          <p className="text-xs sm:text-sm text-blue-100/85 mt-1 leading-relaxed">
            {instructor.fullName} • {instructor.title}
          </p>
        </div>
      </div>

      {/* Quick Account Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 font-medium">حالة الحساب</p>
            <p className="text-sm font-extrabold text-slate-800 truncate">{instructor.fullName}</p>
            <span className="text-[10px] font-bold text-emerald-700">عضو هيئة تدريس نشط</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 font-medium">المقررات المسندة</p>
            <p className="text-sm font-extrabold text-slate-800">
              {courses.length === 1 ? '1 مقرر دراسي' : `${courses.length} مقررات دراسية`}
            </p>
            <p className="text-[10px] text-slate-600 truncate">{instructor.department}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-medium">أمان كلمة السر</p>
            <p className="text-sm font-extrabold text-slate-800">مشفرة بـ Argon2id</p>
            <p className="text-[10px] text-slate-600">تدوير تلقائي للجلسة عند التحديث</p>
          </div>
        </div>
      </div>

      {/* Segmented Tabs Switcher (matching Student SettingsView) */}
      <div
        role="tablist"
        aria-label="خيارات الإعلانات والإعدادات"
        className="bg-slate-200/80 p-1 sm:p-1.5 rounded-2xl flex items-center gap-1 shadow-2xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'announcements'}
          onClick={() => setActiveTab('announcements')}
          className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 sm:py-3 px-3 min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            activeTab === 'announcements'
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Megaphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span>إعلانات المقررات</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'security'}
          onClick={() => setActiveTab('security')}
          className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 sm:py-3 px-3 min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            activeTab === 'security'
              ? 'bg-white text-blue-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span>تغيير كلمة السر</span>
        </button>
      </div>

      {/* TAB 1: Course Announcements Form */}
      {activeTab === 'announcements' && (
        <section className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-7 border border-slate-200/90 shadow-2xs space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#172554]">إرسال إعلان لطلاب المقرر</h2>
                <p className="text-xs text-slate-600">يصل الإعلان فوراً إلى إشعارات الطلاب المسجلين.</p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold border border-slate-200/80">
              حد 5 إعلانات / ساعة
            </span>
          </div>

          {annFeedback && (
            <div
              role={annFeedback.type === 'error' ? 'alert' : 'status'}
              className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 animate-slideIn ${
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
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-base sm:text-sm text-slate-900 font-bold transition-colors outline-none"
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
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-base sm:text-sm text-slate-900 font-medium transition-colors outline-none"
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
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-base sm:text-sm text-slate-900 font-medium transition-colors outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={annSending || courses.length === 0}
              className="w-full min-h-[44px] h-11 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm shadow-blue-600/20 transition-all cursor-pointer disabled:opacity-60"
            >
              {annSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>إرسال الإعلان للطلاب</span>
            </button>
          </form>
        </section>
      )}

      {/* TAB 2: Password & Session Security */}
      {activeTab === 'security' && (
        <section className="space-y-5 animate-fadeIn">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-7 border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#172554]">تغيير كلمة المرور</h2>
                <p className="text-xs text-slate-600">أدخل كلمة السر الحالية ثم اختر كلمة سر قوية.</p>
              </div>
            </div>

            {pwFeedback && (
              <div
                role={pwFeedback.type === 'error' ? 'alert' : 'status'}
                className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 animate-slideIn ${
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

            <form onSubmit={handleChangePassword} noValidate className="space-y-3.5">
              <div>
                <label htmlFor="docCurrentPassword" className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور الحالية <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="docCurrentPassword"
                    type={showCurrentPassword ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="أدخل كلمة المرور الحالية"
                    className="w-full h-11 px-3.5 pe-11 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-base sm:text-sm text-slate-900 transition-colors outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((v) => !v)}
                    className="absolute inset-y-0 end-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-800 cursor-pointer"
                    aria-label={showCurrentPassword ? 'إخفاء كلمة المرور الحالية' : 'إظهار كلمة المرور الحالية'}
                  >
                    {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="docNewPassword" className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور الجديدة <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="docNewPassword"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="10 خانات على الأقل (حروف وأرقام)"
                    className="w-full h-11 px-3.5 pe-11 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-base sm:text-sm text-slate-900 transition-colors outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute inset-y-0 end-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-800 cursor-pointer"
                    aria-label={showNewPassword ? 'إخفاء كلمة المرور الجديدة' : 'إظهار كلمة المرور الجديدة'}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="docConfirmPassword" className="block text-xs font-bold text-slate-700 mb-1">
                  تأكيد كلمة المرور الجديدة <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="docConfirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور الجديدة"
                    className="w-full h-11 px-3.5 pe-11 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-base sm:text-sm text-slate-900 transition-colors outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute inset-y-0 end-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-800 cursor-pointer"
                    aria-label={showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Live Strength Progress Bar */}
              {newPassword.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 animate-fadeIn">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-600">قوة كلمة المرور:</span>
                    <span className={`font-extrabold ${strength.textColor}`}>{strength.label}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${strength.barColor}`}
                      style={{ width: `${strength.percent}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                    <div className={`flex items-center gap-1 ${hasMinLength ? 'text-emerald-600 font-bold' : 'text-slate-600'}`}>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>10 خانات على الأقل</span>
                    </div>
                    <div className={`flex items-center gap-1 ${hasLetters ? 'text-emerald-600 font-bold' : 'text-slate-600'}`}>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>تحتوي على حروف</span>
                    </div>
                    <div className={`flex items-center gap-1 ${hasNumbers ? 'text-emerald-600 font-bold' : 'text-slate-600'}`}>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>تحتوي على أرقام</span>
                    </div>
                    <div className={`flex items-center gap-1 ${passwordsMatch ? 'text-emerald-600 font-bold' : 'text-slate-600'}`}>
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>تطابق الكلمتين</span>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={pwSaving}
                className="w-full min-h-[44px] h-11 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm shadow-blue-600/20 transition-all cursor-pointer disabled:opacity-60"
              >
                {pwSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جارٍ التحديث...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>تحديث كلمة المرور</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-rose-200/90 shadow-2xs flex items-center justify-between gap-3 flex-wrap">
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
              className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-4 h-4 -scale-x-100" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
