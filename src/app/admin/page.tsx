'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  LogIn,
  User,
} from 'lucide-react';
import type { StaffSession } from '@/types';
import { authenticateStaff } from '@/lib/admin-service';
import { isExambroMode } from '@/lib/exambro';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

export default function AdminPage() {
  const router = useRouter();
  const [blockedInExambro, setBlockedInExambro] = useState(true);
  const [staff, setStaff] = useState<StaffSession | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isExambroMode()) {
      router.replace('/');
      return;
    }
    setBlockedInExambro(false);
  }, [router]);

  if (blockedInExambro) {
    return null;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await authenticateStaff(username, password);
      if (!res.success || !res.staff) {
        setError(res.message || 'Login gagal.');
        return;
      }
      setStaff(res.staff);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  if (staff) {
    return <AdminDashboard staff={staff} onLogout={() => setStaff(null)} />;
  }

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50 lg:bg-white">
      {/* Panel Kiri: Identitas Visual & Ringkasan Portal (Desktop) */}
      <section className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative overflow-hidden bg-[#162d4a] text-white flex-col justify-between p-10 xl:p-12">
        <img
          src="/images/bg-ujian-smam18.jpg"
          alt="Suasana ujian digital SMA Muhammadiyah 18 Jakarta"
          loading="eager"
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#162d4a]/95 via-[#1e3a5f]/90 to-[#1b3152]/95"
        />

        {/* Header Identitas */}
        <div className="relative z-10 flex items-center gap-3.5">
          <img
            src="/images/logo-sipena-clean.png"
            alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
            width={56}
            height={56}
            loading="eager"
            decoding="sync"
            className="w-14 h-14 shrink-0 rounded-full object-contain"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-300 leading-none">
              SMA MUHAMMADIYAH 18 JAKARTA
            </p>
            <p className="text-2xl font-bold text-white leading-tight mt-0.5 tracking-tight">
              SIPENA
            </p>
          </div>
        </div>

        {/* Konten Utama Panel Kiri */}
        <div className="relative z-10 max-w-md space-y-6">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
              Pusat Manajemen Ujian Digital
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              Kelola pelaksanaan asesmen harian, PTS, dan PAS secara tertib dalam satu ruang kerja
              terpadu bagi sekolah.
            </p>
          </div>

          <ul className="space-y-3 pt-1">
            <li className="flex items-center gap-3 text-sm text-slate-100">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 border border-white/15">
                <FileText className="w-4 h-4 text-sky-200" strokeWidth={1.75} />
              </span>
              <span className="font-medium">Kelola Paket &amp; Butir Soal</span>
            </li>
            <li className="flex items-center gap-3 text-sm text-slate-100">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 border border-white/15">
                <Activity className="w-4 h-4 text-sky-200" strokeWidth={1.75} />
              </span>
              <span className="font-medium">Pantau Progres per Kelas</span>
            </li>
            <li className="flex items-center gap-3 text-sm text-slate-100">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 border border-white/15">
                <BarChart3 className="w-4 h-4 text-sky-200" strokeWidth={1.75} />
              </span>
              <span className="font-medium">Rekap &amp; Analisis Nilai</span>
            </li>
          </ul>
        </div>

        {/* Footer Tipis */}
        <p className="relative z-10 text-xs text-slate-300/90">
          &copy; 2026 SMA Muhammadiyah 18 Jakarta &bull; Portal Resmi CBT
        </p>
      </section>

      {/* Panel Kanan: Form Login Pengelola */}
      <section className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center bg-slate-50 lg:bg-white px-5 py-8 sm:px-8 lg:px-12 xl:px-16">
        <div className="w-full max-w-sm sm:max-w-md mx-auto">
          {/* Header Identitas Kompak (Mobile & Tablet < lg) */}
          <div className="flex lg:hidden items-center gap-3 pb-6 mb-6 border-b border-slate-200">
            <img
              src="/images/logo-sipena-clean.png"
              alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
              width={44}
              height={44}
              loading="eager"
              decoding="sync"
              className="w-11 h-11 shrink-0 rounded-full object-contain"
            />
            <p className="text-sm font-semibold text-[#1e3a5f] leading-snug">
              SIPENA &bull; SMA Muhammadiyah 18 Jakarta
            </p>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-[#1e3a5f] transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="mb-7 space-y-1.5">
            <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Portal Admin, Guru &amp; Proktor
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Masuk ke Panel
            </h2>
            <p className="text-sm text-slate-500 leading-relaxed text-balance">
              Gunakan akun pengelola atau guru untuk melanjutkan.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3.5 py-2.5 text-sm"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="staff-username"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <User
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                  strokeWidth={1.75}
                />
                <input
                  id="staff-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                  strokeWidth={1.75}
                />
                <input
                  id="staff-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full pl-10 pr-11 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1e3a5f] focus:ring-2 focus:ring-[#1e3a5f]/15 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 focus:outline-none focus:text-[#1e3a5f] transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" strokeWidth={2} />
                  <span>Masuk ke Panel</span>
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-xs text-slate-500 text-center leading-relaxed">
            Lupa password? Hubungi operator kurikulum atau admin SIPENA.
          </p>
        </div>
      </section>
    </main>
  );
}
