'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Award,
  Ban,
  BookOpen,
  Check,
  CheckCircle,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { AppSettings, ButirSoal, Guru, PaketSoal, StaffSession } from '@/types';
import {
  bulkInsertButirSoal,
  deleteAllButirSoal,
  deleteButirSoal,
  deleteGuru,
  deleteNilai,
  deletePaketSoal,
  deleteSiswa,
  loadAllButirSoal,
  loadButirSoal,
  loadGuru,
  loadNilai,
  loadPaketSoal,
  loadSiswa,
  purgeAllNilai,
  saveAppSettings,
  saveButirSoal,
  saveGuru,
  savePaketSoal,
  saveSiswa,
  toggleSiswaStatus,
  type NilaiRow,
  type SiswaRow,
} from '@/lib/admin-service';
import { getAppSettings } from '@/lib/exam-service';
import {
  buildRekapExcelFileName,
  exportFullArchiveExcel,
  exportRekapNilaiExcel,
  type ExcelExportMode,
} from '@/lib/excel-export';
import { gradeExamSubmission } from '@/lib/grading';
import { getErrorMessage, normalizeDriveImageUrl } from '@/lib/supabase';
import { QuestionEditorModal } from './QuestionEditorModal';
import { SupabaseHealthMonitor } from './SupabaseHealthMonitor';
import { MathRenderer } from '@/components/MathRenderer';

interface AdminDashboardProps {
  staff: StaffSession;
  onLogout: () => void;
}

type TabId = 'ringkasan' | 'soal' | 'nilai' | 'siswa' | 'guru' | 'pengaturan';

const ID_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatIndonesianDateTime(raw?: string): string {
  const value = (raw || '').trim();
  if (!value || value === '-') return '-';

  const sqlMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (sqlMatch) {
    const [, year, monthStr, day, hour, minute] = sqlMatch;
    const monthIdx = Number(monthStr) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${day} ${ID_MONTHS_SHORT[monthIdx]} ${year} • ${hour}:${minute}`;
    }
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, '0');
    const month = ID_MONTHS_SHORT[parsed.getMonth()];
    const year = parsed.getFullYear();
    const hour = String(parsed.getHours()).padStart(2, '0');
    const minute = String(parsed.getMinutes()).padStart(2, '0');
    return `${day} ${month} ${year} • ${hour}:${minute}`;
  }

  return value;
}

function getTingkatPrefixFromKelas(kelas?: string): 'X' | 'XI' | 'XII' | null {
  const k = (kelas || '').trim().toUpperCase();
  if (k === 'XII' || k.startsWith('XII-') || k.startsWith('XII ')) return 'XII';
  if (k === 'XI' || k.startsWith('XI-') || k.startsWith('XI ')) return 'XI';
  if (k === 'X' || k.startsWith('X-') || k.startsWith('X ')) return 'X';
  return null;
}

function parseTimestampMs(raw?: string): number {
  const value = (raw || '').trim();
  if (!value || value === '-') return 0;
  const sqlMatch = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/
  );
  if (sqlMatch) {
    const [, y, m, d, hh, mm, ss = '0'] = sqlMatch;
    return new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss)
    ).getTime();
  }
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function isNewerNilaiRow(candidate: NilaiRow, existing: NilaiRow): boolean {
  const candTs = parseTimestampMs(candidate.waktu_selesai);
  const existTs = parseTimestampMs(existing.waktu_selesai);
  if (candTs !== existTs) return candTs > existTs;
  const candId = Number(candidate.id);
  const existId = Number(existing.id);
  if (Number.isFinite(candId) && Number.isFinite(existId)) {
    return candId > existId;
  }
  return false;
}

export function AdminDashboard({ staff, onLogout }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<TabId>('ringkasan');
  const [loading, setLoading] = useState(false);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [archivingAll, setArchivingAll] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState<string>('');
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgeConfirmedArchive, setPurgeConfirmedArchive] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purgingNilai, setPurgingNilai] = useState(false);

  // Class Progress (Ringkasan) UI states
  const [progressMapel, setProgressMapel] = useState('');
  const [progressTingkat, setProgressTingkat] = useState<'' | 'X' | 'XI' | 'XII'>('');
  const [progressModalKelas, setProgressModalKelas] = useState<string | null>(null);
  const [progressModalTab, setProgressModalTab] = useState<'belum' | 'sudah'>('belum');
  const [progressModalSearch, setProgressModalSearch] = useState('');
  const [copiedBelumList, setCopiedBelumList] = useState(false);

  useEffect(() => {
    try {
      setSidebarHidden(window.localStorage.getItem('sipena_sidebar_hidden') === 'true');
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleDesktopSidebar = useCallback(() => {
    setSidebarHidden((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('sipena_sidebar_hidden', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Data states
  const [paketList, setPaketList] = useState<PaketSoal[]>([]);
  const [selectedPaket, setSelectedPaket] = useState<PaketSoal | null>(null);
  const [butirList, setButirList] = useState<ButirSoal[]>([]);
  const [siswaList, setSiswaList] = useState<SiswaRow[]>([]);
  const [nilaiList, setNilaiList] = useState<NilaiRow[]>([]);
  const [guruList, setGuruList] = useState<Guru[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    logoUrl: '/sipena-logo.jpeg',
    title: 'SIPENA',
    subtitle: 'SMA Muhammadiyah 18 Jakarta',
    exitToken: 'SMAM18EXIT',
    batasPelanggaran: 3,
    modeAksesUjian: 'all',
    loginSiswaAktif: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Modals
  const [paketModal, setPaketModal] = useState<Partial<PaketSoal> | null>(null);
  const [questionModal, setQuestionModal] = useState<{
    open: boolean;
    item?: ButirSoal | null;
  }>({ open: false });
  const [previewSoal, setPreviewSoal] = useState<ButirSoal | null>(null);
  const [detailNilai, setDetailNilai] = useState<NilaiRow | null>(null);
  const [detailQuestions, setDetailQuestions] = useState<ButirSoal[]>([]);
  const [loadingDetailQuestions, setLoadingDetailQuestions] = useState(false);
  const butirCacheRef = useRef<Record<string, ButirSoal[]>>({});
  const [siswaModal, setSiswaModal] = useState<Partial<SiswaRow> | null>(null);
  const [guruModal, setGuruModal] = useState<Partial<Guru> | null>(null);

  // Cascading Filters & Quick Search
  const [filterTingkat, setFilterTingkat] = useState('');
  const [filterMapel, setFilterMapel] = useState('');
  const [filterKelas, setFilterKelas] = useState('');
  const [filterRuang, setFilterRuang] = useState('');
  const [filterStatusSiswa, setFilterStatusSiswa] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Client-side pagination
  const [nilaiPage, setNilaiPage] = useState(1);
  const [nilaiPageSize, setNilaiPageSize] = useState(50);
  const [siswaPage, setSiswaPage] = useState(1);
  const [siswaPageSize, setSiswaPageSize] = useState(50);

  // Reset to page 1 whenever filters or search change
  useEffect(() => {
    setNilaiPage(1);
    setSiswaPage(1);
  }, [filterTingkat, filterMapel, filterKelas, filterRuang, filterStatusSiswa, searchQuery]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setLoadErrors([]);
    try {
      const results = await Promise.allSettled([
        loadPaketSoal(),
        loadSiswa(),
        loadNilai(),
        loadGuru(),
        getAppSettings(),
      ]);

      const errors: string[] = [];
      const labels = ['paket_soal', 'siswa', 'nilai', 'guru', 'pengaturan'];

      results.forEach((res, idx) => {
        if (res.status === 'rejected') {
          const msg = getErrorMessage(res.reason);
          console.error(`[AdminDashboard] Gagal memuat tabel ${labels[idx]}:`, res.reason);
          errors.push(`${labels[idx]}: ${msg}`);
        }
      });

      if (results[0].status === 'fulfilled') setPaketList(results[0].value);
      if (results[1].status === 'fulfilled') setSiswaList(results[1].value);
      if (results[2].status === 'fulfilled') setNilaiList(results[2].value);
      if (results[3].status === 'fulfilled') setGuruList(results[3].value);
      if (results[4].status === 'fulfilled') setSettings(results[4].value);

      if (errors.length > 0) {
        setLoadErrors(errors);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleSelectPaket = async (pkg: PaketSoal) => {
    setSelectedPaket(pkg);
    const items = await loadButirSoal(pkg.kode_soal);
    setButirList(items);
  };

  // CSV Template & Import
  const handleDownloadCsvTemplate = () => {
    const header =
      'nomor_soal;jenis_soal;pertanyaan;gambar_url;opsi_a;opsi_b;opsi_c;opsi_d;opsi_e;kunci_jawaban\n';
    const sample1 = '1;PG;Berapakah hasil dari 2 + 2 ?;;3;4;5;6;7;B\n';
    const sample2 = '2;PGK_MCMA;Pilih bilangan genap di bawah ini:;;1;2;3;4;5;B,D\n';
    const blob = new Blob([header + sample1 + sample2], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Template_Soal_SIPENA.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedPaket) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return;

    const delimiter = lines[0].includes(';') ? ';' : ',';
    const rows: Partial<ButirSoal>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 3) continue;
      rows.push({
        kode_soal: selectedPaket.kode_soal,
        nomor_soal: Number(cols[0]) || i,
        jenis_soal: (cols[1] as ButirSoal['jenis_soal']) || 'PG',
        pertanyaan: cols[2] || '',
        gambar_url: cols[3] || '',
        opsi_a: cols[4] || '',
        opsi_b: cols[5] || '',
        opsi_c: cols[6] || '',
        opsi_d: cols[7] || '',
        opsi_e: cols[8] || '',
        kunci_jawaban: cols[9] || 'A',
      });
    }

    if (rows.length > 0) {
      await bulkInsertButirSoal(rows);
      const updated = await loadButirSoal(selectedPaket.kode_soal);
      setButirList(updated);
      alert(`Berhasil mengimpor ${rows.length} butir soal!`);
    }
    e.target.value = '';
  };

  const fetchQuestionsCached = useCallback(async (kodeSoal: string): Promise<ButirSoal[]> => {
    const cleanKode = String(kodeSoal || '').trim();
    if (!cleanKode) return [];
    if (butirCacheRef.current[cleanKode]) {
      return butirCacheRef.current[cleanKode];
    }
    const items = await loadButirSoal(cleanKode);
    butirCacheRef.current[cleanKode] = items;
    return items;
  }, []);

  const handleOpenDetailNilai = useCallback(
    async (row: NilaiRow) => {
      setDetailNilai(row);
      const cleanKode = String(row.kode_soal || '').trim();
      if (!cleanKode) {
        setDetailQuestions([]);
        return;
      }
      if (butirCacheRef.current[cleanKode]) {
        setDetailQuestions(butirCacheRef.current[cleanKode]);
        return;
      }
      setLoadingDetailQuestions(true);
      setDetailQuestions([]);
      try {
        const items = await fetchQuestionsCached(cleanKode);
        setDetailQuestions(items);
      } catch (err) {
        console.error('[AdminDashboard] Gagal memuat butir_soal untuk detail:', err);
        setDetailQuestions([]);
      } finally {
        setLoadingDetailQuestions(false);
      }
    },
    [fetchQuestionsCached]
  );

  const gradedDetail = useMemo(() => {
    if (!detailNilai || detailQuestions.length === 0) return null;
    return gradeExamSubmission(
      detailNilai.detail_jawaban_json || detailNilai.jawaban_siswa,
      detailQuestions
    );
  }, [detailNilai, detailQuestions]);

  const handleExportExcel = async (mode: ExcelExportMode) => {
    setExportMenuOpen(false);
    const q = searchQuery.trim().toLowerCase();

    const rowsToExport =
      mode === 'per_mapel'
        ? nilaiList.filter((n) => {
            if (!matchesTingkat(n.tingkat, n.kelas, filterTingkat)) return false;
            if (!matchesExactCi(n.kelas, filterKelas)) return false;
            if (
              q &&
              !(
                (n.no_peserta || '').toLowerCase().includes(q) ||
                (n.nama_lengkap || '').toLowerCase().includes(q) ||
                (n.nama_siswa || '').toLowerCase().includes(q) ||
                (n.kelas || '').toLowerCase().includes(q) ||
                (n.mata_pelajaran || '').toLowerCase().includes(q)
              )
            ) {
              return false;
            }
            return true;
          })
        : mode === 'per_kelas'
        ? nilaiList.filter((n) => {
            if (!matchesTingkat(n.tingkat, n.kelas, filterTingkat)) return false;
            if (!matchesExactCi(n.mata_pelajaran, filterMapel)) return false;
            if (
              q &&
              !(
                (n.no_peserta || '').toLowerCase().includes(q) ||
                (n.nama_lengkap || '').toLowerCase().includes(q) ||
                (n.nama_siswa || '').toLowerCase().includes(q) ||
                (n.kelas || '').toLowerCase().includes(q) ||
                (n.mata_pelajaran || '').toLowerCase().includes(q)
              )
            ) {
              return false;
            }
            return true;
          })
        : filteredNilai;

    if (rowsToExport.length === 0) return;
    setExportingExcel(true);
    try {
      const uniqueKodes = Array.from(
        new Set(
          rowsToExport
            .map((r) => String(r.kode_soal || '').trim())
            .filter(Boolean)
        )
      );
      const questionsByKode: Record<string, ButirSoal[]> = {};
      await Promise.all(
        uniqueKodes.map(async (kode) => {
          try {
            questionsByKode[kode] = await fetchQuestionsCached(kode);
          } catch (err) {
            console.error(`[AdminDashboard] Gagal memuat butir_soal (${kode}):`, err);
            questionsByKode[kode] = [];
          }
        })
      );

      const fileName = buildRekapExcelFileName(
        {
          tingkat: filterTingkat,
          mapel: filterMapel,
          kelas: filterKelas,
          search: searchQuery,
        },
        mode
      );
      await exportRekapNilaiExcel(rowsToExport, fileName, mode, questionsByKode);
    } finally {
      setExportingExcel(false);
    }
  };

  const resetFilters = () => {
    setFilterTingkat('');
    setFilterMapel('');
    setFilterKelas('');
    setFilterRuang('');
    setFilterStatusSiswa('');
    setSearchQuery('');
  };

  const matchesTingkat = (
    rowTingkat?: string,
    rowKelas?: string,
    target?: string
  ): boolean => {
    const t = (target || '').trim().toUpperCase();
    if (!t) return true;
    const rt = (rowTingkat || '').trim().toUpperCase();
    if (rt) return rt === t;
    const k = (rowKelas || '').trim().toUpperCase();
    return k === t || k.startsWith(`${t}-`) || k.startsWith(`${t} `);
  };

  const matchesExactCi = (value?: string, target?: string): boolean => {
    const t = (target || '').trim().toLowerCase();
    if (!t) return true;
    return (value || '').trim().toLowerCase() === t;
  };

  // Dynamic cascading filter options (Jenjang -> Mapel -> Kelas -> Ruang)
  const tingkatOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList.forEach((s) => s.tingkat && set.add(s.tingkat.trim()));
    nilaiList.forEach((n) => n.tingkat && set.add(n.tingkat.trim()));
    paketList.forEach((p) => p.tingkat && set.add(p.tingkat.trim()));
    return Array.from(set).sort();
  }, [siswaList, nilaiList, paketList]);

  const nilaiMapelOptions = useMemo(() => {
    const set = new Set<string>();
    nilaiList
      .filter((n) => matchesTingkat(n.tingkat, n.kelas, filterTingkat))
      .forEach((n) => n.mata_pelajaran && set.add(n.mata_pelajaran.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [nilaiList, filterTingkat]);

  const nilaiKelasOptions = useMemo(() => {
    const set = new Set<string>();
    nilaiList
      .filter(
        (n) =>
          matchesTingkat(n.tingkat, n.kelas, filterTingkat) &&
          matchesExactCi(n.mata_pelajaran, filterMapel)
      )
      .forEach((n) => n.kelas && set.add(n.kelas.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [nilaiList, filterTingkat, filterMapel]);

  const mapelOptions = useMemo(() => {
    const set = new Set<string>();
    nilaiList
      .filter((n) => matchesTingkat(n.tingkat, n.kelas, filterTingkat))
      .forEach((n) => n.mata_pelajaran && set.add(n.mata_pelajaran.trim()));
    paketList
      .filter((p) => !filterTingkat || matchesExactCi(p.tingkat, filterTingkat))
      .forEach((p) => p.mata_pelajaran && set.add(p.mata_pelajaran.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [nilaiList, paketList, filterTingkat]);

  const kelasOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList
      .filter((s) => matchesTingkat(s.tingkat, s.kelas, filterTingkat))
      .forEach((s) => s.kelas && set.add(s.kelas.trim()));
    nilaiList
      .filter(
        (n) =>
          matchesTingkat(n.tingkat, n.kelas, filterTingkat) &&
          matchesExactCi(n.mata_pelajaran, filterMapel)
      )
      .forEach((n) => n.kelas && set.add(n.kelas.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [siswaList, nilaiList, filterTingkat, filterMapel]);

  const ruangOptions = useMemo(() => {
    const set = new Set<string>();
    siswaList
      .filter(
        (s) =>
          (!filterTingkat || s.tingkat === filterTingkat) &&
          (!filterKelas || s.kelas === filterKelas)
      )
      .forEach((s) => s.ruang && set.add(s.ruang));
    return Array.from(set).sort();
  }, [siswaList, filterTingkat, filterKelas]);

  const hasActiveFilter = Boolean(
    filterTingkat || filterMapel || filterKelas || filterRuang || filterStatusSiswa || searchQuery
  );

  const filteredSiswa = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return siswaList.filter((s) => {
      if (filterTingkat && s.tingkat !== filterTingkat) return false;
      if (filterKelas && s.kelas !== filterKelas) return false;
      if (filterRuang && s.ruang !== filterRuang) return false;
      if (filterStatusSiswa && s.status !== filterStatusSiswa) return false;
      if (
        q &&
        !(
          (s.no_peserta || '').toLowerCase().includes(q) ||
          (s.nama_lengkap || '').toLowerCase().includes(q) ||
          (s.kelas || '').toLowerCase().includes(q) ||
          (s.ruang || '').toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [siswaList, filterTingkat, filterKelas, filterRuang, filterStatusSiswa, searchQuery]);

  const filteredNilai = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nilaiList.filter((n) => {
      if (!matchesTingkat(n.tingkat, n.kelas, filterTingkat)) return false;
      if (!matchesExactCi(n.mata_pelajaran, filterMapel)) return false;
      if (!matchesExactCi(n.kelas, filterKelas)) return false;
      if (
        q &&
        !(
          (n.no_peserta || '').toLowerCase().includes(q) ||
          (n.nama_lengkap || '').toLowerCase().includes(q) ||
          (n.nama_siswa || '').toLowerCase().includes(q) ||
          (n.kelas || '').toLowerCase().includes(q) ||
          (n.mata_pelajaran || '').toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [nilaiList, filterTingkat, filterKelas, filterMapel, searchQuery]);

  const nilaiTotalPages = Math.max(1, Math.ceil(filteredNilai.length / nilaiPageSize));
  const safeNilaiPage = Math.min(nilaiPage, nilaiTotalPages);
  const paginatedNilai = useMemo(() => {
    const start = (safeNilaiPage - 1) * nilaiPageSize;
    return filteredNilai.slice(start, start + nilaiPageSize);
  }, [filteredNilai, safeNilaiPage, nilaiPageSize]);

  const siswaTotalPages = Math.max(1, Math.ceil(filteredSiswa.length / siswaPageSize));
  const safeSiswaPage = Math.min(siswaPage, siswaTotalPages);
  const paginatedSiswa = useMemo(() => {
    const start = (safeSiswaPage - 1) * siswaPageSize;
    return filteredSiswa.slice(start, start + siswaPageSize);
  }, [filteredSiswa, safeSiswaPage, siswaPageSize]);

  const filteredPaket = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return paketList.filter((p) => {
      if (filterTingkat && p.tingkat !== filterTingkat) return false;
      if (filterMapel && p.mata_pelajaran !== filterMapel) return false;
      if (
        q &&
        !(
          (p.kode_soal || '').toLowerCase().includes(q) ||
          (p.mata_pelajaran || '').toLowerCase().includes(q) ||
          (p.token || '').toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [paketList, filterTingkat, filterMapel, searchQuery]);

  const filteredGuru = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return guruList;
    return guruList.filter(
      (g) =>
        (g.nama || '').toLowerCase().includes(q) ||
        (g.username || '').toLowerCase().includes(q) ||
        (g.mata_pelajaran || '').toLowerCase().includes(q)
    );
  }, [guruList, searchQuery]);

  // Quick Stats
  const siswaAktifCount = useMemo(
    () => siswaList.filter((s) => s.status === 'Aktif').length,
    [siswaList]
  );
  const siswaTerkunciCount = useMemo(
    () => siswaList.filter((s) => s.status !== 'Aktif').length,
    [siswaList]
  );
  const avgNilaiAll = useMemo(
    () =>
      nilaiList.length > 0
        ? (
            nilaiList.reduce((acc, cur) => acc + (Number(cur.skor ?? cur.nilai) || 0), 0) /
            nilaiList.length
          ).toFixed(1)
        : '0.0',
    [nilaiList]
  );
  const recentNilai = useMemo(() => nilaiList.slice(0, 8), [nilaiList]);

  const distribusiKetuntasan = useMemo(() => {
    let tuntas = 0;
    let cukup = 0;
    let remedial = 0;
    nilaiList.forEach((item) => {
      const score = Number(item.skor ?? item.nilai ?? 0);
      if (score >= 75) tuntas += 1;
      else if (score >= 60) cukup += 1;
      else remedial += 1;
    });
    const total = nilaiList.length;
    const toPct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);
    return {
      total,
      tuntas,
      cukup,
      remedial,
      pctTuntas: toPct(tuntas),
      pctCukup: toPct(cukup),
      pctRemedial: toPct(remedial),
    };
  }, [nilaiList]);

  const rataRataPerTingkat = useMemo(() => {
    const buckets: Record<'X' | 'XI' | 'XII', { sum: number; count: number }> = {
      X: { sum: 0, count: 0 },
      XI: { sum: 0, count: 0 },
      XII: { sum: 0, count: 0 },
    };
    nilaiList.forEach((item) => {
      const level = getTingkatPrefixFromKelas(item.kelas);
      if (!level) return;
      const score = Number(item.skor ?? item.nilai ?? 0);
      buckets[level].sum += Number.isFinite(score) ? score : 0;
      buckets[level].count += 1;
    });
    return (['X', 'XI', 'XII'] as const).map((label) => {
      const { sum, count } = buckets[label];
      const avg = count > 0 ? sum / count : 0;
      return { label, count, avg };
    });
  }, [nilaiList]);

  // Rata-rata skor per mata pelajaran (urut terendah ke tertinggi)
  const rataRataPerMapel = useMemo(() => {
    const map = new Map<string, { mapel: string; sum: number; count: number }>();
    nilaiList.forEach((item) => {
      const rawMapel = (item.mata_pelajaran || '').trim();
      if (!rawMapel) return;
      const key = rawMapel.toLowerCase();
      const score = Number(item.skor ?? item.nilai ?? 0);
      const safeScore = Number.isFinite(score) ? score : 0;
      const existing = map.get(key);
      if (existing) {
        existing.sum += safeScore;
        existing.count += 1;
      } else {
        map.set(key, { mapel: rawMapel, sum: safeScore, count: 1 });
      }
    });
    return Array.from(map.values())
      .map((entry) => ({
        mapel: entry.mapel,
        count: entry.count,
        avg: entry.count > 0 ? entry.sum / entry.count : 0,
      }))
      .sort((a, b) => a.avg - b.avg);
  }, [nilaiList]);

  // Opsi Mata Pelajaran untuk Progres Pengerjaan Ujian
  const progressMapelOptions = useMemo(() => {
    const map = new Map<string, string>();
    nilaiList.forEach((n) => {
      const m = (n.mata_pelajaran || '').trim();
      if (m && !map.has(m.toLowerCase())) map.set(m.toLowerCase(), m);
    });
    if (map.size === 0) {
      paketList.forEach((p) => {
        const m = (p.mata_pelajaran || '').trim();
        if (m && !map.has(m.toLowerCase())) map.set(m.toLowerCase(), m);
      });
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [nilaiList, paketList]);

  // Default dropdown ke mapel dari rekaman nilai terbaru berdasarkan waktu_selesai
  const latestMapelByTime = useMemo(() => {
    let latestRow: NilaiRow | null = null;
    for (const row of nilaiList) {
      const m = (row.mata_pelajaran || '').trim();
      if (!m) continue;
      if (!latestRow || isNewerNilaiRow(row, latestRow)) {
        latestRow = row;
      }
    }
    return latestRow?.mata_pelajaran?.trim() || progressMapelOptions[0] || '';
  }, [nilaiList, progressMapelOptions]);

  useEffect(() => {
    if (!progressMapel && latestMapelByTime) {
      setProgressMapel(latestMapelByTime);
      return;
    }
    if (
      progressMapel &&
      progressMapelOptions.length > 0 &&
      !progressMapelOptions.some((m) => m.toLowerCase() === progressMapel.toLowerCase())
    ) {
      setProgressMapel(latestMapelByTime);
    }
  }, [progressMapel, progressMapelOptions, latestMapelByTime]);

  // Deduplikasi hasil nilai per no_peserta untuk mapel terpilih
  const progressSubmittedMap = useMemo(() => {
    const map = new Map<string, NilaiRow>();
    const target = progressMapel.trim().toLowerCase();
    if (!target) return map;

    nilaiList.forEach((row) => {
      if ((row.mata_pelajaran || '').trim().toLowerCase() !== target) return;
      const key = (row.no_peserta || '').trim().toLowerCase();
      if (!key) return;
      const existing = map.get(key);
      if (!existing || isNewerNilaiRow(row, existing)) {
        map.set(key, row);
      }
    });
    return map;
  }, [nilaiList, progressMapel]);

  // Rekap progres per kelas (Angkatan -> Kelas -> Detail Siswa)
  const classProgressData = useMemo(() => {
    const byClass = new Map<
      string,
      {
        kelas: string;
        students: SiswaRow[];
        sudahEntries: { siswa: SiswaRow; nilai: NilaiRow }[];
        belumStudents: SiswaRow[];
        scoreSum: number;
      }
    >();

    siswaList.forEach((s) => {
      const kelasLabel = (s.kelas || '').trim() || '-';
      if (progressTingkat) {
        const prefix = getTingkatPrefixFromKelas(kelasLabel);
        if (prefix !== progressTingkat) return;
      }
      let bucket = byClass.get(kelasLabel);
      if (!bucket) {
        bucket = {
          kelas: kelasLabel,
          students: [],
          sudahEntries: [],
          belumStudents: [],
          scoreSum: 0,
        };
        byClass.set(kelasLabel, bucket);
      }
      bucket.students.push(s);

      const pesertaKey = (s.no_peserta || '').trim().toLowerCase();
      const matchedNilai = pesertaKey ? progressSubmittedMap.get(pesertaKey) : undefined;
      if (matchedNilai) {
        bucket.sudahEntries.push({ siswa: s, nilai: matchedNilai });
        const sc = Number(matchedNilai.skor ?? matchedNilai.nilai ?? 0);
        bucket.scoreSum += Number.isFinite(sc) ? sc : 0;
      } else {
        bucket.belumStudents.push(s);
      }
    });

    const rows = Array.from(byClass.values())
      .map((b) => {
        const total = b.students.length;
        const sudah = b.sudahEntries.length;
        const belum = b.belumStudents.length;
        const pct = total > 0 ? Math.round((sudah / total) * 100) : 0;
        const avg = sudah > 0 ? b.scoreSum / sudah : null;
        return {
          kelas: b.kelas,
          total,
          sudah,
          belum,
          pct,
          avg,
          sudahEntries: b.sudahEntries.sort((a, z) =>
            (a.siswa.nama_lengkap || '').localeCompare(z.siswa.nama_lengkap || '', 'id')
          ),
          belumStudents: b.belumStudents.sort((a, z) =>
            (a.nama_lengkap || '').localeCompare(z.nama_lengkap || '', 'id')
          ),
        };
      })
      .sort((a, b) => a.kelas.localeCompare(b.kelas, 'id', { numeric: true }));

    const totals = rows.reduce(
      (acc, r) => {
        acc.total += r.total;
        acc.sudah += r.sudah;
        acc.belum += r.belum;
        if (r.avg !== null) {
          acc.scoreSum += r.avg * r.sudah;
          acc.scoredCount += r.sudah;
        }
        return acc;
      },
      { total: 0, sudah: 0, belum: 0, scoreSum: 0, scoredCount: 0 }
    );

    return {
      rows,
      total: totals.total,
      sudah: totals.sudah,
      belum: totals.belum,
      pct: totals.total > 0 ? Math.round((totals.sudah / totals.total) * 100) : 0,
      avg: totals.scoredCount > 0 ? totals.scoreSum / totals.scoredCount : null,
    };
  }, [siswaList, progressTingkat, progressSubmittedMap]);

  const activeProgressClassDetail = useMemo(() => {
    if (!progressModalKelas) return null;
    return classProgressData.rows.find((r) => r.kelas === progressModalKelas) || null;
  }, [progressModalKelas, classProgressData]);

  const filteredModalBelum = useMemo(() => {
    if (!activeProgressClassDetail) return [];
    const q = progressModalSearch.trim().toLowerCase();
    if (!q) return activeProgressClassDetail.belumStudents;
    return activeProgressClassDetail.belumStudents.filter(
      (s) =>
        (s.nama_lengkap || '').toLowerCase().includes(q) ||
        (s.no_peserta || '').toLowerCase().includes(q) ||
        (s.ruang || '').toLowerCase().includes(q)
    );
  }, [activeProgressClassDetail, progressModalSearch]);

  const filteredModalSudah = useMemo(() => {
    if (!activeProgressClassDetail) return [];
    const q = progressModalSearch.trim().toLowerCase();
    if (!q) return activeProgressClassDetail.sudahEntries;
    return activeProgressClassDetail.sudahEntries.filter(
      (e) =>
        (e.siswa.nama_lengkap || '').toLowerCase().includes(q) ||
        (e.siswa.no_peserta || '').toLowerCase().includes(q) ||
        (e.siswa.ruang || '').toLowerCase().includes(q)
    );
  }, [activeProgressClassDetail, progressModalSearch]);

  const handleCopyBelumList = useCallback(async () => {
    if (filteredModalBelum.length === 0) return;
    const text = filteredModalBelum
      .map((s) => `${s.nama_lengkap} — ${s.ruang || '-'}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedBelumList(true);
    window.setTimeout(() => setCopiedBelumList(false), 1800);
  }, [filteredModalBelum]);

  const navGroups: {
    label: string;
    items: { id: TabId; label: string; shortLabel: string; icon: React.ReactNode }[];
  }[] = [
    {
      label: 'UJIAN',
      items: [
        {
          id: 'ringkasan',
          label: 'Ringkasan',
          shortLabel: 'Ringkasan',
          icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
        },
        ...(staff.role !== 'proktor'
          ? [
              {
                id: 'soal' as TabId,
                label: 'Paket & Butir Soal',
                shortLabel: 'Paket Soal',
                icon: <BookOpen className="w-4 h-4 shrink-0" />,
              },
            ]
          : []),
        {
          id: 'nilai',
          label: 'Rekap Nilai',
          shortLabel: 'Rekap Nilai',
          icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
        },
      ],
    },
    ...(staff.role !== 'guru'
      ? [
          {
            label: 'MASTER & SISTEM',
            items: [
              {
                id: 'siswa' as TabId,
                label: 'Data Siswa',
                shortLabel: 'Data Siswa',
                icon: <Users className="w-4 h-4 shrink-0" />,
              },
              ...(staff.role === 'admin'
                ? [
                    {
                      id: 'guru' as TabId,
                      label: 'Data Guru',
                      shortLabel: 'Data Guru',
                      icon: <GraduationCap className="w-4 h-4 shrink-0" />,
                    },
                    {
                      id: 'pengaturan' as TabId,
                      label: 'Pengaturan',
                      shortLabel: 'Pengaturan',
                      icon: <Settings className="w-4 h-4 shrink-0" />,
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];

  const visibleTabs = navGroups.flatMap((g) => g.items);
  const activeTabMeta = visibleTabs.find((t) => t.id === activeTab);

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-white/15 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/images/logo-sipena-clean.png"
            alt="Logo SIPENA"
            width={40}
            height={40}
            loading="eager"
            decoding="sync"
            className="w-10 h-10 shrink-0 rounded-full object-contain"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-black text-white tracking-tight leading-none">
                SIPENA
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-400/20 text-sky-200 border border-sky-300/30 text-[9px] font-bold uppercase tracking-wider leading-none">
                {staff.role}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate mt-1">Panel Manajemen CBT</p>
          </div>
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu"
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleDesktopSidebar}
            title="Sembunyikan sidebar"
            aria-label="Sembunyikan sidebar"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Grouped Navigation Items */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" aria-label="Menu Dashboard">
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {group.label}
            </p>
            {group.items.map((t) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white/10 text-white border-l-2 border-amber-400 shadow-xs'
                      : 'text-slate-200/85 border-l-2 border-transparent hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className={isActive ? 'text-amber-300' : 'text-slate-300/80'}>
                    {t.icon}
                  </span>
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Staff Profile & Logout */}
      <div className="p-4 border-t border-white/15 space-y-2.5 bg-[#142540]/70">
        <div className="flex items-center gap-2.5 px-2">
          <div className="w-9 h-9 rounded-xl bg-white/10 text-sky-300 border border-white/15 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate" title={staff.nama}>
              {staff.nama}
            </p>
            <p className="text-[11px] text-slate-300 truncate capitalize">
              {staff.role === 'guru' && staff.mata_pelajaran
                ? staff.mata_pelajaran
                : staff.role}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-rose-500/25 text-rose-100 hover:text-white border border-white/15 hover:border-rose-300/40 text-xs font-bold transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar dari Panel</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50/70 flex">
      {/* 1. Desktop Left Sidebar */}
      <aside
        className={`${
          sidebarHidden ? 'hidden' : 'hidden lg:flex lg:w-64 lg:shrink-0'
        } bg-[#1b3152] border-r border-slate-900/15 sticky top-0 h-screen flex-col transition-all`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setSidebarOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] bg-[#1b3152] h-full shadow-2xl border-r border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/90">
          <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Buka menu navigasi"
                className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              {sidebarHidden && (
                <button
                  type="button"
                  onClick={toggleDesktopSidebar}
                  title="Tampilkan sidebar"
                  aria-label="Tampilkan sidebar"
                  className="hidden lg:inline-flex p-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <PanelLeftOpen className="w-5 h-5" />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-black text-blue-950 tracking-tight truncate">
                  {activeTab === 'ringkasan'
                    ? `Halo, ${staff.nama}`
                    : activeTabMeta?.label || 'Dashboard SIPENA'}
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate hidden sm:block">
                  {activeTab === 'ringkasan'
                    ? 'SMA Muhammadiyah 18 Jakarta • Ringkasan Pelaksanaan Ujian'
                    : `SMA Muhammadiyah 18 Jakarta • Login sebagai ${staff.nama}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
              <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-bold text-emerald-700 whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Sync Aktif
              </span>
              <button
                type="button"
                onClick={refreshAll}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                title="Refresh Data"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#1e3a5f]' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="lg:hidden p-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100 cursor-pointer"
                title="Keluar"
                aria-label="Keluar"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {loadErrors.length > 0 && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 space-y-1">
              <p className="font-bold">Gagal memuat sebagian data:</p>
              <ul className="list-disc list-inside space-y-0.5 text-rose-700">
                {loadErrors.map((errMsg, idx) => (
                  <li key={idx}>{errMsg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* TAB 0: RINGKASAN (OVERVIEW) */}
          {activeTab === 'ringkasan' && (
            <div className="space-y-5">
              {/* Baris 1: 4 KPI Cards Sejajar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#1e3a5f] rounded-2xl p-5 shadow-sm flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-500">Total Peserta</p>
                    <p className="text-2xl font-black text-slate-900 mt-1.5 tabular-nums">
                      {siswaList.length.toLocaleString('id-ID')}
                    </p>
                    <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {siswaAktifCount.toLocaleString('id-ID')} aktif
                      </span>
                      {siswaTerkunciCount > 0 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold tabular-nums">
                          {siswaTerkunciCount.toLocaleString('id-ID')} terkunci
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200/80 border-t-2 border-t-slate-400 rounded-2xl p-5 shadow-sm flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Paket Soal Aktif</p>
                    <p className="text-2xl font-black text-slate-900 mt-1.5 tabular-nums">
                      {paketList.length.toLocaleString('id-ID')}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1.5">Tersedia di bank soal</p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200/80 border-t-2 border-t-emerald-500 rounded-2xl p-5 shadow-sm flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Total Nilai Masuk</p>
                    <p className="text-2xl font-black text-slate-900 mt-1.5 tabular-nums">
                      {nilaiList.length.toLocaleString('id-ID')}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1.5">Rekaman hasil ujian</p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200/80 border-t-2 border-t-amber-500 rounded-2xl p-5 shadow-sm flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Rata-rata Skor</p>
                    <p className="text-2xl font-black text-[#1e3a5f] mt-1.5 tabular-nums">
                      {avgNilaiAll}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1.5">Keseluruhan data nilai</p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* Baris 2: Chart Rata-rata Skor per Mapel (7) + Donut Distribusi Ketuntasan (5) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Kiri: Rata-rata Skor per Mata Pelajaran */}
                <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm flex flex-col">
                  <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">
                        Rata-rata Skor per Mata Pelajaran
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Diurutkan dari rata-rata terendah ke tertinggi
                      </p>
                    </div>
                    <div className="hidden sm:flex items-center gap-2.5 text-[10px] font-semibold text-slate-500 shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-rose-500" /> &lt;60
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-amber-400" /> 60–74
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" /> ≥75
                      </span>
                    </div>
                  </div>

                  {rataRataPerMapel.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center py-10 text-sm text-slate-400">
                      Belum ada data nilai untuk ditampilkan.
                    </div>
                  ) : (
                    <div className="pt-4 space-y-3 max-h-[340px] overflow-y-auto pr-1">
                      {rataRataPerMapel.map((row) => {
                        const barColor =
                          row.avg >= 75
                            ? 'bg-emerald-500'
                            : row.avg >= 60
                            ? 'bg-amber-400'
                            : 'bg-rose-500';
                        const scoreColor =
                          row.avg >= 75
                            ? 'text-emerald-700'
                            : row.avg >= 60
                            ? 'text-amber-700'
                            : 'text-rose-700';
                        return (
                          <div key={row.mapel} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span
                                className="font-semibold text-slate-700 truncate"
                                title={row.mapel}
                              >
                                {row.mapel}{' '}
                                <span className="font-normal text-slate-400 tabular-nums">
                                  ({row.count.toLocaleString('id-ID')})
                                </span>
                              </span>
                              <span className={`font-bold tabular-nums shrink-0 ${scoreColor}`}>
                                {row.avg.toFixed(1)}
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor} transition-all duration-500`}
                                style={{ width: `${Math.min(100, Math.max(2, row.avg))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Kanan: SVG Donut Distribusi Ketuntasan + Chip Tingkat + Status Koneksi */}
                <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">
                      Distribusi Ketuntasan
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Proporsi dari {distribusiKetuntasan.total.toLocaleString('id-ID')} hasil ujian
                    </p>
                  </div>

                  {/* Donut + Legend */}
                  {(() => {
                    const radius = 56;
                    const circumference = 2 * Math.PI * radius;
                    const total = distribusiKetuntasan.total;
                    const lenTuntas =
                      total > 0 ? (distribusiKetuntasan.tuntas / total) * circumference : 0;
                    const lenCukup =
                      total > 0 ? (distribusiKetuntasan.cukup / total) * circumference : 0;
                    const lenRemedial =
                      total > 0 ? (distribusiKetuntasan.remedial / total) * circumference : 0;

                    return (
                      <div className="flex flex-col sm:flex-row items-center gap-5">
                        <div className="relative w-36 h-36 shrink-0">
                          <svg
                            viewBox="0 0 144 144"
                            className="w-full h-full -rotate-90"
                            role="img"
                            aria-label="Diagram donut distribusi ketuntasan nilai"
                          >
                            <circle
                              cx="72"
                              cy="72"
                              r={radius}
                              fill="none"
                              stroke="#f1f5f9"
                              strokeWidth="18"
                            />
                            {total > 0 && (
                              <>
                                <circle
                                  cx="72"
                                  cy="72"
                                  r={radius}
                                  fill="none"
                                  stroke="#10b981"
                                  strokeWidth="18"
                                  strokeDasharray={`${lenTuntas} ${circumference}`}
                                  strokeDashoffset={0}
                                />
                                <circle
                                  cx="72"
                                  cy="72"
                                  r={radius}
                                  fill="none"
                                  stroke="#fbbf24"
                                  strokeWidth="18"
                                  strokeDasharray={`${lenCukup} ${circumference}`}
                                  strokeDashoffset={-lenTuntas}
                                />
                                <circle
                                  cx="72"
                                  cy="72"
                                  r={radius}
                                  fill="none"
                                  stroke="#f43f5e"
                                  strokeWidth="18"
                                  strokeDasharray={`${lenRemedial} ${circumference}`}
                                  strokeDashoffset={-(lenTuntas + lenCukup)}
                                />
                              </>
                            )}
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                            <span className="text-xl font-black text-slate-900 tabular-nums leading-none">
                              {total.toLocaleString('id-ID')}
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mt-1">
                              Nilai
                            </span>
                          </div>
                        </div>

                        <div className="w-full space-y-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                              Tuntas (≥ 75)
                            </span>
                            <span className="tabular-nums text-slate-500">
                              <strong className="text-emerald-700">
                                {distribusiKetuntasan.tuntas.toLocaleString('id-ID')}
                              </strong>{' '}
                              ({distribusiKetuntasan.pctTuntas}%)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
                              Cukup (60–74)
                            </span>
                            <span className="tabular-nums text-slate-500">
                              <strong className="text-amber-700">
                                {distribusiKetuntasan.cukup.toLocaleString('id-ID')}
                              </strong>{' '}
                              ({distribusiKetuntasan.pctCukup}%)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                              Remedial (&lt; 60)
                            </span>
                            <span className="tabular-nums text-slate-500">
                              <strong className="text-rose-700">
                                {distribusiKetuntasan.remedial.toLocaleString('id-ID')}
                              </strong>{' '}
                              ({distribusiKetuntasan.pctRemedial}%)
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* 3 Chip Rata-rata per Tingkat (berbasis awalan kelas) */}
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                    {rataRataPerTingkat.map((row) => (
                      <div
                        key={row.label}
                        className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-2 text-center"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Kelas {row.label}
                        </p>
                        <p className="text-base font-black text-[#1e3a5f] tabular-nums mt-0.5 leading-tight">
                          {row.avg.toFixed(1)}
                        </p>
                        <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                          {row.count.toLocaleString('id-ID')} nilai
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Baris Status Koneksi Ringkas */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Terhubung
                    </span>
                    <div className="flex items-center gap-3">
                      <span>
                        Guru:{' '}
                        <strong className="text-slate-800 tabular-nums">
                          {guruList.length.toLocaleString('id-ID')}
                        </strong>
                      </span>
                      <span>
                        Terkunci:{' '}
                        <strong
                          className={`tabular-nums ${
                            siswaTerkunciCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {siswaTerkunciCount.toLocaleString('id-ID')}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Baris 3 (Full Width): Progres Pengerjaan Ujian (Angkatan -> Kelas -> Detail Siswa) */}
              <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">
                      Progres Pengerjaan Ujian
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Klik baris kelas untuk melihat daftar peserta yang belum dan sudah selesai
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <select
                      aria-label="Pilih mata pelajaran progres ujian"
                      value={progressMapel}
                      onChange={(e) => setProgressMapel(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] min-w-[200px]"
                    >
                      {progressMapelOptions.length === 0 ? (
                        <option value="">Belum ada mata pelajaran</option>
                      ) : (
                        progressMapelOptions.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))
                      )}
                    </select>

                    <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                      {(['', 'X', 'XI', 'XII'] as const).map((lvl) => {
                        const isActive = progressTingkat === lvl;
                        return (
                          <button
                            key={lvl || 'all'}
                            type="button"
                            onClick={() => setProgressTingkat(lvl)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[#1e3a5f] text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {lvl || 'Semua'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[660px]">
                    <thead>
                      <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                        <th className="px-5 py-3">Kelas</th>
                        <th className="px-4 py-3 text-center">Total</th>
                        <th className="px-4 py-3 text-center">Sudah</th>
                        <th className="px-4 py-3 text-center">Belum</th>
                        <th className="px-4 py-3 min-w-[200px]">Progres</th>
                        <th className="px-5 py-3 text-right">Rata-rata</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classProgressData.rows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-400">
                            Belum ada data peserta untuk filter angkatan ini.
                          </td>
                        </tr>
                      ) : (
                        classProgressData.rows.map((row) => (
                          <tr
                            key={row.kelas}
                            onClick={() => {
                              setProgressModalKelas(row.kelas);
                              setProgressModalTab('belum');
                              setProgressModalSearch('');
                              setCopiedBelumList(false);
                            }}
                            className="hover:bg-slate-50/90 transition-colors cursor-pointer group"
                          >
                            <td className="px-5 py-3 font-bold text-slate-900 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 group-hover:text-[#1e3a5f]">
                                <span>{row.kelas}</span>
                                <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#1e3a5f]" />
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center font-semibold text-slate-700 tabular-nums">
                              {row.total.toLocaleString('id-ID')}
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-emerald-700 tabular-nums">
                              {row.sudah.toLocaleString('id-ID')}
                            </td>
                            <td className="px-4 py-3 text-center font-bold tabular-nums">
                              <span className={row.belum > 0 ? 'text-rose-600' : 'text-slate-400'}>
                                {row.belum.toLocaleString('id-ID')}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${
                                      row.pct >= 100 ? 'bg-emerald-500' : 'bg-[#1e3a5f]'
                                    }`}
                                    style={{ width: `${row.pct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-bold text-slate-700 tabular-nums w-9 text-right">
                                  {row.pct}%
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-3 text-right font-bold tabular-nums text-[#1e3a5f]">
                              {row.avg !== null ? row.avg.toFixed(1) : '-'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {classProgressData.rows.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-50 border-t border-slate-200 font-bold text-slate-800 text-xs sm:text-sm">
                          <td className="px-5 py-3">
                            Total ({progressTingkat || 'Semua'})
                          </td>
                          <td className="px-4 py-3 text-center tabular-nums">
                            {classProgressData.total.toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-3 text-center text-emerald-700 tabular-nums">
                            {classProgressData.sudah.toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-3 text-center text-rose-600 tabular-nums">
                            {classProgressData.belum.toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    classProgressData.pct >= 100 ? 'bg-emerald-500' : 'bg-[#1e3a5f]'
                                  }`}
                                  style={{ width: `${classProgressData.pct}%` }}
                                />
                              </div>
                              <span className="text-xs font-bold text-slate-800 tabular-nums w-9 text-right">
                                {classProgressData.pct}%
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3 text-right text-[#1e3a5f] tabular-nums">
                            {classProgressData.avg !== null ? classProgressData.avg.toFixed(1) : '-'}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500">
                  Status &ldquo;Belum&rdquo; mencakup siswa yang belum login, sedang mengerjakan, atau akunnya terkunci. Gunakan tombol <strong>Refresh</strong> di atas untuk memperbarui data.
                </div>
              </div>

              {/* Baris 4 (Full Width): Aktivitas Ujian Terbaru */}
              <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">
                      Aktivitas Ujian Terbaru
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      8 hasil ujian terbaru
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('nilai')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1e3a5f] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Lihat Semua</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                        <th className="px-5 py-3">Nama Peserta</th>
                        <th className="px-4 py-3 whitespace-nowrap">Kelas</th>
                        <th className="px-4 py-3 whitespace-nowrap">Mapel</th>
                        <th className="px-4 py-3 text-center whitespace-nowrap">Skor</th>
                        <th className="px-5 py-3 text-right whitespace-nowrap">Selesai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recentNilai.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-400">
                            Belum ada aktivitas nilai ujian masuk.
                          </td>
                        </tr>
                      ) : (
                        recentNilai.map((item) => {
                          const score = Number(item.skor ?? item.nilai ?? 0);
                          const displayName = item.nama_siswa || item.nama_lengkap;
                          return (
                            <tr
                              key={item.id}
                              onClick={() => handleOpenDetailNilai(item)}
                              className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                              title="Klik untuk melihat detail jawaban peserta"
                            >
                              <td
                                className="px-5 py-3 font-semibold text-slate-900"
                                title={displayName}
                              >
                                {displayName}
                              </td>
                              <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                                {item.kelas}
                              </td>
                              <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                                {item.mata_pelajaran}
                              </td>
                              <td className="px-4 py-3 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums border ${
                                    score >= 75
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : score >= 60
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {score}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right text-xs text-slate-500 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1 justify-end tabular-nums">
                                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                  {formatIndonesianDateTime(item.waktu_selesai)}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: PAKET & BUTIR SOAL */}
          {activeTab === 'soal' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-blue-950">
                      Daftar Paket Soal ({filteredPaket.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pilih paket untuk mengelola butir soal, token, dan import CSV
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPaketModal({
                        kode_soal: '',
                        tingkat: 'XII',
                        mata_pelajaran: '',
                        token: 'TOKEN1',
                        waktu_menit: 60,
                        status: 'Aktif',
                        acak_soal: 'Ya',
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Paket</span>
                  </button>
                </div>

                {/* Filter Bar */}
                <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Cari kode soal, mapel, token..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                    />
                  </div>
                  <select
                    value={filterTingkat}
                    onChange={(e) => {
                      setFilterTingkat(e.target.value);
                      setFilterMapel('');
                    }}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                  >
                    <option value="">Semua Jenjang / Tingkat</option>
                    {tingkatOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterMapel}
                    onChange={(e) => setFilterMapel(e.target.value)}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                  >
                    <option value="">Semua Mata Pelajaran</option>
                    {mapelOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Filter</span>
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                        <th className="px-5 py-3.5 border-b border-slate-200/80">Kode Soal</th>
                        <th className="px-4 py-3.5 border-b border-slate-200/80">Tingkat</th>
                        <th className="px-4 py-3.5 border-b border-slate-200/80">Mata Pelajaran</th>
                        <th className="px-4 py-3.5 border-b border-slate-200/80">Token</th>
                        <th className="px-4 py-3.5 border-b border-slate-200/80">Waktu</th>
                        <th className="px-4 py-3.5 border-b border-slate-200/80">Status</th>
                        <th className="px-5 py-3.5 border-b border-slate-200/80 text-right">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPaket.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-5 py-10 text-center text-sm text-slate-400"
                          >
                            Tidak ada paket soal yang sesuai filter.
                          </td>
                        </tr>
                      ) : (
                        filteredPaket.map((pkg) => (
                          <tr
                            key={pkg.id}
                            className={`transition-colors hover:bg-slate-50/80 ${
                              selectedPaket?.id === pkg.id ? 'bg-indigo-50/50' : ''
                            }`}
                          >
                            <td className="px-5 py-3.5 font-extrabold text-blue-950 font-mono text-xs sm:text-sm whitespace-nowrap">
                              {pkg.kode_soal}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                                {pkg.tingkat}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-slate-800">
                              {pkg.mata_pelajaran}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200/70 font-mono text-xs font-bold tracking-wider">
                                {pkg.token}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                              {pkg.waktu_menit} mnt
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                  pkg.status === 'Aktif'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    pkg.status === 'Aktif' ? 'bg-emerald-500' : 'bg-slate-400'
                                  }`}
                                />
                                {pkg.status || 'Aktif'}
                              </span>
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleSelectPaket(pkg)}
                                  className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200/70 text-xs font-bold hover:bg-blue-100 transition-colors cursor-pointer"
                                >
                                  Kelola Soal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPaketModal(pkg)}
                                  className="p-2 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                                  title="Edit Paket"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (confirm(`Hapus paket ${pkg.kode_soal}?`)) {
                                      await deletePaketSoal(pkg.id!);
                                      refreshAll();
                                    }
                                  }}
                                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Hapus Paket"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Butir Soal Section */}
              {selectedPaket && (
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base sm:text-lg font-black text-blue-950">
                          Butir Soal: {selectedPaket.kode_soal}
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-xs font-bold">
                          {selectedPaket.mata_pelajaran}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Total: <strong className="text-slate-700">{butirList.length}</strong> butir
                        soal tersimpan
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadCsvTemplate}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-slate-500" />
                        <span>Template CSV</span>
                      </button>
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-bold text-blue-800 hover:bg-blue-100 whitespace-nowrap cursor-pointer">
                        <Upload className="w-4 h-4" />
                        <span>Import CSV</span>
                        <input
                          type="file"
                          accept=".csv"
                          onChange={handleCsvUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm('Hapus SEMUA butir soal di paket ini?')) {
                            await deleteAllButirSoal(selectedPaket.kode_soal);
                            setButirList([]);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200/80 text-xs font-bold hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Hapus Semua</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuestionModal({ open: true, item: null })}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-xs whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tambah Soal</span>
                      </button>
                    </div>
                  </div>

                  {butirList.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-400 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50">
                      Belum ada butir soal pada paket ini. Klik <strong>Tambah Soal</strong> atau{' '}
                      <strong>Import CSV</strong>.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {butirList.map((item, idx) => (
                        <div
                          key={item.id ?? idx}
                          className="p-4 sm:p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 hover:bg-white hover:border-blue-200 transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                        >
                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2.5 py-0.5 rounded-lg bg-blue-950 text-white text-xs font-bold">
                                No. {item.nomor_soal || idx + 1}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200/60 text-[11px] font-bold">
                                {item.jenis_soal}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 rounded-lg">
                                Kunci: {item.kunci_jawaban}
                              </span>
                            </div>
                            <div className="text-sm text-slate-800 line-clamp-2 leading-relaxed">
                              <MathRenderer html={item.pertanyaan} />
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                            <button
                              type="button"
                              onClick={() => setPreviewSoal(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50/50 text-xs font-semibold transition-colors cursor-pointer"
                              title="Preview Soal"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setQuestionModal({ open: true, item })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200/80 bg-blue-50 text-blue-800 hover:bg-blue-100 text-xs font-semibold transition-colors cursor-pointer"
                              title="Edit Soal"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (confirm('Hapus butir soal ini?')) {
                                  await deleteButirSoal(item.id!);
                                  handleSelectPaket(selectedPaket);
                                }
                              }}
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Hapus Soal"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REKAP NILAI */}
          {activeTab === 'nilai' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-visible">
              <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-blue-950">
                    Rekap Nilai Ujian ({filteredNilai.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Filter berdasarkan jenjang, mapel, dan kelas lalu pilih format ekspor Excel
                  </p>
                </div>

                {/* Dropdown Pilihan Ekspor Excel */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    disabled={filteredNilai.length === 0 || exportingExcel}
                    onClick={() => setExportMenuOpen((prev) => !prev)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-emerald-600/20 whitespace-nowrap cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>
                      {exportingExcel
                        ? 'Menyiapkan Excel...'
                        : `Unduh Excel (${filteredNilai.length} data)`}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        exportMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {exportMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setExportMenuOpen(false)}
                        aria-hidden="true"
                      />
                      <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-slate-200 shadow-xl z-30 p-1.5 space-y-1">
                        <button
                          type="button"
                          onClick={() => handleExportExcel('filtered')}
                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-emerald-50 transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-bold text-slate-900">
                            Unduh Sesuai Filter (1 Sheet)
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Persis {filteredNilai.length} data aktif lengkap + Benar/Salah/Kosong
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportExcel('per_kelas')}
                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-bold text-slate-900">
                            Per Kelas (Multi-Sheet)
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Ikuti filter Jenjang &amp; Mapel aktif, 1 sheet per kelas
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportExcel('per_mapel')}
                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-teal-50 transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-bold text-slate-900">
                            Per Mapel (Multi-Sheet)
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Ikuti filter Jenjang &amp; Kelas aktif, 1 sheet per mapel
                          </p>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Cascading Filter Bar */}
              <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="relative lg:col-span-2">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari NISN, nama siswa, kelas..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                  />
                </div>
                <select
                  value={filterTingkat}
                  onChange={(e) => {
                    setFilterTingkat(e.target.value);
                    setFilterMapel('');
                    setFilterKelas('');
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Jenjang</option>
                  {tingkatOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={filterMapel}
                  onChange={(e) => {
                    setFilterMapel(e.target.value);
                    setFilterKelas('');
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Mapel</option>
                  {nilaiMapelOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={filterKelas}
                  onChange={(e) => setFilterKelas(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Kelas</option>
                  {nilaiKelasOptions.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilter && (
                <div className="px-5 sm:px-6 py-2 bg-blue-50/40 border-b border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Menampilkan <strong className="text-blue-950">{filteredNilai.length}</strong>{' '}
                    data nilai
                  </span>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Filter
                  </button>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse min-w-[860px]">
                  <thead>
                    <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                      <th className="px-5 py-3.5 border-b border-slate-200/80 whitespace-nowrap">
                        NISN
                      </th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80 min-w-[220px] whitespace-nowrap">
                        Nama Lengkap
                      </th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80 whitespace-nowrap">
                        Kelas
                      </th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80 whitespace-nowrap">
                        Mata Pelajaran
                      </th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80 whitespace-nowrap">
                        Nilai
                      </th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80 whitespace-nowrap">
                        Status
                      </th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80 whitespace-nowrap">
                        Waktu Selesai
                      </th>
                      <th className="px-5 py-3.5 border-b border-slate-200/80 text-right whitespace-nowrap">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredNilai.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-5 py-10 text-center text-sm text-slate-400"
                        >
                          Tidak ada data nilai yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      paginatedNilai.map((n) => (
                        <tr key={n.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {n.no_peserta}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-900 min-w-[220px]">
                            {n.nama_lengkap}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                            {n.kelas}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                            {n.mata_pelajaran}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-extrabold text-xs tabular-nums border ${
                                n.nilai >= 75
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : n.nilai >= 60
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {n.nilai}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[11px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                              Selesai
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                            {n.waktu_selesai}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleOpenDetailNilai(n)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-800 hover:border-blue-200 text-xs font-semibold transition-colors cursor-pointer"
                                title="Lihat Detail Jawaban"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Detail</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (confirm(`Hapus nilai ${n.nama_lengkap}?`)) {
                                    await deleteNilai(n.id);
                                    refreshAll();
                                  }
                                }}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                                title="Hapus Nilai"
                                aria-label={`Hapus nilai ${n.nama_lengkap}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar: Rekap Nilai */}
              {filteredNilai.length > 0 && (
                <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-slate-600">
                    <span>
                      Menampilkan{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {((safeNilaiPage - 1) * nilaiPageSize + 1).toLocaleString('id-ID')}
                      </strong>
                      &ndash;
                      <strong className="text-slate-900 tabular-nums">
                        {Math.min(
                          safeNilaiPage * nilaiPageSize,
                          filteredNilai.length
                        ).toLocaleString('id-ID')}
                      </strong>{' '}
                      dari{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {filteredNilai.length.toLocaleString('id-ID')}
                      </strong>{' '}
                      data
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-slate-500">
                      <span>Per halaman:</span>
                      <select
                        value={nilaiPageSize}
                        onChange={(e) => {
                          setNilaiPageSize(Number(e.target.value));
                          setNilaiPage(1);
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                      >
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeNilaiPage <= 1}
                      onClick={() => setNilaiPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Sebelumnya
                    </button>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-200/70 text-slate-800 font-bold tabular-nums">
                      {safeNilaiPage} / {nilaiTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeNilaiPage >= nilaiTotalPages}
                      onClick={() => setNilaiPage((p) => Math.min(nilaiTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DATA SISWA */}
          {activeTab === 'siswa' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-blue-950">
                    Data Peserta Ujian ({filteredSiswa.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pantau status aktif, catatan pelanggaran, dan buka kunci akun peserta
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSiswaModal({
                      no_peserta: '',
                      nama_lengkap: '',
                      tingkat: 'XII',
                      kelas: '',
                      ruang: 'R-01',
                      status: 'Aktif',
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Siswa</span>
                </button>
              </div>

              {/* Cascading Filter Bar */}
              <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="relative sm:col-span-2">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari NISN, nama, kelas, ruang..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                  />
                </div>
                <select
                  value={filterTingkat}
                  onChange={(e) => {
                    setFilterTingkat(e.target.value);
                    setFilterKelas('');
                    setFilterRuang('');
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Jenjang</option>
                  {tingkatOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={filterKelas}
                  onChange={(e) => {
                    setFilterKelas(e.target.value);
                    setFilterRuang('');
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Kelas</option>
                  {kelasOptions.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  value={filterRuang}
                  onChange={(e) => setFilterRuang(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Ruang</option>
                  {ruangOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <select
                  value={filterStatusSiswa}
                  onChange={(e) => setFilterStatusSiswa(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                >
                  <option value="">Semua Status</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Tidak Aktif">Tidak Aktif (Terkunci)</option>
                </select>
              </div>

              {hasActiveFilter && (
                <div className="px-5 sm:px-6 py-2 bg-blue-50/40 border-b border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Menampilkan <strong className="text-blue-950">{filteredSiswa.length}</strong>{' '}
                    peserta
                  </span>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Filter
                  </button>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse min-w-[740px]">
                  <thead>
                    <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                      <th className="px-5 py-3.5 border-b border-slate-200/80">NISN</th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80">Nama Lengkap</th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80">Kelas / Ruang</th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80">Status</th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80">
                        Catatan Pelanggaran
                      </th>
                      <th className="px-5 py-3.5 border-b border-slate-200/80 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSiswa.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-10 text-center text-sm text-slate-400"
                        >
                          Tidak ada data siswa yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      paginatedSiswa.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                            {s.no_peserta}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-900">
                            {s.nama_lengkap}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                            {s.kelas} / {s.ruang}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                s.status === 'Aktif'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                  : 'bg-rose-50 text-rose-700 border-rose-200/80'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  s.status === 'Aktif' ? 'bg-emerald-500' : 'bg-rose-500'
                                }`}
                              />
                              {s.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-500 max-w-xs truncate">
                            {s.keterangan_pelanggaran || '-'}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              {s.status !== 'Aktif' ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await toggleSiswaStatus(
                                      s.id,
                                      'Aktif',
                                      s.keterangan_pelanggaran
                                    );
                                    refreshAll();
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-bold hover:bg-emerald-100 cursor-pointer"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" /> Aktifkan
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await toggleSiswaStatus(s.id, 'Tidak Aktif');
                                    refreshAll();
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" /> Kunci
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  if (confirm(`Hapus siswa ${s.nama_lengkap}?`)) {
                                    await deleteSiswa(s.id);
                                    refreshAll();
                                  }
                                }}
                                className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                title="Hapus Siswa"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar: Data Siswa */}
              {filteredSiswa.length > 0 && (
                <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-slate-600">
                    <span>
                      Menampilkan{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {((safeSiswaPage - 1) * siswaPageSize + 1).toLocaleString('id-ID')}
                      </strong>
                      &ndash;
                      <strong className="text-slate-900 tabular-nums">
                        {Math.min(
                          safeSiswaPage * siswaPageSize,
                          filteredSiswa.length
                        ).toLocaleString('id-ID')}
                      </strong>{' '}
                      dari{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {filteredSiswa.length.toLocaleString('id-ID')}
                      </strong>{' '}
                      data
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-slate-500">
                      <span>Per halaman:</span>
                      <select
                        value={siswaPageSize}
                        onChange={(e) => {
                          setSiswaPageSize(Number(e.target.value));
                          setSiswaPage(1);
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                      >
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeSiswaPage <= 1}
                      onClick={() => setSiswaPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Sebelumnya
                    </button>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-200/70 text-slate-800 font-bold tabular-nums">
                      {safeSiswaPage} / {siswaTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeSiswaPage >= siswaTotalPages}
                      onClick={() => setSiswaPage((p) => Math.min(siswaTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: DATA GURU */}
          {activeTab === 'guru' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-blue-950">
                    Data Guru &amp; Pengajar ({filteredGuru.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kelola akun guru beserta mata pelajaran yang diampu
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setGuruModal({ username: '', password: '', nama: '', mata_pelajaran: '' })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Guru</span>
                </button>
              </div>

              <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-100">
                <div className="relative max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cari nama guru, username, mapel..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse min-w-[580px]">
                  <thead>
                    <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                      <th className="px-5 py-3.5 border-b border-slate-200/80">Username</th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80">Nama Guru</th>
                      <th className="px-4 py-3.5 border-b border-slate-200/80">Mata Pelajaran</th>
                      <th className="px-5 py-3.5 border-b border-slate-200/80 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredGuru.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-12 text-center">
                          <div className="max-w-xs mx-auto space-y-3">
                            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center">
                              <GraduationCap className="w-6 h-6" />
                            </div>
                            <div className="space-y-1">
                              <p className="text-sm font-bold text-slate-700">
                                Tidak ada data guru ditemukan.
                              </p>
                              <p className="text-xs text-slate-500">
                                Tambahkan akun pengajar agar guru dapat mengelola paket soal.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setGuruModal({
                                  username: '',
                                  password: '',
                                  nama: '',
                                  mata_pelajaran: '',
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Tambah Guru</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredGuru.map((g) => (
                        <tr key={g.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                            {g.username}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-900">{g.nama}</td>
                          <td className="px-4 py-3.5 text-slate-700">{g.mata_pelajaran}</td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setGuruModal(g)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-800 hover:border-blue-200 text-xs font-semibold cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (confirm(`Hapus guru ${g.nama}?`)) {
                                    await deleteGuru(g.id!);
                                    refreshAll();
                                  }
                                }}
                                className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                title="Hapus Guru"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: PENGATURAN */}
          {activeTab === 'pengaturan' && (
            <div className="space-y-6 w-full">
              {staff.role === 'admin' && <SupabaseHealthMonitor />}

              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-sm">
                <div className="mb-6">
                  <h2 className="text-base sm:text-lg font-black text-[#1e3a5f]">
                    Pengaturan Operasional Ujian
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Atur keamanan, akses perangkat, dan kontrol sesi ujian peserta
                  </p>
                </div>

                {settingsNotice && (
                  <div
                    className={`mb-5 rounded-xl px-4 py-3 text-xs font-semibold border flex items-center justify-between gap-3 ${
                      settingsNotice.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <span>{settingsNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setSettingsNotice(null)}
                      aria-label="Tutup pesan"
                      className="opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSavingSettings(true);
                    setSettingsNotice(null);
                    try {
                      await saveAppSettings(settings);
                      setSettingsNotice({
                        type: 'success',
                        text: 'Pengaturan operasional ujian berhasil disimpan.',
                      });
                    } catch (err) {
                      console.error('[AdminDashboard] Gagal menyimpan pengaturan:', err);
                      setSettingsNotice({
                        type: 'error',
                        text: `Gagal menyimpan pengaturan: ${getErrorMessage(err)}`,
                      });
                    } finally {
                      setSavingSettings(false);
                    }
                  }}
                  className="space-y-5"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    {/* 1. Token Keluar Exambro */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Token Keluar Exambro (Pengawas)
                      </label>
                      <input
                        type="text"
                        value={settings.exitToken ?? ''}
                        onChange={(e) =>
                          setSettings({ ...settings, exitToken: e.target.value.toUpperCase() })
                        }
                        placeholder="Contoh: SMAM18EXIT"
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-mono uppercase tracking-wider focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                      />
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Digunakan pengawas untuk menutup aplikasi Exambro Android dan mereset alarm pelanggaran. Default:{' '}
                        <code className="font-mono font-bold text-slate-700">SMAM18EXIT</code>
                      </p>
                    </div>

                    {/* 2. Batas Pelanggaran */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Batas Pelanggaran (Kunci Otomatis)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        required
                        value={settings.batasPelanggaran ?? 3}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          setSettings({
                            ...settings,
                            batasPelanggaran: Number.isFinite(raw) ? raw : 3,
                          });
                        }}
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-bold tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                      />
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Jumlah keluar layar / pindah tab sebelum akun siswa dikunci.
                      </p>
                    </div>

                    {/* 3. Mode Akses Ujian */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Mode Akses Ujian
                      </label>
                      <select
                        value={settings.modeAksesUjian ?? 'all'}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            modeAksesUjian:
                              e.target.value === 'exambro_only' ? 'exambro_only' : 'all',
                          })
                        }
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all cursor-pointer"
                      >
                        <option value="all">Website &amp; Exambro</option>
                        <option value="exambro_only">Wajib Exambro / SEB</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Batasi login siswa hanya lewat aplikasi ujian resmi bila diperlukan.
                      </p>
                    </div>

                    {/* 4. Status Akses Login Siswa */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Status Akses Login Siswa
                      </label>
                      <select
                        value={settings.loginSiswaAktif ? 'open' : 'closed'}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            loginSiswaAktif: e.target.value === 'open',
                          })
                        }
                        className={`w-full px-4 py-2.5 rounded-xl border text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all cursor-pointer ${
                          settings.loginSiswaAktif
                            ? 'border-emerald-200 bg-emerald-50/40 text-emerald-800'
                            : 'border-rose-200 bg-rose-50/60 text-rose-800'
                        }`}
                      >
                        <option value="open">Dibuka</option>
                        <option value="closed">Ditutup Sementara</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Menutup akses masuk peserta baru tanpa mengunci panel admin/guru.
                      </p>
                    </div>
                  </div>
                  <div className="pt-1 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-6 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] disabled:opacity-60 text-white text-sm font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Arsip & Pembersihan Database (Hanya Admin) */}
              {staff.role === 'admin' && (
                <section className="space-y-4">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-[#1e3a5f]">
                      Arsip &amp; Pembersihan Database
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Simpan cadangan lengkap antar periode ujian ke Google Drive, lalu bersihkan data jawaban agar penyimpanan tetap ringan.
                    </p>
                  </div>

                  {archiveNotice && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-3">
                      <span>{archiveNotice}</span>
                      <button
                        type="button"
                        onClick={() => setArchiveNotice('')}
                        className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
                        aria-label="Tutup pesan"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Kartu 1: Arsip ke Google Drive */}
                    <div className="bg-white rounded-2xl border border-slate-200/80 border-t-4 border-t-[#1e3a5f] p-6 shadow-sm flex flex-col justify-between gap-5">
                      <div className="space-y-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1e3a5f] border border-blue-100 flex items-center justify-center shrink-0">
                            <Archive className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm sm:text-base font-bold text-slate-900">
                              Arsip ke Google Drive
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                              Unduh seluruh data <strong>nilai</strong> (lengkap Benar/Salah/Kosong),{' '}
                              <strong>paket_soal</strong>, dan <strong>butir_soal</strong> ke dalam 1 file Excel multi-sheet.
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-[11px] text-slate-600 space-y-1">
                          <p>
                            • <strong>Sheet 1:</strong> Rekap_Nilai ({nilaiList.length.toLocaleString('id-ID')} baris)
                          </p>
                          <p>
                            • <strong>Sheet 2:</strong> Paket_Soal ({paketList.length.toLocaleString('id-ID')} paket)
                          </p>
                          <p>
                            • <strong>Sheet 3:</strong> Butir_Soal (seluruh bank soal tersimpan)
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <button
                          type="button"
                          disabled={archivingAll}
                          onClick={async () => {
                            setArchivingAll(true);
                            setArchiveNotice('');
                            try {
                              const [allNilai, allPaket, allButir] = await Promise.all([
                                loadNilai(),
                                loadPaketSoal(),
                                loadAllButirSoal(),
                              ]);
                              const fileName = await exportFullArchiveExcel(
                                allNilai,
                                allPaket,
                                allButir
                              );
                              setArchiveNotice(
                                `Arsip berhasil diunduh: ${fileName} (${allNilai.length.toLocaleString('id-ID')} nilai, ${allPaket.length} paket, ${allButir.length.toLocaleString('id-ID')} butir soal).`
                              );
                            } catch (err) {
                              console.error('[AdminDashboard] Gagal membuat arsip:', err);
                              alert('Gagal mengunduh arsip lengkap: ' + getErrorMessage(err));
                            } finally {
                              setArchivingAll(false);
                            }
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          <Archive className="w-4 h-4 shrink-0" />
                          <span>
                            {archivingAll
                              ? 'Menyiapkan Arsip Lengkap...'
                              : 'Arsipkan Semua Soal & Jawaban'}
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>Setelah terunduh, unggah file ke folder arsip sekolah:</span>
                          <a
                            href="https://drive.google.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-blue-700 hover:text-blue-900 hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Buka Google Drive</span>
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* Kartu 2: Bersihkan Data Jawaban Siswa */}
                    <div className="bg-rose-50/60 rounded-2xl border border-rose-200 border-t-4 border-t-rose-600 p-6 shadow-sm flex flex-col justify-between gap-5">
                      <div className="space-y-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm sm:text-base font-bold text-rose-900">
                              Bersihkan Data Jawaban Siswa
                            </h3>
                            <p className="text-xs text-rose-800/85 mt-0.5 leading-relaxed">
                              Tindakan ini <strong>hanya menghapus seluruh data jawaban pada data <code>nilai</code></strong> di sistem untuk mengosongkan ruang penyimpanan periode baru.
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl bg-white/80 border border-rose-200/80 p-3 text-[11px] text-slate-700 space-y-1">
                          <p className="font-bold text-emerald-700">
                            Tetap aman &amp; tidak tersentuh:
                          </p>
                          <p>
                            Data <strong>siswa</strong>, <strong>guru</strong>, <strong>paket_soal</strong>, dan <strong>butir_soal</strong> tidak akan dihapus.
                          </p>
                        </div>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setPurgeConfirmedArchive(false);
                            setPurgeConfirmText('');
                            setPurgeModalOpen(true);
                          }}
                          disabled={nilaiList.length === 0}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Hapus Semua Data Jawaban</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      {questionModal.open && selectedPaket && (
        <QuestionEditorModal
          kodeSoal={selectedPaket.kode_soal}
          initialItem={questionModal.item}
          nextNumber={butirList.length + 1}
          onClose={() => setQuestionModal({ open: false })}
          onSave={async (payload) => {
            await saveButirSoal(payload);
            await handleSelectPaket(selectedPaket);
          }}
        />
      )}

      {/* Preview Butir Soal Modal */}
      {previewSoal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setPreviewSoal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded-lg bg-blue-950 text-white text-xs font-bold">
                  Soal No. {previewSoal.nomor_soal}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">
                  {previewSoal.jenis_soal}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-xs font-mono font-bold">
                  Kunci: {previewSoal.kunci_jawaban}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSoal(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              {previewSoal.gambar_url && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 flex justify-center">
                  <img
                    src={normalizeDriveImageUrl(previewSoal.gambar_url)}
                    alt="Gambar Soal"
                    className="max-h-64 object-contain rounded-xl"
                  />
                </div>
              )}
              <div className="text-slate-800 leading-relaxed rich-content">
                <MathRenderer html={previewSoal.pertanyaan} />
              </div>
              {(previewSoal.jenis_soal === 'PG' || previewSoal.jenis_soal === 'PGK_MCMA') && (
                <div className="space-y-2 pt-2">
                  {[
                    { k: 'A', v: previewSoal.opsi_a },
                    { k: 'B', v: previewSoal.opsi_b },
                    { k: 'C', v: previewSoal.opsi_c },
                    { k: 'D', v: previewSoal.opsi_d },
                    { k: 'E', v: previewSoal.opsi_e },
                  ]
                    .filter((o) => o.v)
                    .map((o) => (
                      <div
                        key={o.k}
                        className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm"
                      >
                        <span className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-bold text-xs shrink-0">
                          {o.k}
                        </span>
                        <div className="pt-0.5 text-slate-800">
                          <MathRenderer html={o.v || ''} />
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {paketModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
          onClick={() => setPaketModal(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await savePaketSoal(paketModal);
              setPaketModal(null);
              refreshAll();
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-800 leading-tight">
                    {paketModal.id ? 'Edit Paket Soal' : 'Tambah Paket Soal'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lengkapi informasi paket soal, token, dan durasi ujian
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaketModal(null)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kode Soal
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: MTK-XII-1"
                  value={paketModal.kode_soal || ''}
                  onChange={(e) => setPaketModal({ ...paketModal, kode_soal: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tingkat
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: XII"
                    value={paketModal.tingkat || ''}
                    onChange={(e) => setPaketModal({ ...paketModal, tingkat: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Matematika"
                    value={paketModal.mata_pelajaran || ''}
                    onChange={(e) =>
                      setPaketModal({ ...paketModal, mata_pelajaran: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Token Ujian
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: TOKEN1"
                    value={paketModal.token || ''}
                    onChange={(e) =>
                      setPaketModal({ ...paketModal, token: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono font-bold uppercase text-slate-900 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Waktu (Menit)
                  </label>
                  <input
                    type="number"
                    required
                    placeholder="60"
                    value={paketModal.waktu_menit || 60}
                    onChange={(e) =>
                      setPaketModal({ ...paketModal, waktu_menit: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPaketModal(null)}
                className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
              >
                Simpan Data
              </button>
            </div>
          </form>
        </div>
      )}

      {siswaModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
          onClick={() => setSiswaModal(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveSiswa(siswaModal);
              setSiswaModal(null);
              refreshAll();
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-800 leading-tight">
                    {siswaModal.id ? 'Edit Data Siswa' : 'Tambah Data Siswa'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lengkapi data peserta ujian dengan benar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSiswaModal(null)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  NISN / No. Peserta
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: 0081234567"
                  value={siswaModal.no_peserta || ''}
                  onChange={(e) => setSiswaModal({ ...siswaModal, no_peserta: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masukkan nama lengkap peserta"
                  value={siswaModal.nama_lengkap || ''}
                  onChange={(e) =>
                    setSiswaModal({ ...siswaModal, nama_lengkap: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tingkat
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="X / XI / XII"
                    value={siswaModal.tingkat || ''}
                    onChange={(e) => setSiswaModal({ ...siswaModal, tingkat: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kelas
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: XI-1"
                    value={siswaModal.kelas || ''}
                    onChange={(e) => setSiswaModal({ ...siswaModal, kelas: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ruang
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: R-01"
                    value={siswaModal.ruang || ''}
                    onChange={(e) => setSiswaModal({ ...siswaModal, ruang: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSiswaModal(null)}
                className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
              >
                Simpan Data
              </button>
            </div>
          </form>
        </div>
      )}

      {guruModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
          onClick={() => setGuruModal(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveGuru(guruModal);
              setGuruModal(null);
              refreshAll();
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-800 leading-tight">
                    {guruModal.id ? 'Edit Data Guru' : 'Tambah Data Guru'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lengkapi akun pengajar dan mata pelajaran yang diampu
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuruModal(null)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: guru_mtk"
                    value={guruModal.username || ''}
                    onChange={(e) => setGuruModal({ ...guruModal, username: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Masukkan password"
                    value={guruModal.password || ''}
                    onChange={(e) => setGuruModal({ ...guruModal, password: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masukkan nama lengkap guru"
                  value={guruModal.nama || ''}
                  onChange={(e) => setGuruModal({ ...guruModal, nama: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mata Pelajaran
                </label>
                <input
                  type="text"
                  required
                  placeholder="Pisahkan dengan koma jika lebih dari 1"
                  value={guruModal.mata_pelajaran || ''}
                  onChange={(e) =>
                    setGuruModal({ ...guruModal, mata_pelajaran: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f] transition-all"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setGuruModal(null)}
                className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
              >
                Simpan Data
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Daftar Peserta per Kelas (Progres Pengerjaan Ujian) */}
      {activeProgressClassDetail && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setProgressModalKelas(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-800 truncate">
                    Daftar Peserta — {activeProgressClassDetail.kelas} &bull; {progressMapel || '-'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Total {activeProgressClassDetail.total} siswa &bull;{' '}
                    <span className="text-emerald-700 font-semibold">
                      {activeProgressClassDetail.sudah} sudah
                    </span>{' '}
                    &bull;{' '}
                    <span className="text-rose-600 font-semibold">
                      {activeProgressClassDetail.belum} belum
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProgressModalKelas(null)}
                aria-label="Tutup daftar peserta"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs + Search + Salin Daftar */}
            <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 shrink-0 self-start">
                <button
                  type="button"
                  onClick={() => setProgressModalTab('belum')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    progressModalTab === 'belum'
                      ? 'bg-[#1e3a5f] text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Belum Selesai ({activeProgressClassDetail.belum})
                </button>
                <button
                  type="button"
                  onClick={() => setProgressModalTab('sudah')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    progressModalTab === 'sudah'
                      ? 'bg-[#1e3a5f] text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  Sudah Selesai ({activeProgressClassDetail.sudah})
                </button>
              </div>

              <div className="flex items-center gap-2 flex-1 sm:max-w-sm">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={progressModalSearch}
                    onChange={(e) => setProgressModalSearch(e.target.value)}
                    placeholder="Cari nama atau no. peserta..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25 focus:border-[#1e3a5f]"
                  />
                </div>
                {progressModalTab === 'belum' && (
                  <button
                    type="button"
                    disabled={filteredModalBelum.length === 0}
                    onClick={handleCopyBelumList}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedBelumList ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Daftar</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* List Content */}
            <div className="overflow-y-auto flex-1">
              {progressModalTab === 'belum' ? (
                filteredModalBelum.length === 0 ? (
                  <div className="py-12 px-6 text-center text-sm text-slate-400">
                    {activeProgressClassDetail.belum === 0
                      ? 'Seluruh peserta kelas ini sudah menyelesaikan mata pelajaran terpilih.'
                      : 'Tidak ada peserta yang cocok dengan pencarian.'}
                  </div>
                ) : (
                  <table className="w-full text-left text-xs sm:text-sm border-collapse">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-slate-50/95 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                        <th className="px-5 py-2.5 w-12 text-center">No</th>
                        <th className="px-4 py-2.5">Nama Peserta</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">No. Peserta</th>
                        <th className="px-4 py-2.5 whitespace-nowrap">Ruang</th>
                        <th className="px-5 py-2.5 text-right whitespace-nowrap">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredModalBelum.map((s, idx) => {
                        const isLocked = s.status !== 'Aktif';
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/80">
                            <td className="px-5 py-2.5 text-center text-slate-400 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">
                              {s.nama_lengkap}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {s.no_peserta}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                              {s.ruang || '-'}
                            </td>
                            <td className="px-5 py-2.5 text-right whitespace-nowrap">
                              {isLocked ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                  Terkunci
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
                                  Belum
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )
              ) : filteredModalSudah.length === 0 ? (
                <div className="py-12 px-6 text-center text-sm text-slate-400">
                  {activeProgressClassDetail.sudah === 0
                    ? 'Belum ada peserta kelas ini yang mengumpulkan nilai.'
                    : 'Tidak ada peserta yang cocok dengan pencarian.'}
                </div>
              ) : (
                <table className="w-full text-left text-xs sm:text-sm border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-50/95 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                      <th className="px-5 py-2.5 w-12 text-center">No</th>
                      <th className="px-4 py-2.5">Nama Peserta</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">No. Peserta</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Ruang</th>
                      <th className="px-4 py-2.5 text-center whitespace-nowrap">Skor</th>
                      <th className="px-5 py-2.5 text-right whitespace-nowrap">Selesai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredModalSudah.map((entry, idx) => {
                      const score = Number(entry.nilai.skor ?? entry.nilai.nilai ?? 0);
                      return (
                        <tr
                          key={`${entry.siswa.id}-${entry.nilai.id}`}
                          onClick={() => handleOpenDetailNilai(entry.nilai)}
                          className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                          title="Klik untuk membuka detail jawaban peserta"
                        >
                          <td className="px-5 py-2.5 text-center text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {entry.siswa.nama_lengkap}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {entry.siswa.no_peserta}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                            {entry.siswa.ruang || '-'}
                          </td>
                          <td className="px-4 py-2.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums border ${
                                score >= 75
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : score >= 60
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {score}
                            </span>
                          </td>
                          <td className="px-5 py-2.5 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatIndonesianDateTime(entry.nilai.waktu_selesai)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {progressModalTab === 'belum'
                  ? 'Format Salin Daftar: Nama — Ruang'
                  : 'Klik baris peserta untuk melihat rincian jawaban'}
              </span>
              <button
                type="button"
                onClick={() => setProgressModalKelas(null)}
                className="px-4 py-1.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Jawaban Nilai */}
      {detailNilai && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailNilai(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1e3a5f]/10 text-[#1e3a5f] border border-[#1e3a5f]/15 flex items-center justify-center shrink-0">
                  <Eye className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-800 truncate">
                    Detail Jawaban Peserta
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {detailNilai.nama_lengkap} &bull; {detailNilai.no_peserta} &bull;{' '}
                    {detailNilai.kelas} &bull; {detailNilai.mata_pelajaran}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailNilai(null)}
                aria-label="Tutup detail jawaban"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ringkasan Skor & Benar/Salah/Kosong */}
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-blue-50 border border-blue-200/80 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Skor Akhir
                </p>
                <p className="font-black text-[#1e3a5f] text-xl mt-0.5 tabular-nums">
                  {detailNilai.skor ?? detailNilai.nilai}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Benar
                </p>
                <p className="font-black text-emerald-800 text-xl mt-0.5 tabular-nums">
                  {gradedDetail ? gradedDetail.benar : loadingDetailQuestions ? '...' : '-'}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  Salah
                </p>
                <p className="font-black text-rose-800 text-xl mt-0.5 tabular-nums">
                  {gradedDetail ? gradedDetail.salah : loadingDetailQuestions ? '...' : '-'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-100 border border-slate-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Kosong
                </p>
                <p className="font-black text-slate-800 text-xl mt-0.5 tabular-nums">
                  {gradedDetail ? gradedDetail.kosong : loadingDetailQuestions ? '...' : '-'}
                </p>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {loadingDetailQuestions ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Memuat rincian &amp; mencocokkan kunci jawaban...
                </div>
              ) : gradedDetail && gradedDetail.items.length > 0 ? (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/90 text-slate-500 text-[11px] font-bold uppercase tracking-wider border-b border-slate-200/80">
                        <th className="px-4 py-3 w-14 text-center">No</th>
                        <th className="px-4 py-3">Jawaban Peserta</th>
                        <th className="px-4 py-3">Kunci Jawaban</th>
                        <th className="px-4 py-3 w-28 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {gradedDetail.items.map((item) => (
                        <tr key={item.questionId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 text-center font-bold text-slate-700 tabular-nums">
                            {item.no}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900 break-words">
                            {item.jawabanText}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-700 break-words">
                            {item.kunciText}
                          </td>
                          <td className="px-4 py-2.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                item.status === 'Benar'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : item.status === 'Salah'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {item.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-10 text-center text-sm text-slate-400">
                  Kunci jawaban untuk paket soal{' '}
                  <strong className="text-slate-600">
                    {detailNilai.kode_soal || '-'}
                  </strong>{' '}
                  tidak ditemukan di database.
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Kode Soal: <span className="font-mono font-semibold">{detailNilai.kode_soal || '-'}</span> &bull; Selesai: {detailNilai.waktu_selesai || '-'}
              </span>
              <button
                type="button"
                onClick={() => setDetailNilai(null)}
                className="px-5 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Konfirmasi Ketat: Hapus Semua Data Jawaban */}
      {purgeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !purgingNilai && setPurgeModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-800 leading-tight">
                    Konfirmasi Hapus Jawaban
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tindakan permanen pada tabel nilai
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={purgingNilai}
                onClick={() => setPurgeModalOpen(false)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 leading-relaxed">
                Anda akan menghapus <strong>{nilaiList.length.toLocaleString('id-ID')} baris</strong> dari data <code>nilai</code> di sistem. Data <strong>siswa</strong>, <strong>guru</strong>, <strong>paket_soal</strong>, dan <strong>butir_soal</strong> tetap aman.
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={purgeConfirmedArchive}
                  onChange={(e) => setPurgeConfirmedArchive(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>
                  Saya sudah mengunduh dan menyimpan arsip ke Google Drive
                </span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ketik <code className="font-mono font-bold text-rose-700">HAPUS NILAI</code> untuk melanjutkan
                </label>
                <input
                  type="text"
                  value={purgeConfirmText}
                  onChange={(e) => setPurgeConfirmText(e.target.value)}
                  placeholder="HAPUS NILAI"
                  autoComplete="off"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={purgingNilai}
                onClick={() => setPurgeModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  purgingNilai ||
                  !purgeConfirmedArchive ||
                  purgeConfirmText !== 'HAPUS NILAI'
                }
                onClick={async () => {
                  setPurgingNilai(true);
                  try {
                    await purgeAllNilai();
                    setPurgeModalOpen(false);
                    setPurgeConfirmedArchive(false);
                    setPurgeConfirmText('');
                    setArchiveNotice(
                      'Seluruh data jawaban pada tabel nilai berhasil dihapus. Data siswa, guru, dan bank soal tetap aman.'
                    );
                    await refreshAll();
                  } catch (err) {
                    console.error('[AdminDashboard] Gagal menghapus tabel nilai:', err);
                    alert('Gagal menghapus data jawaban: ' + getErrorMessage(err));
                  } finally {
                    setPurgingNilai(false);
                  }
                }}
                className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-xs cursor-pointer"
              >
                {purgingNilai ? 'Menghapus...' : 'Konfirmasi Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
