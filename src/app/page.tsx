'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  Database,
  Download,
  ExternalLink,
  GripVertical,
  HelpCircle,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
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

type ViewState = 'landing' | 'login' | 'confirm' | 'exam' | 'finished';

const INITIAL_PREVIEW_SECONDS = 25 * 60 + 6; // 00:25:06

interface MatchingPair {
  id: string;
  label: string;
  correct: string;
}

const MATCHING_ITEMS: MatchingPair[] = [
  { id: 'gaya', label: '1. Gaya', correct: 'Newton (N)' },
  { id: 'energi', label: '2. Energi / Usaha', correct: 'Joule (J)' },
  { id: 'daya', label: '3. Daya', correct: 'Watt (W)' },
];

const MATCHING_CHIPS = ['Joule (J)', 'Newton (N)', 'Watt (W)'];

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export default function HomePage() {
  const [view, setView] = useState<ViewState>('landing');
  const [exambroMode, setExambroMode] = useState(false);
  const [modeChecked, setModeChecked] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [previewSeconds, setPreviewSeconds] = useState<number>(INITIAL_PREVIEW_SECONDS);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [draggedChip, setDraggedChip] = useState<string | null>(null);
  const [dragOverItem, setDragOverItem] = useState<string | null>(null);
  const [matches, setMatches] = useState<Record<string, string>>({});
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

  // Detect Exambro mode (Android APK / Safe Exam Browser) and skip landing page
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

  // Live countdown timer for the interactive preview card
  useEffect(() => {
    if (view !== 'landing') return;
    const interval = setInterval(() => {
      setPreviewSeconds((prev) => (prev > 0 ? prev - 1 : INITIAL_PREVIEW_SECONDS));
    }, 1000);
    return () => clearInterval(interval);
  }, [view]);

  const assignChipToItem = (itemId: string, chip: string) => {
    setMatches((prev) => {
      const next: Record<string, string> = {};
      // Ensure each chip is only assigned once
      for (const [k, v] of Object.entries(prev)) {
        if (v !== chip && k !== itemId) {
          next[k] = v;
        }
      }
      next[itemId] = chip;
      return next;
    });
    setActiveChip(null);
  };

  const handleAssignMatch = (itemId: string) => {
    if (!activeChip) {
      // Clicking an already assigned slot clears it so the user can re-pair
      if (matches[itemId]) {
        setMatches((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
      }
      return;
    }
    assignChipToItem(itemId, activeChip);
  };

  const handleChipDragStart = (e: React.DragEvent<HTMLButtonElement>, chip: string) => {
    e.dataTransfer.setData('text/plain', chip);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedChip(chip);
    setActiveChip(chip);
  };

  const handleChipDragEnd = () => {
    setDraggedChip(null);
    setDragOverItem(null);
  };

  const handleSlotDragOver = (e: React.DragEvent<HTMLButtonElement>, itemId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverItem !== itemId) {
      setDragOverItem(itemId);
    }
  };

  const handleSlotDragLeave = (itemId: string) => {
    if (dragOverItem === itemId) {
      setDragOverItem(null);
    }
  };

  const handleSlotDrop = (e: React.DragEvent<HTMLButtonElement>, itemId: string) => {
    e.preventDefault();
    const chip = e.dataTransfer.getData('text/plain') || draggedChip;
    if (chip && MATCHING_CHIPS.includes(chip)) {
      assignChipToItem(itemId, chip);
    }
    setDraggedChip(null);
    setDragOverItem(null);
  };

  const handleResetPreview = () => {
    setMatches({});
    setActiveChip(null);
    setDraggedChip(null);
    setDragOverItem(null);
  };

  const filledCount = Object.keys(matches).length;
  const correctCount = MATCHING_ITEMS.filter((item) => matches[item.id] === item.correct).length;
  const usedChips = new Set(Object.values(matches));

  // Bootstrap settings & levels
  useEffect(() => {
    Promise.all([getAppSettings(), getLevels()])
      .then(([st, lvls]) => {
        setSettings(st);
        setLevels(lvls);
      })
      .catch(() => { });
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
      .catch(() => { });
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
        message: err instanceof Error ? err.message : String(err),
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
        message: err instanceof Error ? err.message : String(err),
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
      className={`fixed inset-0 z-[100] bg-gradient-to-b from-slate-50 via-white to-blue-50/70 flex items-center justify-center p-6 transition-opacity duration-500 ${
        splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="text-center space-y-4">
        <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-blue-500/15 animate-pulse"
          />
          <img
            src="/sipena-logo.jpeg"
            alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
            className="relative w-16 h-16 rounded-full object-contain bg-white border border-slate-200/90 shadow-md animate-pulse"
          />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-bold text-slate-800 tracking-tight">
            SIPENA &mdash; SMA Muhammadiyah 18 Jakarta
          </p>
          <p className="text-xs text-slate-500">Menyiapkan platform ujian...</p>
        </div>
      </div>
    </div>
  );

  if (!modeChecked) {
    return splashOverlay;
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 flex flex-col selection:bg-blue-100 selection:text-blue-900">
      {showSplash && splashOverlay}
      {/* 1. Header / Navbar */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/90 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Kiri: Logo + Nama SIPENA + Subjudul */}
          <button
            type="button"
            onClick={() => {
              if (!exambroMode) setView('landing');
            }}
            className={`flex items-center gap-3 text-left group min-w-0 ${
              exambroMode ? 'cursor-default' : 'cursor-pointer'
            }`}
          >
            <img
              src="/sipena-logo.jpeg"
              alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
              className="w-10 h-10 rounded-full object-contain bg-white border border-slate-200/80 shadow-xs shrink-0"
            />

            <div className="min-w-0">
              <span className="block text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-tight group-hover:text-blue-800 transition-colors">
                SIPENA
              </span>
              <span className="block text-[11px] sm:text-xs font-medium text-slate-500 truncate leading-tight mt-0.5">
                {settings.subtitle || 'SMA Muhammadiyah 18 Jakarta'}
              </span>
            </div>
          </button>

          {/* Kanan: Tombol Portal Pengawas & Guru (hanya tampil di website biasa) */}
          {!exambroMode && (
            <div className="flex items-center shrink-0">
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:text-blue-800 border border-slate-300/90 shadow-2xs transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="hidden sm:inline">Portal Pengawas &amp; Guru</span>
                <span className="sm:hidden">Pengawas &amp; Guru</span>
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* 2. Hero Section (Landing View) */}
        {view === 'landing' && (
          <section className="relative overflow-hidden bg-gradient-to-b from-white via-slate-50 to-blue-50/40">
            {/* Subtle background grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_0.8px,transparent_0.8px)] [background-size:24px_24px] opacity-30"
            />

            {/* Above-the-fold Hero Wrapper */}
            <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 min-h-[calc(100vh-64px)] flex items-center">
              <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
                {/* Kolom Kiri */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 text-white text-[10px] sm:text-[11px] font-bold tracking-wider uppercase shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                    SISTEM PENILAIAN AKADEMIK CBT ONLINE
                  </div>

                  <div className="space-y-3">
                    <h1 className="text-3xl md:text-4xl lg:text-5xl font-black text-blue-950 tracking-tight leading-[1.08]">
                      SIPENA SMAM 18
                    </h1>
                    <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                      Platform pelaksanaan ujian berbasis komputer resmi SMA Muhammadiyah 18 Jakarta
                      yang dirancang{' '}
                      <span className="font-semibold text-slate-800">
                        stabil, aman, dan terintegrasi
                      </span>{' '}
                      dengan perlindungan anti-tab, mode kiosk, serta sinkronisasi jawaban otomatis.
                    </p>
                  </div>

                  {/* 2 Tombol CTA Sejajar */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setView('login')}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm shadow-md shadow-blue-700/20 transition-all cursor-pointer"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>Mulai Ujian</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 hover:text-blue-900 border border-slate-300 font-semibold text-sm shadow-xs transition-colors cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 text-slate-500" />
                      <span>Panduan Peserta</span>
                    </button>
                  </div>

                  {/* 3 Kartu Metrik Ringkas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                    <div className="bg-white rounded-xl border border-slate-200/90 p-3 shadow-xs hover:border-blue-200 transition-colors">
                      <div className="flex items-center gap-1.5 text-blue-700 mb-1">
                        <Cpu className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Konkurensi
                        </span>
                      </div>
                      <p className="text-lg font-black text-slate-900 leading-tight">100+</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Uji simultan stabil</p>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200/90 p-3 shadow-xs hover:border-blue-200 transition-colors">
                      <div className="flex items-center gap-1.5 text-emerald-600 mb-1">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Keamanan
                        </span>
                      </div>
                      <p className="text-lg font-black text-slate-900 leading-tight">Anti-Tab</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Kunci otomatis &amp; watermark</p>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200/90 p-3 shadow-xs hover:border-blue-200 transition-colors">
                      <div className="flex items-center gap-1.5 text-indigo-600 mb-1">
                        <Database className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Sync
                        </span>
                      </div>
                      <p className="text-lg font-black text-slate-900 leading-tight">Local-First</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Hemat kuota database</p>
                    </div>
                  </div>
                </div>

                {/* Kolom Kanan: Interactive Preview Card (Compact) */}
                <div className="lg:col-span-6">
                  <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xl shadow-slate-300/40 overflow-hidden">
                    {/* Window Chrome */}
                    <div className="flex items-center gap-2.5 px-3.5 py-2 bg-slate-100/90 border-b border-slate-200">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                      </div>
                      <div className="flex-1 bg-white border border-slate-200 rounded-md px-2.5 py-0.5 text-[10px] font-mono text-slate-500 truncate flex items-center gap-1.5">
                        <Lock className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                        <span className="truncate">sipena.smam18.sch.id/ruang-ujian</span>
                      </div>
                      <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold uppercase tracking-wider">
                        Live Preview
                      </span>
                    </div>

                    {/* Preview Body */}
                    <div className="p-3.5 sm:p-4 space-y-3">
                      {/* Header Soal & Timer */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-900 text-white text-[10px] font-bold tracking-wider uppercase whitespace-nowrap">
                            SOAL NO. 15
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold whitespace-nowrap">
                            Menjodohkan
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-amber-800 font-mono text-xs font-bold tabular-nums shrink-0">
                          <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                          <span>{formatTimer(previewSeconds)}</span>
                        </div>
                      </div>

                      {/* Instruksi Soal */}
                      <p className="text-xs text-slate-700 leading-snug font-medium">
                        Pasangkan besaran fisika berikut dengan satuan SI yang tepat:
                      </p>

                      {/* Daftar Chip Jawaban Kanan */}
                      <div className="space-y-1">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          Tarik (drag) atau ketuk satuan SI, lalu letakkan di kotak pasangan
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {MATCHING_CHIPS.map((chip) => {
                            const isActive = activeChip === chip;
                            const isDragging = draggedChip === chip;
                            const isUsed = usedChips.has(chip);
                            return (
                              <button
                                key={chip}
                                type="button"
                                draggable={true}
                                onDragStart={(e) => handleChipDragStart(e, chip)}
                                onDragEnd={handleChipDragEnd}
                                onClick={() => setActiveChip(isActive ? null : chip)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold transition-all select-none cursor-grab active:cursor-grabbing ${isDragging
                                  ? 'opacity-50 scale-95 bg-blue-100 border-blue-400 text-blue-800'
                                  : isActive
                                    ? 'bg-blue-700 border-blue-700 text-white shadow-sm ring-2 ring-blue-200'
                                    : isUsed
                                      ? 'bg-slate-100 border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
                                      : 'bg-white border-blue-200 text-blue-800 hover:bg-blue-50 hover:border-blue-400 shadow-2xs'
                                  }`}
                              >
                                <GripVertical
                                  className={`w-3 h-3 shrink-0 ${isActive ? 'text-blue-200' : 'text-slate-400'
                                    }`}
                                />
                                <span>{chip}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Premis Kiri & Kotak Pasangan */}
                      <div className="space-y-1.5">
                        {MATCHING_ITEMS.map((item) => {
                          const assigned = matches[item.id];
                          const isCorrect = assigned === item.correct;
                          const isWrong = Boolean(assigned) && !isCorrect;
                          const isDragOver = dragOverItem === item.id;
                          return (
                            <div
                              key={item.id}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-3 py-1.5 rounded-lg border transition-all ${isDragOver
                                ? 'bg-blue-50/70 border-blue-300'
                                : isCorrect
                                  ? 'bg-emerald-50/90 border-emerald-300'
                                  : isWrong
                                    ? 'bg-rose-50/70 border-rose-200'
                                    : 'bg-slate-50/80 border-slate-200'
                                }`}
                            >
                              <span className="text-xs font-semibold text-slate-800">
                                {item.label}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleAssignMatch(item.id)}
                                onDragOver={(e) => handleSlotDragOver(e, item.id)}
                                onDragLeave={() => handleSlotDragLeave(item.id)}
                                onDrop={(e) => handleSlotDrop(e, item.id)}
                                className={`w-full sm:w-44 min-h-[32px] px-2.5 py-1 rounded-md border text-[11px] font-bold flex items-center justify-between gap-1.5 transition-all cursor-pointer ${isDragOver
                                  ? 'bg-blue-50 border-2 border-dashed border-blue-500 text-blue-700'
                                  : isCorrect
                                    ? 'bg-emerald-100/80 border-emerald-400 text-emerald-900'
                                    : isWrong
                                      ? 'bg-white border-rose-300 text-rose-700 hover:bg-rose-50'
                                      : 'bg-white border-dashed border-slate-300 text-slate-400 hover:border-blue-400 hover:text-slate-500'
                                  }`}
                              >
                                {assigned ? (
                                  <span className="truncate">{assigned}</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-medium truncate">
                                    <ArrowRight className="w-3 h-3 shrink-0 opacity-70" />
                                    <span>Tarik jawaban ke sini</span>
                                  </span>
                                )}
                                {isCorrect && (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Feedback Ringkas & Reset Preview */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 min-h-[24px] text-[11px]">
                        <span
                          className={`font-semibold ${correctCount === MATCHING_ITEMS.length
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                            }`}
                        >
                          {correctCount === MATCHING_ITEMS.length
                            ? 'Hebat! Semua pasangan sudah benar.'
                            : `Pasangan benar: ${correctCount} / ${MATCHING_ITEMS.length}`}
                        </span>

                        {filledCount > 0 ? (
                          <button
                            type="button"
                            onClick={handleResetPreview}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 transition-colors shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Reset Preview</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400 hidden sm:inline">
                            Klik pasangan untuk melepas
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status Bar Bawah Kartu */}
                    <div className="px-3.5 py-2 bg-slate-900 text-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          <span>Kiosk: Aktif</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          <span>Anti-Blur: Aktif</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                          <span>Sync: Siap</span>
                        </span>
                      </div>
                      <span className="text-slate-400 hidden sm:inline">SIPENA</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Panel: Akses Ujian Sesuai Perangkat (Di bawah lipatan / below-the-fold) */}
            <div className="relative bg-slate-50/90 border-t border-slate-200/80">
              <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200/80 text-[11px] font-bold uppercase tracking-wider mb-2">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Mode Ujian Terkunci</span>
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-blue-950 tracking-tight">
                      Akses Ujian Sesuai Perangkat
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1">
                      Pilih aplikasi pengaman sesuai perangkat Anda untuk memulai ujian dengan mode kiosk penuh.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Card 1: Android (Exambro APK) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-emerald-300 hover:shadow-md transition-all flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
                          <Smartphone className="w-5 h-5" />
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider">
                          Android
                        </span>
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-black text-slate-900">
                          Android (Exambro APK)
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed mt-1">
                          Gunakan aplikasi resmi <strong>SIPENA Exambro</strong> dengan fitur kunci layar, anti-screenshot, dan alarm peringatan otomatis.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setNotice({
                            title: 'Unduh SIPENA Exambro (Android APK)',
                            message:
                              'Silakan minta file installer SIPENA-Exambro.apk terbaru kepada Panitia / Proktor Ujian sekolah.\n\nSetelah terpasang, buka aplikasi SIPENA Exambro dan ikuti petunjuk pengawas untuk mengaktifkan mode kunci layar.',
                          })
                        }
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Info / Unduh Exambro APK</span>
                      </button>
                    </div>
                  </div>

                  {/* Card 2: iPhone / iPad (iOS & iPadOS) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-blue-300 hover:shadow-md transition-all flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/70 flex items-center justify-center shrink-0">
                          <Tablet className="w-5 h-5" />
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-[10px] font-bold uppercase tracking-wider">
                          iOS / iPadOS
                        </span>
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-black text-slate-900">
                          iPhone / iPad
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed mt-1">
                          Pasang <strong>Safe Exam Browser</strong> dari App Store, lalu buka file konfigurasi <code>.seb</code> di bawah untuk langsung masuk ujian.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <a
                        href="https://apps.apple.com/app/safeexambrowser/id1155002964"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>Buka App Store (SEB)</span>
                      </a>
                      <a
                        href="/sipena-exam.seb"
                        download="sipena-exam.seb"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-xs transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Unduh Konfigurasi SEB (.seb)</span>
                      </a>
                    </div>
                  </div>

                  {/* Card 3: Laptop / PC (Windows & Mac) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/70 flex items-center justify-center shrink-0">
                          <Laptop className="w-5 h-5" />
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-bold uppercase tracking-wider">
                          Windows / Mac
                        </span>
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-black text-slate-900">
                          Laptop / PC (Windows &amp; Mac)
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed mt-1">
                          Unduh <strong>Safe Exam Browser</strong> resmi, kemudian klik dua kali file <code>.seb</code> untuk masuk ke mode fullscreen terkunci.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <a
                        href="https://safeexambrowser.org/download_en.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>Download SEB Resmi</span>
                      </a>
                      <a
                        href="/sipena-exam.seb"
                        download="sipena-exam.seb"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-xs transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Unduh Konfigurasi SEB (.seb)</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Student Login Form View */}
        {view === 'login' && (
          <section className="relative flex-1 flex items-center justify-center px-4 py-4 sm:py-5 bg-gradient-to-b from-white via-slate-50 to-blue-50/40 overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_0.8px,transparent_0.8px)] [background-size:24px_24px] opacity-35"
            />

            <div className="relative w-full max-w-md bg-white rounded-3xl shadow-xl shadow-slate-200/70 border border-slate-200/90 overflow-hidden">
              {/* Top Accent Bar */}
              <div className="h-1.5 w-full bg-gradient-to-r from-blue-950 via-blue-700 to-indigo-600" />

              <div className="p-5 sm:p-6">
                {/* Top Corner Back Button (hanya di website biasa) */}
                <div className="flex items-center justify-between mb-3.5">
                  {!exambroMode ? (
                    <button
                      type="button"
                      onClick={() => setView('landing')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-slate-600 hover:text-blue-900 bg-slate-50 hover:bg-blue-50 border border-slate-200/80 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Kembali ke Beranda</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Mode Exambro
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-bold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Peserta
                  </span>
                </div>

                <div className="text-center mb-4">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-900 to-indigo-700 text-white flex items-center justify-center mx-auto mb-2.5 shadow-md shadow-blue-900/20">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-blue-950 tracking-tight leading-tight">
                    Login Peserta Ujian
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Masukkan data peserta dengan benar untuk memulai ujian
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-3">
                  <div>
                    <label
                      htmlFor="login-nisn"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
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
                      className="w-full h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-tingkat"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                    >
                      Tingkat
                    </label>
                    <div className="relative">
                      <select
                        id="login-tingkat"
                        required
                        value={tingkat}
                        onChange={(e) => setTingkat(e.target.value)}
                        className="w-full h-10 appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all cursor-pointer"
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
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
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
                          className="w-full h-10 appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all cursor-pointer"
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
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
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
                          className="w-full h-10 appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all cursor-pointer"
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
                    className="w-full mt-1.5 h-10 py-2.5 rounded-xl bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-900 hover:to-indigo-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-800/20 transition-all disabled:opacity-60 cursor-pointer"
                  >
                    <span>{loadingLogin ? 'Memverifikasi...' : 'Lanjut ke Konfirmasi Tes'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          </section>
        )}

        {/* Confirm Student & Token View */}
        {view === 'confirm' && student && (
          <section className="relative flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-gradient-to-b from-white via-slate-50 to-blue-50/40 overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_0.8px,transparent_0.8px)] [background-size:24px_24px] opacity-35"
            />

            <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-xl shadow-slate-200/70 border border-slate-200/90 overflow-hidden">
              {/* Top Accent Bar */}
              <div className="h-1.5 w-full bg-gradient-to-r from-blue-950 via-blue-700 to-indigo-600" />

              <div className="p-6 sm:p-8">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center justify-center shrink-0">
                      <UserCheck className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-black text-blue-950 tracking-tight leading-tight">
                        Konfirmasi Data Peserta
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Periksa identitas &amp; masukkan token ujian
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold uppercase tracking-wider shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Terverifikasi
                  </span>
                </div>

                {/* Ringkasan Identitas Siswa */}
                <div className="bg-slate-50/90 rounded-2xl p-4 sm:p-5 border border-slate-200/80 mb-4 space-y-3.5">
                  <div className="pb-3 border-b border-slate-200/70">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Nama Lengkap Peserta
                    </p>
                    <p className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug mt-0.5">
                      {student.nama}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        NISN / No. Peserta
                      </p>
                      <p className="font-mono font-bold text-slate-800 truncate mt-0.5">
                        {student.nisn}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Kelas / Ruang
                      </p>
                      <p className="font-semibold text-slate-800 truncate mt-0.5">
                        {student.kelas} / {student.ruang}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Mata Pelajaran
                      </p>
                      <p className="font-bold text-blue-700 leading-snug mt-0.5">
                        {student.mataPelajaran}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Alokasi Waktu
                      </p>
                      <div className="inline-flex items-center gap-1.5 mt-0.5 px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200/70 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{student.waktuMenit} Menit</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tata Tertib & Keamanan Ujian (Ringkas) */}
                <div className="rounded-2xl bg-amber-50/80 border border-amber-200/90 p-3.5 sm:p-4 mb-5">
                  <div className="flex items-center gap-2 text-amber-900 mb-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-xs font-bold uppercase tracking-wider">
                      Tata Tertib &amp; Keamanan Ujian
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-900/90 leading-relaxed list-disc list-inside">
                    <li>
                      Dilarang berpindah tab atau memperkecil layar (<span className="font-semibold">akun terkunci otomatis</span>).
                    </li>
                    <li>
                      Jawaban tersimpan otomatis di perangkat (<span className="font-semibold">Local-First</span>) &amp; tersinkronisasi.
                    </li>
                    <li>Pastikan koneksi stabil &amp; token sesuai arahan pengawas.</li>
                  </ul>
                </div>

                {/* Form Token */}
                <form onSubmit={handleStartExam} className="space-y-4">
                  <div>
                    <label
                      htmlFor="confirm-token"
                      className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-blue-700" />
                      <span>Token Ujian (dari Pengawas / Proktor)</span>
                    </label>
                    <input
                      id="confirm-token"
                      type="text"
                      required
                      autoComplete="off"
                      value={token}
                      onChange={(e) => setToken(e.target.value.toUpperCase())}
                      placeholder="MASUKKAN TOKEN"
                      className="w-full px-4 py-3.5 sm:py-4 rounded-2xl border-2 border-blue-200 bg-blue-50/40 text-center text-lg sm:text-xl font-black font-mono uppercase tracking-[0.28em] text-blue-950 placeholder:text-slate-400 placeholder:font-semibold placeholder:text-xs placeholder:tracking-widest focus:bg-white focus:border-blue-700 focus:ring-4 focus:ring-blue-600/15 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStudent(null);
                        setToken('');
                        setView('login');
                      }}
                      className="px-4 py-3.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Kembali</span>
                    </button>
                    <button
                      type="submit"
                      disabled={loadingToken}
                      className="flex-1 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-60 cursor-pointer"
                    >
                      <PlayCircle className="w-5 h-5" />
                      <span>{loadingToken ? 'Menyiapkan Soal...' : 'MULAI MENGERJAKAN UJIAN'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </section>
        )}

        {/* Finished View */}
        {view === 'finished' && finishResult && (
          <div className="flex-1 flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8 text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">Ujian Selesai!</h2>
              <p className="text-sm text-slate-600 mb-6">
                Terima kasih, jawaban Anda telah berhasil disimpan ke server.
              </p>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 mb-6 text-sm space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Soal Terjawab</span>
                  <span className="font-bold text-slate-900">
                    {finishResult.answered} / {finishResult.total}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Nilai Akhir</span>
                  <span className="font-bold text-blue-700 text-base">{finishResult.score}</span>
                </div>
              </div>
              <div className="space-y-2.5">
                {finishResult.submitStatus === 'success' && (
                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(new Event('sipena-authorized-exit'));
                    }}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Selesai &amp; Keluar Aplikasi</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setView(exambroMode ? 'login' : 'landing');
                    setStudent(null);
                    setExamData(null);
                    setFinishResult(null);
                    setToken('');
                  }}
                  className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm cursor-pointer"
                >
                  {exambroMode ? 'Kembali ke Login Peserta' : 'Kembali ke Beranda'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* 3. Footer Resmi Sekolah */}
      <footer className="bg-white border-t border-slate-200/90 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center sm:items-end justify-between gap-3 text-center sm:text-left">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-slate-900">
              SIPENA &mdash; SMA Muhammadiyah 18 Jakarta
            </p>
            <p className="text-xs text-slate-500">
              Jl. Panjang No. 19, Kebayoran Lama, Jakarta
            </p>
          </div>

          <div className="space-y-0.5 sm:text-right">
            <p className="text-xs font-medium text-slate-600">
              &copy; 2026 SMA Muhammadiyah 18 Jakarta. All rights reserved.
            </p>
            <p className="text-[11px] text-slate-400">
              Kompatibel untuk Android, iOS, Windows &amp; Mac
            </p>
          </div>
        </div>
      </footer>

      {/* Guide Modal */}
      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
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

            <ol className="space-y-3 text-sm text-slate-600 mb-6 list-decimal list-inside">
              <li>
                Pastikan perangkat terhubung dengan jaringan internet stabil dan daya baterai
                mencukupi.
              </li>
              <li>
                Klik <strong className="text-slate-800">Mulai Ujian</strong>, lalu masukkan NISN /
                No. Peserta, Tingkat, Kelas, dan Mata Pelajaran yang sesuai.
              </li>
              <li>
                Periksa data konfirmasi peserta, kemudian masukkan{' '}
                <strong className="text-slate-800">Token Ujian</strong> dari pengawas atau proktor.
              </li>
              <li>
                Selama ujian berlangsung, <strong className="text-rose-600">jangan berpindah tab</strong>,
                memperkecil layar, atau membuka aplikasi lain karena sistem akan mengunci akun secara
                otomatis.
              </li>
              <li>
                Jawaban tersimpan otomatis secara lokal (<strong className="text-slate-800">Local-First</strong>)
                dan disinkronkan ke server saat ujian selesai.
              </li>
            </ol>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowGuide(false);
                  setView('login');
                }}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span>Lanjut Login</span>
                <ArrowRight className="w-4 h-4" />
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
              className={`text-lg font-bold mb-2 ${notice.danger ? 'text-rose-600' : 'text-slate-900'
                }`}
            >
              {notice.title}
            </h3>
            <p className="text-sm text-slate-600 whitespace-pre-line mb-5">{notice.message}</p>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
