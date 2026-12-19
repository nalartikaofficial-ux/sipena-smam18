'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  GripVertical,
  HelpCircle,
  KeyRound,
  Lock,
  LogOut,
  MonitorCheck,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Wifi,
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
  const [showGuide, setShowGuide] = useState(false);
  const [previewSeconds, setPreviewSeconds] = useState<number>(INITIAL_PREVIEW_SECONDS);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [draggedChip, setDraggedChip] = useState<string | null>(null);
  const [dragOverItem, setDragOverItem] = useState<string | null>(null);
  const [matches, setMatches] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<AppSettings>({
    logoUrl: '',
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
  } | null>(null);

  const [notice, setNotice] = useState<{ title: string; message: string; danger?: boolean } | null>(
    null
  );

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
          setFinishResult(res);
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

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 flex flex-col selection:bg-blue-100 selection:text-blue-900">
      {/* 1. Header / Navbar */}
      <header className="bg-white border-b border-slate-200/90 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-2 sm:gap-4">
          {/* Kiri: Logo + Judul + Badges */}
          <button
            type="button"
            onClick={() => setView('landing')}
            className="flex items-center gap-2.5 sm:gap-3 text-left group min-w-0 flex-1 cursor-pointer"
          >
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="Logo SMA Muhammadiyah 18 Jakarta"
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl object-contain bg-slate-50 border border-slate-200/80 p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-blue-800 to-blue-600 text-white flex items-center justify-center font-black text-sm sm:text-base tracking-tight shadow-sm shrink-0">
                18
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <span className="text-sm sm:text-lg font-extrabold text-slate-900 tracking-tight leading-none group-hover:text-blue-800 transition-colors">
                  SIPENA
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-[9px] sm:text-[10px] font-bold tracking-wider uppercase leading-none whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                  CBT ENGINE
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-1 min-w-0">
                <span className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
                  {settings.subtitle || 'SMA Muhammadiyah 18 Jakarta'}
                </span>
                <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[9px] font-bold tracking-wider uppercase leading-none shrink-0">
                  OFFICIAL PROPRIETARY
                </span>
              </div>
            </div>
          </button>

          {/* Kanan: Tombol tunggal Portal Pengawas & Guru */}
          <div className="flex items-center shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:text-blue-800 border border-slate-300/90 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
              <span className="hidden sm:inline">Portal Pengawas &amp; Guru</span>
              <span className="sm:hidden">Pengawas &amp; Guru</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* 2. Hero Section (Landing View) */}
        {view === 'landing' && (
          <section className="relative flex-1 flex items-center overflow-hidden bg-gradient-to-b from-white via-slate-50 to-blue-50/40">
            {/* Subtle background grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_0.8px,transparent_0.8px)] [background-size:24px_24px] opacity-35"
            />

            <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                {/* Kolom Kiri */}
                <div className="lg:col-span-6 space-y-6">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900 text-white text-[11px] font-bold tracking-wider uppercase shadow-sm">
                    <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
                    SISTEM PENILAIAN AKADEMIK CBT ONLINE
                  </div>

                  <div className="space-y-4">
                    <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-black text-blue-950 tracking-tight leading-[1.08]">
                      SIPENA SMAM 18
                    </h1>
                    <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                      Platform pelaksanaan ujian berbasis komputer resmi SMA Muhammadiyah 18 Jakarta
                      yang dirancang{' '}
                      <span className="font-semibold text-slate-800">
                        stabil, aman, dan terintegrasi
                      </span>{' '}
                      dengan perlindungan anti-tab, mode kiosk, serta sinkronisasi jawaban otomatis.
                    </p>
                  </div>

                  {/* 2 Tombol CTA Sejajar */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setView('login')}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm sm:text-base shadow-lg shadow-blue-700/20 transition-all cursor-pointer"
                    >
                      <PlayCircle className="w-5 h-5" />
                      <span>Mulai Ujian</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 hover:text-blue-900 border border-slate-300 font-semibold text-sm sm:text-base shadow-xs transition-colors cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 text-slate-500" />
                      <span>Panduan Peserta</span>
                    </button>
                  </div>

                  {/* 3 Kartu Metrik Ringkas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-blue-200 transition-colors">
                      <div className="flex items-center gap-2 text-blue-700 mb-1.5">
                        <Cpu className="w-4 h-4 shrink-0" />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Konkurensi
                        </span>
                      </div>
                      <p className="text-xl font-black text-slate-900 leading-tight">100+</p>
                      <p className="text-xs text-slate-500 mt-0.5">Uji simultan stabil</p>
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-blue-200 transition-colors">
                      <div className="flex items-center gap-2 text-emerald-600 mb-1.5">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Keamanan
                        </span>
                      </div>
                      <p className="text-xl font-black text-slate-900 leading-tight">Anti-Tab</p>
                      <p className="text-xs text-slate-500 mt-0.5">Kunci otomatis &amp; watermark</p>
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-blue-200 transition-colors">
                      <div className="flex items-center gap-2 text-indigo-600 mb-1.5">
                        <Database className="w-4 h-4 shrink-0" />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Sync
                        </span>
                      </div>
                      <p className="text-xl font-black text-slate-900 leading-tight">Local-First</p>
                      <p className="text-xs text-slate-500 mt-0.5">Hemat kuota database</p>
                    </div>
                  </div>
                </div>

                {/* Kolom Kanan: Interactive Preview Card ala Jendela Browser */}
                <div className="lg:col-span-6">
                  <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xl shadow-slate-300/50 overflow-hidden">
                    {/* Window Chrome */}
                    <div className="flex items-center gap-3 px-4 py-3 bg-slate-100/90 border-b border-slate-200">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="w-3 h-3 rounded-full bg-rose-400" />
                        <span className="w-3 h-3 rounded-full bg-amber-400" />
                        <span className="w-3 h-3 rounded-full bg-emerald-400" />
                      </div>
                      <div className="flex-1 bg-white border border-slate-200 rounded-md px-3 py-1 text-[11px] font-mono text-slate-500 truncate flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span className="truncate">sipena.smam18.sch.id/ruang-ujian</span>
                      </div>
                      <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider">
                        Live Preview
                      </span>
                    </div>

                    {/* Preview Body */}
                    <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
                      {/* Header Soal & Timer */}
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="inline-flex items-center px-2 sm:px-2.5 py-1 rounded-lg bg-blue-900 text-white text-[10px] sm:text-[11px] font-bold tracking-wider uppercase whitespace-nowrap">
                            SOAL NO. 15
                          </span>
                          <span className="inline-flex items-center px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] sm:text-[11px] font-semibold whitespace-nowrap">
                            Menjodohkan
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-800 font-mono text-xs sm:text-sm font-bold tabular-nums shrink-0">
                          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{formatTimer(previewSeconds)}</span>
                        </div>
                      </div>

                      {/* Instruksi Soal */}
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                        Pasangkan besaran fisika berikut dengan satuan SI yang tepat:
                      </p>

                      {/* Daftar Chip Jawaban Kanan */}
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Tarik (drag) atau ketuk satuan SI, lalu letakkan di kotak pasangan
                        </p>
                        <div className="flex flex-wrap gap-2">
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
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all select-none cursor-grab active:cursor-grabbing ${
                                  isDragging
                                    ? 'opacity-50 scale-95 bg-blue-100 border-blue-400 text-blue-800'
                                    : isActive
                                      ? 'bg-blue-700 border-blue-700 text-white shadow-sm ring-2 ring-blue-200'
                                      : isUsed
                                        ? 'bg-slate-100 border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600'
                                        : 'bg-white border-blue-200 text-blue-800 hover:bg-blue-50 hover:border-blue-400 shadow-2xs'
                                }`}
                              >
                                <GripVertical
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive ? 'text-blue-200' : 'text-slate-400'
                                  }`}
                                />
                                <span>{chip}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Premis Kiri & Kotak Pasangan */}
                      <div className="space-y-2.5">
                        {MATCHING_ITEMS.map((item) => {
                          const assigned = matches[item.id];
                          const isCorrect = assigned === item.correct;
                          const isWrong = Boolean(assigned) && !isCorrect;
                          const isDragOver = dragOverItem === item.id;
                          return (
                            <div
                              key={item.id}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-all ${
                                isDragOver
                                  ? 'bg-blue-50/70 border-blue-300'
                                  : isCorrect
                                    ? 'bg-emerald-50/90 border-emerald-300'
                                    : isWrong
                                      ? 'bg-rose-50/70 border-rose-200'
                                      : 'bg-slate-50/80 border-slate-200'
                              }`}
                            >
                              <span className="text-xs sm:text-sm font-semibold text-slate-800">
                                {item.label}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleAssignMatch(item.id)}
                                onDragOver={(e) => handleSlotDragOver(e, item.id)}
                                onDragLeave={() => handleSlotDragLeave(item.id)}
                                onDrop={(e) => handleSlotDrop(e, item.id)}
                                className={`w-full sm:w-48 min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                                  isDragOver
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
                                  <span className="inline-flex items-center gap-1.5 font-medium truncate">
                                    <ArrowRight className="w-3 h-3 shrink-0 opacity-70" />
                                    <span>Tarik jawaban ke sini</span>
                                  </span>
                                )}
                                {isCorrect && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Feedback Ringkas & Reset Preview */}
                      <div className="flex items-center justify-between gap-2 pt-1 min-h-[28px] text-xs">
                        <span
                          className={`font-semibold ${
                            correctCount === MATCHING_ITEMS.length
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 transition-colors shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Preview</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 hidden sm:inline">
                            Klik pasangan untuk melepas
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status Bar Bawah Kartu */}
                    <div className="px-4 sm:px-6 py-2.5 bg-slate-900 text-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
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
                      <span className="text-slate-400 hidden sm:inline">SIPENA ENGINE</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Student Login Form View */}
        {view === 'login' && (
          <div className="flex-1 flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100">
            <div className="w-full max-w-md space-y-3">
              <button
                type="button"
                onClick={() => setView('landing')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Beranda</span>
              </button>

              <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200 p-6 sm:p-8">
                <div className="text-center mb-6">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto mb-3 border border-blue-100">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">Login Peserta Ujian</h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    Masukkan data peserta dengan benar untuk memulai ujian
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      NISN / No. Peserta
                    </label>
                    <input
                      type="text"
                      required
                      value={nisn}
                      onChange={(e) => setNisn(e.target.value)}
                      placeholder="Contoh: 0081234567"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tingkat
                    </label>
                    <select
                      required
                      value={tingkat}
                      onChange={(e) => setTingkat(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">-- Pilih Tingkat --</option>
                      {levels.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Kelas
                      </label>
                      <select
                        required
                        disabled={!tingkat}
                        value={kelas}
                        onChange={(e) => setKelas(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">-- Pilih Kelas --</option>
                        {classes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Mata Pelajaran
                      </label>
                      <select
                        required
                        disabled={!tingkat}
                        value={mapel}
                        onChange={(e) => setMapel(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">-- Pilih Mapel --</option>
                        {subjects.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loadingLogin}
                    className="w-full mt-2 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <span>{loadingLogin ? 'Memverifikasi...' : 'Lanjut ke Konfirmasi Tes'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Student & Token View */}
        {view === 'confirm' && student && (
          <div className="flex-1 flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100">
            <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200 p-6 sm:p-8">
              <div className="flex items-center gap-3 pb-4 mb-5 border-b border-slate-100">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Konfirmasi Data Peserta</h2>
                  <p className="text-xs text-slate-500">
                    Pastikan identitas &amp; mata pelajaran sudah sesuai
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 space-y-2.5 text-sm mb-6 border border-slate-200/70">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">NISN / No. Peserta</span>
                  <span className="font-bold text-slate-900">{student.nisn}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Nama Lengkap</span>
                  <span className="font-bold text-slate-900 text-right">{student.nama}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Kelas / Ruang</span>
                  <span className="font-semibold text-slate-800">
                    {student.kelas} / {student.ruang}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Mata Pelajaran</span>
                  <span className="font-bold text-blue-700 text-right">
                    {student.mataPelajaran}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Alokasi Waktu</span>
                  <span className="font-semibold text-slate-800">{student.waktuMenit} Menit</span>
                </div>
              </div>

              <form onSubmit={handleStartExam} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Token Ujian (dari Pengawas / Proktor)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      value={token}
                      onChange={(e) => setToken(e.target.value.toUpperCase())}
                      placeholder="Masukkan Token"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStudent(null);
                      setToken('');
                      setView('login');
                    }}
                    className="px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="submit"
                    disabled={loadingToken}
                    className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    <PlayCircle className="w-5 h-5" />
                    <span>{loadingToken ? 'Menyiapkan Soal...' : 'MULAI MENGERJAKAN UJIAN'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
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
              <button
                type="button"
                onClick={() => {
                  setView('landing');
                  setStudent(null);
                  setExamData(null);
                  setFinishResult(null);
                  setToken('');
                }}
                className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm cursor-pointer"
              >
                Kembali ke Beranda
              </button>
            </div>
          </div>
        )}
      </main>

      {/* 3. Footer Status Bar */}
      <footer className="bg-white border-t border-slate-200 py-3">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600 text-center sm:text-left">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            <span>
              <strong className="font-semibold text-slate-800">Kompatibilitas Sistem:</strong>{' '}
              Dioptimalkan untuk Laptop, Chromebook, Tablet &amp; Smartphone
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400 tracking-wide">
            <MonitorCheck className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
            <span>SYS_STATUS: ONLINE</span>
            <span>&bull;</span>
            <span className="inline-flex items-center gap-1">
              <Wifi className="w-3 h-3 text-emerald-500" />
              SUPABASE_SYNC: READY
            </span>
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
