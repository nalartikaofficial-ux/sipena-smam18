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
    async (isAutoTimeout = false) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setConfirmModalOpen(false);

      try {
        const res = await submitTkaExam(student.nisn, kodeSoal, answersRef.current);
        clearLocalExamSession(student.nisn, student.mataPelajaran);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        onExamFinished({
          score: res.score,
          answered: res.answered,
          total: res.total,
        });
      } catch (err) {
        submittingRef.current = false;
        setSubmitting(false);
        if (!isAutoTimeout) {
          alert(
            'Gagal mengirim jawaban ke server. Periksa koneksi internet Anda lalu coba lagi.\n' +
              (err instanceof Error ? err.message : String(err))
          );
        }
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

      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {settings.logoUrl && (
              <img
                src={settings.logoUrl}
                alt="Logo"
                className="w-9 h-9 rounded-lg object-contain bg-slate-100 p-1 shrink-0"
              />
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {student.mataPelajaran}
              </h1>
              <p className="text-xs text-slate-500 truncate">
                {student.nama} • {student.kelas} ({student.nisn})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Font size */}
            <div className="hidden sm:flex items-center bg-slate-100 rounded-lg p-1 border border-slate-200">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`px-2 py-1 text-xs font-bold rounded-md transition-colors ${
                    fontSize === sz
                      ? 'bg-white text-blue-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                </button>
              ))}
            </div>

            {/* Timer */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-sm sm:text-base font-bold border ${
                secondsLeft <= 300
                  ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                  : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTime(secondsLeft)}</span>
            </div>

            {/* Fullscreen button if not active */}
            {!isFullscreen && (
              <button
                type="button"
                onClick={requestFullscreen}
                className="p-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                title="Aktifkan Layar Penuh"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}

            {/* Mobile Nav Drawer Toggle */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold text-xs border border-slate-200"
            >
              <LayoutGrid className="w-4 h-4" />
              <span>
                {answeredCount}/{questions.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question Card */}
        <section className="lg:col-span-8 xl:col-span-9 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-7">
          <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <span className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs sm:text-sm font-bold">
                Soal No. {currentIndex + 1}
              </span>
              <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md">
                {currentQuestion?.jenis_soal === 'PG'
                  ? 'Pilihan Ganda'
                  : currentQuestion?.jenis_soal === 'PGK_MCMA'
                  ? 'Pilihan Ganda Kompleks'
                  : currentQuestion?.jenis_soal === 'PGK_KATEGORI'
                  ? 'Benar / Salah'
                  : 'Menjodohkan'}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                setRagu((prev) => ({
                  ...prev,
                  [String(currentQuestion.id)]: !prev[String(currentQuestion.id)],
                }))
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                ragu[String(currentQuestion?.id)]
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Ragu-ragu</span>
            </button>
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

          {/* Bottom Navigation */}
          <div className="mt-8 pt-5 border-t border-slate-100 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 shadow-xs"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
              >
                <Send className="w-4 h-4" />
                <span>Selesai Ujian</span>
              </button>
            )}
          </div>
        </section>

        {/* Desktop Question Grid Sidebar */}
        <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sticky top-20">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-800">Navigasi Soal</h2>
            <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
              {answeredCount} / {questions.length} Terjawab
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 max-h-[55vh] overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isRagu = ragu[String(q.id)];
              const isDone = isQuestionAnswered(q);

              return (
                <button
                  key={q.id ?? idx}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-10 rounded-xl text-xs font-bold border transition-all ${
                    isCurrent
                      ? 'ring-2 ring-blue-600 ring-offset-1 border-blue-600 bg-blue-600 text-white'
                      : isRagu
                      ? 'bg-amber-400 text-slate-900 border-amber-500'
                      : isDone
                      ? 'bg-emerald-500 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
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
            className="mt-5 w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-xs"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Kumpulkan Ujian</span>
          </button>
        </aside>
      </main>

      {/* Mobile Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="w-80 max-w-full bg-white h-full p-5 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="font-bold text-slate-900">Daftar Nomor Soal</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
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
                    className={`h-10 rounded-xl text-xs font-bold border ${
                      isCurrent
                        ? 'bg-blue-600 text-white border-blue-600'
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
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm"
            >
              Kumpulkan Ujian
            </button>
          </div>
        </div>
      )}

      {/* Confirm Finish Modal */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 text-amber-600 mb-3">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900">Konfirmasi Selesai Ujian</h3>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              Anda telah menjawab <strong>{answeredCount}</strong> dari{' '}
              <strong>{questions.length}</strong> soal. Setelah dikumpulkan, Anda tidak dapat
              mengubah jawaban lagi.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
              >
                Periksa Lagi
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmitExam(false)}
                className="px-5 py-2 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 flex items-center gap-2 disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Mengirim...' : 'Ya, Kumpulkan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
