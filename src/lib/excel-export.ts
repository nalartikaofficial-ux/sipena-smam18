import ExcelJS from 'exceljs';
import type { NilaiRow } from './admin-service';

export async function exportRekapNilaiExcel(
  rows: NilaiRow[],
  fileName = 'Rekap_Nilai_SIPENA.xlsx'
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIPENA SMA Muhammadiyah 18 Jakarta';
  wb.created = new Date();

  // Sheet 1: Rekap Nilai
  const ws1 = wb.addWorksheet('Rekap Nilai');
  ws1.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'NISN / No. Peserta', key: 'no_peserta', width: 18 },
    { header: 'Nama Lengkap', key: 'nama_lengkap', width: 30 },
    { header: 'Tingkat', key: 'tingkat', width: 10 },
    { header: 'Kelas', key: 'kelas', width: 12 },
    { header: 'Ruang', key: 'ruang', width: 10 },
    { header: 'Mata Pelajaran', key: 'mata_pelajaran', width: 22 },
    { header: 'Kode Soal', key: 'kode_soal', width: 15 },
    { header: 'Benar', key: 'benar', width: 9 },
    { header: 'Salah', key: 'salah', width: 9 },
    { header: 'Kosong', key: 'kosong', width: 9 },
    { header: 'Nilai Akhir', key: 'nilai', width: 13 },
    { header: 'Waktu Selesai', key: 'waktu_selesai', width: 22 },
  ];

  ws1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws1.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E40AF' },
  };

  rows.forEach((r, idx) => {
    ws1.addRow({
      no: idx + 1,
      no_peserta: r.no_peserta,
      nama_lengkap: r.nama_lengkap,
      tingkat: r.tingkat,
      kelas: r.kelas,
      ruang: r.ruang,
      mata_pelajaran: r.mata_pelajaran,
      kode_soal: r.kode_soal,
      benar: r.benar,
      salah: r.salah,
      kosong: r.kosong,
      nilai: Number(r.nilai) || 0,
      waktu_selesai: r.waktu_selesai || '-',
    });
  });

  if (rows.length > 0) {
    const lastDataRow = rows.length + 1;
    ws1.addRow({});
    const avgRow = ws1.addRow({
      nama_lengkap: 'Rata-rata Nilai',
      nilai: { formula: `AVERAGE(L2:L${lastDataRow})` },
    });
    avgRow.font = { bold: true };

    const maxRow = ws1.addRow({
      nama_lengkap: 'Nilai Tertinggi',
      nilai: { formula: `MAX(L2:L${lastDataRow})` },
    });
    maxRow.font = { bold: true };

    const minRow = ws1.addRow({
      nama_lengkap: 'Nilai Terendah',
      nilai: { formula: `MIN(L2:L${lastDataRow})` },
    });
    minRow.font = { bold: true };
  }

  // Sheet 2: Analisis Butir Soal (Ringkasan Jawaban Siswa)
  const ws2 = wb.addWorksheet('Analisis Butir Soal');
  ws2.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'NISN', key: 'no_peserta', width: 18 },
    { header: 'Nama Lengkap', key: 'nama_lengkap', width: 28 },
    { header: 'Kelas', key: 'kelas', width: 12 },
    { header: 'Kode Soal', key: 'kode_soal', width: 15 },
    { header: 'Nilai', key: 'nilai', width: 10 },
    { header: 'Detail Jawaban (JSON)', key: 'jawaban_siswa', width: 60 },
  ];

  ws2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws2.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };

  rows.forEach((r, idx) => {
    ws2.addRow({
      no: idx + 1,
      no_peserta: r.no_peserta,
      nama_lengkap: r.nama_lengkap,
      kelas: r.kelas,
      kode_soal: r.kode_soal,
      nilai: Number(r.nilai) || 0,
      jawaban_siswa: r.jawaban_siswa || '{}',
    });
  });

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
