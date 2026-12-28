'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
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
  Sparkles,
  Tablet,
  UserCheck,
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
  const [modeChecked, setModeChecked] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [settings, setSettings] = useState<AppSettings>({
    logoUrl: '/sipena-logo.jpeg',
    title: 'Sistem Penilaian Akademik ( SIPENA )',
    subtitle: 'SMA Muhammadiyah 18 Jakarta',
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
    submitStatus: 'success' | 'error';
  } | null>(null);

  const [notice, setNotice] = useState<{ title: string; message: string; danger?: boolean } | null>(
    null
  );

  // Detect Exambro mode (Android APK / Safe Exam Browser) + splash screen timing
  useEffect(() => {
    const inExambro = isExambroMode();
    setExambroMode(inExambro);
    if (inExambro) {
      setView((prev) => (prev === 'landing' ? 'login' : prev));
    }
    setModeChecked(true);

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
    }, 2200);

    const hideTimer = setTimeout(() => {
      setShowSplash(false);
    }, 2700);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  // Bootstrap settings & levels
  useEffect(() => {
    Promise.all([getAppSettings(), getLevels()])
      .then(([st, lvls]) => {
        setSettings(st);
        setLevels(lvls);
      })
      .catch(() => {});
  }, []);

  // Load classes & subjects when tingkat changes
  useEffect(() => {
    if (!tingkat) {
      setClasses([]);
      setSubjects([]);
      setKelas('');
      setMapel('');
      return;
    }
    Promise.all([getClassesForLevel(tingkat), getSubjectsForLevel(tingkat)])
      .then(([cls, subjs]) => {
        setClasses(cls);
        setSubjects(subjs);
        setKelas('');
        setMapel('');
      })
      .catch(() => {});
  }, [tingkat]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
          setFinishResult({ ...res, submitStatus: 'success' });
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

  const splashOverlay = (
    <div
      aria-live="polite"
      className={`fixed inset-0 z-[100] bg-gradient-to-br from-[#0f2138] via-[#1e3a5f] to-[#274c77] flex items-center justify-center p-6 transition-opacity duration-500 ${
        splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="text-center space-y-4">
        <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-sky-300/20 animate-pulse"
          />
          <img
            src="/sipena-logo.jpeg"
            alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
            className="relative w-16 h-16 rounded-full object-contain bg-white border-2 border-white/30 shadow-xl animate-pulse"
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
  );

  if (!modeChecked) {
    return splashOverlay;
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 flex flex-col selection:bg-sky-200 selection:text-[#0f2138]">
      {showSplash && splashOverlay}

      {/* SPLIT-SCREEN ASIMETRIS (Pas 1 Layar Desktop 1366x768 & 1440x900) */}
      <section className="flex-1 lg:min-h-screen flex flex-col lg:flex-row">
        {/* PANEL KIRI (~55% desktop): Deep Royal Navy Gradient + Glassmorphism Cards */}
        <div className="relative lg:w-[55%] bg-gradient-to-br from-[#0f2138] via-[#1e3a5f] to-[#274c77] text-white overflow-hidden flex flex-col justify-between p-6 sm:p-8 lg:p-10 xl:p-12">
          {/* Subtle Dot Grid Pattern */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20 bg-[radial-gradient(#e0f2fe_1px,transparent_1px)] [background-size:22px_22px]"
          />
          {/* Ambient Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-400/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-20 w-80 h-80 rounded-full bg-blue-300/10 blur-3xl"
          />

          {/* Top Brand Identity */}
          <div className="relative flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/sipena-logo.jpeg"
                alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
                className="w-11 h-11 rounded-full object-contain bg-white border-2 border-white/25 shadow-md shrink-0"
              />
              <div className="min-w-0">
                <p className="text-lg font-black tracking-tight leading-none text-white">
                  SIPENA
                </p>
                <p className="text-xs text-sky-200/90 mt-1 truncate">
                  {settings.subtitle || 'SMA Muhammadiyah 18 Jakarta'}
                </p>
              </div>
            </div>

            {!exambroMode && (
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white/95 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5 text-sky-200" />
                <span>Panduan</span>
              </button>
            )}
          </div>

          {/* Center Headline + 3 Glassmorphism Cards */}
          <div className="relative my-7 lg:my-0 space-y-6 lg:space-y-7 max-w-xl">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold tracking-wide text-sky-200">
                <Sparkles className="w-3 h-3" />
                <span>Platform Ujian Berbasis Komputer</span>
              </span>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl xl:text-[2.6rem] font-black tracking-tight leading-[1.15] text-white">
                Sistem Penilaian Digital yang{' '}
                <span className="text-sky-200">Cepat, Aman &amp; Terintegrasi</span>
              </h1>

              <p className="text-sm sm:text-[15px] text-slate-200/90 leading-relaxed max-w-lg">
                Pelaksanaan ujian resmi SMA Muhammadiyah 18 Jakarta dengan pengawasan otomatis,
                rekap nilai real-time, dan pengalaman pengerjaan yang fokus di semua perangkat.
              </p>
            </div>

            {/* 3 Glassmorphism Feature Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-3.5 space-y-1.5 hover:bg-white/[0.14] transition-colors">
                <div className="w-8 h-8 rounded-lg bg-sky-300/20 text-sky-200 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <p className="text-xs font-bold text-white leading-snug">Keamanan Ujian</p>
                <p className="text-[11px] text-slate-200/80 leading-snug">
                  Deteksi Website &amp; Exambro otomatis
                </p>
              </div>

              <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-3.5 space-y-1.5 hover:bg-white/[0.14] transition-colors">
                <div className="w-8 h-8 rounded-lg bg-sky-300/20 text-sky-200 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <p className="text-xs font-bold text-white leading-snug">Penilaian Akurat</p>
                <p className="text-[11px] text-slate-200/80 leading-snug">
                  Koreksi &amp; rekap nilai real-time
                </p>
              </div>

              <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl p-3.5 space-y-1.5 hover:bg-white/[0.14] transition-colors">
                <div className="w-8 h-8 rounded-lg bg-sky-300/20 text-sky-200 flex items-center justify-center">
                  <Laptop className="w-4 h-4" />
                </div>
                <p className="text-xs font-bold text-white leading-snug">Ringan &amp; Responsif</p>
                <p className="text-[11px] text-slate-200/80 leading-snug">
                  Optimal di Laptop, Tablet, dan HP
                </p>
              </div>
            </div>
          </div>

          {/* Bottom Helper Links (Regular Website Only) */}
          <div className="relative flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-sky-200/85">
            {!exambroMode ? (
              <a
                href="#unduh-aplikasi"
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-sky-200 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Aplikasi Exambro / SEB</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Sesi Ujian Terkunci Aktif</span>
              </span>
            )}
            <span className="hidden sm:inline text-[11px] text-slate-300/75">
              SMA Muhammadiyah 18 Jakarta
            </span>
          </div>
        </div>

        {/* PANEL KANAN (~45% desktop): Clean bg-slate-50 + Main Login Card */}
        <div className="flex-1 lg:w-[45%] bg-slate-50 flex flex-col justify-between p-5 sm:p-8 lg:p-10">
          <div className="flex-1 flex items-center justify-center">
            <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-2xl shadow-xl shadow-slate-900/5 p-6 sm:p-8">
              {/* Integrated Device Status Pill */}
              <div className="flex items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-100">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    exambroMode
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      exambroMode ? 'bg-emerald-500 animate-pulse' : 'bg-[#1e3a5f]'
                    }`}
                  />
                  <span>{exambroMode ? 'Mode Exambro Aktif' : 'Portal Website'}</span>
                </span>

                {!exambroMode && (
                  <button
                    type="button"
                    onClick={() => setShowGuide(true)}
                    className="sm:hidden inline-flex items-center gap-1 text-[11px] font-semibold text-[#1e3a5f]"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Panduan</span>
                  </button>
                )}
              </div>

              {/* VIEW: LOGIN PESERTA */}
              {(view === 'login' || view === 'landing') && (
                <>
                  <div className="mb-5">
                    <h2 className="text-xl sm:text-2xl font-black text-[#1e3a5f] tracking-tight leading-tight">
                      Login Peserta Ujian
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1">
                      Masukkan data peserta untuk memulai sesi ujian
                    </p>
                  </div>

                  <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="login-nisn"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        NISN / No. Peserta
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
                          <option value="">-- Pilih Tingkat --</option>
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
                            <option value="">-- Pilih Kelas --</option>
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
                            <option value="">-- Pilih Mapel --</option>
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
                      disabled={loadingLogin}
                      className="w-full mt-2 h-11 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#1e3a5f]/20 transition-all disabled:opacity-60 cursor-pointer"
                    >
                      <span>{loadingLogin ? 'Memverifikasi...' : 'Lanjut ke Konfirmasi Tes'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {/* Tautan kecil menuju Panel Admin / Guru (hanya website biasa) */}
                  {!exambroMode && (
                    <div className="mt-5 pt-4 border-t border-slate-100 text-center">
                      <Link
                        href="/admin"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#1e3a5f] transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Masuk ke Panel Admin &amp; Guru</span>
                      </Link>
                    </div>
                  )}
                </>
              )}

              {/* VIEW: KONFIRMASI PESERTA & TOKEN */}
              {view === 'confirm' && student && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-black text-[#1e3a5f] leading-tight">
                        Konfirmasi Data Peserta
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Periksa identitas &amp; masukkan token ujian
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-2.5 text-xs">
                    <div className="pb-2 border-b border-slate-200/70">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Nama Lengkap
                      </p>
                      <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                        {student.nama}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          NISN
                        </p>
                        <p className="font-mono font-bold text-slate-800">{student.nisn}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Kelas / Ruang
                        </p>
                        <p className="font-semibold text-slate-800">
                          {student.kelas} / {student.ruang}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Mata Pelajaran
                        </p>
                        <p className="font-bold text-[#1e3a5f]">{student.mataPelajaran}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Waktu
                        </p>
                        <p className="inline-flex items-center gap-1 font-bold text-slate-800">
                          <Clock className="w-3.5 h-3.5 text-[#1e3a5f]" />
                          {student.waktuMenit} Menit
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-amber-50/80 border border-amber-200/90 p-3 text-[11px] text-amber-900 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Dilarang berpindah tab atau memperkecil layar. Akun akan terkunci otomatis jika terdeteksi pelanggaran.
                    </span>
                  </div>

                  <form onSubmit={handleStartExam} className="space-y-3">
                    <div>
                      <label
                        htmlFor="confirm-token"
                        className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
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
                        className="w-full h-11 px-4 rounded-lg border-2 border-[#1e3a5f]/25 bg-slate-50 text-center text-base font-black font-mono uppercase tracking-[0.25em] text-[#1e3a5f] placeholder:text-slate-400 placeholder:text-xs placeholder:tracking-widest focus:bg-white focus:border-[#1e3a5f] focus:ring-4 focus:ring-[#1e3a5f]/15 focus:outline-none transition-all"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setStudent(null);
                          setToken('');
                          setView('login');
                        }}
                        className="px-4 h-10 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Kembali</span>
                      </button>
                      <button
                        type="submit"
                        disabled={loadingToken}
                        className="flex-1 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-60 cursor-pointer"
                      >
                        <PlayCircle className="w-4 h-4" />
                        <span>{loadingToken ? 'Menyiapkan...' : 'Mulai Ujian'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* VIEW: UJIAN SELESAI */}
              {view === 'finished' && finishResult && (
                <div className="text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-slate-900">Ujian Selesai!</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Terima kasih, jawaban Anda telah berhasil disimpan ke server.
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Soal Terjawab</span>
                      <span className="font-bold text-slate-900">
                        {finishResult.answered} / {finishResult.total}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Nilai Akhir</span>
                      <span className="font-black text-[#1e3a5f] text-base">
                        {finishResult.score}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {finishResult.submitStatus === 'success' && (
                      <button
                        type="button"
                        onClick={() => {
                          window.dispatchEvent(new Event('sipena-authorized-exit'));
                        }}
                        className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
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
                      className="w-full h-10 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-bold text-sm cursor-pointer"
                    >
                      {exambroMode ? 'Kembali ke Login Peserta' : 'Login Peserta Lain'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Minimalist Official Footer */}
          <footer className="pt-6 text-center text-[11px] text-slate-400">
            &copy; 2026 SIPENA &mdash; SMA Muhammadiyah 18 Jakarta. Jl. Panjang No. 19, Cipulir, Kebayoran Lama, Jakarta Selatan.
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
