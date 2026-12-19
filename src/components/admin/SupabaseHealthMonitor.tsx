'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  HardDrive,
  RefreshCw,
  Server,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

const SUPABASE_OBSERVABILITY_URL =
  'https://supabase.com/dashboard/project/ljkbzxczfwtbvhkjziwq/observability';
const DB_STORAGE_LIMIT_MB = 500;

interface RawDbHealthMetrics {
  db_size_mb?: number | string | null;
  size_mb?: number | string | null;
  db_size_bytes?: number | string | null;
  size_bytes?: number | string | null;
  total_connections?: number | string | null;
  max_connections?: number | string | null;
  active_connections?: number | string | null;
}

interface DbHealthMetrics {
  dbSizeMb: number;
  totalConnections: number;
  maxConnections: number;
  activeConnections: number;
}

function toNumber(value: number | string | null | undefined, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseMetrics(raw: RawDbHealthMetrics | RawDbHealthMetrics[] | null): DbHealthMetrics {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row) {
    return {
      dbSizeMb: 0,
      totalConnections: 0,
      maxConnections: 60,
      activeConnections: 0,
    };
  }

  let dbSizeMb = 0;
  if (row.db_size_mb !== undefined && row.db_size_mb !== null) {
    dbSizeMb = toNumber(row.db_size_mb);
  } else if (row.size_mb !== undefined && row.size_mb !== null) {
    dbSizeMb = toNumber(row.size_mb);
  } else if (row.db_size_bytes !== undefined && row.db_size_bytes !== null) {
    dbSizeMb = toNumber(row.db_size_bytes) / (1024 * 1024);
  } else if (row.size_bytes !== undefined && row.size_bytes !== null) {
    dbSizeMb = toNumber(row.size_bytes) / (1024 * 1024);
  }

  const maxConnections = Math.max(1, toNumber(row.max_connections, 60));
  const totalConnections = Math.max(0, toNumber(row.total_connections, 0));
  const activeConnections = Math.max(0, toNumber(row.active_connections, 0));

  return {
    dbSizeMb: Math.max(0, dbSizeMb),
    totalConnections,
    maxConnections,
    activeConnections,
  };
}

function formatWibTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())} WIB`;
}

export function SupabaseHealthMonitor() {
  const [metrics, setMetrics] = useState<DbHealthMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const { data, error } = await supabase.rpc('get_db_health_metrics');
      if (error) {
        setErrorMessage(error.message || 'Gagal memuat metrik kesehatan database.');
        return;
      }
      setMetrics(parseMetrics(data as RawDbHealthMetrics | RawDbHealthMetrics[] | null));
      setLastUpdated(formatWibTime(new Date()));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi Supabase.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  // Calculated metrics
  const dbSizeMb = metrics?.dbSizeMb ?? 0;
  const remainingMb = Math.max(0, DB_STORAGE_LIMIT_MB - dbSizeMb);
  const storagePct = Math.min(100, (dbSizeMb / DB_STORAGE_LIMIT_MB) * 100);

  const totalConnections = metrics?.totalConnections ?? 0;
  const maxConnections = metrics?.maxConnections ?? 60;
  const poolPct = maxConnections > 0 ? Math.min(100, (totalConnections / maxConnections) * 100) : 0;

  const activeConnections = metrics?.activeConnections ?? 0;

  // Pool load badge
  const poolStatus =
    poolPct > 80
      ? {
          label: 'Padat',
          badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
          barClass: 'bg-rose-500',
        }
      : poolPct >= 50
      ? {
          label: 'Sibuk',
          badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
          barClass: 'bg-amber-500',
        }
      : {
          label: 'Ringan',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
          barClass: 'bg-emerald-500',
        };

  const storageBarClass =
    storagePct >= 85
      ? 'bg-rose-500'
      : storagePct >= 65
      ? 'bg-amber-500'
      : 'bg-blue-700';

  // Overall database health status
  const overallStatus = (() => {
    if (errorMessage) {
      return {
        label: 'Kritis',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
        dotClass: 'bg-rose-500',
      };
    }
    if (!metrics) {
      return {
        label: 'Memuat...',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        dotClass: 'bg-slate-400 animate-pulse',
      };
    }
    if (storagePct >= 85 || poolPct >= 85) {
      return {
        label: 'Kritis',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
        dotClass: 'bg-rose-500',
      };
    }
    if (storagePct >= 65 || poolPct >= 60) {
      return {
        label: 'Waspada',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
        dotClass: 'bg-amber-500',
      };
    }
    return {
      label: 'Aman',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
      dotClass: 'bg-emerald-500',
    };
  })();

  return (
    <section className="space-y-4">
      {/* 1. Compact Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-950 text-white flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <h3 className="text-sm sm:text-base font-black text-blue-950 tracking-tight truncate">
              Kesehatan &amp; Kapasitas Database
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${overallStatus.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${overallStatus.dotClass}`} />
              <span>{overallStatus.label}</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchMetrics}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-700' : ''}`} />
            <span>Refresh</span>
          </button>

          <a
            href={SUPABASE_OBSERVABILITY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-900 to-indigo-700 hover:from-blue-950 hover:to-indigo-800 text-white text-xs font-bold shadow-xs transition-all whitespace-nowrap"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>Buka Grafik CPU</span>
            <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
          </a>
        </div>
      </div>

      {/* Error Alert if RPC fails */}
      {errorMessage && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200/90 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed font-medium">{errorMessage}</p>
        </div>
      )}

      {/* 2. Three Side-by-Side Metric Cards (1 column on mobile) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Penyimpanan */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <HardDrive className="w-4 h-4 text-blue-700 shrink-0" />
              <span>Penyimpanan</span>
            </span>
            <span className="text-[11px] font-mono font-bold text-slate-500 tabular-nums">
              {metrics ? `${storagePct.toFixed(1)}%` : '—'}
            </span>
          </div>

          <div>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums tracking-tight">
              {metrics ? `${dbSizeMb.toFixed(2)} MB` : '—'}
              <span className="text-xs sm:text-sm font-semibold text-slate-400">
                {' '}
                / {DB_STORAGE_LIMIT_MB} MB
              </span>
            </p>
            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${storageBarClass}`}
                style={{ width: `${metrics ? Math.max(2, storagePct) : 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-2.5">
              {metrics
                ? `Sisa ruang kosong: ${remainingMb.toFixed(2)} MB`
                : 'Memuat kapasitas penyimpanan...'}
            </p>
          </div>
        </div>

        {/* Card 2: Koneksi Pool */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Server className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>Koneksi Pool</span>
            </span>
            {metrics && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${poolStatus.badgeClass}`}
              >
                {poolStatus.label}
              </span>
            )}
          </div>

          <div>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums tracking-tight">
              {metrics ? totalConnections : '—'}
              <span className="text-xs sm:text-sm font-semibold text-slate-400">
                {' '}
                / {metrics ? maxConnections : '—'}
              </span>
            </p>
            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${poolStatus.barClass}`}
                style={{ width: `${metrics ? Math.max(2, poolPct) : 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-2.5">
              {metrics
                ? `Utilisasi pool: ${poolPct.toFixed(1)}% (${poolStatus.label})`
                : 'Memuat status koneksi pool...'}
            </p>
          </div>
        </div>

        {/* Card 3: Query Aktif */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Activity className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Query Aktif</span>
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>

          <div>
            <p className="text-3xl sm:text-4xl font-black text-blue-950 tabular-nums leading-none">
              {metrics ? activeConnections : '—'}
            </p>
            <p className="text-xs text-slate-600 font-medium mt-3">
              Proses sedang berjalan saat ini
            </p>
            <div className="mt-2 pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-400">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lastUpdated ? `Update: ${lastUpdated}` : 'Belum ada pembaruan'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
