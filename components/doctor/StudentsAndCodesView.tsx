'use client';

import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  Users,
  KeyRound,
  Download,
  Plus,
  Search,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Sparkles,
} from 'lucide-react';
import {
  GeneratedCourseCodeItem,
  InstructorCourseCodeTrackingRow,
  InstructorCourseSummary,
  InstructorEnrolledStudentRow,
} from '@/types/instructor';
import { sanitizeCsvCell } from '@/lib/instructor/csvExport';
import {
  generateCodesBatchAction,
  revokeCourseCodeAction,
} from '@/app/doctor/students/actions';
import { CustomSelect } from '@/components/ui/CustomSelect';

interface StudentsAndCodesViewProps {
  courses: InstructorCourseSummary[];
  initialStudents: InstructorEnrolledStudentRow[];
  initialCodes: InstructorCourseCodeTrackingRow[];
}

export function StudentsAndCodesView({
  courses,
  initialStudents,
  initialCodes,
}: StudentsAndCodesViewProps) {
  const router = useRouter();
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.id || '');
  const [batchCourseId, setBatchCourseId] = useState<string>(courses[0]?.id || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'students' | 'codes'>('codes');

  const [codes, setCodes] = useState<InstructorCourseCodeTrackingRow[]>(initialCodes);
  const [batchCount, setBatchCount] = useState('5');
  const [generating, setGenerating] = useState(false);
  const [generatedBatch, setGeneratedBatch] = useState<GeneratedCourseCodeItem[] | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<InstructorCourseCodeTrackingRow | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!revokeTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !revokingId) setRevokeTarget(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [revokeTarget, revokingId]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialStudents.filter((s) => {
      if (selectedCourseId && s.courseId !== selectedCourseId) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [initialStudents, selectedCourseId, searchQuery]);

  const filteredCodes = useMemo(() => {
    return codes.filter((c) => !selectedCourseId || c.courseId === selectedCourseId);
  }, [codes, selectedCourseId]);

  const handleGenerateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const targetCourseId = batchCourseId || selectedCourseId || courses[0]?.id || '';
    if (!targetCourseId) {
      setBanner({ type: 'error', text: 'يرجى اختيار المقرر أولاً.' });
      return;
    }
    const countNum = Number(batchCount);
    if (!Number.isInteger(countNum) || countNum < 1 || countNum > 100) {
      setBanner({ type: 'error', text: 'يجب أن يكون عدد الأكواد بين 1 و 100 كود.' });
      return;
    }

    setGenerating(true);
    try {
      const res = await generateCodesBatchAction({
        courseId: targetCourseId,
        count: countNum,
      });

      if (!res.success || !res.codes) {
        setBanner({ type: 'error', text: res.error || 'تعذر توليد دفعة الأكواد.' });
        return;
      }

      setGeneratedBatch(res.codes);
      const newTrackingRows: InstructorCourseCodeTrackingRow[] = res.codes.map((item) => ({
        id: item.id,
        courseId: targetCourseId,
        courseCode: item.courseCode,
        maskedCode: item.maskedCode,
        receiptNumber: item.receiptNumber,
        semester: 'الفصل الدراسي الأول 2026/2027',
        isRedeemed: false,
        redeemedByName: null,
        redeemedByCode: null,
        redeemedAt: null,
        createdAt: new Date().toISOString(),
      }));
      setCodes((prev) => [...newTrackingRows, ...prev]);
      setBanner({
        type: 'success',
        text: `تم توليد ${res.codes.length} كود وصول بنجاح. احفظ ملف CSV الآن لأن الأكواد النصية تظهر مرة واحدة فقط.`,
      });
      router.refresh();
    } catch {
      setBanner({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء توليد الأكواد.' });
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadGeneratedCsv = () => {
    if (!generatedBatch || generatedBatch.length === 0) return;
    const header = ['المقرر', 'كود التفعيل (يُطبع مرة واحدة)', 'رقم الإيصال']
      .map((h) => sanitizeCsvCell(h))
      .join(',');
    const body = generatedBatch.map((c) =>
      [c.courseCode, c.code, c.receiptNumber].map((v) => sanitizeCsvCell(v)).join(',')
    );
    const csv = `\uFEFF${[header, ...body].join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `generated-codes-${generatedBatch[0].courseCode}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRevokeCode = async (row: InstructorCourseCodeTrackingRow) => {
    setBanner(null);
    setRevokingId(row.id);
    try {
      const res = await revokeCourseCodeAction(row.courseId, row.id);
      if (!res.success) {
        setBanner({ type: 'error', text: res.error || 'تعذر إلغاء الكود.' });
        return;
      }
      setCodes((prev) => prev.filter((c) => c.id !== row.id));
      setBanner({ type: 'success', text: `تم إلغاء الكود ${row.maskedCode} بنجاح.` });
      setRevokeTarget(null);
      router.refresh();
    } catch {
      setBanner({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء إلغاء الكود.' });
    } finally {
      setRevokingId(null);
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
              <span>إدارة التسجيل وأكواد الوصول</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-300 shrink-0" />
              <span>الطلاب والأكواد</span>
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/85 mt-0.5">
              متابعة الطلاب المسجلين (للقراءة فقط) وإصدار أكواد الوصول لمقرراتك
            </p>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-2 animate-slideIn ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Course Filter & Tab Switch */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-3">
        <div className="flex-1">
          <label htmlFor="courseFilterSelect" className="block text-xs font-bold text-slate-700 mb-1">
            تصفية حسب المقرر
          </label>
          <CustomSelect
            id="courseFilterSelect"
            value={selectedCourseId}
            onChange={(val) => {
              setSelectedCourseId(val);
              if (val) setBatchCourseId(val);
            }}
            options={[
              { value: '', label: `كافة المقررات المسندة (${courses.length})` },
              ...courses.map((c) => ({
                value: c.id,
                label: c.title,
                badge: c.code,
              })),
            ]}
          />
        </div>

        <div className="relative overflow-hidden">
          <div className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl overflow-x-auto no-scrollbar pe-6">
            <button
              type="button"
              onClick={() => setActiveTab('codes')}
              className={`min-h-[44px] px-4 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                activeTab === 'codes'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              <span>أكواد المقررات ({filteredCodes.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('students')}
              className={`min-h-[44px] px-4 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                activeTab === 'students'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>كشف الطلاب ({filteredStudents.length})</span>
            </button>
          </div>
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-white to-transparent sm:hidden"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* CODES TAB */}
      {activeTab === 'codes' && (
        <div className="space-y-5">
          {/* Batch Code Generator Card */}
          <form
            onSubmit={handleGenerateBatch}
            className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-extrabold text-[#172554]">
                  توليد دفعة أكواد وصول جديدة
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  تُحفظ الأكواد مشفرة بـ HMAC-SHA256 وتظهر القيم الأصلية مرة واحدة فقط عند التوليد.
                </p>
              </div>

              <a
                href={`/api/doctor/codes/export${selectedCourseId ? `?courseId=${encodeURIComponent(selectedCourseId)}` : ''}`}
                className="min-h-[44px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>تصدير سجل التتبع CSV</span>
              </a>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
              <div className="flex-1">
                <label htmlFor="batchCourse" className="block text-xs font-bold text-slate-700 mb-1">
                  المقرر المستهدف
                </label>
                <CustomSelect
                  id="batchCourse"
                  value={batchCourseId || courses[0]?.id || ''}
                  onChange={setBatchCourseId}
                  options={courses.map((c) => ({
                    value: c.id,
                    label: c.title,
                    badge: c.code,
                  }))}
                />
              </div>

              <div className="w-full sm:w-40">
                <label htmlFor="batchCountInput" className="block text-xs font-bold text-slate-700 mb-1">
                  عدد الأكواد (1–100)
                </label>
                <input
                  id="batchCountInput"
                  type="number"
                  min={1}
                  max={100}
                  value={batchCount}
                  onChange={(e) => setBatchCount(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-bold"
                />
              </div>

              <button
                type="submit"
                disabled={generating || courses.length === 0}
                className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>توليد الأكواد</span>
              </button>
            </div>
          </form>

          {/* One-Time Plaintext Display */}
          {generatedBatch && generatedBatch.length > 0 && (
            <div className="bg-amber-50 rounded-2xl p-5 border border-amber-300 space-y-3 animate-slideIn">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-sm font-extrabold text-amber-950">
                    الأكواد المولّدة حديثاً (تظهر لمرة واحدة فقط)
                  </h3>
                  <p className="text-xs text-amber-900">
                    قم بتصديرها كملف CSV الآن لطباعتها وتوزيعها على الطلاب.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadGeneratedCsv}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>تنزيل الأكواد للطباعة (CSV)</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {generatedBatch.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-white border border-amber-200 flex items-center justify-between gap-2"
                  >
                    <code dir="ltr" className="text-xs sm:text-sm font-mono font-extrabold text-[#172554]">
                      {item.code}
                    </code>
                    <span className="text-[11px] font-bold text-slate-600">{item.courseCode}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Tracking Table */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs">
            <h3 className="text-sm sm:text-base font-extrabold text-[#172554] mb-3">
              سجل تتبع الأكواد
            </h3>

            {filteredCodes.length === 0 ? (
              <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-600">
                لا توجد أكواد مصدرة لهذا المقرر حتى الآن.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-extrabold text-slate-600">
                      <th className="py-3 px-3">المقرر</th>
                      <th className="py-3 px-3">الكود المقنّع</th>
                      <th className="py-3 px-3">الحالة</th>
                      <th className="py-3 px-3">الطالب المفعّل</th>
                      <th className="py-3 px-3">تاريخ التفعيل</th>
                      <th className="py-3 px-3">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {filteredCodes.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3 font-extrabold text-[#172554] whitespace-nowrap">
                          {row.courseCode}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-800 whitespace-nowrap" dir="ltr">
                          {row.maskedCode}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              row.isRedeemed
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {row.isRedeemed ? 'مُفعَّل' : 'متاح'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-800 font-bold whitespace-nowrap">
                          {row.redeemedByName
                            ? `${row.redeemedByName} (${row.redeemedByCode || ''})`
                            : '—'}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {row.redeemedAt
                            ? new Date(row.redeemedAt).toLocaleDateString('ar-EG')
                            : '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {!row.isRedeemed ? (
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(row)}
                              disabled={revokingId === row.id}
                              className="min-h-[44px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>إلغاء</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500 font-semibold">مستخدم</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STUDENTS ROSTER TAB (READ-ONLY) */}
      {activeTab === 'students' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الطالب أو الرقم الأكاديمي أو البريد..."
              aria-label="بحث في قائمة الطلاب"
              className="w-full h-11 ps-10 pe-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
            />
          </div>

          {filteredStudents.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-600">
              لا يوجد طلاب مسجلون مطابقون لخيارات التصفية.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-extrabold text-slate-600">
                    <th className="py-3 px-3">اسم الطالب</th>
                    <th className="py-3 px-3">الرقم الأكاديمي</th>
                    <th className="py-3 px-3">المقرر</th>
                    <th className="py-3 px-3">القسم / المستوى</th>
                    <th className="py-3 px-3">تاريخ التفعيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {filteredStudents.map((s) => (
                    <tr key={s.enrollmentId} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {s.fullName}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {s.studentCode}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-lg bg-[#172554] text-white text-xs font-extrabold">
                          {s.courseCode}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        {s.department} • {s.level}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(s.activatedAt).toLocaleDateString('ar-EG')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* REVOKE CODE CONFIRMATION MODAL (Portaled to document.body) */}
      {revokeTarget && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="revokeCodeModalTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200/90 space-y-4 animate-slideIn"
            dir="rtl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="revokeCodeModalTitle" className="text-lg font-extrabold text-slate-900">
                تأكيد إلغاء كود الوصول
              </h2>
              <button
                type="button"
                disabled={Boolean(revokingId)}
                onClick={() => setRevokeTarget(null)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-50"
                aria-label="إغلاق نافذة التأكيد"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              هل أنت متأكد من إلغاء الكود{' '}
              <span className="font-mono font-bold text-slate-900" dir="ltr">
                {revokeTarget.maskedCode}
              </span>{' '}
              الخاص بمقرر <strong>{revokeTarget.courseCode}</strong>؟ لن يتمكن أي طالب من استخدامه بعد الإلغاء.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(revokingId)}
                onClick={() => handleRevokeCode(revokeTarget)}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {revokingId === revokeTarget.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>تأكيد الإلغاء</span>
              </button>
              <button
                type="button"
                disabled={Boolean(revokingId)}
                onClick={() => setRevokeTarget(null)}
                className="px-4 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                تراجع
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
