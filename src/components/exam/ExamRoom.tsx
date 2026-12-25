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

  const submittingRef = useRef(false);
  const lockedRef = useRef(false);
  const answersRef = useRef(answers);
  const raguRef = useRef(ragu);
  const indexRef = useRef(currentIndex);
  const secondsRef = useRef(secondsLeft);

  answersRef.current = answers;
  raguRef.current = ragu;
  indexRef.current = currentIndex;
  secondsRef.current = secondsLeft;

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

  // Anti-cheat: Tab switch, window blur, pagehide, beforeunload
  useEffect(() => {
    const triggerLock = (reason: string) => {
      if (submittingRef.current || lockedRef.current) return;
      lockedRef.current = true;
      setPrivacyCurtain(true);
      persistLocal();
      lockStudentAccountOnly(student.nisn, reason).finally(() => {
        onAccountLocked(reason);
      });
    };

    const handleVisibility = () => {
      if (document.hidden) {
        triggerLock('Meninggalkan tab/aplikasi ujian (visibilitychange)');
      }
    };

    const handleBlur = () => {
      triggerLock('Kehilangan fokus layar ujian (window blur)');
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
  }, [onAccountLocked, persistLocal, student.nisn]);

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

      {/* 1. Compact Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Soal Number, Type Badge & Subject/Identity */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src="/sipena-logo.jpeg"
              alt="Logo SIPENA"
              className="hidden sm:block w-9 h-9 rounded-full object-contain bg-white border border-slate-200/80 shadow-xs shrink-0"
            />

            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="inline-flex items-center px-2.5 sm:px-3 py-1 rounded-lg bg-blue-950 text-white text-xs sm:text-sm font-extrabold tracking-tight whitespace-nowrap shrink-0">
                Soal {currentIndex + 1} / {questions.length}
              </span>
              <span className="inline-flex items-center px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[10px] sm:text-xs font-bold whitespace-nowrap shrink-0">
                <span className="sm:hidden">{questionTypeShort}</span>
                <span className="hidden sm:inline">{questionTypeLabel}</span>
              </span>
            </div>

            <div className="hidden md:block min-w-0 pl-2 border-l border-slate-200">
              <h1 className="text-sm font-bold text-slate-900 truncate leading-tight">
                {student.mataPelajaran}
              </h1>
              <p className="text-[11px] text-slate-500 truncate leading-tight">
                {student.nama} • {student.kelas} ({student.nisn})
              </p>
            </div>
          </div>

          {/* Right: High-Contrast Timer, Fullscreen & Mobile Drawer */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Timer */}
            <div
              className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-xl font-mono text-xs sm:text-sm font-extrabold tabular-nums shadow-xs ${
                secondsLeft <= 300
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-blue-900 text-white'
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
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 font-bold text-xs border border-slate-200 transition-colors cursor-pointer shrink-0"
            >
              <LayoutGrid className="w-4 h-4 text-blue-700 shrink-0" />
              <span className="hidden sm:inline">Daftar Soal</span>
              <span className="text-[11px] font-mono text-slate-600">
                {answeredCount}/{questions.length}
              </span>
            </button>
          </div>
        </div>
        {/* Thin subtle progress line under header */}
        <div className="h-0.5 w-full bg-slate-100">
          <div
            className="h-full bg-gradient-to-r from-blue-700 to-indigo-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-24 lg:pb-8 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Question Card */}
        <section className="lg:col-span-8 xl:col-span-9 bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:p-7">
          {/* Card Toolbar: Mobile Identity + Font Size + Ragu-ragu */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-5 border-b border-slate-100">
            <div className="min-w-0">
              <p className="md:hidden text-xs font-bold text-slate-800 truncate">
                {student.mataPelajaran}
              </p>
              <p className="md:hidden text-[11px] text-slate-500 truncate">
                {student.nama} • {student.kelas}
              </p>
              <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 font-medium">
                <span>Ukuran Teks:</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto md:ml-0">
              {/* Font size control (accessible on mobile & desktop) */}
              <div
                className="inline-flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200/90"
                role="group"
                aria-label="Pengaturan ukuran teks"
              >
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setFontSize(sz)}
                    className={`min-w-[34px] px-2.5 py-1.5 text-xs font-extrabold rounded-lg transition-all cursor-pointer ${
                      fontSize === sz
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                  </button>
                ))}
              </div>

              {/* Desktop Ragu-ragu toggle */}
              <button
                type="button"
                onClick={() =>
                  setRagu((prev) => ({
                    ...prev,
                    [String(currentQuestion.id)]: !prev[String(currentQuestion.id)],
                  }))
                }
                className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border-2 transition-colors cursor-pointer ${
                  isCurrentRagu
                    ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Ragu-Ragu</span>
              </button>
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
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold bg-gradient-to-r from-blue-800 to-indigo-700 text-white hover:from-blue-900 hover:to-indigo-800 shadow-md shadow-blue-800/15 transition-all cursor-pointer"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Selesai Ujian</span>
              </button>
            )}
          </div>
        </section>

        {/* Desktop Question Grid Sidebar */}
        <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 sticky top-22">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-slate-900">Navigasi Soal</h2>
            <span className="text-xs font-bold text-blue-800 bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-full tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
            <div
              className="h-full bg-gradient-to-r from-blue-700 to-emerald-500 rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Color Legend */}
          <div className="grid grid-cols-2 gap-2 text-[11px] font-medium text-slate-600 mb-4 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-blue-800 shrink-0" />
              <span>Aktif</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-500 shrink-0" />
              <span>Dijawab ({answeredCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-400 shrink-0" />
              <span>Ragu ({raguCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300 shrink-0" />
              <span>Belum ({questions.length - answeredCount})</span>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2 max-h-[50vh] overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isRagu = ragu[String(q.id)];
              const isDone = isQuestionAnswered(q);

              return (
                <button
                  key={q.id ?? idx}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-10 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                    isCurrent
                      ? 'ring-2 ring-blue-700 ring-offset-1 border-blue-800 bg-blue-800 text-white shadow-xs'
                      : isRagu
                      ? 'bg-amber-400 text-slate-900 border-amber-500'
                      : isDone
                      ? 'bg-emerald-500 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-blue-300'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setConfirmModalOpen(true)}
            className="mt-5 w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Selesai Ujian</span>
          </button>
        </aside>
      </main>

      {/* Mobile Sticky Bottom Action Bar */}
      <nav
        aria-label="Navigasi soal"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200/90 px-3 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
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
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <Flag className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ragu-Ragu</span>
          </button>

          {currentIndex < questions.length - 1 ? (
            <button
              type="button"
              onClick={() =>
                setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
              }
              className="py-2.5 px-2 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-800 to-indigo-700 text-white flex items-center justify-center gap-1 shadow-xs cursor-pointer"
            >
              <span className="truncate">Berikutnya</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmModalOpen(true)}
              className="py-2.5 px-2 rounded-xl text-xs font-bold bg-emerald-600 text-white flex items-center justify-center gap-1 shadow-xs cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Selesai Ujian</span>
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-80 max-w-[90vw] bg-white h-full p-5 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div>
                <h2 className="font-extrabold text-slate-900 text-base">Daftar Soal</h2>
                <p className="text-xs text-slate-500">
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
                <span className="w-3 h-3 rounded bg-blue-800 shrink-0" />
                <span>Aktif</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-500 shrink-0" />
                <span>Dijawab ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-400 shrink-0" />
                <span>Ragu ({raguCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300 shrink-0" />
                <span>Belum ({questions.length - answeredCount})</span>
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
                    className={`h-11 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                      isCurrent
                        ? 'ring-2 ring-blue-700 ring-offset-1 bg-blue-800 text-white border-blue-800'
                        : isRagu
                        ? 'bg-amber-400 text-slate-900 border-amber-500'
                        : isDone
                        ? 'bg-emerald-500 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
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
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Selesai Ujian</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirm Finish Modal */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div
              className={`flex items-center gap-3 mb-3 ${
                submitStatus === 'error' ? 'text-rose-600' : 'text-amber-600'
              }`}
            >
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900">
                {submitStatus === 'error'
                  ? 'Gagal Mengirim Jawaban!'
                  : 'Konfirmasi Selesai Ujian'}
              </h3>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              Anda telah menjawab <strong>{answeredCount}</strong> dari{' '}
              <strong>{questions.length}</strong> soal. Setelah dikumpulkan, Anda tidak dapat
              mengubah jawaban lagi.
            </p>
            {submitStatus === 'error' && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 space-y-1">
                <p className="font-bold">
                  Data ujian BELUM masuk ke server. Aplikasi tetap terkunci demi keamanan jawaban Anda.
                </p>
                {submitErrorMsg && <p className="text-rose-700">{submitErrorMsg}</p>}
                <p>
                  Periksa koneksi internet Anda lalu tekan <strong>Coba Kirim Ulang</strong>, atau
                  hubungi pengawas ruang.
                </p>
              </div>
            )}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setSubmitStatus('idle');
                  setSubmitErrorMsg('');
                  setConfirmModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitExam(false)}
                className={`px-5 py-2 rounded-xl text-sm font-bold text-white flex items-center gap-2 disabled:opacity-60 cursor-pointer ${
                  submitStatus === 'error'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Mengirim...'
                    : submitStatus === 'error'
                    ? 'Coba Kirim Ulang'
                    : 'Ya, Kumpulkan'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
