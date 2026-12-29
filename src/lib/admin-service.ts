import { getErrorMessage, supabase } from './supabase';
import type {
  AppSettings,
  ButirSoal,
  Guru,
  Nilai,
  PaketSoal,
  Siswa,
  StaffRole,
  StaffSession,
} from '@/types';

export async function authenticateStaff(
  username: string,
  password: string
): Promise<{ success: boolean; message?: string; staff?: StaffSession }> {
  const u = username.trim();
  const p = password.trim();

  // 1. Check admin
  const { data: admins } = await supabase
    .from('admin')
    .select('*')
    .eq('username', u)
    .eq('password', p)
    .limit(1);
  if (admins && admins.length > 0) {
    return {
      success: true,
      staff: {
        username: admins[0].username,
        nama: admins[0].nama || admins[0].nama_lengkap || admins[0].username,
        role: 'admin',
      },
    };
  }

  // 2. Check proktor
  const { data: proktors } = await supabase
    .from('proktor')
    .select('*')
    .eq('username', u)
    .eq('password', p)
    .limit(1);
  if (proktors && proktors.length > 0) {
    return {
      success: true,
      staff: {
        username: proktors[0].username,
        nama: proktors[0].nama || proktors[0].nama_lengkap || proktors[0].username,
        role: 'proktor',
      },
    };
  }

  // 3. Check guru
  const { data: gurus } = await supabase
    .from('guru')
    .select('*')
    .eq('username', u)
    .eq('password', p)
    .limit(1);
  if (gurus && gurus.length > 0) {
    return {
      success: true,
      staff: {
        username: gurus[0].username,
        nama: gurus[0].nama_guru || gurus[0].nama || gurus[0].username,
        role: (gurus[0].role as StaffRole) || 'guru',
        mata_pelajaran: gurus[0].mata_pelajaran || '',
      },
    };
  }

  return { success: false, message: 'Username atau Password salah!' };
}

// --- PAKET SOAL ---
export async function loadPaketSoal(): Promise<PaketSoal[]> {
  const { data, error } = await supabase
    .from('paket_soal')
    .select('*')
    .order('id', { ascending: false });
  if (error) throw error;
  return (data || []) as PaketSoal[];
}

export async function savePaketSoal(pkg: Partial<PaketSoal>): Promise<void> {
  if (pkg.id) {
    const { id, ...rest } = pkg;
    const { error } = await supabase.from('paket_soal').update(rest).eq('id', id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('paket_soal').insert([pkg]);
    if (error) throw error;
  }
}

export async function deletePaketSoal(id: number | string): Promise<void> {
  const { error } = await supabase.from('paket_soal').delete().eq('id', id);
  if (error) throw error;
}

// --- BUTIR SOAL ---
export async function loadButirSoal(kodeSoal: string): Promise<ButirSoal[]> {
  const { data, error } = await supabase
    .from('butir_soal')
    .select('*')
    .eq('kode_soal', String(kodeSoal).trim())
    .order('id', { ascending: true });
  if (error) throw error;
  return (data || []).map((row) => {
    const r = row as Partial<ButirSoal> & {
      tipe?: string;
      gambar_soal?: string | null;
      kunci?: string;
    };
    return {
      ...(r as ButirSoal),
      jenis_soal: (r.jenis_soal || r.tipe || 'PG') as ButirSoal['jenis_soal'],
      kunci_jawaban:
        r.kunci_jawaban !== undefined && r.kunci_jawaban !== null && r.kunci_jawaban !== ''
          ? String(r.kunci_jawaban)
          : r.kunci !== undefined && r.kunci !== null
          ? String(r.kunci)
          : '',
      gambar_url: r.gambar_url || r.gambar_soal || '',
    };
  });
}

export async function saveButirSoal(item: Partial<ButirSoal>): Promise<void> {
  if (item.id) {
    const { id, ...rest } = item;
    const { error } = await supabase.from('butir_soal').update(rest).eq('id', id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('butir_soal').insert([item]);
    if (error) throw error;
  }
}

export async function deleteButirSoal(id: number | string): Promise<void> {
  const { error } = await supabase.from('butir_soal').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteAllButirSoal(kodeSoal: string): Promise<void> {
  const { error } = await supabase.from('butir_soal').delete().eq('kode_soal', kodeSoal);
  if (error) throw error;
}

export async function bulkInsertButirSoal(items: Partial<ButirSoal>[]): Promise<void> {
  const { error } = await supabase.from('butir_soal').insert(items);
  if (error) throw error;
}

// --- SISWA ---
export interface SiswaRow {
  id: number | string;
  no_peserta: string;
  nama_lengkap: string;
  tingkat: string;
  kelas: string;
  ruang: string;
  status: string;
  keterangan_pelanggaran?: string;
}

export async function loadSiswa(): Promise<SiswaRow[]> {
  const { data, error } = await supabase
    .from('siswa')
    .select('*')
    .order('tingkat', { ascending: true })
    .order('kelas', { ascending: true })
    .order('nama_lengkap', { ascending: true })
    .range(0, 4999);
  if (error) throw error;
  return (data || []) as SiswaRow[];
}

export async function saveSiswa(row: Partial<SiswaRow>): Promise<void> {
  if (row.id) {
    const { id, ...rest } = row;
    const { error } = await supabase.from('siswa').update(rest).eq('id', id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('siswa').insert([row]);
    if (error) throw error;
  }
}

export async function toggleSiswaStatus(
  id: number | string,
  newStatus: 'Aktif' | 'Tidak Aktif',
  prevNote?: string
): Promise<void> {
  const updatePayload: Partial<SiswaRow> = { status: newStatus };
  if (newStatus === 'Aktif') {
    const nowStr = new Date().toLocaleTimeString('id-ID');
    const note = prevNote
      ? `${prevNote} | [AKTIFKAN KE-1 Pukul ${nowStr}]`
      : `[AKTIFKAN Pukul ${nowStr}]`;
    updatePayload.keterangan_pelanggaran = note;
  }
  const { error } = await supabase.from('siswa').update(updatePayload).eq('id', id);
  if (error) throw error;
}

export async function deleteSiswa(id: number | string): Promise<void> {
  const { error } = await supabase.from('siswa').delete().eq('id', id);
  if (error) throw error;
}

// --- NILAI ---
export interface NilaiRow {
  id: number | string;
  no_peserta: string;
  nama_lengkap: string;
  nama_siswa?: string;
  tingkat: string;
  kelas: string;
  ruang: string;
  mata_pelajaran: string;
  kode_soal: string;
  nilai: number;
  skor?: number;
  benar: number;
  salah: number;
  kosong: number;
  jawaban_siswa?: string;
  detail_jawaban_json?: string;
  waktu_selesai?: string;
}

function inferTingkatFromKelas(kelas: string): string {
  const k = kelas.trim().toUpperCase();
  if (k === 'XII' || k.startsWith('XII-') || k.startsWith('XII ')) return 'XII';
  if (k === 'XI' || k.startsWith('XI-') || k.startsWith('XI ')) return 'XI';
  if (k === 'X' || k.startsWith('X-') || k.startsWith('X ')) return 'X';
  return '';
}

export async function loadNilai(): Promise<NilaiRow[]> {
  const pageSize = 1000;
  let from = 0;
  const allRows: Record<string, unknown>[] = [];

  while (true) {
    const { data, error } = await supabase
      .from('nilai')
      .select(
        'id, no_peserta, nama_siswa, kelas, ruang, mata_pelajaran, kode_soal, skor, waktu_selesai, detail_jawaban_json'
      )
      .order('id', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows.map((row) => {
    const rawScore = row.skor;
    const parsedScore =
      rawScore !== null && rawScore !== undefined && rawScore !== ''
        ? Number(rawScore)
        : 0;
    const score = Number.isFinite(parsedScore) ? parsedScore : 0;
    const detailJson =
      typeof row.detail_jawaban_json === 'string'
        ? row.detail_jawaban_json
        : row.detail_jawaban_json
        ? JSON.stringify(row.detail_jawaban_json)
        : '';
    const namaSiswa = String(row.nama_siswa ?? '').trim();
    const kelasVal = String(row.kelas ?? '-').trim();

    return {
      id: row.id as number | string,
      no_peserta: String(row.no_peserta ?? '').trim(),
      nama_lengkap: namaSiswa,
      nama_siswa: namaSiswa,
      tingkat: inferTingkatFromKelas(kelasVal),
      kelas: kelasVal,
      ruang: String(row.ruang ?? '-').trim(),
      mata_pelajaran: String(row.mata_pelajaran ?? '').trim(),
      kode_soal: String(row.kode_soal ?? '').trim(),
      nilai: score,
      skor: score,
      benar: 0,
      salah: 0,
      kosong: 0,
      jawaban_siswa: detailJson,
      detail_jawaban_json: detailJson,
      waktu_selesai: row.waktu_selesai ? String(row.waktu_selesai) : '-',
    };
  });
}

export async function deleteNilai(id: number | string): Promise<void> {
  const { error } = await supabase.from('nilai').delete().eq('id', id);
  if (error) throw error;
}

export async function purgeAllNilai(): Promise<void> {
  const { error } = await supabase.from('nilai').delete().not('id', 'is', null);
  if (error) throw error;
}

export async function loadAllButirSoal(): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  let from = 0;
  const allRows: Record<string, unknown>[] = [];

  while (true) {
    const { data, error } = await supabase
      .from('butir_soal')
      .select('*')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

// --- GURU ---
export async function loadGuru(): Promise<Guru[]> {
  const { data, error } = await supabase
    .from('guru')
    .select('id, username, password, nama_guru, mata_pelajaran')
    .order('nama_guru', { ascending: true });
  if (error) throw new Error(getErrorMessage(error));
  return (data || []).map((row) => {
    const r = row as {
      id?: number | string;
      username?: string;
      password?: string;
      nama_guru?: string;
      nama?: string;
      mata_pelajaran?: string;
    };
    return {
      id: r.id,
      username: String(r.username ?? '').trim(),
      password: r.password ? String(r.password) : '',
      nama: String(r.nama_guru ?? r.nama ?? '').trim(),
      mata_pelajaran: String(r.mata_pelajaran ?? '').trim(),
    };
  });
}

export async function saveGuru(guru: Partial<Guru>): Promise<void> {
  const payload = {
    username: String(guru.username ?? '').trim(),
    password: String(guru.password ?? '').trim(),
    nama_guru: String(guru.nama ?? '').trim(),
    mata_pelajaran: String(guru.mata_pelajaran ?? '').trim(),
  };
  if (guru.id) {
    const { error } = await supabase.from('guru').update(payload).eq('id', guru.id);
    if (error) throw new Error(getErrorMessage(error));
  } else {
    const { error } = await supabase.from('guru').insert([payload]);
    if (error) throw new Error(getErrorMessage(error));
  }
}

export async function deleteGuru(id: number | string): Promise<void> {
  const { error } = await supabase.from('guru').delete().eq('id', id);
  if (error) throw new Error(getErrorMessage(error));
}

// --- PENGATURAN (key-value) ---
// Tidak menyentuh baris warisan (logoUrl, title, subtitle) agar aman untuk riwayat database.
export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const safeBatas = Math.min(
    10,
    Math.max(1, Math.round(Number(settings.batasPelanggaran) || 3))
  );
  const safeToken = (settings.exitToken ?? '').trim().toUpperCase() || 'SMAM18EXIT';
  const safeMode =
    settings.modeAksesUjian === 'exambro_only'
      ? 'Wajib Exambro / SEB'
      : 'Website & Exambro';
  const safeLoginStatus = settings.loginSiswaAktif ? 'true' : 'false';

  const entries = [
    { key: 'exitToken', value: safeToken },
    { key: 'batas_pelanggaran', value: String(safeBatas) },
    { key: 'mode_akses_ujian', value: safeMode },
    { key: 'login_siswa_aktif', value: safeLoginStatus },
  ];

  const { error } = await supabase
    .from('pengaturan')
    .upsert(entries, { onConflict: 'key' });
  if (error) {
    throw new Error(getErrorMessage(error));
  }
}
