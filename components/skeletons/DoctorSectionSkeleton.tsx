import { Skeleton } from '@/components/ui/Skeleton';

export function DoctorSectionSkeleton() {
  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-gradient-to-l from-[#172554] via-blue-900 to-indigo-950 rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-lg">
        <div className="space-y-2.5">
          <Skeleton variant="dark" className="h-6 w-40 rounded-full" />
          <Skeleton variant="dark" className="h-7 w-56 rounded-xl" />
          <Skeleton variant="dark" className="h-4 w-72 max-w-full rounded-md" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-4 w-28 rounded-md" />
            </div>
            <Skeleton className="h-6 w-3/4 rounded-lg" />
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              <Skeleton className="h-7 w-20 rounded-xl" />
              <Skeleton className="h-7 w-20 rounded-xl" />
              <Skeleton className="h-7 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
