'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { ChevronRight, ChevronLeft, Pause, Play } from 'lucide-react';

interface Slide {
  id: number;
  imageSrc: string;
  altText: string;
}

const SLIDES: Slide[] = [
  {
    id: 1,
    imageSrc: '/images/slide-1.jpg',
    altText: 'بوابة كلية الذكاء الاصطناعي - تسجيل الدخول إلى حسابك الأكاديمي',
  },
  {
    id: 2,
    imageSrc: '/images/slide-2.jpg',
    altText: 'تحديث وتعيين كلمة المرور الجديدة وتأمين الحساب',
  },
  {
    id: 3,
    imageSrc: '/images/slide-3.jpg',
    altText: 'تفعيل أكواد المقررات الدراسية والصلاحيات الأكاديمية',
  },
];

const AUTO_PLAY_INTERVAL = 4000; // 4 seconds auto-switch between slides

export function AuthCinematicShowcase() {
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isHoverOrFocusPaused, setIsHoverOrFocusPaused] = useState(false);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const isPaused = isHoverOrFocusPaused || isUserPaused;

  // Automatic slide switching (respects prefers-reduced-motion & manual/hover/focus pause - WCAG 2.2.2 AA)
  useEffect(() => {
    if (isPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const timer = setInterval(() => {
      setCurrentSlideIndex((prev) => (prev + 1) % SLIDES.length);
    }, AUTO_PLAY_INTERVAL);

    return () => clearInterval(timer);
  }, [isPaused]);

  // Manual navigation handlers
  const goToSlide = (idx: number) => {
    setCurrentSlideIndex(idx);
  };

  const nextSlide = () => {
    setCurrentSlideIndex((prev) => (prev + 1) % SLIDES.length);
  };

  const prevSlide = () => {
    setCurrentSlideIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  };

  return (
    <div 
      className="hidden lg:flex flex-1 relative overflow-hidden select-none group min-h-[460px] bg-slate-950 rounded-l-2xl sm:rounded-l-3xl"
      role="region"
      aria-label="عرض الصور الأكاديمي"
      onMouseEnter={() => setIsHoverOrFocusPaused(true)}
      onMouseLeave={() => setIsHoverOrFocusPaused(false)}
      onFocus={() => setIsHoverOrFocusPaused(true)}
      onBlur={() => setIsHoverOrFocusPaused(false)}
    >
      {/* ============================================================== */}
      {/* 1. CRYSTAL-CLEAR SLIDE IMAGES (SMOOTH CROSSFADE & EXACT FIT)  */}
      {/* ============================================================== */}
      <div className="absolute inset-0 overflow-hidden">
        {SLIDES.map((slide, idx) => {
          const isActive = idx === currentSlideIndex;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 ${
                isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              <Image
                src={slide.imageSrc}
                alt={slide.altText}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover object-center scale-100"
                loading={idx === 0 ? 'eager' : 'lazy'}
              />
            </div>
          );
        })}
      </div>

      {/* ============================================================== */}
      {/* 2. TOP FLOATING NAVIGATION ARROWS: ONE RIGHT, ONE LEFT         */}
      {/* ============================================================== */}
      {/* Right Navigation Arrow (أعلى اليمين) */}
      <div className="absolute top-4 right-5 z-20">
        <button
          type="button"
          onClick={prevSlide}
          className="w-10 h-10 rounded-full bg-slate-900/60 hover:bg-slate-900/90 text-white backdrop-blur-md border border-white/25 flex items-center justify-center transition-all cursor-pointer shadow-xl active:scale-90 hover:scale-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-400"
          title="الصورة السابقة"
          aria-label="الصورة السابقة"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Left Navigation Arrow (أعلى الشمال) */}
      <div className="absolute top-4 left-4 z-20">
        <button
          type="button"
          onClick={nextSlide}
          className="w-10 h-10 rounded-full bg-slate-900/60 hover:bg-slate-900/90 text-white backdrop-blur-md border border-white/25 flex items-center justify-center transition-all cursor-pointer shadow-xl active:scale-90 hover:scale-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-400"
          title="الصورة التالية"
          aria-label="الصورة التالية"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>

      {/* ============================================================== */}
      {/* 3. SUBTLE BOTTOM PILL INDICATORS (WCAG 2.2 AA 2.5.8 & 2.2.2)   */}
      {/* ============================================================== */}
      <div className="absolute bottom-4 inset-x-0 z-20 flex items-center justify-center gap-2 pointer-events-auto">
        <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/15 shadow-lg">
          <button
            type="button"
            onClick={() => setIsUserPaused((prev) => !prev)}
            className="min-w-6 min-h-6 rounded-full flex items-center justify-center text-white/80 hover:text-white cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400"
            title={isUserPaused ? 'تشغيل العرض التلقائي' : 'إيقاف العرض التلقائي'}
            aria-label={isUserPaused ? 'تشغيل العرض التلقائي' : 'إيقاف العرض التلقائي'}
            aria-pressed={isUserPaused}
          >
            {isUserPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          </button>
          {SLIDES.map((slide, idx) => {
            const isActive = idx === currentSlideIndex;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => goToSlide(idx)}
                className="min-w-6 min-h-6 flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400"
                title={`الانتقال إلى صورة ${idx + 1}`}
                aria-label={`الصورة ${idx + 1}`}
                aria-current={isActive ? 'true' : 'false'}
              >
                <span
                  aria-hidden="true"
                  className={`block transition-all duration-300 rounded-full ${
                    isActive
                      ? 'w-5 h-2 bg-gradient-to-r from-amber-400 to-blue-400'
                      : 'w-2 h-2 bg-white/45 hover:bg-white/80'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
