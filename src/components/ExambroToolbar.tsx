'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_EXIT_TOKEN, getExitToken } from '@/lib/exam-service';
import { isExambroMode } from '@/lib/exambro';

interface ExambroNativeInterface {
  isNative?: () => boolean;
  startAlarm?: (reason: string) => void;
  stopAlarm?: () => void;
  resetViolations?: () => void;
  isAlarmActive?: () => boolean;
  getViolationCount?: () => number;
  getLastViolationTime?: () => string;
  getLastViolationReason?: () => string;
  startLockTaskMode?: () => void;
  reloadPage?: () => void;
  exitApp?: () => void;
}

declare global {
  interface Window {
    ExambroNative?: ExambroNativeInterface;
    __exambroOnBackPressed?: () => void;
    __exambroOnViolation?: (count: number, time: string, reason: string) => void;
  }
}

const CACHED_EXIT_TOKEN_KEY = 'sipena_exambro_exit_token';
const EXAMBRO_VIOLATION_KEY = 'sipena_exambro_violation_state';

interface ViolationState {
  active: boolean;
  count: number;
  time: string;
  reason: string;
}

function getNativeBridge(): ExambroNativeInterface | null {
  if (typeof window === 'undefined') return null;
  if (window.ExambroNative && typeof window.ExambroNative.isNative === 'function') {
    return window.ExambroNative;
  }
  return null;
}

export function ExambroToolbar() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [exambroMode, setExambroMode] = useState(false);
  const [isNative, setIsNative] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Exit modal state
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [exitTokenInput, setExitTokenInput] = useState('');
  const [exitError, setExitError] = useState('');
  const [validatingExit, setValidatingExit] = useState(false);

  // Violation / Alarm overlay state
  const [violation, setViolation] = useState<ViolationState>({
    active: false,
    count: 0,
    time: '',
    reason: '',
  });
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [resetError, setResetError] = useState('');
  const [validatingReset, setValidatingReset] = useState(false);

  const webAudioRef = useRef<{
    ctx: AudioContext | null;
    osc: OscillatorNode | null;
    interval: ReturnType<typeof setInterval> | null;
  }>({ ctx: null, osc: null, interval: null });

  const cachedTokenRef = useRef<string>(DEFAULT_EXIT_TOKEN);
  const isExitingRef = useRef(false);

  const stopWebSiren = useCallback(() => {
    const state = webAudioRef.current;
    if (state.interval) {
      clearInterval(state.interval);
      state.interval = null;
    }
    if (state.osc) {
      try {
        state.osc.stop();
        state.osc.disconnect();
      } catch {
        // ignore
      }
      state.osc = null;
    }
    if (state.ctx) {
      try {
        state.ctx.close();
      } catch {
        // ignore
      }
      state.ctx = null;
    }
  }, []);

  const refreshExitTokenCache = useCallback(async (): Promise<string> => {
    try {
      const token = await getExitToken();
      if (token) {
        cachedTokenRef.current = token;
        try {
          localStorage.setItem(CACHED_EXIT_TOKEN_KEY, token);
        } catch {
          // ignore
        }
        return token;
      }
    } catch {
      // fall through to cached value
    }
    return cachedTokenRef.current || DEFAULT_EXIT_TOKEN;
  }, []);

  const verifySupervisorToken = useCallback(
    async (input: string): Promise<boolean> => {
      const cleanInput = input.trim().toUpperCase();
      if (!cleanInput) return false;

      let serverToken = cachedTokenRef.current;
      if (navigator.onLine) {
        serverToken = await refreshExitTokenCache();
      }
      return cleanInput === serverToken.trim().toUpperCase();
    },
    [refreshExitTokenCache]
  );

  // Persist violation banner state so reloading doesn't hide an active alarm
  const saveViolationState = useCallback((state: ViolationState) => {
    try {
      localStorage.setItem(EXAMBRO_VIOLATION_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, []);

  const performAuthorizedExit = useCallback(() => {
    isExitingRef.current = true;
    stopWebSiren();
    const cleared: ViolationState = { active: false, count: 0, time: '', reason: '' };
    setViolation(cleared);
    saveViolationState(cleared);
    setExitModalOpen(false);
    setExitTokenInput('');
    setExitError('');

    const native = getNativeBridge();
    if (native?.exitApp) {
      native.exitApp();
    } else {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      window.close();
    }
  }, [saveViolationState, stopWebSiren]);

  useEffect(() => {
    setMounted(true);
    const inExambro = isExambroMode();
    setExambroMode(inExambro);

    // Di website biasa: sembunyikan toolbar, jangan pasang listener visibilitychange / alarm
    if (!inExambro) {
      return;
    }

    const native = getNativeBridge();
    setIsNative(Boolean(native));
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    // Load cached exit token
    try {
      const saved = localStorage.getItem(CACHED_EXIT_TOKEN_KEY);
      if (saved && saved.trim()) {
        cachedTokenRef.current = saved.trim();
      }
    } catch {
      // ignore
    }

    // Fetch latest exit token from Supabase
    refreshExitTokenCache();

    // Restore active alarm state from native bridge or localStorage
    if (native) {
      const nativeAlarm = native.isAlarmActive?.() ?? false;
      if (nativeAlarm) {
        const next: ViolationState = {
          active: true,
          count: native.getViolationCount?.() ?? 1,
          time: native.getLastViolationTime?.() ?? new Date().toLocaleTimeString('id-ID'),
          reason:
            native.getLastViolationReason?.() ??
            'Meninggalkan aplikasi / mencoba keluar paksa',
        };
        setViolation(next);
        saveViolationState(next);
      }
    } else {
      try {
        const raw = localStorage.getItem(EXAMBRO_VIOLATION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as ViolationState;
          if (parsed?.active) {
            setViolation(parsed);
          }
        }
      } catch {
        // ignore
      }
    }

    const handleOnline = () => {
      setIsOnline(true);
      refreshExitTokenCache();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Native callbacks
    window.__exambroOnBackPressed = () => {
      setExitError('');
      setExitTokenInput('');
      setExitModalOpen(true);
    };

    window.__exambroOnViolation = (count: number, time: string, reason: string) => {
      const next: ViolationState = {
        active: true,
        count: Number(count) || 1,
        time: time || new Date().toLocaleTimeString('id-ID'),
        reason: reason || 'Meninggalkan aplikasi / berpindah jendela',
      };
      setViolation(next);
      saveViolationState(next);
    };

    // Reinforce native alarm on web visibilitychange when running inside Exambro APK
    const handleVisibilityChange = () => {
      if (isExitingRef.current) return;
      if (document.hidden) {
        const bridge = getNativeBridge();
        if (bridge?.startAlarm) {
          bridge.startAlarm('Beralih tab atau meminimalkan aplikasi ujian');
        }
      }
    };

    const handleAuthorizedExitEvent = () => {
      performAuthorizedExit();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('sipena-authorized-exit', handleAuthorizedExitEvent);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('sipena-authorized-exit', handleAuthorizedExitEvent);
      stopWebSiren();
    };
  }, [performAuthorizedExit, refreshExitTokenCache, saveViolationState, stopWebSiren]);

  const handleRefresh = () => {
    setRefreshing(true);
    const native = getNativeBridge();
    if (native?.reloadPage) {
      native.reloadPage();
    } else {
      window.location.reload();
    }
    setTimeout(() => setRefreshing(false), 1200);
  };

  const handleOpenExitModal = () => {
    setExitError('');
    setExitTokenInput('');
    setExitModalOpen(true);
  };

  const handleConfirmExit = async (e: React.FormEvent) => {
    e.preventDefault();
    setExitError('');
    setValidatingExit(true);
    try {
      const valid = await verifySupervisorToken(exitTokenInput);
      if (!valid) {
        setExitError('Token Keluar Pengawas salah! Hubungi pengawas ruang.');
        return;
      }

      performAuthorizedExit();
    } finally {
      setValidatingExit(false);
    }
  };

  const handleResetAlarm = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setValidatingReset(true);
    try {
      const valid = await verifySupervisorToken(resetTokenInput);
      if (!valid) {
        setResetError('Token Reset Pengawas salah!');
        return;
      }

      stopWebSiren();
      const native = getNativeBridge();
      native?.resetViolations?.();
      native?.startLockTaskMode?.();

      const cleared: ViolationState = { active: false, count: 0, time: '', reason: '' };
      setViolation(cleared);
      saveViolationState(cleared);
      setResetTokenInput('');
      setResetError('');
    } finally {
      setValidatingReset(false);
    }
  };

  // Di website biasa (browser normal): jangan render toolbar & jangan aktifkan alarm
  if (!mounted || !exambroMode) return null;
  if (!isNative && pathname?.startsWith('/admin')) return null;

  return (
    <>
      {/* Fixed Slim Floating Exambro Toolbar with Safe Area Padding */}
      <header
        aria-label="Toolbar Keamanan Exambro"
        className="fixed top-0 inset-x-0 z-[9990] bg-slate-950/95 backdrop-blur-md text-white border-b border-white/10 shadow-md safe-area-top safe-area-x"
      >
        <div className="h-11 px-3 sm:px-4 flex items-center justify-between gap-2">
          {/* Left: Connection indicator + subtle Exambro status */}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide border shrink-0 transition-colors ${
                isOnline
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                  : 'bg-rose-500/20 text-rose-300 border-rose-400/40 animate-pulse'
              }`}
            >
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isOnline ? 'Online' : 'Terputus'}</span>
            </span>

            {isNative && (
              <span className="hidden xs:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-200 border border-blue-400/25 text-[10px] font-semibold tracking-wide truncate">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>Mode Aman</span>
              </span>
            )}
          </div>

          {/* Right: Refresh + Red Exit (X) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              title="Muat ulang halaman"
              aria-label="Muat ulang halaman"
              className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-slate-100 text-[11px] font-bold transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin text-blue-300' : ''}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleOpenExitModal}
              title="Keluar Aplikasi (Perlu Token Pengawas)"
              aria-label="Keluar Aplikasi"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-rose-600 hover:bg-rose-500 active:scale-95 text-white shadow-sm shadow-rose-900/40 transition-all cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2.75]" />
            </button>
          </div>
        </div>
      </header>

      {/* Top Spacer matching toolbar height + notch/safe-area-inset-top */}
      <div className="safe-area-top shrink-0" aria-hidden="true">
        <div className="h-11" />
      </div>

      {/* Modal: Exit App with Supervisor Token */}
      {exitModalOpen && (
        <div className="fixed inset-0 z-[10000] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 safe-area-top safe-area-bottom">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-rose-600 px-5 py-4 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-black tracking-tight">Keluar Aplikasi</h2>
                  <p className="text-[11px] text-rose-100">Memerlukan Token Pengawas</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExitModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                aria-label="Tutup dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmExit} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Aplikasi ujian dalam mode terkunci. Masukkan{' '}
                <strong className="text-slate-900">Token Keluar Pengawas</strong> untuk menutup
                aplikasi secara aman.
              </p>

              <div>
                <label
                  htmlFor="exambro-exit-token"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5"
                >
                  Token Pengawas
                </label>
                <input
                  id="exambro-exit-token"
                  type="password"
                  value={exitTokenInput}
                  onChange={(e) => {
                    setExitTokenInput(e.target.value.toUpperCase());
                    if (exitError) setExitError('');
                  }}
                  placeholder="MASUKKAN TOKEN"
                  autoComplete="off"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono uppercase tracking-widest text-center text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/15 focus:border-rose-500"
                />
                {exitError && (
                  <p className="mt-2 text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{exitError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setExitModalOpen(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={validatingExit || !exitTokenInput.trim()}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {validatingExit ? 'Memeriksa...' : 'Keluar Aplikasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Blocking Overlay: Forced Exit / App Switch Violation & Alarm Reset */}
      {violation.active && (
        <div className="fixed inset-0 z-[10010] bg-rose-950/95 backdrop-blur-md flex items-center justify-center p-4 safe-area-top safe-area-bottom">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border-2 border-rose-500 overflow-hidden">
            <div className="bg-rose-600 px-6 py-5 text-white text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-white/20 flex items-center justify-center mb-3 animate-pulse">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-black tracking-tight">
                PERINGATAN PELANGGARAN!
              </h2>
              <p className="text-xs text-rose-100 mt-1 flex items-center justify-center gap-1.5 font-semibold">
                <Volume2 className="w-4 h-4 animate-bounce" />
                <span>Alarm Sirine Aktif — Mencoba Keluar Paksa</span>
              </p>
            </div>

            <form onSubmit={handleResetAlarm} className="p-6 space-y-4">
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 space-y-1">
                <p>
                  <strong>Status:</strong> Siswa terdeteksi mencoba keluar paksa / berpindah
                  aplikasi.
                </p>
                <p>
                  <strong>Jumlah Pelanggaran:</strong> {violation.count}x
                </p>
                {violation.time && (
                  <p>
                    <strong>Waktu Terakhir:</strong> {violation.time}
                  </p>
                )}
                {violation.reason && (
                  <p>
                    <strong>Detail:</strong> {violation.reason}
                  </p>
                )}
              </div>

              <p className="text-xs text-slate-600 text-center">
                Panggil <strong>Pengawas Ruang</strong> untuk memasukkan Token Reset guna
                mematikan alarm dan melanjutkan ujian.
              </p>

              <div>
                <input
                  type="password"
                  value={resetTokenInput}
                  onChange={(e) => {
                    setResetTokenInput(e.target.value.toUpperCase());
                    if (resetError) setResetError('');
                  }}
                  placeholder="TOKEN RESET PENGAWAS"
                  autoComplete="off"
                  className="w-full px-4 py-3 rounded-xl border border-rose-200 bg-rose-50/40 text-sm font-mono uppercase tracking-widest text-center text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/15 focus:border-rose-500"
                />
                {resetError && (
                  <p className="mt-2 text-xs font-semibold text-rose-600 text-center">
                    {resetError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={validatingReset || !resetTokenInput.trim()}
                className="w-full px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-black shadow-md shadow-rose-900/20 cursor-pointer"
              >
                {validatingReset ? 'Memverifikasi...' : 'Matikan Alarm & Lanjutkan'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
