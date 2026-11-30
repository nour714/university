'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  BookOpen,
  ClipboardCheck,
  Users,
  Settings,
  LogOut,
  ChevronRight,
  Sparkles,
  GraduationCap,
  User,
} from 'lucide-react';
import { InstructorProfile } from '@/types/instructor';
import { logoutAction } from '@/app/auth/actions';
import { clearSession } from '@/lib/repos/sessionRepo';
import { useNotifications } from '@/context/NotificationContext';

interface DoctorShellProps {
  instructor: InstructorProfile;
  children: React.ReactNode;
}

export function DoctorShell({ instructor, children }: DoctorShellProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const pathname = usePathname() || '/doctor';
  const router = useRouter();
  const { resetAll } = useNotifications();

  const navItems = [
    {
      title: 'الرئيسية',
      shortTitle: 'الرئيسية',
      href: '/doctor',
      icon: Home,
      isActive: pathname === '/doctor',
    },
    {
      title: 'مقرراتي',
      shortTitle: 'مقرراتي',
      href: '/doctor/courses',
      icon: BookOpen,
      isActive: pathname.startsWith('/doctor/courses'),
    },
    {
      title: 'الامتحانات',
      shortTitle: 'الامتحانات',
      href: '/doctor/exams',
      icon: ClipboardCheck,
      isActive: pathname.startsWith('/doctor/exams'),
    },
    {
      title: 'الطلاب والأكواد',
      shortTitle: 'الطلاب',
      href: '/doctor/students',
      icon: Users,
      isActive: pathname.startsWith('/doctor/students'),
    },
    {
      title: 'الإعلانات والإعدادات',
      shortTitle: 'الإعدادات',
      href: '/doctor/settings',
      icon: Settings,
      isActive: pathname.startsWith('/doctor/settings'),
    },
  ];

  const handleLogout = async () => {
    if (loggingOut) return;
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
    <div className="min-h-full flex flex-row bg-[#f8fafc] text-slate-900 w-full">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col items-start p-3.5 shrink-0 sticky top-0 h-screen select-none z-40">
        <div
          className={`h-full bg-[#172554] rounded-[38px] flex flex-col justify-between py-5 shadow-2xl border border-blue-900/60 relative overflow-hidden transition-[width] duration-300 ease-in-out ${
            isExpanded ? 'w-64 px-4' : 'w-[78px] px-3'
          }`}
        >
          {/* Top Logo & Expand Toggle */}
          <div className="w-full shrink-0 pb-3.5 border-b border-blue-900/60">
            <div className="flex items-center justify-between gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex-1 flex items-center gap-3 outline-hidden cursor-pointer text-right min-w-0 focus-visible:ring-2 focus-visible:ring-blue-400 rounded-2xl"
                title={isExpanded ? 'طي القائمة الجانبية' : 'فتح القائمة الجانبية'}
                aria-label={isExpanded ? 'طي القائمة الجانبية' : 'فتح القائمة الجانبية'}
                aria-expanded={isExpanded}
              >
                <div className="relative shrink-0 flex items-center justify-center">
                  {/* Luminous Glow Halo */}
                  <span
                    className="absolute -inset-1 rounded-full bg-gradient-to-tr from-blue-400/40 via-cyan-400/35 to-amber-300/30 blur-xs animate-pulse pointer-events-none"
                    aria-hidden="true"
                  />
                  {/* Wave Ripple Animation */}
                  <span
                    className="absolute inset-0 rounded-full bg-white/30 animate-white-wave pointer-events-none"
                    aria-hidden="true"
                  />
                  <div className="relative w-12 h-12 rounded-full bg-white/95 backdrop-blur-xs border-2 border-blue-300/80 flex items-center justify-center p-1.5 shrink-0 shadow-lg shadow-blue-500/25 ring-2 ring-blue-400/50 ring-offset-2 ring-offset-[#172554] hover:scale-105 hover:ring-blue-300 hover:shadow-[0_0_20px_rgba(56,189,248,0.5)] transition-all duration-300 overflow-hidden">
                    {!logoError ? (
                      <Image
                        src="/logo.png"
                        alt="شعار كلية الذكاء الاصطناعي - جامعة كفر الشيخ"
                        width={40}
                        height={40}
                        className="w-full h-full object-contain filter brightness-110 contrast-105 drop-shadow-[0_2px_6px_rgba(23,37,84,0.3)] select-none"
                        priority
                        onError={() => setLogoError(true)}
                      />
                    ) : (
                      <Sparkles className="w-5 h-5 text-amber-400 animate-pulse" />
                    )}
                  </div>
                </div>

                <div
                  className={`overflow-hidden transition-all duration-300 ease-in-out whitespace-nowrap min-w-0 ${
                    isExpanded
                      ? 'max-w-[145px] opacity-100 translate-x-0'
                      : 'max-w-0 opacity-0 translate-x-3 pointer-events-none'
                  }`}
                >
                  <span className="font-extrabold text-sm text-white tracking-tight block truncate">
                    كلية الذكاء الاصطناعي
                  </span>
                  <p className="text-[11px] text-amber-300 font-bold truncate mt-0.5">
                    بوابة أعضاء هيئة التدريس
                  </p>
                </div>
              </button>

              <div
                className={`overflow-hidden transition-all duration-300 ease-in-out shrink-0 ${
                  isExpanded ? 'max-w-8 opacity-100' : 'max-w-0 opacity-0 pointer-events-none'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="w-8 h-8 rounded-xl bg-blue-900/60 hover:bg-blue-800 text-blue-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-400"
                  title="طي القائمة"
                  aria-label="طي القائمة الجانبية"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Navigation Items */}
          <nav aria-label="قائمة تنقل عضو هيئة التدريس" className="flex-1 my-3.5 flex flex-col justify-start gap-2 w-full overflow-hidden">
            <div
              className={`overflow-hidden transition-all duration-300 ease-in-out whitespace-nowrap px-1 ${
                isExpanded ? 'max-h-6 opacity-100 mb-1' : 'max-h-0 opacity-0 mb-0 pointer-events-none'
              }`}
            >
              <p className="text-[10px] font-extrabold text-blue-300/80 uppercase tracking-wider">
                إدارة المقررات والتقييم
              </p>
            </div>

            {navItems.slice(0, 4).map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.href} className="w-full">
                  <Link
                    href={item.href}
                    aria-current={item.isActive ? 'page' : undefined}
                    className={`w-full h-12 rounded-2xl flex items-center transition-all duration-200 cursor-pointer overflow-hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      item.isActive
                        ? 'bg-blue-600 text-white font-bold shadow-lg shadow-blue-600/40 border border-blue-400/60'
                        : 'text-slate-200 hover:text-white hover:bg-blue-900/40 border border-transparent'
                    }`}
                    title={item.title}
                    aria-label={item.title}
                  >
                    <div className="w-12 h-12 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 stroke-[2.2]" />
                    </div>
                    <div
                      className={`flex-1 flex items-center justify-between overflow-hidden transition-all duration-300 ease-in-out whitespace-nowrap pe-3.5 ${
                        isExpanded
                          ? 'max-w-[165px] opacity-100 translate-x-0'
                          : 'max-w-0 opacity-0 translate-x-3 pointer-events-none'
                      }`}
                    >
                      <span className="text-sm font-bold truncate">{item.title}</span>
                      {item.isActive && (
                        <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
                      )}
                    </div>
                  </Link>
                </div>
              );
            })}
          </nav>

          {/* Bottom Instructor Status & Logout */}
          <div className="w-full shrink-0 pt-3 border-t border-blue-900/60 flex items-center justify-between overflow-hidden">
            <div
              className={`overflow-hidden transition-all duration-300 ease-in-out whitespace-nowrap text-right ${
                isExpanded ? 'max-w-[145px] opacity-100 ps-1' : 'max-w-0 opacity-0 pointer-events-none'
              }`}
            >
              <p className="text-xs font-bold text-white truncate">{instructor.fullName}</p>
              <p className="text-[10px] text-blue-200 truncate mt-0.5">{instructor.department}</p>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className={`min-h-[44px] min-w-[44px] h-11 rounded-xl flex items-center justify-center text-slate-200 hover:text-rose-300 hover:bg-rose-500/15 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-rose-400 transition-all cursor-pointer shrink-0 ${
                isExpanded ? 'w-11' : 'w-full'
              }`}
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج من بوابة أعضاء هيئة التدريس"
            >
              <LogOut className="w-5 h-5 -scale-x-100" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Floating Top Header */}
        <header className="sticky top-2 sm:top-3 z-40 mx-2.5 sm:mx-6 lg:mx-8 mb-2.5 sm:mb-3 transform-gpu">
          <div className="bg-white/95 backdrop-blur-md rounded-[26px] sm:rounded-[30px] border border-slate-200/90 shadow-md shadow-slate-200/50 px-3.5 sm:px-6 py-2.5 sm:py-3 min-h-[60px] sm:min-h-[66px] flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
              <Link
                href="/doctor"
                className="lg:hidden flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px]"
                title="الرئيسية - بوابة أعضاء هيئة التدريس"
                aria-label="الرئيسية - بوابة أعضاء هيئة التدريس"
              >
                <div className="relative w-9 h-9">
                  <Image
                    src="/logo.png"
                    alt="شعار كلية الذكاء الاصطناعي"
                    fill
                    className="object-contain"
                    priority
                  />
                </div>
              </Link>

              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-extrabold border border-blue-200/80 shadow-2xs">
                    <GraduationCap className="w-3 h-3 text-blue-600 shrink-0" />
                    <span>بوابة أعضاء هيئة التدريس</span>
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold border border-slate-200/80">
                    <Sparkles className="w-2.5 h-2.5 text-blue-600" />
                    <span>جامعة كفر الشيخ</span>
                  </span>
                </div>
                <h2 className="text-xs sm:text-base font-extrabold text-slate-800 tracking-tight truncate mt-0.5 leading-snug">
                  كلية الذكاء الاصطناعي
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Link
                href="/doctor/settings"
                className={`group min-w-[44px] min-h-[44px] w-11 h-11 rounded-full border flex items-center justify-center transition-all duration-200 active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  pathname.startsWith('/doctor/settings')
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/30'
                    : 'bg-slate-50 hover:bg-blue-50/80 text-slate-700 hover:text-blue-600 border-slate-200/90 shadow-2xs'
                }`}
                title="الإعلانات والإعدادات"
                aria-label="الإعلانات والإعدادات"
              >
                <Settings
                  className={`w-4.5 h-4.5 stroke-[2.2] transition-transform duration-700 ease-in-out group-hover:rotate-180 ${
                    pathname.startsWith('/doctor/settings')
                      ? 'text-white'
                      : 'text-slate-700 group-hover:text-blue-600'
                  }`}
                />
              </Link>

              <Link
                href="/doctor"
                className="flex items-center transition-all duration-200 cursor-pointer group outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 justify-center"
                title={`الملف الأكاديمي - ${instructor.fullName}`}
                aria-label={`الملف الشخصي: ${instructor.fullName} - ${instructor.title}`}
              >
                <div className="w-11 h-11 sm:w-10 sm:h-10 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center font-bold text-xs shadow-sm shadow-blue-600/20 group-hover:scale-105 group-hover:shadow-md group-hover:shadow-blue-600/30 group-focus-visible:scale-105 transition-all duration-200 ease-out shrink-0">
                  <User className="w-4.5 h-4.5 stroke-[2.5]" />
                </div>

                <div className="text-right hidden sm:flex flex-col max-w-0 opacity-0 overflow-hidden group-hover:max-w-[280px] group-hover:opacity-100 group-hover:ms-2.5 group-focus-within:max-w-[280px] group-focus-within:opacity-100 group-focus-within:ms-2.5 transition-all duration-200 ease-in-out whitespace-nowrap pointer-events-none group-hover:pointer-events-auto group-focus-within:pointer-events-auto">
                  <p className="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-blue-600 group-focus-within:text-blue-600 transition-colors leading-tight">
                    {instructor.fullName}
                  </p>
                  <p className="text-[10px] text-slate-500 font-medium mt-0.5 leading-tight">
                    {instructor.title}
                  </p>
                </div>
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="lg:hidden min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-rose-500"
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
              >
                <LogOut className="w-4.5 h-4.5 -scale-x-100" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-3 sm:p-6 lg:p-8 pb-28 sm:pb-24 lg:pb-8 max-w-7xl w-full mx-auto outline-hidden"
        >
          {children}
        </main>

        {/* Mobile Floating Bottom Navigation (5 sections, >=44x44px touch targets, 0 overflow on 360px) */}
        <nav
          aria-label="شريط التنقل السفلي لأعضاء هيئة التدريس"
          className="fixed bottom-3.5 inset-x-3 max-w-md mx-auto z-40 lg:hidden transform-gpu"
        >
          <div className="bg-[#172554]/95 backdrop-blur-md border border-blue-900/80 rounded-full px-2 py-1.5 shadow-2xl shadow-blue-950/70 grid grid-cols-5 items-center">
            {[navItems[1], navItems[2], navItems[0], navItems[3], navItems[4]].map((item, idx) => {
              const Icon = item.icon;
              const isCenterHome = idx === 2;
              if (isCenterHome) {
                return (
                  <div key={item.href} className="flex items-center justify-center">
                    <Link
                      href={item.href}
                      aria-current={item.isActive ? 'page' : undefined}
                      className="relative -mt-3.5 shrink-0 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-hidden rounded-full min-w-[44px] min-h-[44px]"
                      title={item.title}
                      aria-label={item.title}
                    >
                      <span
                        className="absolute inset-0 rounded-full bg-amber-400/40 animate-gold-wave pointer-events-none"
                        aria-hidden="true"
                      />
                      <div
                        className={`w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 border-2 border-amber-200 text-[#172554] flex items-center justify-center shadow-lg transition-all shrink-0 animate-gold-pulse ${
                          item.isActive
                            ? 'ring-4 ring-amber-300 shadow-amber-400/70 scale-105'
                            : 'ring-4 ring-[#172554] shadow-amber-500/35 active:scale-95'
                        }`}
                      >
                        <Icon className="w-6 h-6 stroke-[2.3] drop-shadow-2xs" />
                      </div>
                    </Link>
                  </div>
                );
              }

              return (
                <div key={item.href} className="flex items-center justify-center">
                  <Link
                    href={item.href}
                    aria-current={item.isActive ? 'page' : undefined}
                    className={`min-w-[44px] min-h-[44px] w-12 h-12 rounded-full flex flex-col items-center justify-center transition-all shrink-0 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:outline-hidden ${
                      item.isActive
                        ? 'bg-blue-600 text-white font-bold shadow-md shadow-blue-600/40 border border-blue-400/50'
                        : 'text-slate-200 hover:text-white active:scale-95'
                    }`}
                    title={item.title}
                    aria-label={item.title}
                  >
                    <Icon className="w-4.5 h-4.5 stroke-[2.2]" />
                    <span className="text-[9px] font-bold mt-0.5 leading-none truncate max-w-[46px]">
                      {item.shortTitle}
                    </span>
                  </Link>
                </div>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
