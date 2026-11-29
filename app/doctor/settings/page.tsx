import Link from 'next/link';
import { Settings, ArrowRight } from 'lucide-react';
import { requireInstructor } from '@/server/auth/requireAuth';

export const metadata = {
  title: 'الإعلانات والإعدادات | بوابة أعضاء هيئة التدريس',
};

export default async function DoctorSettingsPage() {
  const instructor = await requireInstructor();

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-gradient-to-l from-[#172554] to-blue-900 rounded-2xl p-5 sm:p-6 text-white shadow-lg flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center">
            <Settings className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h1 className="text-lg sm:text-2xl font-extrabold">الإعلانات والإعدادات</h1>
            <p className="text-xs sm:text-sm text-blue-100">
              إعدادات الحساب وإرسال الإعلانات الأكاديمية — {instructor.instructorProfile.fullName}
            </p>
          </div>
        </div>

        <Link
          href="/doctor"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-50"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة للرئيسية</span>
        </Link>
      </div>

      <div className="bg-white rounded-2xl p-6 border border-slate-200 text-sm text-slate-700 font-medium">
        سيتم تفعيل إعلانات المقررات وتغيير كلمة المرور في المرحلة الخامسة.
      </div>
    </div>
  );
}
