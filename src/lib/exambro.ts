import { Capacitor } from '@capacitor/core';

/**
 * Mendeteksi apakah aplikasi berjalan dalam mode Exambro:
 * - Android APK (Capacitor.isNativePlatform() atau window.ExambroNative tersedia)
 * - Safe Exam Browser / SEB (User-Agent mengandung "SEB")
 *
 * Mengembalikan false jika dibuka di browser biasa (Chrome/Edge/Safari).
 */
export function isExambroMode(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    if (Capacitor.isNativePlatform()) {
      return true;
    }
  } catch {
    // ignore
  }

  const win = window as Window & {
    ExambroNative?: { isNative?: () => boolean };
  };

  if (win.ExambroNative) {
    if (typeof win.ExambroNative.isNative === 'function') {
      try {
        if (win.ExambroNative.isNative()) return true;
      } catch {
        return true;
      }
    } else {
      return true;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.userAgent) {
    if (/SEB/i.test(navigator.userAgent)) {
      return true;
    }
  }

  return false;
}
