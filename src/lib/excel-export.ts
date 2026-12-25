import ExcelJS from 'exceljs';
import type { ButirSoal, PaketSoal } from '@/types';
import type { NilaiRow } from './admin-service';
import { gradeExamSubmission, type QuestionKeyRow } from './grading';

export type ExcelExportMode = 'filtered' | 'per_kelas' | 'per_mapel';

export interface ExcelFilterMeta {
  tingkat?: string;
  mapel?: string;
  kelas?: string;
  search?: string;
}

function sanitizeFilePart(raw: string): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned =
    String(raw || 'Sheet')
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Sheet';

  let candidate = cleaned.slice(0, 31).trim() || 'Sheet';
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${cleaned.slice(0, 31 - suffix.length).trim()}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export function buildRekapExcelFileName(
  filters: ExcelFilterMeta,
  mode: ExcelExportMode = 'filtered'
): string {
  const parts: string[] = ['Rekap_Nilai'];

  const tingkat = filters.tingkat ? sanitizeFilePart(filters.tingkat) : '';
  const mapel = filters.mapel ? sanitizeFilePart(filters.mapel) : '';
  const kelas = filters.kelas ? sanitizeFilePart(filters.kelas) : '';
  const search = filters.search ? sanitizeFilePart(filters.search) : '';

  if (mode === 'per_mapel') {
    if (tingkat) parts.push(tingkat);
    if (kelas) parts.push(kelas);
    if (!tingkat && !kelas && search) parts.push('Cari', search.slice(0, 20));
    if (!tingkat && !kelas && !search) parts.push('SIPENA_Semua');
    parts.push('Per_Mapel');
  } else if (mode === 'per_kelas') {
    if (tingkat) parts.push(tingkat);
    if (mapel) parts.push(mapel);
    if (!tingkat && !mapel && search) parts.push('Cari', search.slice(0, 20));
    if (!tingkat && !mapel && !search) parts.push('SIPENA_Semua');
    parts.push('Per_Kelas');
  } else {
    if (tingkat) parts.push(tingkat);
    if (mapel) parts.push(mapel);
    if (kelas) parts.push(kelas);
    if (!tingkat && !mapel && !kelas) {
      if (search) parts.push('Cari', search.slice(0, 20));
      else parts.push('SIPENA_Semua');
    }
  }

  return `${parts.join('_')}.xlsx`;
}

function getNumericScore(row: NilaiRow): number {
  const raw = row.skor ?? row.nilai ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function getStudentName(row: NilaiRow): string {
  return row.nama_siswa || row.nama_lengkap || '-';
}

function populateRekapSheet(
  ws: ExcelJS.Worksheet,
  rows: NilaiRow[],
  headerColor = 'FF1E40AF',
  questionsByKode?: Record<string, ButirSoal[]>
): void {
  ws.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'NISN / No. Peserta', key: 'no_peserta', width: 18 },
    { header: 'Nama Lengkap', key: 'nama_siswa', width: 30 },
    { header: 'Kelas', key: 'kelas', width: 12 },
    { header: 'Ruang', key: 'ruang', width: 10 },
    { header: 'Mata Pelajaran', key: 'mata_pelajaran', width: 24 },
    { header: 'Kode Soal', key: 'kode_soal', width: 16 },
    { header: 'Benar', key: 'benar', width: 9 },
    { header: 'Salah', key: 'salah', width: 9 },
    { header: 'Kosong', key: 'kosong', width: 9 },
    { header: 'Nilai / Skor', key: 'skor', width: 13 },
    { header: 'Waktu Selesai', key: 'waktu_selesai', width: 22 },
  ];

  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: headerColor },
  };
  ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

  rows.forEach((r, idx) => {
    const qList = questionsByKode?.[String(r.kode_soal || '').trim()];
    const graded =
      qList && qList.length > 0
        ? gradeExamSubmission(r.detail_jawaban_json || r.jawaban_siswa, qList)
        : null;

    ws.addRow({
      no: idx + 1,
      no_peserta: r.no_peserta || '-',
      nama_siswa: getStudentName(r),
      kelas: r.kelas || '-',
      ruang: r.ruang || '-',
      mata_pelajaran: r.mata_pelajaran || '-',
      kode_soal: r.kode_soal || '-',
      benar: graded ? graded.benar : '-',
      salah: graded ? graded.salah : '-',
      kosong: graded ? graded.kosong : '-',
      skor: getNumericScore(r),
      waktu_selesai: r.waktu_selesai || '-',
    });
  });

  if (rows.length > 0) {
    const lastDataRow = rows.length + 1;
    ws.addRow({});

    const avgRow = ws.addRow({
      nama_siswa: 'Rata-rata Nilai',
      skor: { formula: `AVERAGE(K2:K${lastDataRow})` },
    });
    avgRow.font = { bold: true };

    const maxRow = ws.addRow({
      nama_siswa: 'Nilai Tertinggi',
      skor: { formula: `MAX(K2:K${lastDataRow})` },
    });
    maxRow.font = { bold: true };

    const minRow = ws.addRow({
      nama_siswa: 'Nilai Terendah',
      skor: { formula: `MIN(K2:K${lastDataRow})` },
    });
    minRow.font = { bold: true };
  }

  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

function populateSummarySheet(ws: ExcelJS.Worksheet, rows: NilaiRow[]): void {
  ws.columns = [
    { header: 'Indikator / Ringkasan', key: 'label', width: 30 },
    { header: 'Nilai / Jumlah', key: 'value', width: 18 },
    { header: 'Rata-rata', key: 'avg', width: 14 },
    { header: 'Tertinggi', key: 'max', width: 14 },
    { header: 'Terendah', key: 'min', width: 14 },
  ];

  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

  const scores = rows.map(getNumericScore);
  const total = rows.length;
  const avg =
    total > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / total) * 100) / 100 : 0;
  const max = total > 0 ? Math.max(...scores) : 0;
  const min = total > 0 ? Math.min(...scores) : 0;

  ws.addRow({ label: 'Jumlah Peserta / Data', value: total });
  ws.addRow({ label: 'Rata-rata Nilai Keseluruhan', value: avg });
  ws.addRow({ label: 'Nilai Tertinggi', value: max });
  ws.addRow({ label: 'Nilai Terendah', value: min });

  if (rows.length > 0) {
    ws.addRow({});
    const subHeader = ws.addRow({
      label: 'Ringkasan per Mata Pelajaran',
      value: 'Jumlah',
      avg: 'Rata-rata',
      max: 'Tertinggi',
      min: 'Terendah',
    });
    subHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    subHeader.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' },
    };

    const byMapel = new Map<string, number[]>();
    rows.forEach((r) => {
      const key = (r.mata_pelajaran || 'Tanpa Mapel').trim();
      const arr = byMapel.get(key) || [];
      arr.push(getNumericScore(r));
      byMapel.set(key, arr);
    });

    Array.from(byMapel.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'id'))
      .forEach(([mapel, vals]) => {
        const mAvg =
          Math.round((vals.reduce((acc, v) => acc + v, 0) / vals.length) * 100) / 100;
        ws.addRow({
          label: mapel,
          value: vals.length,
          avg: mAvg,
          max: Math.max(...vals),
          min: Math.min(...vals),
        });
      });
  }

  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function exportRekapNilaiExcel(
  rows: NilaiRow[],
  fileName = 'Rekap_Nilai_SIPENA_Semua.xlsx',
  mode: ExcelExportMode = 'filtered',
  questionsByKode?: Record<string, ButirSoal[]>
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIPENA SMA Muhammadiyah 18 Jakarta';
  wb.created = new Date();

  const usedNames = new Set<string>();

  if (mode === 'per_kelas') {
    const groups = new Map<string, NilaiRow[]>();
    rows.forEach((r) => {
      const key = (r.kelas || 'Tanpa Kelas').trim() || 'Tanpa Kelas';
      const arr = groups.get(key) || [];
      arr.push(r);
      groups.set(key, arr);
    });

    if (groups.size === 0) {
      const ws = wb.addWorksheet(sanitizeSheetName('Rekap Nilai', usedNames));
      populateRekapSheet(ws, [], 'FF1E40AF', questionsByKode);
    } else {
      Array.from(groups.entries())
        .sort(([a], [b]) => a.localeCompare(b, 'id', { numeric: true }))
        .forEach(([kelas, groupRows]) => {
          const sheetName = sanitizeSheetName(kelas, usedNames);
          const ws = wb.addWorksheet(sheetName);
          populateRekapSheet(ws, groupRows, 'FF1E40AF', questionsByKode);
        });
    }
  } else if (mode === 'per_mapel') {
    const groups = new Map<string, NilaiRow[]>();
    rows.forEach((r) => {
      const key = (r.mata_pelajaran || 'Tanpa Mapel').trim() || 'Tanpa Mapel';
      const arr = groups.get(key) || [];
      arr.push(r);
      groups.set(key, arr);
    });

    if (groups.size === 0) {
      const ws = wb.addWorksheet(sanitizeSheetName('Rekap Nilai', usedNames));
      populateRekapSheet(ws, [], 'FF0F766E', questionsByKode);
    } else {
      Array.from(groups.entries())
        .sort(([a], [b]) => a.localeCompare(b, 'id'))
        .forEach(([mapel, groupRows]) => {
          const sheetName = sanitizeSheetName(mapel, usedNames);
          const ws = wb.addWorksheet(sheetName);
          populateRekapSheet(ws, groupRows, 'FF0F766E', questionsByKode);
        });
    }
  } else {
    // Default: Unduh Sesuai Filter (1 Sheet rapi)
    const ws1 = wb.addWorksheet(sanitizeSheetName('Rekap Nilai', usedNames));
    populateRekapSheet(ws1, rows, 'FF1E40AF', questionsByKode);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportFullArchiveExcel(
  nilais: NilaiRow[],
  pakets: PaketSoal[],
  butirs: Record<string, unknown>[]
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIPENA SMA Muhammadiyah 18 Jakarta';
  wb.created = new Date();

  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const fileName = `Arsip_Lengkap_SIPENA_${yyyy}-${mm}-${dd}.xlsx`;

  // Group butir_soal by kode_soal for Benar / Salah / Kosong calculation
  const questionsByKode: Record<string, QuestionKeyRow[]> = {};
  butirs.forEach((b) => {
    const kode = String(b.kode_soal || '').trim();
    if (!kode) return;
    if (!questionsByKode[kode]) questionsByKode[kode] = [];
    questionsByKode[kode].push(b as QuestionKeyRow);
  });

  // Sheet 1: Rekap_Nilai
  const wsNilai = wb.addWorksheet('Rekap_Nilai');
  wsNilai.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'ID', key: 'id', width: 10 },
    { header: 'NISN / No. Peserta', key: 'no_peserta', width: 18 },
    { header: 'Nama Lengkap', key: 'nama_siswa', width: 30 },
    { header: 'Kelas', key: 'kelas', width: 12 },
    { header: 'Ruang', key: 'ruang', width: 10 },
    { header: 'Mata Pelajaran', key: 'mata_pelajaran', width: 24 },
    { header: 'Kode Soal', key: 'kode_soal', width: 16 },
    { header: 'Benar', key: 'benar', width: 9 },
    { header: 'Salah', key: 'salah', width: 9 },
    { header: 'Kosong', key: 'kosong', width: 9 },
    { header: 'Nilai / Skor', key: 'skor', width: 13 },
    { header: 'Waktu Selesai', key: 'waktu_selesai', width: 22 },
    { header: 'Detail Jawaban (JSON)', key: 'detail_jawaban_json', width: 55 },
  ];
  wsNilai.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  wsNilai.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A5F' },
  };
  nilais.forEach((r, idx) => {
    const qList = questionsByKode[String(r.kode_soal || '').trim()];
    const graded =
      qList && qList.length > 0
        ? gradeExamSubmission(r.detail_jawaban_json || r.jawaban_siswa, qList)
        : null;
    wsNilai.addRow({
      no: idx + 1,
      id: r.id,
      no_peserta: r.no_peserta || '-',
      nama_siswa: getStudentName(r),
      kelas: r.kelas || '-',
      ruang: r.ruang || '-',
      mata_pelajaran: r.mata_pelajaran || '-',
      kode_soal: r.kode_soal || '-',
      benar: graded ? graded.benar : '-',
      salah: graded ? graded.salah : '-',
      kosong: graded ? graded.kosong : '-',
      skor: getNumericScore(r),
      waktu_selesai: r.waktu_selesai || '-',
      detail_jawaban_json: r.detail_jawaban_json || r.jawaban_siswa || '',
    });
  });
  wsNilai.views = [{ state: 'frozen', ySplit: 1 }];

  // Sheet 2: Paket_Soal
  const wsPaket = wb.addWorksheet('Paket_Soal');
  wsPaket.columns = [
    { header: 'ID', key: 'id', width: 10 },
    { header: 'Kode Soal', key: 'kode_soal', width: 20 },
    { header: 'Tingkat', key: 'tingkat', width: 10 },
    { header: 'Mata Pelajaran', key: 'mata_pelajaran', width: 26 },
    { header: 'Token', key: 'token', width: 14 },
    { header: 'Waktu (Menit)', key: 'waktu_menit', width: 14 },
    { header: 'Waktu Mulai', key: 'waktu_mulai', width: 22 },
    { header: 'Waktu Selesai', key: 'waktu_selesai', width: 22 },
    { header: 'Acak Soal', key: 'acak_soal', width: 12 },
  ];
  wsPaket.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  wsPaket.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  pakets.forEach((p) => {
    const pr = p as PaketSoal & {
      waktu_mulai?: string;
      waktu_selesai?: string;
      acak_soal?: string;
    };
    wsPaket.addRow({
      id: pr.id ?? '',
      kode_soal: pr.kode_soal ?? '',
      tingkat: pr.tingkat ?? '',
      mata_pelajaran: pr.mata_pelajaran ?? '',
      token: pr.token ?? '',
      waktu_menit: pr.waktu_menit ?? 60,
      waktu_mulai: pr.waktu_mulai ?? '',
      waktu_selesai: pr.waktu_selesai ?? '',
      acak_soal: pr.acak_soal ?? 'Ya',
    });
  });
  wsPaket.views = [{ state: 'frozen', ySplit: 1 }];

  // Sheet 3: Butir_Soal
  const wsButir = wb.addWorksheet('Butir_Soal');
  wsButir.columns = [
    { header: 'ID', key: 'id', width: 10 },
    { header: 'Kode Soal', key: 'kode_soal', width: 18 },
    { header: 'Tipe', key: 'tipe', width: 18 },
    { header: 'Pertanyaan', key: 'pertanyaan', width: 48 },
    { header: 'Gambar Soal', key: 'gambar_soal', width: 32 },
    { header: 'Opsi A', key: 'opsi_a', width: 28 },
    { header: 'Opsi B', key: 'opsi_b', width: 28 },
    { header: 'Opsi C', key: 'opsi_c', width: 28 },
    { header: 'Opsi D', key: 'opsi_d', width: 28 },
    { header: 'Opsi E', key: 'opsi_e', width: 28 },
    { header: 'Kunci', key: 'kunci', width: 28 },
    { header: 'Pernyataan (JSON)', key: 'pernyataan_json', width: 40 },
    { header: 'Kategori (JSON)', key: 'kategori_json', width: 32 },
  ];
  wsButir.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  wsButir.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF4338CA' },
  };
  butirs.forEach((b) => {
    const toText = (val: unknown) =>
      val === null || val === undefined
        ? ''
        : typeof val === 'string'
        ? val
        : JSON.stringify(val);
    wsButir.addRow({
      id: toText(b.id),
      kode_soal: toText(b.kode_soal),
      tipe: toText(b.tipe ?? b.jenis_soal),
      pertanyaan: toText(b.pertanyaan),
      gambar_soal: toText(b.gambar_soal ?? b.gambar_url),
      opsi_a: toText(b.opsi_a),
      opsi_b: toText(b.opsi_b),
      opsi_c: toText(b.opsi_c),
      opsi_d: toText(b.opsi_d),
      opsi_e: toText(b.opsi_e),
      kunci: toText(b.kunci ?? b.kunci_jawaban),
      pernyataan_json: toText(b.pernyataan_json),
      kategori_json: toText(b.kategori_json),
    });
  });
  wsButir.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);

  return fileName;
}
