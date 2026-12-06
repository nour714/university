'use client';

import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Plus,
  FileText,
  Image as ImageIcon,
  Video,
  Link2,
  Trash2,
  Edit3,
  Archive,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  X,
  Upload,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { InstructorCourseContentItem, InstructorCourseDetail } from '@/types/instructor';
import {
  createMaterialAction,
  updateMaterialAction,
  toggleArchiveMaterialAction,
  deleteMaterialAction,
  reorderMaterialsAction,
} from '@/app/doctor/courses/actions';
import { CustomSelect } from '@/components/ui/CustomSelect';

interface CourseContentManagerProps {
  course: InstructorCourseDetail;
}

type FilterTab = 'all' | 'file' | 'video' | 'image' | 'link' | 'archived';
type MaterialType = 'file' | 'image' | 'video' | 'link';

function formatBytesLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function CourseContentManager({ course }: CourseContentManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<InstructorCourseContentItem[]>(course.contents);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InstructorCourseContentItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<InstructorCourseContentItem | null>(null);

  // Form fields
  const [formType, setFormType] = useState<MaterialType>('file');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formExternalUrl, setFormExternalUrl] = useState('');
  const [formDuration, setFormDuration] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const filteredItems = useMemo(() => {
    if (activeTab === 'archived') {
      return items.filter((item) => item.isArchived);
    }
    const activeOnly = items.filter((item) => !item.isArchived);
    if (activeTab === 'all') return activeOnly;
    return activeOnly.filter((item) => item.type === activeTab);
  }, [items, activeTab]);

  const activeItems = useMemo(() => items.filter((i) => !i.isArchived), [items]);
  const archivedCount = useMemo(() => items.filter((i) => i.isArchived).length, [items]);

  const openAddModal = () => {
    setFormType('file');
    setFormTitle('');
    setFormDescription('');
    setFormExternalUrl('');
    setFormDuration('');
    setSelectedFile(null);
    setFormError('');
    setIsAddOpen(true);
  };

  const openEditModal = (item: InstructorCourseContentItem) => {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormDescription(item.description || '');
    setFormExternalUrl(item.externalUrl || '');
    setFormDuration(item.duration || '');
    setFormError('');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (formTitle.trim().length < 2) {
      setFormError('يرجى إدخال عنوان المحتوى (حرفان على الأقل).');
      return;
    }

    setSubmitting(true);
    try {
      let storageKey: string | undefined;
      let format: string | undefined;
      let sizeLabel = '';

      if (formType === 'file' || formType === 'image') {
        if (!selectedFile) {
          setFormError('يرجى اختيار ملف لرفعه.');
          setSubmitting(false);
          return;
        }

        const presignRes = await fetch('/api/doctor/uploads/presign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseId: course.id,
            filename: selectedFile.name,
            contentType: selectedFile.type,
            sizeBytes: selectedFile.size,
          }),
        });

        const presignData = await presignRes.json();
        if (!presignRes.ok) {
          setFormError(presignData.error || 'تعذر تجهيز رابط الرفع.');
          setSubmitting(false);
          return;
        }

        if (presignData.mode === 'r2' && presignData.uploadUrl) {
          const putRes = await fetch(presignData.uploadUrl, {
            method: 'PUT',
            headers: {
              'Content-Type': presignData.contentType,
            },
            body: selectedFile,
          });
          if (!putRes.ok) {
            setFormError('فشل رفع الملف إلى وحدة التخزين السحابية.');
            setSubmitting(false);
            return;
          }
        }

        storageKey = presignData.objectKey;
        format = presignData.format;
        sizeLabel = formatBytesLabel(selectedFile.size);
      } else {
        if (!formExternalUrl.trim().startsWith('https://')) {
          setFormError('يجب أن يبدأ الرابط الخارجي بـ https://');
          setSubmitting(false);
          return;
        }
        format = formType === 'video' ? 'MP4' : 'LINK';
      }

      const res = await createMaterialAction({
        courseId: course.id,
        title: formTitle.trim(),
        description: formDescription.trim(),
        type: formType,
        format,
        sizeLabel,
        duration: formType === 'video' ? formDuration.trim() : undefined,
        storageKey,
        externalUrl: formType === 'video' || formType === 'link' ? formExternalUrl.trim() : undefined,
      });

      if (!res.success || !res.contentId) {
        setFormError(res.error || 'تعذر حفظ المحتوى.');
        return;
      }

      const newItem: InstructorCourseContentItem = {
        id: res.contentId,
        courseId: course.id,
        title: formTitle.trim(),
        description: formDescription.trim() || null,
        type: formType,
        format: format || 'PDF',
        sizeLabel: sizeLabel || '-',
        duration: formType === 'video' ? formDuration.trim() || null : null,
        dateLabel: new Date().toISOString().slice(0, 10),
        storageKey: storageKey || null,
        externalUrl:
          formType === 'video' || formType === 'link' ? formExternalUrl.trim() : null,
        sortOrder: items.length + 1,
        isArchived: false,
        uploadedAt: new Date().toISOString(),
      };

      setItems((prev) => [...prev, newItem]);
      setIsAddOpen(false);
      setBanner({
        type: 'success',
        text: `تم نشر "${newItem.title}" وإشعار ${res.notifiedStudentsCount ?? 0} طالب مسجل بالمقرر.`,
      });
      router.refresh();
    } catch {
      setFormError('حدث خطأ غير متوقع أثناء إضافة المحتوى.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setFormError('');

    if (formTitle.trim().length < 2) {
      setFormError('يرجى إدخال عنوان صالح للمحتوى.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await updateMaterialAction({
        courseId: course.id,
        contentId: editingItem.id,
        title: formTitle.trim(),
        description: formDescription.trim(),
        duration: editingItem.type === 'video' ? formDuration.trim() : undefined,
        externalUrl:
          editingItem.type === 'video' || editingItem.type === 'link'
            ? formExternalUrl.trim()
            : undefined,
      });

      if (!res.success) {
        setFormError(res.error || 'تعذر تحديث المحتوى.');
        return;
      }

      setItems((prev) =>
        prev.map((item) =>
          item.id === editingItem.id
            ? {
                ...item,
                title: formTitle.trim(),
                description: formDescription.trim() || null,
                duration: editingItem.type === 'video' ? formDuration.trim() || null : null,
                externalUrl:
                  editingItem.type === 'video' || editingItem.type === 'link'
                    ? formExternalUrl.trim()
                    : item.externalUrl,
              }
            : item
        )
      );
      setEditingItem(null);
      setBanner({ type: 'success', text: 'تم تحديث بيانات المحتوى بنجاح.' });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleArchive = async (item: InstructorCourseContentItem) => {
    const nextArchived = !item.isArchived;
    const res = await toggleArchiveMaterialAction(course.id, item.id, nextArchived);
    if (!res.success) {
      setBanner({ type: 'error', text: res.error || 'تعذر تغيير حالة الأرشفة.' });
      return;
    }
    setItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, isArchived: nextArchived } : x))
    );
    setBanner({
      type: 'success',
      text: nextArchived ? 'تمت أرشفة المحتوى وإخفاؤه عن الطلاب.' : 'تمت استعادة المحتوى للطلاب.',
    });
    router.refresh();
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setSubmitting(true);
    try {
      const res = await deleteMaterialAction(course.id, deletingItem.id);
      if (!res.success) {
        setBanner({ type: 'error', text: res.error || 'تعذر حذف المحتوى.' });
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== deletingItem.id));
      setBanner({ type: 'success', text: `تم حذف "${deletingItem.title}" نهائياً.` });
      setDeletingItem(null);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleMove = async (itemId: string, direction: -1 | 1) => {
    const idx = activeItems.findIndex((i) => i.id === itemId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeItems.length) return;

    const reordered = [...activeItems];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const prevItems = items;
    const updatedActive = reordered.map((item, i) => ({ ...item, sortOrder: i + 1 }));
    const archivedList = items.filter((i) => i.isArchived);
    setItems([...updatedActive, ...archivedList]);

    try {
      const res = await reorderMaterialsAction(
        course.id,
        updatedActive.map((i) => i.id)
      );
      if (!res.success) {
        setItems(prevItems);
        setBanner({ type: 'error', text: res.error || 'تعذر حفظ الترتيب الجديد.' });
      }
    } catch {
      setItems(prevItems);
      setBanner({ type: 'error', text: 'حدث خطأ في الاتصال بالخادم أثناء حفظ الترتيب.' });
    }
  };

  const getTypeBadge = (type: MaterialType) => {
    switch (type) {
      case 'file':
        return {
          label: 'ملف PDF',
          icon: FileText,
          cls: 'bg-blue-50 text-blue-800 border-blue-200',
        };
      case 'image':
        return {
          label: 'صورة / مخطط',
          icon: ImageIcon,
          cls: 'bg-purple-50 text-purple-800 border-purple-200',
        };
      case 'video':
        return {
          label: 'تسجيل فيديو',
          icon: Video,
          cls: 'bg-rose-50 text-rose-800 border-rose-200',
        };
      case 'link':
        return {
          label: 'رابط مرجعي',
          icon: Link2,
          cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        };
    }
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-l from-[#172554] via-blue-900 to-indigo-950 p-5 sm:p-6 text-white shadow-lg">
        <div
          className="absolute -left-10 -bottom-10 w-48 h-48 rounded-full bg-blue-500/10 blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href="/doctor/courses"
                className="group inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-900 text-xs font-bold shadow-sm transition-all active:scale-95"
              >
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                <span>مقرراتي</span>
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 border border-blue-400/25 px-3 py-1 text-xs font-bold text-blue-100">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{course.code}</span>
              </span>
              <span className="text-xs text-blue-100/85 font-semibold">
                {course.enrolledCount === 0
                  ? 'لا يوجد طلاب مسجلون'
                  : course.enrolledCount === 1
                    ? 'طالب واحد مسجل'
                    : course.enrolledCount === 2
                      ? 'طالبان مسجلان'
                      : course.enrolledCount <= 10
                        ? `${course.enrolledCount} طلاب مسجلين`
                        : `${course.enrolledCount} طالباً مسجلاً`}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold truncate">{course.title}</h1>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white hover:bg-slate-50 active:scale-95 text-slate-900 text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer transition-all shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>إضافة محتوى جديد</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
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

      {/* Filter Tabs */}
      <div className="relative overflow-hidden">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar pe-6">
          {[
            { id: 'all', label: `الكل (${activeItems.length})` },
            { id: 'file', label: 'ملفات PDF' },
            { id: 'video', label: 'فيديوهات' },
            { id: 'image', label: 'صور ومخططات' },
            { id: 'link', label: 'روابط' },
            { id: 'archived', label: `المؤرشفة (${archivedCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as FilterTab)}
              className={`px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/20'
                  : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#f8fafc] to-transparent"
          aria-hidden="true"
        />
      </div>

      {/* Materials List */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-200/90 shadow-xs text-center space-y-2">
          <p className="text-sm font-bold text-slate-800">لا يوجد محتوى في هذا التصنيف حالياً</p>
          <p className="text-xs text-slate-600">
            يمكنك إضافة محاضرات PDF أو صور أو روابط فيديو وروابط مرجعية جديدة.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const meta = getTypeBadge(item.type);
            const TypeIcon = meta.icon;
            const activeIdx = activeItems.findIndex((x) => x.id === item.id);

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl p-4 sm:p-5 border shadow-xs transition-all duration-200 hover:shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  item.isArchived ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200/90 hover:border-blue-400'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${meta.cls}`}>
                    <TypeIcon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${meta.cls}`}>
                        {item.format}
                      </span>
                      {item.sizeLabel && item.sizeLabel !== '-' && (
                        <span className="text-[11px] text-slate-600 font-semibold">{item.sizeLabel}</span>
                      )}
                      {item.duration && (
                        <span className="text-[11px] text-slate-600 font-semibold">{item.duration}</span>
                      )}
                      {item.isArchived && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                          مؤرشف
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 break-words">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  {!item.isArchived && activeTab === 'all' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleMove(item.id, -1)}
                        disabled={activeIdx <= 0}
                        className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        title="تحريك لأعلى"
                        aria-label={`تحريك ${item.title} لأعلى`}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(item.id, 1)}
                        disabled={activeIdx < 0 || activeIdx >= activeItems.length - 1}
                        className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        title="تحريك لأسفل"
                        aria-label={`تحريك ${item.title} لأسفل`}
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  <a
                    href={
                      item.externalUrl
                        ? item.externalUrl
                        : `/api/files/download?contentId=${item.id}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-[44px] min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 inline-flex items-center justify-center gap-1 text-xs font-bold"
                    title="معاينة"
                    aria-label={`معاينة ${item.title}`}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>

                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 flex items-center justify-center cursor-pointer"
                    title="تعديل"
                    aria-label={`تعديل ${item.title}`}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleArchive(item)}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-amber-50 text-slate-700 hover:text-amber-700 flex items-center justify-center cursor-pointer"
                    title={item.isArchived ? 'استعادة' : 'أرشفة'}
                    aria-label={item.isArchived ? `استعادة ${item.title}` : `أرشفة ${item.title}`}
                  >
                    {item.isArchived ? <RotateCcw className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeletingItem(item)}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer"
                    title="حذف"
                    aria-label={`حذف ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ADD MATERIAL MODAL */}
      {isAddOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="addMaterialTitle"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
          >
            <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200/90 animate-slideIn">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 id="addMaterialTitle" className="text-lg font-extrabold text-slate-900">
                إضافة محتوى تعليمي جديد
              </h2>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق نافذة الإضافة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label htmlFor="materialType" className="block text-xs font-bold text-slate-700 mb-1.5">
                  نوع المحتوى
                </label>
                <CustomSelect
                  id="materialType"
                  value={formType}
                  onChange={(val) => {
                    setFormType(val as MaterialType);
                    setSelectedFile(null);
                    setFormError('');
                  }}
                  options={[
                    { value: 'file', label: 'محاضرة / شيت (PDF حتى 25MB)', icon: <FileText className="w-4 h-4" /> },
                    { value: 'image', label: 'صورة / مخطط توضيحي (PNG, JPG, WEBP حتى 5MB)', icon: <ImageIcon className="w-4 h-4" /> },
                    { value: 'video', label: 'تسجيل فيديو (رابط HTTPS خارجي)', icon: <Video className="w-4 h-4" /> },
                    { value: 'link', label: 'رابط مرجعي خارجي (HTTPS)', icon: <Link2 className="w-4 h-4" /> },
                  ]}
                />
              </div>

              <div>
                <label htmlFor="materialTitle" className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان المحتوى <span className="text-rose-500">*</span>
                </label>
                <input
                  id="materialTitle"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: المحاضرة 04 - الشبكات العصبية"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                />
              </div>

              <div>
                <label htmlFor="materialDesc" className="block text-xs font-bold text-slate-700 mb-1.5">
                  وصف مختصر
                </label>
                <textarea
                  id="materialDesc"
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="ملخص لمحتوى المحاضرة أو المرجع..."
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                />
              </div>

              {(formType === 'file' || formType === 'image') && (
                <div>
                  <label htmlFor="materialFile" className="block text-xs font-bold text-slate-700 mb-1.5">
                    اختيار الملف <span className="text-rose-500">*</span>
                  </label>
                  <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-300">
                    <input
                      id="materialFile"
                      type="file"
                      accept={formType === 'file' ? 'application/pdf' : 'image/png,image/jpeg,image/webp'}
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="w-full text-base sm:text-sm text-slate-700"
                    />
                  </div>
                </div>
              )}

              {(formType === 'video' || formType === 'link') && (
                <>
                  <div>
                    <label htmlFor="materialUrl" className="block text-xs font-bold text-slate-700 mb-1.5">
                      الرابط الخارجي (HTTPS) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="materialUrl"
                      type="url"
                      dir="ltr"
                      required
                      value={formExternalUrl}
                      onChange={(e) => setFormExternalUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                    />
                  </div>

                  {formType === 'video' && (
                    <div>
                      <label htmlFor="materialDuration" className="block text-xs font-bold text-slate-700 mb-1.5">
                        مدة الفيديو (اختياري)
                      </label>
                      <input
                        id="materialDuration"
                        type="text"
                        dir="ltr"
                        value={formDuration}
                        onChange={(e) => setFormDuration(e.target.value)}
                        placeholder="45:00"
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                      />
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span>{submitting ? 'جارٍ النشر...' : 'حفظ ونشر للطلاب'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* EDIT MATERIAL MODAL */}
      {editingItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="editMaterialTitle"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
          >
            <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200/90 animate-slideIn">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 id="editMaterialTitle" className="text-lg font-extrabold text-slate-900">
                تعديل بيانات المحتوى
              </h2>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق نافذة التعديل"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                {formError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label htmlFor="editTitle" className="block text-xs font-bold text-slate-700 mb-1.5">
                  العنوان
                </label>
                <input
                  id="editTitle"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                />
              </div>

              <div>
                <label htmlFor="editDesc" className="block text-xs font-bold text-slate-700 mb-1.5">
                  الوصف
                </label>
                <textarea
                  id="editDesc"
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                />
              </div>

              {(editingItem.type === 'video' || editingItem.type === 'link') && (
                <div>
                  <label htmlFor="editUrl" className="block text-xs font-bold text-slate-700 mb-1.5">
                    الرابط الخارجي (HTTPS)
                  </label>
                  <input
                    id="editUrl"
                    type="url"
                    dir="ltr"
                    value={formExternalUrl}
                    onChange={(e) => setFormExternalUrl(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                  />
                </div>
              )}

              {editingItem.type === 'video' && (
                <div>
                  <label htmlFor="editDuration" className="block text-xs font-bold text-slate-700 mb-1.5">
                    مدة الفيديو
                  </label>
                  <input
                    id="editDuration"
                    type="text"
                    dir="ltr"
                    value={formDuration}
                    onChange={(e) => setFormDuration(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 font-medium"
                  />
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deleteMaterialTitle"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn"
          >
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200/90 space-y-4 animate-slideIn">
            <h2 id="deleteMaterialTitle" className="text-lg font-extrabold text-slate-900">
              تأكيد حذف المحتوى
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              هل أنت متأكد من حذف <strong>{deletingItem.title}</strong> نهائياً؟ لا يمكن التراجع عن هذه العملية.
            </p>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={submitting}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'جارٍ الحذف...' : 'نعم، حذف نهائياً'}
              </button>
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-4 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
