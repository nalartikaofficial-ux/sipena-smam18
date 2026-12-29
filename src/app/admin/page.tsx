'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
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
    <main
      className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-[#eef2f7]"
      style={{
        backgroundImage:
          'radial-gradient(circle at 0% 0%, rgba(30, 58, 95, 0.11), transparent 46%), radial-gradient(#1e3a5f14 1px, transparent 1px)',
        backgroundSize: '100% 100%, 24px 24px',
      }}
    >
      <div className="w-full max-w-[960px] flex flex-col gap-3">
        <Link
          href="/"
          className="self-start inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#1e3a5f] transition-colors px-1"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
          <span>Kembali ke Beranda</span>
        </Link>

        <div className="w-full rounded-3xl overflow-hidden bg-white shadow-[0_28px_70px_-24px_rgba(15,35,60,0.28)] ring-1 ring-slate-900/5 grid grid-cols-1 lg:grid-cols-12">
          {/* Kolom Kiri — Panel Foto Editorial */}
          <section className="lg:col-span-5 relative flex flex-col justify-between p-7 sm:p-9 min-h-[220px] lg:min-h-[540px] overflow-hidden bg-[#0f233c]">
            <img
              src="/images/bg-ujian-smam18.jpg?v=2"
              alt="Suasana ujian digital SMA Muhammadiyah 18 Jakarta"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="absolute inset-0 w-full h-full object-cover object-[60%_38%]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(13,31,54,0.95)_0%,rgba(15,35,60,0.72)_42%,rgba(30,58,95,0.36)_68%,rgba(15,35,60,0.68)_100%)]"
            />

            {/* Bagian Atas: Identitas Resmi */}
            <div className="relative z-10 flex items-center gap-3">
              <img
                src="/images/logo-sipena-clean.png"
                alt="Logo SIPENA SMA Muhammadiyah 18 Jakarta"
                width={48}
                height={48}
                loading="eager"
                decoding="sync"
                className="w-12 h-12 shrink-0 rounded-full object-contain"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-white/80 uppercase leading-none">
                  SMA MUHAMMADIYAH 18 JAKARTA
                </p>
                <p className="text-xl font-bold tracking-tight text-white leading-tight mt-0.5">
                  SIPENA
                </p>
              </div>
            </div>

            {/* Bagian Bawah: Headline Editorial & Footer */}
            <div className="relative z-10 pt-8 lg:pt-0">
              <div className="w-10 h-1 rounded-full bg-amber-400 mb-4" />
              <h2 className="text-2xl lg:text-[26px] font-semibold tracking-tight text-white leading-[1.2]">
                Pusat Pengelolaan
                <br />
                Ujian Digital
              </h2>
              <p className="mt-2.5 text-xs sm:text-[13px] leading-relaxed text-white/80 hidden lg:block">
                Kelola bank soal, pantau progres peserta didik, dan rekap nilai dalam satu tempat.
              </p>
              <p className="mt-6 pt-4 border-t border-white/15 text-[11px] text-white/60 hidden lg:block">
                &copy; 2026 SMA Muhammadiyah 18 Jakarta
              </p>
            </div>
          </section>

          {/* Kolom Kanan — Form Login Solid & Proporsional */}
          <section className="lg:col-span-7 bg-white p-7 sm:p-10 lg:p-12 flex flex-col justify-center">
            <div className="w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef3f9] border border-[#cfdeed] px-3 py-1 text-xs font-semibold text-[#1e3a5f]">
                <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Portal Pengelola</span>
              </span>

              {/* Blok Judul */}
              <div className="mt-4">
                <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900">
                  Masuk ke Panel
                </h1>
                <p className="mt-1.5 text-sm text-slate-500">
                  Gunakan akun admin, guru, atau proktor untuk masuk.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700"
                >
                  {error}
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="staff-username"
                    className="block text-[13px] font-medium text-slate-700 mb-1.5"
                  >
                    Nama Pengguna
                  </label>
                  <div className="relative">
                    <User
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-400"
                      strokeWidth={1.75}
                    />
                    <input
                      id="staff-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan nama pengguna"
                      className="w-full h-12 rounded-xl bg-slate-50 border border-slate-300/90 pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition-all hover:border-slate-400 focus:bg-white focus:border-[#1e3a5f] focus:ring-4 focus:ring-[#1e3a5f]/10 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="staff-password"
                    className="block text-[13px] font-medium text-slate-700 mb-1.5"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-400"
                      strokeWidth={1.75}
                    />
                    <input
                      id="staff-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full h-12 rounded-xl bg-slate-50 border border-slate-300/90 pl-11 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-all hover:border-slate-400 focus:bg-white focus:border-[#1e3a5f] focus:ring-4 focus:ring-[#1e3a5f]/10 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 focus:outline-none focus:text-[#1e3a5f] transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      ) : (
                        <Eye className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 mt-2 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] active:scale-[0.99] text-white text-sm font-semibold shadow-[0_10px_24px_-8px_rgba(30,58,95,0.5)] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <span>Masuk ke Panel</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={2} />
                    </>
                  )}
                </button>
              </form>

              {/* Footer Kanan */}
              <div className="mt-7 pt-5 border-t border-slate-100">
                <p className="text-xs text-slate-400 text-center">
                  Lupa kata sandi atau terkendala masuk? Hubungi operator kurikulum sekolah.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
