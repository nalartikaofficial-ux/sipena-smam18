'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  FileSpreadsheet,
  GraduationCap,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  Users,
  CheckCircle,
  Ban,
  Edit3,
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
  loadButirSoal,
  loadGuru,
  loadNilai,
  loadPaketSoal,
  loadSiswa,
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
import { exportRekapNilaiExcel } from '@/lib/excel-export';
import { QuestionEditorModal } from './QuestionEditorModal';
import { MathRenderer } from '@/components/MathRenderer';

interface AdminDashboardProps {
  staff: StaffSession;
  onLogout: () => void;
}

type TabId = 'soal' | 'nilai' | 'siswa' | 'guru' | 'pengaturan';

export function AdminDashboard({ staff, onLogout }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<TabId>(
    staff.role === 'proktor' ? 'siswa' : 'soal'
  );
  const [loading, setLoading] = useState(false);

  // Data states
  const [paketList, setPaketList] = useState<PaketSoal[]>([]);
  const [selectedPaket, setSelectedPaket] = useState<PaketSoal | null>(null);
  const [butirList, setButirList] = useState<ButirSoal[]>([]);
  const [siswaList, setSiswaList] = useState<SiswaRow[]>([]);
  const [nilaiList, setNilaiList] = useState<NilaiRow[]>([]);
  const [guruList, setGuruList] = useState<Guru[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    logoUrl: '',
    title: 'Sistem Penilaian Akademik ( SIPENA )',
    subtitle: 'SMA Muhammadiyah 18 Jakarta',
  });

  // Modals
  const [paketModal, setPaketModal] = useState<Partial<PaketSoal> | null>(null);
  const [questionModal, setQuestionModal] = useState<{
    open: boolean;
    item?: ButirSoal | null;
  }>({ open: false });
  const [siswaModal, setSiswaModal] = useState<Partial<SiswaRow> | null>(null);
  const [guruModal, setGuruModal] = useState<Partial<Guru> | null>(null);

  // Filters
  const [filterTingkat, setFilterTingkat] = useState('');
  const [filterKelas, setFilterKelas] = useState('');
  const [filterMapel, setFilterMapel] = useState('');
  const [filterStatusSiswa, setFilterStatusSiswa] = useState('');

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pkgs, siswas, nilais, gurus, st] = await Promise.all([
        loadPaketSoal(),
        loadSiswa(),
        loadNilai(),
        loadGuru(),
        getAppSettings(),
      ]);
      setPaketList(pkgs);
      setSiswaList(siswas);
      setNilaiList(nilais);
      setGuruList(gurus);
      setSettings(st);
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
    const header = 'nomor_soal;jenis_soal;pertanyaan;gambar_url;opsi_a;opsi_b;opsi_c;opsi_d;opsi_e;kunci_jawaban\n';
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

  const filteredSiswa = useMemo(() => {
    return siswaList.filter((s) => {
      if (filterTingkat && s.tingkat !== filterTingkat) return false;
      if (filterKelas && s.kelas !== filterKelas) return false;
      if (filterStatusSiswa && s.status !== filterStatusSiswa) return false;
      return true;
    });
  }, [siswaList, filterTingkat, filterKelas, filterStatusSiswa]);

  const filteredNilai = useMemo(() => {
    return nilaiList.filter((n) => {
      if (filterTingkat && n.tingkat !== filterTingkat) return false;
      if (filterKelas && n.kelas !== filterKelas) return false;
      if (filterMapel && n.mata_pelajaran !== filterMapel) return false;
      return true;
    });
  }, [nilaiList, filterTingkat, filterKelas, filterMapel]);

  const visibleTabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    ...(staff.role !== 'proktor'
      ? [{ id: 'soal' as TabId, label: 'Paket & Butir Soal', icon: <BookOpen className="w-4 h-4" /> }]
      : []),
    { id: 'nilai' as TabId, label: 'Rekap Nilai', icon: <FileSpreadsheet className="w-4 h-4" /> },
    ...(staff.role !== 'guru'
      ? [{ id: 'siswa' as TabId, label: 'Data Siswa', icon: <Users className="w-4 h-4" /> }]
      : []),
    ...(staff.role === 'admin'
      ? [
          { id: 'guru' as TabId, label: 'Data Guru', icon: <GraduationCap className="w-4 h-4" /> },
          { id: 'pengaturan' as TabId, label: 'Pengaturan', icon: <Settings className="w-4 h-4" /> },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              Panel {staff.role.toUpperCase()} — SIPENA
            </h1>
            <p className="text-xs text-slate-500">
              Login sebagai: <span className="font-semibold text-slate-700">{staff.nama}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              disabled={loading}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
              title="Refresh Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-100">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === t.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {/* TAB 1: PAKET & BUTIR SOAL */}
        {activeTab === 'soal' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900">Daftar Paket Soal</h2>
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Paket</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 text-xs uppercase">
                      <th className="p-3 border-b">Kode Soal</th>
                      <th className="p-3 border-b">Tingkat</th>
                      <th className="p-3 border-b">Mata Pelajaran</th>
                      <th className="p-3 border-b">Token</th>
                      <th className="p-3 border-b">Waktu</th>
                      <th className="p-3 border-b text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paketList.map((pkg) => (
                      <tr
                        key={pkg.id}
                        className={`hover:bg-slate-50 ${
                          selectedPaket?.id === pkg.id ? 'bg-blue-50/50' : ''
                        }`}
                      >
                        <td className="p-3 font-bold text-slate-900">{pkg.kode_soal}</td>
                        <td className="p-3">{pkg.tingkat}</td>
                        <td className="p-3 font-medium">{pkg.mata_pelajaran}</td>
                        <td className="p-3 font-mono text-blue-700 font-bold">{pkg.token}</td>
                        <td className="p-3">{pkg.waktu_menit} mnt</td>
                        <td className="p-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleSelectPaket(pkg)}
                            className="px-3 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100"
                          >
                            Kelola Soal
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaketModal(pkg)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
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
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedPaket && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Butir Soal: {selectedPaket.kode_soal} ({selectedPaket.mata_pelajaran})
                    </h3>
                    <p className="text-xs text-slate-500">Total: {butirList.length} soal</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="w-4 h-4" /> Template CSV
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="w-4 h-4" /> Import CSV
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100"
                    >
                      <Trash2 className="w-4 h-4" /> Hapus Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuestionModal({ open: true, item: null })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                    >
                      <Plus className="w-4 h-4" /> Tambah Soal
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {butirList.map((item, idx) => (
                    <div
                      key={item.id ?? idx}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-xs font-bold">
                            No. {item.nomor_soal || idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-500">
                            {item.jenis_soal}
                          </span>
                          <span className="text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                            Kunci: {item.kunci_jawaban}
                          </span>
                        </div>
                        <div className="text-sm text-slate-800 line-clamp-2">
                          <MathRenderer html={item.pertanyaan} />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setQuestionModal({ open: true, item })}
                          className="p-2 rounded-lg text-blue-600 hover:bg-blue-50"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirm('Hapus butir soal ini?')) {
                              await deleteButirSoal(item.id!);
                              handleSelectPaket(selectedPaket);
                            }
                          }}
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: REKAP NILAI */}
        {activeTab === 'nilai' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Rekap Nilai Ujian ({filteredNilai.length})
              </h2>
              <button
                type="button"
                onClick={() => exportRekapNilaiExcel(filteredNilai)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export Excel (2 Sheet)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Filter Tingkat (misal: XII)"
                value={filterTingkat}
                onChange={(e) => setFilterTingkat(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Filter Kelas (misal: XII-1)"
                value={filterKelas}
                onChange={(e) => setFilterKelas(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Filter Mata Pelajaran"
                value={filterMapel}
                onChange={(e) => setFilterMapel(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <th className="p-3 border-b">NISN</th>
                    <th className="p-3 border-b">Nama Lengkap</th>
                    <th className="p-3 border-b">Kelas</th>
                    <th className="p-3 border-b">Mapel</th>
                    <th className="p-3 border-b">Nilai</th>
                    <th className="p-3 border-b">Waktu Selesai</th>
                    <th className="p-3 border-b text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredNilai.map((n) => (
                    <tr key={n.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-xs">{n.no_peserta}</td>
                      <td className="p-3 font-semibold">{n.nama_lengkap}</td>
                      <td className="p-3">{n.kelas}</td>
                      <td className="p-3">{n.mata_pelajaran}</td>
                      <td className="p-3 font-bold text-blue-700">{n.nilai}</td>
                      <td className="p-3 text-xs text-slate-500">{n.waktu_selesai}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirm(`Hapus nilai ${n.nama_lengkap}?`)) {
                              await deleteNilai(n.id);
                              refreshAll();
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: DATA SISWA */}
        {activeTab === 'siswa' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Data Peserta Ujian ({filteredSiswa.length})
              </h2>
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
              >
                <Plus className="w-4 h-4" /> Tambah Siswa
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Filter Tingkat"
                value={filterTingkat}
                onChange={(e) => setFilterTingkat(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Filter Kelas"
                value={filterKelas}
                onChange={(e) => setFilterKelas(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={filterStatusSiswa}
                onChange={(e) => setFilterStatusSiswa(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="">Semua Status</option>
                <option value="Aktif">Aktif</option>
                <option value="Tidak Aktif">Tidak Aktif (Terkunci)</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <th className="p-3 border-b">NISN</th>
                    <th className="p-3 border-b">Nama</th>
                    <th className="p-3 border-b">Kelas / Ruang</th>
                    <th className="p-3 border-b">Status</th>
                    <th className="p-3 border-b">Catatan Pelanggaran</th>
                    <th className="p-3 border-b text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSiswa.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-xs">{s.no_peserta}</td>
                      <td className="p-3 font-semibold">{s.nama_lengkap}</td>
                      <td className="p-3">
                        {s.kelas} / {s.ruang}
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            s.status === 'Aktif'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="p-3 text-xs text-slate-500 max-w-xs truncate">
                        {s.keterangan_pelanggaran || '-'}
                      </td>
                      <td className="p-3 text-right space-x-1">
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold hover:bg-emerald-100"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-bold hover:bg-amber-100"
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
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: DATA GURU */}
        {activeTab === 'guru' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Data Guru & Pengajar</h2>
              <button
                type="button"
                onClick={() =>
                  setGuruModal({ username: '', password: '', nama: '', mata_pelajaran: '' })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
              >
                <Plus className="w-4 h-4" /> Tambah Guru
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <th className="p-3 border-b">Username</th>
                    <th className="p-3 border-b">Nama Guru</th>
                    <th className="p-3 border-b">Mata Pelajaran</th>
                    <th className="p-3 border-b text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {guruList.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-xs">{g.username}</td>
                      <td className="p-3 font-semibold">{g.nama}</td>
                      <td className="p-3">{g.mata_pelajaran}</td>
                      <td className="p-3 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => setGuruModal(g)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirm(`Hapus guru ${g.nama}?`)) {
                              await deleteGuru(g.id!);
                              refreshAll();
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: PENGATURAN */}
        {activeTab === 'pengaturan' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs max-w-xl">
            <h2 className="text-base font-bold text-slate-900 mb-4">Pengaturan Sekolah</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveAppSettings(settings);
                alert('Pengaturan berhasil disimpan!');
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  URL Logo Sekolah
                </label>
                <input
                  type="text"
                  value={settings.logoUrl}
                  onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Aplikasi
                </label>
                <input
                  type="text"
                  value={settings.title}
                  onChange={(e) => setSettings({ ...settings, title: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subjudul / Nama Sekolah
                </label>
                <input
                  type="text"
                  value={settings.subtitle}
                  onChange={(e) => setSettings({ ...settings, subtitle: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700"
              >
                Simpan Pengaturan
              </button>
            </form>
          </div>
        )}
      </main>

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

      {paketModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await savePaketSoal(paketModal);
              setPaketModal(null);
              refreshAll();
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold">
              {paketModal.id ? 'Edit Paket Soal' : 'Tambah Paket Soal'}
            </h3>
            <input
              type="text"
              required
              placeholder="Kode Soal (misal: MTK-XII-1)"
              value={paketModal.kode_soal || ''}
              onChange={(e) => setPaketModal({ ...paketModal, kode_soal: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <input
              type="text"
              required
              placeholder="Tingkat (misal: XII)"
              value={paketModal.tingkat || ''}
              onChange={(e) => setPaketModal({ ...paketModal, tingkat: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <input
              type="text"
              required
              placeholder="Mata Pelajaran"
              value={paketModal.mata_pelajaran || ''}
              onChange={(e) =>
                setPaketModal({ ...paketModal, mata_pelajaran: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Token"
                value={paketModal.token || ''}
                onChange={(e) =>
                  setPaketModal({ ...paketModal, token: e.target.value.toUpperCase() })
                }
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono uppercase"
              />
              <input
                type="number"
                required
                placeholder="Waktu (Menit)"
                value={paketModal.waktu_menit || 60}
                onChange={(e) =>
                  setPaketModal({ ...paketModal, waktu_menit: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl border text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaketModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {siswaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveSiswa(siswaModal);
              setSiswaModal(null);
              refreshAll();
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 shadow-2xl"
          >
            <h3 className="text-lg font-bold">Data Siswa</h3>
            <input
              type="text"
              required
              placeholder="NISN / No. Peserta"
              value={siswaModal.no_peserta || ''}
              onChange={(e) => setSiswaModal({ ...siswaModal, no_peserta: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <input
              type="text"
              required
              placeholder="Nama Lengkap"
              value={siswaModal.nama_lengkap || ''}
              onChange={(e) =>
                setSiswaModal({ ...siswaModal, nama_lengkap: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="Tingkat"
                value={siswaModal.tingkat || ''}
                onChange={(e) => setSiswaModal({ ...siswaModal, tingkat: e.target.value })}
                className="px-3 py-2 rounded-xl border text-sm"
              />
              <input
                type="text"
                required
                placeholder="Kelas"
                value={siswaModal.kelas || ''}
                onChange={(e) => setSiswaModal({ ...siswaModal, kelas: e.target.value })}
                className="px-3 py-2 rounded-xl border text-sm"
              />
              <input
                type="text"
                required
                placeholder="Ruang"
                value={siswaModal.ruang || ''}
                onChange={(e) => setSiswaModal({ ...siswaModal, ruang: e.target.value })}
                className="px-3 py-2 rounded-xl border text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSiswaModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {guruModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveGuru(guruModal);
              setGuruModal(null);
              refreshAll();
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 shadow-2xl"
          >
            <h3 className="text-lg font-bold">Data Guru</h3>
            <input
              type="text"
              required
              placeholder="Username"
              value={guruModal.username || ''}
              onChange={(e) => setGuruModal({ ...guruModal, username: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <input
              type="text"
              required
              placeholder="Password"
              value={guruModal.password || ''}
              onChange={(e) => setGuruModal({ ...guruModal, password: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <input
              type="text"
              required
              placeholder="Nama Lengkap"
              value={guruModal.nama || ''}
              onChange={(e) => setGuruModal({ ...guruModal, nama: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <input
              type="text"
              required
              placeholder="Mata Pelajaran (pisahkan koma jika >1)"
              value={guruModal.mata_pelajaran || ''}
              onChange={(e) =>
                setGuruModal({ ...guruModal, mata_pelajaran: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGuruModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
