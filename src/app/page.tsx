'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  KeyRound,
  LogOut,
  PlayCircle,
  ShieldCheck,
  UserCheck,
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

type ViewState = 'login' | 'confirm' | 'exam' | 'finished';

export default function HomePage() {
  const [view, setView] = useState<ViewState>('login');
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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white/90 backdrop-blur-md border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="Logo Sekolah"
                className="w-10 h-10 rounded-xl object-contain bg-slate-100 p-1"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-xs">
                S
              </div>
            )}
            <div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                {settings.title}
              </h1>
              <p className="text-xs text-slate-500">{settings.subtitle}</p>
            </div>
          </div>

          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Panel Admin / Guru</span>
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {view === 'login' && (
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200 p-6 sm:p-8">
            <div className="text-center mb-6">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                className="w-full mt-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60"
              >
                <span>{loadingLogin ? 'Memverifikasi...' : 'Lanjut ke Konfirmasi Tes'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {view === 'confirm' && student && (
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200 p-6 sm:p-8">
            <div className="flex items-center gap-3 pb-4 mb-5 border-b border-slate-100">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <UserCheck className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Konfirmasi Data Peserta</h2>
                <p className="text-xs text-slate-500">
                  Pastikan identitas & mata pelajaran sudah sesuai
                </p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-4 space-y-2.5 text-sm mb-6 border border-slate-200/70">
              <div className="flex justify-between">
                <span className="text-slate-500">NISN / No. Peserta</span>
                <span className="font-bold text-slate-900">{student.nisn}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nama Lengkap</span>
                <span className="font-bold text-slate-900">{student.nama}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Kelas / Ruang</span>
                <span className="font-semibold text-slate-800">
                  {student.kelas} / {student.ruang}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Mata Pelajaran</span>
                <span className="font-bold text-blue-700">{student.mataPelajaran}</span>
              </div>
              <div className="flex justify-between">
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
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                  className="px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Kembali</span>
                </button>
                <button
                  type="submit"
                  disabled={loadingToken}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
                >
                  <PlayCircle className="w-5 h-5" />
                  <span>{loadingToken ? 'Menyiapkan Soal...' : 'MULAI MENGERJAKAN UJIAN'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {view === 'finished' && finishResult && (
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
                <span className="font-bold text-blue-600 text-base">{finishResult.score}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setView('login');
                setStudent(null);
                setExamData(null);
                setFinishResult(null);
                setToken('');
              }}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm"
            >
              Kembali ke Halaman Login
            </button>
          </div>
        )}
      </main>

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
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
