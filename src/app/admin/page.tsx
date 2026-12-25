'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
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
    <div className="relative min-h-screen bg-gradient-to-b from-white via-slate-50 to-blue-50/40 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_0.8px,transparent_0.8px)] [background-size:24px_24px] opacity-35"
      />

      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-xl shadow-slate-200/70 border border-slate-200/90 overflow-hidden">
        <div className="h-1.5 w-full bg-[#1e3a5f]" />

        <div className="p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-[#1e3a5f] bg-slate-50 hover:bg-[#1e3a5f]/5 border border-slate-200/80 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Beranda</span>
            </Link>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 text-[10px] font-bold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Staff Portal
            </span>
          </div>

          <div className="text-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-[#1e3a5f] text-white flex items-center justify-center mx-auto mb-3.5 shadow-lg shadow-[#1e3a5f]/20">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#1e3a5f] tracking-tight">
              Panel Admin, Guru &amp; Proktor
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
              Masuk untuk mengelola paket soal, peserta ujian, dan rekap nilai
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="staff-username"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Username
              </label>
              <input
                id="staff-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] transition-all"
              />
            </div>
            <div>
              <label
                htmlFor="staff-password"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#1e3a5f]/20 transition-all disabled:opacity-60 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{loading ? 'Memverifikasi...' : 'Masuk Panel'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
