'use client';

import { useState, useEffect } from 'react';
import { StudentProfile } from '@/types/student';

let cachedProfile: StudentProfile | null = null;
let inFlightPromise: Promise<StudentProfile | null> | null = null;

export function clearCachedProfile(): void {
  cachedProfile = null;
  inFlightPromise = null;
}

export function useStudentProfile() {
  const [student, setStudent] = useState<StudentProfile | null>(cachedProfile);
  const [loading, setLoading] = useState<boolean>(!cachedProfile);

  useEffect(() => {
    let mounted = true;
    if (cachedProfile) {
      return;
    }

    if (!inFlightPromise) {
      inFlightPromise = fetch('/api/student/profile')
        .then((res) => {
          if (res.status === 401) {
            cachedProfile = null;
            return null;
          }
          if (res.status === 403) {
            cachedProfile = null;
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/account/change-password')) {
              window.location.replace('/account/change-password');
            }
            return null;
          }
          if (!res.ok) {
            cachedProfile = null;
            return null;
          }
          return res.json();
        })
        .then((data) => {
          if (data?.mustChangePassword) {
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/account/change-password')) {
              window.location.replace('/account/change-password');
            }
            return null;
          }
          if (data?.student) {
            cachedProfile = data.student;
            return data.student as StudentProfile;
          }
          return null;
        })
        .catch(() => null)
        .finally(() => {
          inFlightPromise = null;
        });
    }

    inFlightPromise
      .then((profile) => {
        if (mounted && profile) {
          setStudent(profile);
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  return { student, loading };
}
