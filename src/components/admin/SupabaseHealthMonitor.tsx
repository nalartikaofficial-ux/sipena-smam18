'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  HardDrive,
  RefreshCw,
} from 'lucide-react';

type HealthStatus = 'idle' | 'checking' | 'healthy' | 'error';

interface HealthCheckResult {
  status: HealthStatus;
  latencyMs: number | null;
  httpStatus: number | null;
  lastChecked: string | null;
  errorMessage: string | null;
}

const SUPABASE_OBSERVABILITY_URL =
  'https://supabase.com/dashboard/project/ljkbzxczfwtbvhkjziwq/observability';
const SUPABASE_USAGE_URL =
  'https://supabase.com/dashboard/project/ljkbzxczfwtbvhkjziwq/settings/usage';

function getLoadStatus(latencyMs: number | null): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  if (latencyMs === null) {
    return {
      label: 'Belum Terukur',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      dotClass: 'bg-slate-400',
    };
  }
  if (latencyMs < 250) {
    return {
      label: 'Normal / Ringan',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
      dotClass: 'bg-emerald-500',
    };
  }
  if (latencyMs <= 700) {
    return {
      label: 'Sedang / Mulai Ramai',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/90',
      dotClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Padat / Perlu Cek CPU di Dashboard Supabase',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
    dotClass: 'bg-rose-500',
  };
}

function formatWibTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())} WIB`;
}

export function SupabaseHealthMonitor() {
  const [result, setResult] = useState<HealthCheckResult>({
    status: 'idle',
    latencyMs: null,
    httpStatus: null,
    lastChecked: null,
    errorMessage: null,
  });

  const pingSupabase = useCallback(async () => {
    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

    if (!supabaseUrl || !supabaseAnonKey) {
      setResult({
        status: 'error',
        latencyMs: null,
        httpStatus: null,
        lastChecked: formatWibTime(new Date()),
        errorMessage:
          'Variabel lingkungan NEXT_PUBLIC_SUPABASE_URL atau NEXT_PUBLIC_SUPABASE_ANON_KEY belum dikonfigurasi.',
      });
      return;
    }

    setResult((prev) => ({
      ...prev,
      status: 'checking',
      errorMessage: null,
    }));

    const endpoint = `${supabaseUrl}/rest/v1/pengaturan?select=key&limit=1`;
    const startedAt = performance.now();

    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          Accept: 'application/json',
        },
      });

      const latencyMs = Math.round(performance.now() - startedAt);
      const checkedAt = formatWibTime(new Date());

      if (!response.ok) {
        setResult({
          status: 'error',
          latencyMs,
          httpStatus: response.status,
          lastChecked: checkedAt,
          errorMessage: `Endpoint mengembalikan status HTTP ${response.status} (${response.statusText || 'Error'}).`,
        });
        return;
      }

      setResult({
        status: 'healthy',
        latencyMs,
        httpStatus: response.status,
        lastChecked: checkedAt,
        errorMessage: null,
      });
    } catch (err) {
      const latencyMs = Math.round(performance.now() - startedAt);
      setResult({
        status: 'error',
        latencyMs,
        httpStatus: null,
        lastChecked: formatWibTime(new Date()),
        errorMessage:
          err instanceof Error
            ? `Gagal terhubung ke Supabase: ${err.message}`
            : 'Gagal terhubung ke Supabase.',
      });
    }
  }, []);

  useEffect(() => {
    pingSupabase();
  }, [pingSupabase]);

  const isChecking = result.status === 'checking';
  const isHealthy = result.status === 'healthy';
  const isError = result.status === 'error';
  const loadStatus = getLoadStatus(isHealthy ? result.latencyMs : null);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 transition-colors ${
              isHealthy
                ? 'bg-emerald-50 text-emerald-600 border-emerald-200/80'
                : isError
                ? 'bg-rose-50 text-rose-600 border-rose-200/80'
                : 'bg-blue-50 text-blue-700 border-blue-200/80'
            }`}
          >
            <Database className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-black text-blue-950 tracking-tight">
                Status Koneksi Supabase
              </h3>
              {isHealthy && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  Aktif / Terhubung
                </span>
              )}
              {isError && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 text-[11px] font-bold">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Bermasalah
                </span>
              )}
              {(isChecking || result.status === 'idle') && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-[11px] font-bold">
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                  Memeriksa...
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Keep-alive otomatis via GitHub Actions setiap 3 hari sekali
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={pingSupabase}
          disabled={isChecking}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-900 to-indigo-700 hover:from-blue-950 hover:to-indigo-800 text-white text-xs font-bold shadow-md shadow-blue-900/15 transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
          <span>{isChecking ? 'Melakukan Ping...' : 'Ping Sekarang'}</span>
        </button>
      </div>

      <div className="p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Status */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isError ? (
                <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
              ) : (
                <CheckCircle2
                  className={`w-3.5 h-3.5 ${isHealthy ? 'text-emerald-500' : 'text-slate-400'}`}
                />
              )}
              <span>Kondisi Server</span>
            </div>
            <p
              className={`text-sm font-extrabold mt-1 ${
                isHealthy ? 'text-emerald-700' : isError ? 'text-rose-700' : 'text-slate-700'
              }`}
            >
              {isHealthy
                ? 'Online & Siap'
                : isError
                ? 'Gagal Terhubung'
                : 'Sedang Mengecek'}
              {result.httpStatus ? ` (HTTP ${result.httpStatus})` : ''}
            </p>
          </div>

          {/* Latensi */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Activity className="w-3.5 h-3.5 text-indigo-500" />
              <span>Latensi Koneksi</span>
            </div>
            <p className="text-sm font-extrabold font-mono text-slate-900 mt-1 tabular-nums">
              {result.latencyMs !== null ? `${result.latencyMs} ms` : '—'}
            </p>
          </div>

          {/* Waktu Pengecekan Terakhir */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              <span>Pengecekan Terakhir</span>
            </div>
            <p className="text-xs font-bold text-slate-800 mt-1.5 tabular-nums">
              {result.lastChecked || 'Belum ada pengecekan'}
            </p>
          </div>
        </div>

        {/* Status Beban Koneksi berdasarkan Latensi */}
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cpu className="w-4 h-4 text-blue-800 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Status Beban Koneksi
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                &lt; 250 ms Normal • 250–700 ms Sedang • &gt; 700 ms Padat
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border self-start sm:self-auto ${loadStatus.badgeClass}`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${loadStatus.dotClass}`} />
            <span>{loadStatus.label}</span>
          </span>
        </div>

        {/* Pintasan Langsung Dashboard Supabase */}
        <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <a
            href={SUPABASE_OBSERVABILITY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-blue-200/90 bg-blue-50/70 hover:bg-blue-100/80 text-blue-900 text-xs font-bold transition-colors"
          >
            <Cpu className="w-4 h-4 shrink-0" />
            <span>Monitor CPU &amp; RAM</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" />
          </a>
          <a
            href={SUPABASE_USAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-indigo-200/90 bg-indigo-50/70 hover:bg-indigo-100/80 text-indigo-900 text-xs font-bold transition-colors"
          >
            <HardDrive className="w-4 h-4 shrink-0" />
            <span>Cek Kuota Penyimpanan</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" />
          </a>
        </div>

        {isError && result.errorMessage && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200/90 p-3.5 flex items-start gap-2.5 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed font-medium">{result.errorMessage}</p>
          </div>
        )}
      </div>
    </div>
  );
}
