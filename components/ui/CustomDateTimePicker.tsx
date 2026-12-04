'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { Calendar, Clock, ChevronRight, ChevronLeft, ChevronDown } from 'lucide-react';

interface CustomDateTimePickerProps {
  id?: string;
  value: string; // Format: "YYYY-MM-DDTHH:mm"
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  triggerClassName?: string;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const ARABIC_WEEKDAYS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseLocalDateTime(val: string): Date | null {
  if (!val) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(val.trim());
  if (!match) return null;
  const [, y, m, d, hh, mm] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toLocalDateTimeString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`;
}

function formatArabicDisplay(date: Date): string {
  const day = date.getDate();
  const month = ARABIC_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'م' : 'ص';
  const hours12 = hours24 % 12 || 12;
  const mins = pad2(date.getMinutes());
  return `${day} ${month} ${year} — ${pad2(hours12)}:${mins} ${period}`;
}

export function CustomDateTimePicker({
  id,
  value,
  onChange,
  disabled = false,
  placeholder = 'اختر التاريخ والوقت...',
  triggerClassName,
}: CustomDateTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const parsedValue = useMemo(() => parseLocalDateTime(value), [value]);
  const [viewYear, setViewYear] = useState(() => (parsedValue ?? new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parsedValue ?? new Date()).getMonth());

  // Sync calendar view when opened
  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) {
      const refDate = parsedValue ?? new Date();
      setViewYear(refDate.getFullYear());
      setViewMonth(refDate.getMonth());
    }
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { day: number; monthOffset: -1 | 0 | 1 }[] = [];
    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      cells.push({ day: daysInPrevMonth - i, monthOffset: -1 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, monthOffset: 0 });
    }
    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      cells.push({ day: d, monthOffset: 1 });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const activeDate = parsedValue ?? new Date();
  const currentHours24 = activeDate.getHours();
  const isPM = currentHours24 >= 12;
  const currentHour12 = currentHours24 % 12 || 12;
  const currentMinute = activeDate.getMinutes();

  const today = new Date();

  const updateDatePart = (year: number, month: number, day: number) => {
    const next = new Date(activeDate);
    next.setFullYear(year, month, day);
    onChange(toLocalDateTimeString(next));
  };

  const updateTimePart = (hour12: number, minute: number, pm: boolean) => {
    const next = new Date(activeDate);
    let h24 = hour12 % 12;
    if (pm) h24 += 12;
    next.setHours(h24, minute, 0, 0);
    onChange(toLocalDateTimeString(next));
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSetNow = () => {
    const now = new Date();
    now.setSeconds(0, 0);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onChange(toLocalDateTimeString(now));
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={
          triggerClassName ??
          `w-full h-11 px-3.5 rounded-xl bg-slate-50 border text-right flex items-center justify-between gap-2 transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 ${
            disabled
              ? 'opacity-60 cursor-not-allowed border-slate-200'
              : isOpen
                ? 'bg-white border-blue-600 ring-2 ring-blue-100 shadow-sm cursor-pointer'
                : 'border-slate-200 hover:bg-slate-100/70 hover:border-slate-300 cursor-pointer'
          }`
        }
      >
        <div className="flex items-center gap-2 truncate">
          <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="text-base sm:text-sm font-bold text-slate-800 truncate">
            {parsedValue ? formatArabicDisplay(parsedValue) : placeholder}
          </span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-600 transition-transform duration-200 shrink-0 ${
            isOpen ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="اختيار التاريخ والوقت"
          className="absolute z-50 top-full mt-1.5 start-0 w-[min(calc(100vw-2rem),420px)] bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-900/10 p-3.5 sm:p-4 animate-fadeIn space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-3.5">
            {/* Calendar Grid */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-2.5">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="الشهر السابق"
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="text-xs sm:text-sm font-extrabold text-[#172554]">
                  {ARABIC_MONTHS[viewMonth]} {viewYear}
                </span>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="الشهر التالي"
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center mb-1">
                {ARABIC_WEEKDAYS.map((w) => (
                  <span key={w} className="text-[11px] font-bold text-slate-500 py-1">
                    {w}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {calendarDays.map((cell, idx) => {
                  const cellDate = new Date(viewYear, viewMonth + cell.monthOffset, cell.day);
                  const isCurrentMonth = cell.monthOffset === 0;
                  const isSelected =
                    parsedValue !== null &&
                    cellDate.getFullYear() === parsedValue.getFullYear() &&
                    cellDate.getMonth() === parsedValue.getMonth() &&
                    cellDate.getDate() === parsedValue.getDate();
                  const isToday =
                    cellDate.getFullYear() === today.getFullYear() &&
                    cellDate.getMonth() === today.getMonth() &&
                    cellDate.getDate() === today.getDate();

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (!isCurrentMonth) {
                          setViewYear(cellDate.getFullYear());
                          setViewMonth(cellDate.getMonth());
                        }
                        updateDatePart(
                          cellDate.getFullYear(),
                          cellDate.getMonth(),
                          cellDate.getDate()
                        );
                      }}
                      className={`h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-xs font-extrabold'
                          : isToday
                            ? 'border border-blue-300 bg-blue-50/70 text-blue-700 hover:bg-blue-100'
                            : isCurrentMonth
                              ? 'text-slate-700 hover:bg-slate-100'
                              : 'text-slate-400 hover:bg-slate-50'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time Selector */}
            <div className="sm:w-36 sm:border-s sm:border-slate-100 sm:ps-3 flex flex-col justify-between gap-2.5 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#172554]">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                <span>الوقت</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {/* Minutes column (in RTL: right is minutes or hours — let's label clearly) */}
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 text-center mb-1">
                    ساعة
                  </span>
                  <div className="max-h-36 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200/80 p-1 space-y-0.5 no-scrollbar">
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => updateTimePart(h, currentMinute, isPM)}
                        className={`w-full py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          currentHour12 === h
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                        }`}
                      >
                        {pad2(h)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-[10px] font-bold text-slate-500 text-center mb-1">
                    دقيقة
                  </span>
                  <div className="max-h-36 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200/80 p-1 space-y-0.5 no-scrollbar">
                    {Array.from({ length: 60 }, (_, m) => m).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateTimePart(currentHour12, m, isPM)}
                        className={`w-full py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          currentMinute === m
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                        }`}
                      >
                        {pad2(m)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* AM / PM Segmented Toggle */}
              <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => updateTimePart(currentHour12, currentMinute, false)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                    !isPM
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ص
                </button>
                <button
                  type="button"
                  onClick={() => updateTimePart(currentHour12, currentMinute, true)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                    isPM
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  م
                </button>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={handleSetNow}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
            >
              الآن / اليوم
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
            >
              تأكيد
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
