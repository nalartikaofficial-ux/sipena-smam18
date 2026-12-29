'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Laptop,
  LogOut,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ExamQuestion,
  LocalExamSnapshot,
  StudentSession,
} from '@/types';
import {
  authenticateStudent,
  getAppSettings,
  getClassesForLevel,
  getLevels,
  getSubjectsForLevel,
  loadLocalExamSession,
  validateToken,
} from '@/lib/exam-service';
import { ExamRoom } from '@/components/exam/ExamRoom';
import { isExambroMode } from '@/lib/exambro';
import { getErrorMessage } from '@/lib/supabase';

type ViewState = 'landing' | 'login' | 'confirm' | 'exam' | 'finished';

export default function HomePage() {
  const [view, setView] = useState<ViewState>('login');
  const [exambroMode, setExambroMode] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [loadingLevels, setLoadingLevels] = useState(false);
  const [loadingClassMapel, setLoadingClassMapel] = useState(false);
  const [settings, setSettings] = useState<AppSettings>({
    logoUrl: '/sipena-logo.jpeg',
    title: 'SIPENA',
    subtitle: 'SMA Muhammadiyah 18 Jakarta',
    exitToken: 'SMAM18EXIT',
    batasPelanggaran: 3,
    modeAksesUjian: 'all',
    loginSiswaAktif: true,
  });

  // Login form state
  const [levels, setLevels] = useState<string[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [nisn, setNisn] = useState('');
  const [tingkat, setTingkat] = useState('');
  const [kelas, setKelas] = useState('');
  const [mapel, setMapel] = useState('');
  const [loadingLogin, setLoadingLogin] = useState(false);

  // Confirm & Exam state
  const [student, setStudent] = useState<StudentSession | null>(null);
  const [token, setToken] = useState('');
  const [loadingToken, setLoadingToken] = useState(false);
  const [examData, setExamData] = useState<{
    kodeSoal: string;
    questions: ExamQuestion[];
    snapshot?: LocalExamSnapshot;
    durationSeconds: number;
  } | null>(null);
  const [finishResult, setFinishResult] = useState<{
    score: number;
    answered: number;
    total: number;
    completedAt: string;
    submitStatus: 'success' | 'error';
  } | null>(null);

  const blockedByLoginClosed = !settings.loginSiswaAktif;
  const blockedByExambroOnly =
    settings.loginSiswaAktif &&
    settings.modeAksesUjian === 'exambro_only' &&
    !exambroMode;
  const loginBlocked = blockedByLoginClosed || blockedByExambroOnly;

  const [notice, setNotice] = useState<{ title: string; message: string; danger?: boolean } | null>(
    null
  );

  // Detect Exambro mode + non-blocking lightweight splash screen (guaranteed auto-hide)
  useEffect(() => {
    const inExambro = isExambroMode();
    setExambroMode(inExambro);
    if (inExambro) {
      setView((prev) => (prev === 'landing' ? 'login' : prev));
    }

    let alreadyShown = false;
    try {
      alreadyShown = sessionStorage.getItem('sipena_splash_shown') === '1';
    } catch {
      // ignore storage errors
    }

    if (alreadyShown) {
      setShowSplash(false);
      return;
    }

    try {
      sessionStorage.setItem('sipena_splash_shown', '1');
    } catch {
      // ignore storage errors
    }

    const fadeTimer = setTimeout(() => {
      setSplashFading(true);
    }, 900);

    const hideTimer = setTimeout(() => {
      setShowSplash(false);
    }, 1250);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  // Bootstrap settings & levels (non-blocking, with safe error handling)
  useEffect(() => {
    let cancelled = false;
    setLoadingLevels(true);
    (async () => {
      try {
        const [st, lvls] = await Promise.all([getAppSettings(), getLevels()]);
        if (cancelled) return;
        setSettings(st);
        setLevels(lvls);
      } catch (err) {
        console.error('[HomePage] Gagal memuat pengaturan/tingkat:', getErrorMessage(err));
      } finally {
        if (!cancelled) setLoadingLevels(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load classes & subjects when tingkat changes (non-blocking, inline loading)
  useEffect(() => {
    if (!tingkat) {
      setClasses([]);
      setSubjects([]);
      setKelas('');
      setMapel('');
      setLoadingClassMapel(false);
      return;
    }
    let cancelled = false;
    setLoadingClassMapel(true);
    (async () => {
      try {
        const [cls, subjs] = await Promise.all([
          getClassesForLevel(tingkat),
          getSubjectsForLevel(tingkat),
        ]);
        if (cancelled) return;
        setClasses(cls);
        setSubjects(subjs);
        setKelas('');
        setMapel('');
      } catch (err) {
        console.error('[HomePage] Gagal memuat kelas/mapel:', getErrorMessage(err));
      } finally {
        if (!cancelled) setLoadingClassMapel(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tingkat]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (blockedByLoginClosed) {
      setNotice({
        title: 'Login Ditutup Sementara',
        message:
          'Sesi login peserta sedang ditutup sementara oleh pengawas ujian. Silakan tunggu arahan selanjutnya.',
        danger: true,
      });
      return;
    }
    if (blockedByExambroOnly) {
      setNotice({
        title: 'Wajib Menggunakan Exambro / SEB',
        message:
          'Ujian saat ini hanya dapat diakses melalui aplikasi resmi SIPENA Exambro (Android) atau Safe Exam Browser (Laptop / iPhone / iPad).',
        danger: true,
      });
      return;
    }
    setLoadingLogin(true);
    try {
      const res = await authenticateStudent(nisn, tingkat, kelas, mapel);
      if (!res.success || !res.data) {
        setNotice({
          title: 'Login Ditolak',
          message: res.message || 'Gagal login peserta.',
          danger: true,
        });
        return;
      }

      // Check local-first resume
      const snap = loadLocalExamSession(res.data.nisn, res.data.mataPelajaran);
      if (snap) {
        setStudent(res.data);
        setExamData({
          kodeSoal: snap.kodeSoal,
          questions: snap.questions,
          snapshot: snap,
          durationSeconds:
            Number(snap.durationSeconds) > 0
              ? Number(snap.durationSeconds)
              : res.data.waktuMenit * 60,
        });
        setView('exam');
        return;
      }

      setStudent(res.data);
      setView('confirm');
    } catch (err) {
      setNotice({
        title: 'Kesalahan Jaringan',
        message: getErrorMessage(err),
        danger: true,
      });
    } finally {
      setLoadingLogin(false);
    }
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setLoadingToken(true);
    try {
      const res = await validateToken(student.tingkat, student.mataPelajaran, token);
      if (!res.success || !res.questions || !res.kodeSoal) {
        setNotice({
          title: 'Gagal Memulai Ujian',
          message: res.message || 'Token tidak valid.',
          danger: true,
        });
        return;
      }
      setExamData({
        kodeSoal: res.kodeSoal,
        questions: res.questions,
        durationSeconds: (Number(res.durationMinutes) || 60) * 60,
      });
      setView('exam');
    } catch (err) {
      setNotice({
        title: 'Error',
        message: getErrorMessage(err),
        danger: true,
      });
    } finally {
      setLoadingToken(false);
    }
  };

  if (view === 'exam' && student && examData) {
    return (
      <ExamRoom
        settings={settings}
        student={student}
        kodeSoal={examData.kodeSoal}
        initialQuestions={examData.questions}
        initialAnswers={examData.snapshot?.answers}
        initialRagu={examData.snapshot?.ragu}
        initialIndex={examData.snapshot?.currentIndex || 0}
        initialDurationSeconds={examData.durationSeconds}
        onExamFinished={(res) => {
          const now = new Date();
          const months = [
            'Jan',
            'Feb',
            'Mar',
            'Apr',
            'Mei',
            'Jun',
            'Jul',
            'Agu',
            'Sep',
            'Okt',
            'Nov',
            'Des',
          ];
          const day = String(now.getDate()).padStart(2, '0');
          const mon = months[now.getMonth()];
          const year = now.getFullYear();
          const hh = String(now.getHours()).padStart(2, '0');
          const mm = String(now.getMinutes()).padStart(2, '0');
          setFinishResult({
            ...res,
            completedAt: `${day} ${mon} ${year} • ${hh}:${mm}`,
            submitStatus: 'success',
          });
          setView('finished');
        }}
        onAccountLocked={(reason) => {
          setView('login');
          setStudent(null);
          setExamData(null);
          setNotice({
            title: 'Akun Dikunci Otomatis',
            message: `Anda terdeteksi keluar dari layar ujian (${reason}). Silakan hubungi Proktor untuk mengaktifkan kembali akun Anda.`,
            danger: true,
          });
        }}
      />
    );
  }

  if (view === 'confirm' && student) {
    const maxViolations = Math.min(10, Math.max(1, Number(settings.batasPelanggaran) || 3));
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
          <div className="h-2 w-full bg-[#1e3a5f]" />

          {/* Header */}
          <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/sipena-logo.jpeg"
                alt="Logo SIPENA"
                width={44}
                height={44}
                loading="eager"
                decoding="sync"
                className="w-11 h-11 rounded-full object-contain bg-white border border-slate-200 shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-black text-[#1e3a5f] leading-tight truncate">
                  Konfirmasi Peserta &amp; Token Ujian
                </h1>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  SIPENA &mdash; SMA Muhammadiyah 18 Jakarta
                </p>
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 ${
                exambroMode
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  exambroMode ? 'bg-emerald-500' : 'bg-[#1e3a5f]'
                }`}
              />
              <span>{exambroMode ? 'Exambro' : 'Website'}</span>
            </span>
          </div>

          <div className="p-6 space-y-5">
            {/* Ringkasan Identitas 2 Kolom */}
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Nama Peserta
                </p>
                <p className="font-bold text-slate-900 mt-0.5">{student.nama}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  No. Peserta
                </p>
                <p className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                  {student.nisn}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Kelas / Ruang
                </p>
                <p className="font-semibold text-slate-800 mt-0.5">
                  {student.kelas} / {student.ruang}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Mata Pelajaran
                </p>
                <p className="font-bold text-[#1e3a5f] mt-0.5">{student.mataPelajaran}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Jumlah Soal
                </p>
                <p className="font-semibold text-slate-800 mt-0.5 tabular-nums">
                  Ditampilkan setelah token valid
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Durasi
                </p>
                <p className="inline-flex items-center gap-1.5 font-bold text-slate-900 mt-0.5 tabular-nums">
                  <Clock className="w-4 h-4 text-[#1e3a5f]" />
                  <span>{student.waktuMenit} Menit</span>
                </p>
              </div>
            </div>

            {/* Kotak Aturan Ringkas */}
            <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-4 space-y-2 text-xs text-amber-950">
              <div className="flex items-center gap-2 font-bold text-amber-900">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Tata Tertib Ujian</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-amber-900/90 leading-relaxed">
                <li>
                  Dilarang berpindah tab, membuka aplikasi lain, atau keluar dari layar ujian.
                </li>
                <li>
                  Akun akan dikunci otomatis setelah{' '}
                  <strong className="tabular-nums">{maxViolations}x</strong> pelanggaran terdeteksi.
                </li>
                <li>
                  Jawaban tersimpan sementara di perangkat dan dikirim ke server saat Anda menekan{' '}
                  <strong>Kumpulkan Ujian</strong>.
                </li>
                <li>
                  Gunakan tombol <strong>Ragu-ragu</strong> untuk menandai soal yang ingin diperiksa
                  kembali.
                </li>
              </ul>
            </div>

            {/* Input Token & Aksi */}
            <form onSubmit={handleStartExam} className="space-y-4">
              <div>
                <label
                  htmlFor="confirm-token"
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#1e3a5f]" />
                  <span>Token Ujian (dari Pengawas)</span>
                </label>
                <input
                  id="confirm-token"
                  type="text"
                  required
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value.toUpperCase())}
                  placeholder="MASUKKAN TOKEN"
                  className="w-full h-12 px-4 rounded-xl border-2 border-slate-200 bg-slate-50 text-center text-lg font-black font-mono uppercase tracking-[0.25em] text-[#1e3a5f] placeholder:text-slate-400 placeholder:text-xs placeholder:tracking-widest focus:bg-white focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/20 focus:outline-none transition-all"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStudent(null);
                    setToken('');
                    setView('login');
                  }}
                  className="w-full sm:w-auto px-5 h-11 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Kembali</span>
                </button>
                <button
                  type="submit"
                  disabled={loadingToken}
                  className="w-full sm:flex-1 h-11 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>{loadingToken ? 'Memverifikasi Token...' : 'Mulai Ujian'}</span>
                  {!loadingToken && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </form>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 mt-6 text-center">
          &copy; 2026 SIPENA &mdash; SMA Muhammadiyah 18 Jakarta
        </p>

        {notice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
              <h3
                className={`text-lg font-bold mb-2 ${
                  notice.danger ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {notice.title}
              </h3>
              <p className="text-sm text-slate-600 whitespace-pre-line mb-5">{notice.message}</p>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="w-full py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view === 'finished' && finishResult) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
          <div className="h-2 w-full bg-[#1e3a5f]" />

          <div className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                Ujian Berhasil Dikumpulkan
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Terima kasih, jawaban Anda telah tersimpan dengan aman.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-left text-xs sm:text-sm space-y-2.5">
              {student && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Nama Peserta</span>
                    <span className="font-bold text-slate-900 text-right">{student.nama}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">No. Peserta / Kelas</span>
                    <span className="font-semibold text-slate-800 tabular-nums text-right">
                      {student.nisn} &bull; {student.kelas}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500">Mata Pelajaran</span>
                    <span className="font-bold text-[#1e3a5f] text-right">
                      {student.mataPelajaran}
                    </span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
                <span className="text-slate-500">Waktu Selesai</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {finishResult.completedAt}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Soal Terjawab</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {finishResult.answered} / {finishResult.total}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Nilai Akhir</span>
                <span className="font-black text-[#1e3a5f] text-lg tabular-nums">
                  {finishResult.score}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              {finishResult.submitStatus === 'success' && exambroMode && (
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new Event('sipena-authorized-exit'));
                  }}
                  className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Selesai &amp; Keluar Aplikasi</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setView('login');
                  setStudent(null);
                  setExamData(null);
                  setFinishResult(null);
                  setToken('');
                }}
                className="w-full h-11 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-bold text-sm cursor-pointer"
              >
                Kembali ke Halaman Awal
              </button>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 mt-6 text-center">
          &copy; 2026 SIPENA &mdash; SMA Muhammadiyah 18 Jakarta
        </p>
      </div>
    );
  }

  const splashOverlay = showSplash ? (
    <div
      aria-live="polite"
      className={`fixed inset-0 z-[100] bg-gradient-to-br from-[#0f2138] via-[#1e3a5f] to-[#274c77] flex items-center justify-center p-6 transition-opacity duration-300 ${
        splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="text-center space-y-4">
        <div className="mx-auto w-20 h-20 rounded-full bg-white/10 border border-white/20 flex items-center justify-center shadow-xl">
          <img
            src="/sipena-logo.jpeg"
            alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
            width={64}
            height={64}
            loading="eager"
            decoding="sync"
            className="w-16 h-16 rounded-full object-contain bg-white border border-white/30"
          />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-bold text-white tracking-tight">
            SIPENA &mdash; SMA Muhammadiyah 18 Jakarta
          </p>
          <p className="text-xs text-sky-200/85">Menyiapkan platform ujian...</p>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 flex flex-col selection:bg-sky-200 selection:text-[#0f2138]">
      {splashOverlay}

      {/* SPLIT-SCREEN PENUH (Pas 1 Layar Desktop 1366x768 & 1440x900) */}
      <section className="min-h-screen grid grid-cols-1 lg:grid-cols-12">
        {/* PANEL KIRI (lg:col-span-7): Foto Suasana Ujian + Overlay Gradasi Horizontal */}
        <div className="relative lg:col-span-7 overflow-hidden bg-[#0f2138] text-white">
          <img
            src="/images/bg-ujian-smam18.jpg"
            alt="Suasana ujian CBT SMA Muhammadiyah 18 Jakarta"
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover object-right"
          />
          {/* Horizontal Dark-to-Transparent Gradient Overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b192c]/95 via-[#1e3a5f]/75 to-[#1e3a5f]/15"
          />

          <div className="relative z-10 flex h-full flex-col justify-between p-8 xl:p-12">
            {/* Header Atas: Identitas Resmi */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/sipena-logo.jpeg"
                  alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
                  width={48}
                  height={48}
                  loading="eager"
                  decoding="sync"
                  className="w-12 h-12 rounded-full object-contain bg-white border-2 border-white/30 shadow-lg shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-slate-300 font-medium leading-none">
                    SMA MUHAMMADIYAH 18 JAKARTA
                  </p>
                  <p className="text-2xl font-bold text-white leading-tight mt-0.5">
                    SIPENA
                  </p>
                  <p className="text-xs text-slate-300 truncate">
                    Sistem Penilaian Digital &bull; Portal CBT Resmi
                  </p>
                </div>
              </div>

              {!exambroMode && (
                <button
                  type="button"
                  onClick={() => setShowGuide(true)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-sky-200" />
                  <span>Panduan</span>
                </button>
              )}
            </div>

            {/* Konten Tengah */}
            <div className="my-8 lg:my-0 space-y-5 max-w-xl">
              <div className="space-y-3">
                <span className="bg-white/15 border border-white/20 text-white text-[11px] font-semibold tracking-wide px-3 py-1 rounded-full inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-sky-200" />
                  <span>PLATFORM ASESMEN DIGITAL</span>
                </span>

                <h1 className="text-3xl xl:text-4xl font-bold text-white leading-tight tracking-tight">
                  Sistem Penilaian Digital yang Cepat, Aman &amp; Terintegrasi
                </h1>

                <p className="text-sm text-slate-200 max-w-md leading-relaxed">
                  Portal ujian resmi SMA Muhammadiyah 18 Jakarta untuk pelaksanaan asesmen harian,
                  PTS, dan PAS secara tertib dan transparan.
                </p>
              </div>

              {/* 3 Kartu Fitur Translucent Ringan (Tanpa Blur Berat Berlapis) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg">
                <div className="bg-[#0f2138]/75 border border-white/15 rounded-xl p-3 space-y-1.5">
                  <div className="w-7 h-7 rounded-lg bg-white/15 text-sky-200 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-bold text-white leading-snug">Keamanan Ujian</p>
                  <p className="text-[11px] text-slate-200/85 leading-snug">Proteksi Exambro</p>
                </div>

                <div className="bg-[#0f2138]/75 border border-white/15 rounded-xl p-3 space-y-1.5">
                  <div className="w-7 h-7 rounded-lg bg-white/15 text-sky-200 flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-bold text-white leading-snug">Penilaian Akurat</p>
                  <p className="text-[11px] text-slate-200/85 leading-snug">Koreksi Real-time</p>
                </div>

                <div className="bg-[#0f2138]/75 border border-white/15 rounded-xl p-3 space-y-1.5">
                  <div className="w-7 h-7 rounded-lg bg-white/15 text-sky-200 flex items-center justify-center">
                    <Laptop className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-bold text-white leading-snug">Multi-Perangkat</p>
                  <p className="text-[11px] text-slate-200/85 leading-snug">
                    Laptop, Tablet &amp; HP
                  </p>
                </div>
              </div>
            </div>

            {/* Footer Kiri Bawah */}
            <div className="space-y-1 pt-2">
              {!exambroMode ? (
                <a
                  href="#unduh-aplikasi"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-white/90 hover:text-white transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Aplikasi Exambro / SEB</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Sesi Ujian Terkunci Aktif</span>
                </span>
              )}
              <p className="text-[11px] text-slate-300/80">
                SMA Muhammadiyah 18 Jakarta
              </p>
            </div>
          </div>
        </div>

        {/* PANEL KANAN (lg:col-span-5): Latar Bersih + Kartu Login Terpusat */}
        <div className="lg:col-span-5 bg-slate-50 flex flex-col items-center justify-center p-6 lg:p-10">
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xl shadow-slate-900/5 w-full max-w-md p-6 sm:p-8">
            {/* Badge Status di Tengah Atas */}
            <div className="flex flex-col items-center mb-4">
              <span
                className={`text-xs font-medium px-3 py-1 rounded-full inline-flex items-center gap-1.5 ${
                  exambroMode
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-sky-50 text-[#1e3a5f]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    exambroMode ? 'bg-emerald-500 animate-pulse' : 'bg-[#1e3a5f]'
                  }`}
                />
                <span>{exambroMode ? 'Mode Exambro Aktif' : 'Portal Peserta Ujian'}</span>
              </span>
            </div>

            {/* VIEW: LOGIN PESERTA */}
            {(view === 'login' || view === 'landing') && (
              <>
                <div className="text-center">
                  <h2 className="text-2xl font-bold text-[#1e3a5f] text-center">
                    Login Peserta Ujian
                  </h2>
                  <p className="text-xs text-slate-500 text-center mt-1 mb-5">
                    Masukkan nomor peserta dan pilih sesi ujian Anda
                  </p>
                </div>

                {blockedByLoginClosed && (
                  <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold">Login Peserta Ditutup Sementara</p>
                      <p className="leading-relaxed text-rose-700">
                        Sesi masuk peserta sedang ditutup sementara oleh pengawas ujian. Silakan
                        tunggu pengumuman untuk login kembali.
                      </p>
                    </div>
                  </div>
                )}

                {blockedByExambroOnly && (
                  <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">Wajib Aplikasi Exambro / SEB</p>
                      <p className="leading-relaxed text-amber-800">
                        Ujian saat ini hanya dapat diakses melalui{' '}
                        <strong>SIPENA Exambro (Android)</strong> atau{' '}
                        <strong>Safe Exam Browser</strong>.
                      </p>
                      <a
                        href="#unduh-aplikasi"
                        className="inline-flex items-center gap-1 font-bold text-[#1e3a5f] hover:underline pt-0.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Aplikasi Exambro / SEB</span>
                      </a>
                    </div>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-nisn"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      NISN / Nomor Peserta
                    </label>
                    <input
                      id="login-nisn"
                      type="text"
                      required
                      value={nisn}
                      onChange={(e) => setNisn(e.target.value)}
                      placeholder="Contoh: 0081234567"
                      className="w-full h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/15 focus:border-[#1e3a5f] transition-all"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-tingkat"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Tingkat
                    </label>
                    <div className="relative">
                      <select
                        id="login-tingkat"
                        required
                        value={tingkat}
                        onChange={(e) => setTingkat(e.target.value)}
                        className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/15 focus:border-[#1e3a5f] transition-all cursor-pointer"
                      >
                        <option value="">
                          {loadingLevels ? 'Memuat tingkat...' : '-- Pilih Tingkat --'}
                        </option>
                        {levels.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="login-kelas"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Kelas
                      </label>
                      <div className="relative">
                        <select
                          id="login-kelas"
                          required
                          disabled={!tingkat}
                          value={kelas}
                          onChange={(e) => setKelas(e.target.value)}
                          className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/15 focus:border-[#1e3a5f] transition-all cursor-pointer"
                        >
                          <option value="">
                            {loadingClassMapel ? 'Memuat kelas...' : '-- Pilih Kelas --'}
                          </option>
                          {classes.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="login-mapel"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Mata Pelajaran
                      </label>
                      <div className="relative">
                        <select
                          id="login-mapel"
                          required
                          disabled={!tingkat}
                          value={mapel}
                          onChange={(e) => setMapel(e.target.value)}
                          className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/15 focus:border-[#1e3a5f] transition-all cursor-pointer"
                        >
                          <option value="">
                            {loadingClassMapel ? 'Memuat mapel...' : '-- Pilih Mapel --'}
                          </option>
                          {subjects.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loadingLogin || loginBlocked}
                    className="w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span>
                      {loadingLogin
                        ? 'Memverifikasi...'
                        : blockedByLoginClosed
                        ? 'Login Ditutup Sementara'
                        : blockedByExambroOnly
                        ? 'Gunakan Exambro / SEB'
                        : 'Lanjut ke Konfirmasi Tes'}
                    </span>
                    {!loginBlocked && <ArrowRight className="w-4 h-4" />}
                  </button>
                </form>

                {/* Link Pintas ke Portal Admin & Guru (hanya website biasa) */}
                {!exambroMode && (
                  <div className="border-t border-slate-100 pt-4 mt-5 text-center">
                    <Link
                      href="/admin"
                      className="text-xs font-medium text-slate-500 hover:text-[#1e3a5f] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Portal Admin &amp; Guru</span>
                    </Link>
                  </div>
                )}

                {!exambroMode && (
                  <div className="sm:hidden mt-3 text-center">
                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1e3a5f]"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Panduan Peserta</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer Kanan Bawah */}
          <footer className="text-[11px] text-slate-400 text-center mt-6 leading-relaxed">
            <p>&copy; 2026 SIPENA &mdash; SMA Muhammadiyah 18 Jakarta</p>
            <p>Jl. Panjang No. 19, Cipulir, Kebayoran Lama, Jakarta Selatan.</p>
          </footer>
        </div>
      </section>

      {/* BELOW THE FOLD: Akses Ujian Sesuai Perangkat (Hanya Website Biasa) */}
      {!exambroMode && (
        <section
          id="unduh-aplikasi"
          className="bg-white border-t border-slate-200/90 py-12"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1e3a5f]/10 text-[#1e3a5f] text-[11px] font-bold uppercase tracking-wider mb-2">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Mode Ujian Terkunci</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-[#1e3a5f] tracking-tight">
                Akses Ujian Sesuai Perangkat
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Pilih aplikasi pengaman sesuai perangkat Anda untuk memulai ujian dengan mode kiosk penuh.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Android */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between gap-4 hover:border-emerald-300 transition-colors">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider">
                      Android
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Android (Exambro APK)
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Aplikasi resmi <strong>SIPENA Exambro</strong> dengan kunci layar, anti-screenshot, dan alarm peringatan otomatis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setNotice({
                      title: 'Unduh SIPENA Exambro (Android APK)',
                      message:
                        'Silakan minta file installer SIPENA-Exambro.apk terbaru kepada Panitia / Proktor Ujian sekolah.\n\nSetelah terpasang, buka aplikasi SIPENA Exambro dan ikuti petunjuk pengawas untuk mengaktifkan mode kunci layar.',
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Info / Unduh Exambro APK</span>
                </button>
              </div>

              {/* iPhone / iPad */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] flex items-center justify-center">
                      <Tablet className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-[10px] font-bold uppercase tracking-wider">
                      iOS / iPadOS
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    iPhone / iPad
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Pasang <strong>Safe Exam Browser</strong> dari App Store, lalu buka file konfigurasi <code>.seb</code> di bawah.
                  </p>
                </div>
                <div className="space-y-2">
                  <a
                    href="https://apps.apple.com/app/safeexambrowser/id1155002964"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka App Store (SEB)</span>
                  </a>
                  <a
                    href="/sipena-exam.seb"
                    download="sipena-exam.seb"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-bold transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Konfigurasi SEB (.seb)</span>
                  </a>
                </div>
              </div>

              {/* Laptop / PC */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between gap-4 hover:border-indigo-300 transition-colors">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/70 flex items-center justify-center">
                      <Laptop className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-bold uppercase tracking-wider">
                      Windows / Mac
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Laptop / PC (Windows &amp; Mac)
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Unduh <strong>Safe Exam Browser</strong> resmi, kemudian klik dua kali file <code>.seb</code> untuk masuk mode terkunci.
                  </p>
                </div>
                <div className="space-y-2">
                  <a
                    href="https://safeexambrowser.org/download_en.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Download SEB Resmi</span>
                  </a>
                  <a
                    href="/sipena-exam.seb"
                    download="sipena-exam.seb"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-bold transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Konfigurasi SEB (.seb)</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Guide Modal */}
      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] flex items-center justify-center">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Panduan Peserta Ujian</h3>
                  <p className="text-xs text-slate-500">SIPENA — SMA Muhammadiyah 18 Jakarta</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-sm text-slate-600 mb-6 list-decimal list-inside">
              <li>Pastikan koneksi internet stabil dan daya baterai mencukupi.</li>
              <li>Masukkan NISN / No. Peserta, Tingkat, Kelas, dan Mata Pelajaran yang sesuai.</li>
              <li>Periksa data konfirmasi peserta, lalu masukkan <strong>Token Ujian</strong> dari pengawas.</li>
              <li>Selama ujian, <strong className="text-rose-600">jangan berpindah tab</strong> atau memperkecil layar karena akun akan terkunci otomatis.</li>
              <li>Jawaban tersimpan otomatis secara lokal (<em>Local-First</em>) dan dikirim ke server saat selesai.</li>
            </ol>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-5 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-bold cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notice Modal */}
      {notice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3
              className={`text-lg font-bold mb-2 ${
                notice.danger ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {notice.title}
            </h3>
            <p className="text-sm text-slate-600 whitespace-pre-line mb-5">{notice.message}</p>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="w-full py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-semibold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
