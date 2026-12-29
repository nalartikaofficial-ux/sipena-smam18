'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  LayoutGrid,
  Lock,
  Maximize2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ExamAnswerValue,
  ExamQuestion,
  StudentSession,
} from '@/types';
import {
  clearLocalExamSession,
  lockAccountOnAppCloseKeepalive,
  lockStudentAccountOnly,
  saveExamProgressLocalOnly,
  submitTkaExam,
} from '@/lib/exam-service';
import { ExamWatermark } from './ExamWatermark';
import { QuestionRenderer } from './QuestionRenderer';
import { getErrorMessage } from '@/lib/supabase';

interface ExamRoomProps {
  settings: AppSettings;
  student: StudentSession;
  kodeSoal: string;
  initialQuestions: ExamQuestion[];
  initialAnswers?: Record<string, ExamAnswerValue>;
  initialRagu?: Record<string, boolean>;
  initialIndex?: number;
  initialDurationSeconds: number;
  onExamFinished: (result: { score: number; answered: number; total: number }) => void;
  onAccountLocked: (reason: string) => void;
}

export function ExamRoom({
  settings,
  student,
  kodeSoal,
  initialQuestions,
  initialAnswers = {},
  initialRagu = {},
  initialIndex = 0,
  initialDurationSeconds,
  onExamFinished,
  onAccountLocked,
}: ExamRoomProps) {
  const [questions] = useState<ExamQuestion[]>(initialQuestions);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [answers, setAnswers] = useState<Record<string, ExamAnswerValue>>(initialAnswers);
  const [ragu, setRagu] = useState<Record<string, boolean>>(initialRagu);
  const [secondsLeft, setSecondsLeft] = useState(initialDurationSeconds);
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'submitting' | 'error'>('idle');
  const [submitErrorMsg, setSubmitErrorMsg] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [privacyCurtain, setPrivacyCurtain] = useState(false);
  const [violationWarning, setViolationWarning] = useState<{
    count: number;
    max: number;
    reason: string;
  } | null>(null);

  const maxViolations = Math.min(10, Math.max(1, Number(settings.batasPelanggaran) || 3));
  const submittingRef = useRef(false);
  const lockedRef = useRef(false);
  const violationCountRef = useRef(0);
  const lastViolationAtRef = useRef(0);
  const answersRef = useRef(answers);
  const raguRef = useRef(ragu);
  const indexRef = useRef(currentIndex);
  const secondsRef = useRef(secondsLeft);

  answersRef.current = answers;
  raguRef.current = ragu;
  indexRef.current = currentIndex;
  secondsRef.current = secondsLeft;

  // Load saved font size preference
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sipena_exam_font_size');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') {
        setFontSize(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleSetFontSize = useCallback((sz: 'sm' | 'md' | 'lg') => {
    setFontSize(sz);
    try {
      window.localStorage.setItem('sipena_exam_font_size', sz);
    } catch {
      // ignore
    }
  }, []);

  const persistLocal = useCallback(() => {
    if (submittingRef.current || lockedRef.current) return;
    saveExamProgressLocalOnly(student.nisn, student.mataPelajaran, {
      kodeSoal,
      questions,
      currentIndex: indexRef.current,
      answers: answersRef.current,
      ragu: raguRef.current,
      durationSeconds: secondsRef.current,
      savedAt: Date.now(),
    });
  }, [kodeSoal, questions, student.mataPelajaran, student.nisn]);

  // Save on answer/ragu/index change
  useEffect(() => {
    persistLocal();
  }, [answers, ragu, currentIndex, persistLocal]);

  // Request Fullscreen & WakeLock on mount
  const requestFullscreen = useCallback(async () => {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    requestFullscreen();
    let wakeLock: WakeLockSentinel | null = null;
    const acquireWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // ignore
      }
    };
    acquireWakeLock();

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    setIsFullscreen(Boolean(document.fullscreenElement));

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [requestFullscreen]);

  // Anti-cheat: Tab switch, window blur, pagehide, beforeunload (honors batasPelanggaran)
  useEffect(() => {
    const triggerViolation = (reason: string) => {
      if (submittingRef.current || lockedRef.current) return;
      const now = Date.now();
      // Cooldown so a single tab switch firing both visibilitychange & blur counts once
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      const nextCount = violationCountRef.current + 1;
      violationCountRef.current = nextCount;
      persistLocal();

      if (nextCount >= maxViolations) {
        lockedRef.current = true;
        setViolationWarning(null);
        setPrivacyCurtain(true);
        lockStudentAccountOnly(student.nisn, reason).finally(() => {
          onAccountLocked(reason);
        });
      } else {
        setViolationWarning({
          count: nextCount,
          max: maxViolations,
          reason,
        });
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        triggerViolation('Meninggalkan tab/aplikasi ujian (visibilitychange)');
      }
    };

    const handleBlur = () => {
      triggerViolation('Kehilangan fokus layar ujian (window blur)');
    };

    const handlePageHide = () => {
      if (submittingRef.current || lockedRef.current) return;
      lockedRef.current = true;
      persistLocal();
      lockAccountOnAppCloseKeepalive(
        student.nisn,
        'Menutup atau keluar dari aplikasi ujian'
      );
    };

    const handleContextMenu = (e: MouseEvent) => e.preventDefault();
    const handleCopyCut = (e: ClipboardEvent) => e.preventDefault();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyCut);
    document.addEventListener('cut', handleCopyCut);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyCut);
      document.removeEventListener('cut', handleCopyCut);
    };
  }, [maxViolations, onAccountLocked, persistLocal, student.nisn]);

  const handleSubmitExam = useCallback(
    async (_isAutoTimeout = false) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitStatus('submitting');
      setSubmitErrorMsg('');
      setConfirmModalOpen(true);

      try {
        const res = await submitTkaExam(student.nisn, kodeSoal, answersRef.current);
        if (!res.success) {
          throw new Error('Server tidak mengonfirmasi penyimpanan jawaban.');
        }
        clearLocalExamSession(student.nisn, student.mataPelajaran);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setConfirmModalOpen(false);
        onExamFinished({
          score: res.score,
          answered: res.answered,
          total: res.total,
        });
      } catch (err) {
        submittingRef.current = false;
        setSubmitting(false);
        setSubmitStatus('error');
        setSubmitErrorMsg(
          getErrorMessage(err) || 'Koneksi terputus atau server belum merespons.'
        );
        setConfirmModalOpen(true);
      }
    },
    [kodeSoal, onExamFinished, student.mataPelajaran, student.nisn]
  );

  // Countdown Timer
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmitExam(true);
          return 0;
        }
        const next = prev - 1;
        if (next % 5 === 0) {
          secondsRef.current = next;
          persistLocal();
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [handleSubmitExam, persistLocal]);

  const formatTime = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const isQuestionAnswered = (q: ExamQuestion) => {
    const ans = answers[String(q.id)];
    if (ans === undefined || ans === null || ans === '') return false;
    if (Array.isArray(ans)) return ans.length > 0;
    if (typeof ans === 'object') return Object.keys(ans).length > 0;
    return true;
  };

  const currentQuestion = questions[currentIndex];
  const answeredCount = questions.filter(isQuestionAnswered).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const raguCount = questions.filter((q) => Boolean(ragu[String(q.id)])).length;
  const progressPct =
    questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;
  const isCurrentRagu = Boolean(currentQuestion && ragu[String(currentQuestion.id)]);
  const questionTypeLabel =
    currentQuestion?.jenis_soal === 'PG'
      ? 'Pilihan Ganda'
      : currentQuestion?.jenis_soal === 'PGK_MCMA'
      ? 'PG Kompleks'
      : currentQuestion?.jenis_soal === 'PGK_KATEGORI'
      ? 'Benar / Salah'
      : 'Menjodohkan';
  const questionTypeShort =
    currentQuestion?.jenis_soal === 'PG'
      ? 'PG'
      : currentQuestion?.jenis_soal === 'PGK_MCMA'
      ? 'PGK'
      : currentQuestion?.jenis_soal === 'PGK_KATEGORI'
      ? 'B / S'
      : 'Jodoh';
  const fontSizeClass =
    fontSize === 'sm' ? 'exam-font-sm' : fontSize === 'lg' ? 'exam-font-lg' : 'exam-font-md';

  if (privacyCurtain) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <ShieldAlert className="w-16 h-16 text-rose-500 mb-4" />
        <h2 className="text-xl font-bold mb-2">Akses Ujian Dikunci</h2>
        <p className="text-slate-300 max-w-md text-sm">
          Sistem mendeteksi Anda meninggalkan layar ujian. Akun Anda telah dinonaktifkan
          sementara.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col exam-protected">
      <ExamWatermark student={student} />

      {/* 1. Compact Sticky Top Header (tanpa backdrop-blur berat) */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Logo + Subject / Student */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src="/images/logo-sipena-clean.png"
              alt="Logo SIPENA"
              width={40}
              height={40}
              loading="eager"
              decoding="sync"
              className="hidden sm:block w-10 h-10 shrink-0 rounded-full object-contain"
            />

            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-bold text-[#1e3a5f] truncate leading-tight">
                {student.mataPelajaran}
              </h1>
              <p className="text-[11px] text-slate-500 truncate leading-tight">
                {student.nama} &bull; {student.kelas}
              </p>
            </div>
          </div>

          {/* Right: Progress Count, Timer, Fullscreen & Mobile Drawer */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Answered counter pill (desktop) */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-600 tabular-nums">
              <span>Terjawab</span>
              <span className="font-extrabold text-[#1e3a5f]">
                {answeredCount} / {questions.length}
              </span>
            </div>

            {/* Timer: #1e3a5f normal, amber < 10 min, rose < 5 min */}
            <div
              className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-xl font-mono text-xs sm:text-sm font-extrabold tabular-nums ${
                secondsLeft < 300
                  ? 'bg-rose-600 text-white'
                  : secondsLeft < 600
                  ? 'bg-amber-500 text-white'
                  : 'bg-[#1e3a5f] text-white'
              }`}
              aria-live="polite"
            >
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{formatTime(secondsLeft)}</span>
            </div>

            {/* Fullscreen button if not active */}
            {!isFullscreen && (
              <button
                type="button"
                onClick={requestFullscreen}
                className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer shrink-0"
                title="Aktifkan Layar Penuh"
                aria-label="Aktifkan Layar Penuh"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}

            {/* Mobile Nav Drawer Toggle */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs border border-slate-200 transition-colors cursor-pointer shrink-0"
            >
              <LayoutGrid className="w-4 h-4 text-[#1e3a5f] shrink-0" />
              <span className="hidden sm:inline">Daftar Soal</span>
              <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                {answeredCount}/{questions.length}
              </span>
            </button>
          </div>
        </div>
        {/* Thin progress bar under header */}
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full bg-[#1e3a5f] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-24 lg:pb-8 flex flex-col lg:flex-row gap-5 lg:gap-6 items-start">
        {/* Question Card */}
        <section className="flex-1 min-w-0 w-full bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-7">
          {/* Card Header: Number/Type Badge + A- / A+ */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-5 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center px-3 py-1 rounded-lg bg-[#1e3a5f] text-white text-xs sm:text-sm font-extrabold tracking-tight tabular-nums whitespace-nowrap">
                Soal {currentIndex + 1} / {questions.length}
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 text-[11px] sm:text-xs font-bold whitespace-nowrap">
                <span className="sm:hidden">{questionTypeShort}</span>
                <span className="hidden sm:inline">{questionTypeLabel}</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden md:inline text-xs text-slate-500 font-medium">
                Ukuran Teks:
              </span>
              <div
                className="inline-flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200"
                role="group"
                aria-label="Pengaturan ukuran teks"
              >
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => handleSetFontSize(sz)}
                    className={`min-w-[34px] px-2.5 py-1 text-xs font-extrabold rounded-lg transition-colors cursor-pointer ${
                      fontSize === sz
                        ? 'bg-white text-[#1e3a5f] shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {currentQuestion && (
            <QuestionRenderer
              question={currentQuestion}
              answer={answers[String(currentQuestion.id)]}
              fontSizeClass={fontSizeClass}
              onChange={(val) =>
                setAnswers((prev) => ({
                  ...prev,
                  [String(currentQuestion.id)]: val,
                }))
              }
            />
          )}

          {/* Desktop Bottom Navigation */}
          <div className="hidden lg:flex mt-8 pt-5 border-t border-slate-100 items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setRagu((prev) => ({
                  ...prev,
                  [String(currentQuestion.id)]: !prev[String(currentQuestion.id)],
                }))
              }
              className={`inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold border-2 transition-colors cursor-pointer ${
                isCurrentRagu
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <Flag className="w-4 h-4" />
              <span>{isCurrentRagu ? 'Ditandai Ragu' : 'Ragu-Ragu'}</span>
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold bg-[#1e3a5f] hover:bg-[#162d4a] text-white transition-colors cursor-pointer"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold bg-[#1e3a5f] hover:bg-[#162d4a] text-white transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Selesai &amp; Kumpulkan</span>
              </button>
            )}
          </div>
        </section>

        {/* Desktop Question Grid Sidebar */}
        <aside className="hidden lg:block lg:w-[300px] lg:shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sticky top-20">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-slate-900">Navigasi Soal</h2>
            <span className="text-xs font-bold text-[#1e3a5f] bg-[#1e3a5f]/10 border border-[#1e3a5f]/15 px-2.5 py-1 rounded-full tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
            <div
              className="h-full bg-[#1e3a5f] rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Color Legend */}
          <div className="grid grid-cols-2 gap-2 text-[11px] font-medium text-slate-600 mb-4 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded border-2 border-[#1e3a5f] bg-white shrink-0" />
              <span>Aktif</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[#1e3a5f] shrink-0" />
              <span className="tabular-nums">Dijawab ({answeredCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-400 shrink-0" />
              <span className="tabular-nums">Ragu ({raguCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300 shrink-0" />
              <span className="tabular-nums">Belum ({unansweredCount})</span>
            </div>
          </div>

          <div className="max-h-[52vh] overflow-y-auto overflow-x-visible -mx-1 px-1">
            <div className="grid grid-cols-5 gap-2.5 p-1 overflow-visible">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isRagu = ragu[String(q.id)];
                const isDone = isQuestionAnswered(q);

                return (
                  <button
                    key={q.id ?? idx}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`aspect-square w-full rounded-lg text-xs font-extrabold tabular-nums border transition-colors cursor-pointer flex items-center justify-center ${
                      isCurrent
                        ? isDone
                          ? 'ring-2 ring-[#1e3a5f] ring-offset-2 border-[#1e3a5f] bg-[#1e3a5f] text-white'
                          : isRagu
                          ? 'ring-2 ring-[#1e3a5f] ring-offset-2 border-amber-500 bg-amber-400 text-slate-900'
                          : 'ring-2 ring-[#1e3a5f] border-[#1e3a5f] bg-white text-[#1e3a5f]'
                        : isRagu
                        ? 'bg-amber-400 text-slate-900 border-amber-500'
                        : isDone
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:border-[#1e3a5f]/40'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmModalOpen(true)}
            className="mt-5 w-full py-3 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Kumpulkan Ujian</span>
          </button>
        </aside>
      </main>

      {/* Mobile Sticky Bottom Action Bar (tanpa backdrop-blur berat) */}
      <nav
        aria-label="Navigasi soal"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-3 py-2.5 shadow-[0_-2px_10px_rgba(15,23,42,0.06)]"
      >
        <div className="max-w-3xl mx-auto grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            className="py-2.5 px-2 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-700 flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">Sebelumnya</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setRagu((prev) => ({
                ...prev,
                [String(currentQuestion.id)]: !prev[String(currentQuestion.id)],
              }))
            }
            className={`py-2.5 px-2 rounded-xl text-xs font-bold border-2 flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              isCurrentRagu
                ? 'bg-amber-400 text-slate-900 border-amber-500'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <Flag className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ragu-ragu</span>
          </button>

          {currentIndex < questions.length - 1 ? (
            <button
              type="button"
              onClick={() =>
                setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
              }
              className="py-2.5 px-2 rounded-xl text-xs font-bold bg-[#1e3a5f] hover:bg-[#162d4a] text-white flex items-center justify-center gap-1 cursor-pointer"
            >
              <span className="truncate">Selanjutnya</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmModalOpen(true)}
              className="py-2.5 px-2 rounded-xl text-xs font-bold bg-[#1e3a5f] hover:bg-[#162d4a] text-white flex items-center justify-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Kumpulkan</span>
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end bg-slate-900/60"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-80 max-w-[90vw] bg-white h-full p-5 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div>
                <h2 className="font-extrabold text-slate-900 text-base">Daftar Soal</h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  {answeredCount} dari {questions.length} terjawab ({progressPct}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup daftar soal"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-medium text-slate-600 py-3 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded border-2 border-[#1e3a5f] bg-white shrink-0" />
                <span>Aktif</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#1e3a5f] shrink-0" />
                <span className="tabular-nums">Dijawab ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-400 shrink-0" />
                <span className="tabular-nums">Ragu ({raguCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300 shrink-0" />
                <span className="tabular-nums">Belum ({unansweredCount})</span>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2 py-4 overflow-y-auto flex-1">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isRagu = ragu[String(q.id)];
                const isDone = isQuestionAnswered(q);
                return (
                  <button
                    key={q.id ?? idx}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setDrawerOpen(false);
                    }}
                    className={`aspect-square w-full rounded-lg text-xs font-extrabold tabular-nums border transition-colors cursor-pointer flex items-center justify-center ${
                      isCurrent
                        ? isDone
                          ? 'ring-2 ring-[#1e3a5f] ring-offset-1 border-[#1e3a5f] bg-[#1e3a5f] text-white'
                          : isRagu
                          ? 'ring-2 ring-[#1e3a5f] ring-offset-1 border-amber-500 bg-amber-400 text-slate-900'
                          : 'ring-2 ring-[#1e3a5f] border-[#1e3a5f] bg-white text-[#1e3a5f]'
                        : isRagu
                        ? 'bg-amber-400 text-slate-900 border-amber-500'
                        : isDone
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setConfirmModalOpen(true);
              }}
              className="w-full py-3 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Kumpulkan Ujian</span>
            </button>
          </div>
        </div>
      )}

      {/* Violation Warning Modal (ketika pelanggaran < batasPelanggaran) */}
      {violationWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <ShieldAlert className="w-7 h-7 shrink-0" />
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Peringatan Pelanggaran ({violationWarning.count}/{violationWarning.max})
                </h3>
                <p className="text-xs text-rose-700 font-medium">
                  Tetap berada di layar ujian
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sistem mendeteksi aktivitas keluar layar / pindah tab. Jika pelanggaran mencapai{' '}
              <strong className="text-rose-700 tabular-nums">{violationWarning.max}x</strong>,
              akun ujian Anda akan dikunci otomatis oleh sistem.
            </p>
            <button
              type="button"
              onClick={() => {
                setViolationWarning(null);
                requestFullscreen();
              }}
              className="w-full py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-bold cursor-pointer"
            >
              Lanjutkan Ujian
            </button>
          </div>
        </div>
      )}

      {/* Confirm Finish Modal */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div
              className={`flex items-center gap-3 ${
                submitStatus === 'error' ? 'text-rose-600' : 'text-[#1e3a5f]'
              }`}
            >
              <AlertTriangle
                className={`w-7 h-7 shrink-0 ${
                  submitStatus === 'error' ? 'text-rose-600' : 'text-amber-500'
                }`}
              />
              <h3 className="text-lg font-bold text-slate-900">
                {submitStatus === 'error'
                  ? 'Gagal Mengirim Jawaban'
                  : 'Konfirmasi Kumpulkan Ujian'}
              </h3>
            </div>

            {/* 3 Summary Counters */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl bg-[#1e3a5f]/5 border border-[#1e3a5f]/15 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Terjawab
                </p>
                <p className="text-xl font-black text-[#1e3a5f] tabular-nums mt-0.5">
                  {answeredCount}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  Ragu-ragu
                </p>
                <p className="text-xl font-black text-amber-800 tabular-nums mt-0.5">
                  {raguCount}
                </p>
              </div>
              <div className="rounded-xl bg-slate-100 border border-slate-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Belum
                </p>
                <p className="text-xl font-black text-slate-800 tabular-nums mt-0.5">
                  {unansweredCount}
                </p>
              </div>
            </div>

            {submitStatus !== 'error' && (unansweredCount > 0 || raguCount > 0) && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
                Masih ada{' '}
                {unansweredCount > 0 && (
                  <strong className="tabular-nums">{unansweredCount} soal belum dijawab</strong>
                )}
                {unansweredCount > 0 && raguCount > 0 && ' dan '}
                {raguCount > 0 && (
                  <strong className="tabular-nums">{raguCount} soal ditandai ragu-ragu</strong>
                )}
                . Setelah dikumpulkan, jawaban tidak dapat diubah lagi.
              </div>
            )}

            {submitStatus === 'error' && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 space-y-1">
                <p className="font-bold">
                  Jawaban Anda masih tersimpan aman di perangkat ini dan BELUM masuk ke server.
                </p>
                {submitErrorMsg && <p className="text-rose-700">{submitErrorMsg}</p>}
                <p>
                  Periksa koneksi internet Anda lalu tekan <strong>Coba Kirim Lagi</strong>.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setSubmitStatus('idle');
                  setSubmitErrorMsg('');
                  setConfirmModalOpen(false);
                }}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitExam(false)}
                className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white flex items-center gap-2 disabled:opacity-60 cursor-pointer ${
                  submitStatus === 'error'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#1e3a5f] hover:bg-[#162d4a]'
                }`}
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Mengirim...'
                    : submitStatus === 'error'
                    ? 'Coba Kirim Lagi'
                    : 'Ya, Kumpulkan Sekarang'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
