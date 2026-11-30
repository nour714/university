'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  BookOpen,
  Users,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Calendar,
  TrendingUp,
} from 'lucide-react';
import { InstructorDashboardData, InstructorProfile } from '@/types/instructor';

const emptySubscribe = () => () => {};

function formatArabicUnit(count: number, singular: string, dual: string, plural: string): string {
  if (count === 1) return singular;
  if (count === 2) return dual;
  if (count >= 3 && count <= 10) return plural;
  return singular;
}

interface DoctorDashboardViewProps {
  instructor: InstructorProfile;
  dashboard: InstructorDashboardData;
}

export function DoctorDashboardView({ instructor, dashboard }: DoctorDashboardViewProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  let formattedDate = 'الفصل الدراسي الأول';
  if (isClient) {
    try {
      formattedDate = new Intl.DateTimeFormat('ar-EG', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date());
    } catch {
      formattedDate = 'الفصل الدراسي الأول';
    }
  }

  const stats = [
    {
      id: 'courses',
      title: 'المقررات المسندة',
      value: dashboard.assignedCoursesCount,
      unit: formatArabicUnit(dashboard.assignedCoursesCount, 'مقرر دراسي', 'مقرران دراسيان', 'مقررات دراسية'),
      badge: 'نطاق الإشراف',
      badgeColor: 'bg-blue-500/10 text-blue-800 border-blue-300/60',
      icon: BookOpen,
      iconColor: 'from-blue-600 to-indigo-700 text-white shadow-blue-500/30',
      borderHover: 'hover:border-blue-400/80',
      note: 'مقررات مفعلة في الفصل الحالي',
    },
    {
      id: 'students',
      title: 'إجمالي الطلاب المسجلين',
      value: dashboard.totalEnrolledStudents,
      unit: formatArabicUnit(dashboard.totalEnrolledStudents, 'طالب نشط', 'طالبان نشطان', 'طلاب نشطين'),
      badge: 'أكواد مفعّلة',
      badgeColor: 'bg-emerald-500/10 text-emerald-800 border-emerald-300/60',
      icon: Users,
      iconColor: 'from-emerald-500 to-teal-700 text-white shadow-emerald-500/30',
      borderHover: 'hover:border-emerald-400/80',
      note: 'طلاب لديهم وصول لمقرراتك',
    },
    {
      id: 'exams',
      title: 'الامتحانات النشطة والقادمة',
      value: dashboard.activeOrUpcomingExamsCount,
      unit: formatArabicUnit(dashboard.activeOrUpcomingExamsCount, 'اختبار منشور', 'اختباران منشوران', 'اختبارات منشورة'),
      badge: 'تقييمات جارية',
      badgeColor: 'bg-amber-500/10 text-amber-800 border-amber-300/60',
      icon: ClipboardCheck,
      iconColor: 'from-amber-400 to-amber-600 text-white shadow-amber-500/30',
      borderHover: 'hover:border-amber-400/80',
      note: 'اختبارات متاحة أو مجدولة',
    },
    {
      id: 'submissions',
      title: 'إجمالي تسليمات الطلاب',
      value: dashboard.totalSubmissionsCount,
      unit: formatArabicUnit(dashboard.totalSubmissionsCount, 'تسليم مرصود', 'تسليمان مرصودان', 'تسليمات مرصودة'),
      badge: 'نتائج معتمدة',
      badgeColor: 'bg-purple-500/10 text-purple-800 border-purple-300/60',
      icon: FileCheck2,
      iconColor: 'from-purple-600 to-violet-700 text-white shadow-purple-500/30',
      borderHover: 'hover:border-purple-400/80',
      note: 'مصححة آلياً في مقرراتك',
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn pb-4">
      {/* Hero Banner */}
      <section
        aria-label="ملف عضو هيئة التدريس"
        className="relative overflow-hidden rounded-[28px] sm:rounded-[36px] bg-gradient-to-br from-[#0b1329] via-[#172554] to-[#1e1b4b] p-6 sm:p-8 lg:p-10 text-white shadow-2xl border border-blue-800/40"
      >
        <div
          className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-blue-500/20 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-amber-500/15 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        {/* Decorative Official College Logo Watermark */}
        <div className="absolute left-6 bottom-4 sm:bottom-6 w-36 h-36 sm:w-48 sm:h-48 opacity-20 pointer-events-none hidden md:block">
          <Image
            src="/logo.png"
            alt="شعار كلية الذكاء الاصطناعي"
            width={192}
            height={192}
            className="w-full h-full object-contain filter drop-shadow-[0_0_25px_rgba(59,130,246,0.5)]"
          />
        </div>

        <div className="relative z-10 space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-400/15 text-amber-300 border border-amber-400/30 backdrop-blur-xs">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              بوابة أعضاء هيئة التدريس • 2026/2027
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-200 border border-emerald-500/30">
              <GraduationCap className="w-3.5 h-3.5" />
              {instructor.department}
            </span>
          </div>

          <div>
            <p className="text-xs sm:text-sm font-medium text-blue-200/90 mb-1">
              مرحباً بكم في لوحة التحكم الأكاديمية لأعضاء هيئة التدريس
            </p>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-white tracking-tight leading-tight">
              {instructor.fullName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-xs sm:text-sm text-blue-200/80 pt-1">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <GraduationCap className="w-4 h-4 text-amber-400" />
              {instructor.title}
            </span>
            <span className="hidden sm:inline text-blue-400/50">•</span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-blue-300" />
              {formattedDate}
            </span>
          </div>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section aria-label="المؤشرات الأكاديمية للمقررات" className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base sm:text-lg font-extrabold text-[#172554] flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600" />
            ملخص الأداء والمقررات
          </h2>
          <span className="text-xs text-slate-700 font-medium">نطاق المقررات المملوكة فقط</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.id}
                className={`group relative bg-white/95 backdrop-blur-md rounded-[24px] p-5 sm:p-6 border border-slate-200/90 shadow-md shadow-slate-200/40 hover:shadow-xl transition-all duration-300 hover:-translate-y-1 ${stat.borderHover}`}
              >
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div
                    className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${stat.iconColor} flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform`}
                  >
                    <Icon className="w-6 h-6 stroke-[2.2]" />
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${stat.badgeColor} shrink-0`}
                  >
                    {stat.badge}
                  </span>
                </div>

                <p className="text-xs sm:text-sm font-bold text-slate-700 mb-1.5">{stat.title}</p>
                <div className="flex items-baseline gap-1.5 mb-2 flex-wrap">
                  <span className="text-2xl sm:text-3xl font-black text-[#172554]">
                    {stat.value}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-700">{stat.unit}</span>
                </div>

                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 text-[11px] text-slate-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span className="truncate">{stat.note}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Assigned Courses + Latest Submissions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Assigned Courses */}
        <section
          aria-label="المقررات المسندة"
          className="bg-white rounded-[24px] p-5 sm:p-6 border border-slate-200/90 shadow-md shadow-slate-200/40 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#172554]">مقرراتي الدراسية</h2>
            <Link
              href="/doctor/courses"
              className="group inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900 min-h-[44px] px-2 transition-colors"
            >
              <span>إدارة المحتوى</span>
              <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
            </Link>
          </div>

          {dashboard.courses.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-600">
              لا توجد مقررات مسندة حالياً إلى هذا الحساب.
            </div>
          ) : (
            <div className="space-y-3">
              {dashboard.courses.map((course) => (
                <div
                  key={course.id}
                  className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 hover:border-blue-300 hover:bg-white hover:shadow-sm transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#172554] text-white text-xs font-extrabold">
                        {course.code}
                      </span>
                      <span className="text-xs font-bold text-slate-600">
                        المستوى {course.level} • {course.semester}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                      {course.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700 shrink-0 flex-wrap">
                    <span className="px-2.5 py-1 rounded-xl bg-white border border-slate-200">
                      {course.enrolledCount} طالب
                    </span>
                    <span className="px-2.5 py-1 rounded-xl bg-white border border-slate-200">
                      {course.materialsCount} محتوى
                    </span>
                    <span className="px-2.5 py-1 rounded-xl bg-white border border-slate-200">
                      {course.publishedExamsCount} امتحان
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Latest Student Submissions */}
        <section
          aria-label="أحدث تسليمات الطلاب"
          className="bg-white rounded-[24px] p-5 sm:p-6 border border-slate-200/90 shadow-md shadow-slate-200/40 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#172554]">أحدث تسليمات الطلاب</h2>
            <Link
              href="/doctor/exams"
              className="group inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900 min-h-[44px] px-2 transition-colors"
            >
              <span>كل الامتحانات</span>
              <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-1 transition-transform" />
            </Link>
          </div>

          {dashboard.latestSubmissions.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
              <Clock className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm font-bold text-slate-700">لا توجد تسليمات طلاب بعد</p>
              <p className="text-xs text-slate-600">
                ستظهر أحدث محاولات الطلاب المصححة هنا فور بدء تسليم الامتحانات.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {dashboard.latestSubmissions.map((sub) => (
                <div
                  key={sub.submissionId}
                  className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 hover:border-blue-300 hover:bg-white hover:shadow-sm transition-all duration-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {sub.studentName}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      {sub.courseCode} • {sub.examTitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-extrabold text-[#172554]">
                      {sub.score} / {sub.totalMarks}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        sub.passed
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                      }`}
                    >
                      {sub.passed ? 'ناجح' : 'راسب'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
