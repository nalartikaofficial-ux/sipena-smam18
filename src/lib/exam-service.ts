import {
  supabase,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  formatWibTimestamp,
  getErrorMessage,
} from './supabase';
import type {
  AppSettings,
  ButirSoal,
  ExamAccessMode,
  ExamAnswerValue,
  ExamQuestion,
  LocalExamSnapshot,
  QuestionType,
  StudentSession,
} from '@/types';

export const DEFAULT_EXIT_TOKEN = 'SMAM18EXIT';
export const DEFAULT_BATAS_PELANGGARAN = 3;
export const DEFAULT_MODE_AKSES_UJIAN: ExamAccessMode = 'all';
export const DEFAULT_LOGIN_SISWA_AKTIF = true;

function parseBatasPelanggaran(raw?: string | null): number {
  const n = Number(String(raw ?? '').trim());
  if (!Number.isFinite(n)) return DEFAULT_BATAS_PELANGGARAN;
  return Math.min(10, Math.max(1, Math.round(n)));
}

function parseModeAksesUjian(raw?: string | null): ExamAccessMode {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'exambro_only' || v === 'wajib exambro / seb' || v === 'exambro') {
    return 'exambro_only';
  }
  return 'all';
}

function parseLoginSiswaAktif(raw?: string | null): boolean {
  const v = String(raw ?? '').trim().toLowerCase();
  if (
    v === 'false' ||
    v === '0' ||
    v === 'ditutup' ||
    v === 'ditutup sementara' ||
    v === 'tutup'
  ) {
    return false;
  }
  return true;
}

export async function getAppSettings(): Promise<AppSettings> {
  const { data, error } = await supabase.from('pengaturan').select('key, value');
  if (error) throw new Error(getErrorMessage(error));
  const result: AppSettings = {
    logoUrl: '/sipena-logo.jpeg',
    title: 'SIPENA',
    subtitle: 'SMA Muhammadiyah 18 Jakarta',
    exitToken: DEFAULT_EXIT_TOKEN,
    batasPelanggaran: DEFAULT_BATAS_PELANGGARAN,
    modeAksesUjian: DEFAULT_MODE_AKSES_UJIAN,
    loginSiswaAktif: DEFAULT_LOGIN_SISWA_AKTIF,
  };
  (data || []).forEach((row: { key?: string; value?: string }) => {
    if (row.key === 'exitToken' && row.value && row.value.trim()) {
      result.exitToken = row.value.trim().toUpperCase();
    } else if (row.key === 'batas_pelanggaran') {
      result.batasPelanggaran = parseBatasPelanggaran(row.value);
    } else if (row.key === 'mode_akses_ujian') {
      result.modeAksesUjian = parseModeAksesUjian(row.value);
    } else if (row.key === 'login_siswa_aktif') {
      result.loginSiswaAktif = parseLoginSiswaAktif(row.value);
    }
  });
  return result;
}

export async function getExitToken(): Promise<string> {
  try {
    const { data, error } = await supabase
      .from('pengaturan')
      .select('value')
      .eq('key', 'exitToken')
      .limit(1);
    if (error || !data || !data[0]?.value?.trim()) {
      return DEFAULT_EXIT_TOKEN;
    }
    return String(data[0].value).trim();
  } catch {
    return DEFAULT_EXIT_TOKEN;
  }
}

export async function getLevels(): Promise<string[]> {
  const [resSiswa, resSoal] = await Promise.all([
    supabase.from('siswa').select('tingkat').range(0, 4999),
    supabase.from('paket_soal').select('tingkat').range(0, 999),
  ]);
  const set = new Set<string>();
  (resSiswa.data || []).forEach((r: { tingkat?: string }) => {
    if (r.tingkat) set.add(String(r.tingkat).trim());
  });
  (resSoal.data || []).forEach((r: { tingkat?: string }) => {
    if (r.tingkat) set.add(String(r.tingkat).trim());
  });
  return Array.from(set).sort();
}

export async function getClassesForLevel(tingkat: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('siswa')
    .select('kelas')
    .eq('tingkat', String(tingkat).trim())
    .range(0, 4999);
  if (error) throw error;
  const set = new Set(
    (data || []).map((r: { kelas?: string }) => String(r.kelas || '').trim()).filter(Boolean)
  );
  return Array.from(set).sort();
}

export async function getSubjectsForLevel(tingkat: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('paket_soal')
    .select('mata_pelajaran')
    .eq('tingkat', String(tingkat).trim())
    .range(0, 999);
  if (error) throw error;
  const set = new Set(
    (data || [])
      .map((r: { mata_pelajaran?: string }) => String(r.mata_pelajaran || '').trim())
      .filter(Boolean)
  );
  return Array.from(set).sort();
}

export async function authenticateStudent(
  nisn: string,
  tingkat: string,
  kelas: string,
  mapel: string
): Promise<{ success: boolean; message?: string; data?: StudentSession }> {
  const cleanNisn = String(nisn).trim();
  const cleanTingkat = String(tingkat).trim();
  const cleanKelas = String(kelas).trim();
  const cleanMapel = String(mapel).trim();

  const { data: students, error: sErr } = await supabase
    .from('siswa')
    .select('*')
    .eq('no_peserta', cleanNisn)
    .eq('tingkat', cleanTingkat)
    .eq('kelas', cleanKelas)
    .limit(1);

  if (sErr) throw new Error(getErrorMessage(sErr));
  if (!students || !students.length) {
    return {
      success: false,
      message: 'Data peserta tidak ditemukan. Periksa NISN, Tingkat, dan Kelas Anda.',
    };
  }

  const st = students[0];

  if (String(st.status || 'Aktif').trim() === 'Tidak Aktif') {
    const detailKet = st.keterangan_pelanggaran
      ? `\n\nCatatan: ${st.keterangan_pelanggaran}`
      : '';
    return {
      success: false,
      message:
        'Akun ujian Anda DINONAKTIFKAN karena terdeteksi keluar aplikasi / beralih tab.' +
        detailKet +
        '\n\nSilakan lapor ke Proktor atau Pengawas Ruang untuk mengaktifkan kembali.',
    };
  }

  const { data: existingNilai } = await supabase
    .from('nilai')
    .select('id, waktu_selesai')
    .eq('no_peserta', cleanNisn)
    .eq('mata_pelajaran', cleanMapel)
    .limit(5);

  if (existingNilai && existingNilai.length > 0) {
    const validSubmission = existingNilai.find(
      (row: { waktu_selesai?: string }) =>
        !String(row.waktu_selesai || '').toUpperCase().includes('DISKUALIFIKASI')
    );
    if (validSubmission) {
      return {
        success: false,
        message: 'Anda sudah menyelesaikan ujian untuk mata pelajaran ini.',
      };
    }
  }

  const { data: pkgs } = await supabase
    .from('paket_soal')
    .select('*')
    .eq('tingkat', cleanTingkat)
    .eq('mata_pelajaran', cleanMapel)
    .limit(1);

  if (!pkgs || !pkgs.length) {
    return {
      success: false,
      message: 'Paket soal untuk mata pelajaran ini belum tersedia.',
    };
  }

  return {
    success: true,
    data: {
      nama: st.nama_lengkap,
      nisn: st.no_peserta,
      tingkat: st.tingkat,
      kelas: st.kelas,
      ruang: st.ruang || '-',
      mataPelajaran: cleanMapel,
      waktuMenit: Number(pkgs[0].waktu_menit) || 60,
    },
  };
}

interface RawButirSoalRow extends Partial<ButirSoal> {
  tipe?: string;
  gambar_soal?: string | null;
  kunci?: string;
  pernyataan_json?: unknown;
  kategori_json?: unknown;
}

function parseJsonArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeButirSoalRow(raw: RawButirSoalRow): ButirSoal {
  const qType = (raw.jenis_soal || raw.tipe || 'PG') as QuestionType;
  const kunciRaw =
    raw.kunci_jawaban !== undefined && raw.kunci_jawaban !== null && raw.kunci_jawaban !== ''
      ? String(raw.kunci_jawaban)
      : raw.kunci !== undefined && raw.kunci !== null
      ? String(raw.kunci)
      : '';
  const gambarRaw = raw.gambar_url || raw.gambar_soal || '';

  return {
    ...(raw as ButirSoal),
    jenis_soal: qType,
    kunci_jawaban: kunciRaw,
    gambar_url: gambarRaw || '',
    pertanyaan: raw.pertanyaan || '',
    opsi_a: raw.opsi_a || '',
    opsi_b: raw.opsi_b || '',
    opsi_c: raw.opsi_c || '',
    opsi_d: raw.opsi_d || '',
    opsi_e: raw.opsi_e || '',
  };
}

function formatQuestionForExam(row: RawButirSoalRow): ExamQuestion {
  const normalized = normalizeButirSoalRow(row);
  const qType = (normalized.jenis_soal || 'PG') as QuestionType;
  const q: ExamQuestion = { ...normalized, jenis_soal: qType };

  if (qType === 'PG' || qType === 'PGK_MCMA') {
    const opts: { key: string; text: string }[] = [];
    if (normalized.opsi_a) opts.push({ key: 'A', text: normalized.opsi_a });
    if (normalized.opsi_b) opts.push({ key: 'B', text: normalized.opsi_b });
    if (normalized.opsi_c) opts.push({ key: 'C', text: normalized.opsi_c });
    if (normalized.opsi_d) opts.push({ key: 'D', text: normalized.opsi_d });
    if (normalized.opsi_e) opts.push({ key: 'E', text: normalized.opsi_e });
    q.shuffledOptions = opts;
  } else if (qType === 'PGK_KATEGORI') {
    const pernyataanArr = parseJsonArray(row.pernyataan_json);
    if (pernyataanArr.length > 0) {
      q.kategoriStatements = pernyataanArr.map((item, idx) => ({
        index: idx,
        text:
          typeof item === 'string'
            ? item
            : String((item as { pernyataan?: unknown })?.pernyataan || ''),
      }));
    } else {
      const legacy = parseJsonArray(normalized.opsi_a);
      q.kategoriStatements = legacy.map((item, idx) => ({
        index: idx,
        text:
          typeof item === 'string'
            ? item
            : String((item as { pernyataan?: unknown })?.pernyataan || ''),
      }));
    }
  } else if (qType === 'PGK_MENJODOHKAN') {
    const leftArr = parseJsonArray(row.pernyataan_json);
    const rightArr = parseJsonArray(row.kategori_json);

    if (leftArr.length > 0) {
      q.menjodohkanLeft = leftArr.map((item, idx) => ({
        index: idx,
        text: typeof item === 'string' ? item : String((item as { kiri?: unknown })?.kiri || ''),
      }));
      const rights = rightArr.map((item, idx) => ({
        index: idx,
        text: typeof item === 'string' ? item : String((item as { kanan?: unknown })?.kanan || ''),
      }));
      for (let i = rights.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rights[i], rights[j]] = [rights[j], rights[i]];
      }
      q.menjodohkanRight = rights;
    } else {
      const legacy = parseJsonArray(normalized.opsi_a);
      q.menjodohkanLeft = legacy.map((p, idx) => ({
        index: idx,
        text: String((p as { kiri?: unknown })?.kiri || ''),
      }));
      const rights = legacy.map((p, idx) => ({
        index: idx,
        text: String((p as { kanan?: unknown })?.kanan || ''),
      }));
      for (let i = rights.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rights[i], rights[j]] = [rights[j], rights[i]];
      }
      q.menjodohkanRight = rights;
    }
  }

  return q;
}

export async function getQuestionsForPackage(
  kodeSoal: string,
  forExam = true
): Promise<ExamQuestion[]> {
  const { data, error } = await supabase
    .from('butir_soal')
    .select('*')
    .eq('kode_soal', String(kodeSoal).trim())
    .order('id', { ascending: true });

  if (error) {
    throw new Error(getErrorMessage(error));
  }
  const rows = (data || []) as RawButirSoalRow[];
  return forExam ? rows.map(formatQuestionForExam) : rows.map(normalizeButirSoalRow);
}

export async function validateToken(
  tingkat: string,
  mapel: string,
  token: string
): Promise<{
  success: boolean;
  message?: string;
  kodeSoal?: string;
  durationMinutes?: number;
  questions?: ExamQuestion[];
}> {
  const { data: pkgs, error } = await supabase
    .from('paket_soal')
    .select('*')
    .eq('tingkat', String(tingkat).trim())
    .eq('mata_pelajaran', String(mapel).trim())
    .limit(1);

  if (error) throw new Error(getErrorMessage(error));
  if (!pkgs || !pkgs.length) {
    return { success: false, message: 'Paket soal tidak ditemukan.' };
  }

  const pkg = pkgs[0];
  if (String(pkg.token || '').trim().toUpperCase() !== String(token).trim().toUpperCase()) {
    return { success: false, message: 'Kode Token Ujian salah!' };
  }

  const now = new Date();
  if (pkg.waktu_mulai) {
    const startDt = new Date(pkg.waktu_mulai);
    if (!isNaN(startDt.getTime()) && now < startDt) {
      return { success: false, message: 'Jadwal ujian belum dimulai.' };
    }
  }
  if (pkg.waktu_selesai) {
    const endDt = new Date(pkg.waktu_selesai);
    if (!isNaN(endDt.getTime()) && now > endDt) {
      return { success: false, message: 'Jadwal ujian telah berakhir.' };
    }
  }

  const questions = await getQuestionsForPackage(pkg.kode_soal, true);
  if (!questions.length) {
    return {
      success: false,
      message: `Belum ada butir soal di dalam paket soal (${pkg.kode_soal}).`,
    };
  }

  if (String(pkg.acak_soal || 'Ya').trim() === 'Ya') {
    for (let i = questions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [questions[i], questions[j]] = [questions[j], questions[i]];
    }
  }

  return {
    success: true,
    kodeSoal: pkg.kode_soal,
    durationMinutes: Number(pkg.waktu_menit) || 60,
    questions,
  };
}

export async function lockStudentAccountOnly(nisn: string, reasonDetail: string): Promise<void> {
  if (!nisn) return;
  const cleanNisn = String(nisn).trim();
  const nowStr = new Date().toLocaleTimeString('id-ID');

  const { data: prevData } = await supabase
    .from('siswa')
    .select('keterangan_pelanggaran')
    .eq('no_peserta', cleanNisn)
    .limit(1);

  const prevNote =
    prevData && prevData[0] && prevData[0].keterangan_pelanggaran
      ? String(prevData[0].keterangan_pelanggaran).trim()
      : '';

  const countViolations = prevNote
    ? prevNote.split(' | ').filter((entry) => !entry.startsWith('[AKTIFKAN KE-')).length
    : 0;

  const newEntry = `[#${countViolations + 1} Pukul ${nowStr}] ${reasonDetail}`;
  const combinedNote = prevNote ? `${prevNote} | ${newEntry}` : newEntry;

  await supabase
    .from('siswa')
    .update({ status: 'Tidak Aktif', keterangan_pelanggaran: combinedNote })
    .eq('no_peserta', cleanNisn);
}

export function lockAccountOnAppCloseKeepalive(nisn: string, reason: string): void {
  if (!nisn) return;
  try {
    const nowStr = new Date().toLocaleTimeString('id-ID');
    const url = `${SUPABASE_URL}/rest/v1/siswa?no_peserta=eq.${encodeURIComponent(
      String(nisn).trim()
    )}`;
    fetch(url, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        status: 'Tidak Aktif',
        keterangan_pelanggaran: `[Pukul ${nowStr}] ${reason}`,
      }),
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export async function submitTkaExam(
  nisn: string,
  packageCode: string,
  studentAnswers: Record<string, ExamAnswerValue>
): Promise<{ success: boolean; score: number; answered: number; total: number }> {
  const cleanNisn = String(nisn).trim();
  const cleanKode = String(packageCode).trim();

  const [resSiswa, resPkg, items] = await Promise.all([
    supabase.from('siswa').select('*').eq('no_peserta', cleanNisn).limit(1),
    supabase.from('paket_soal').select('*').eq('kode_soal', cleanKode).limit(1),
    getQuestionsForPackage(cleanKode, false),
  ]);

  const st = (resSiswa.data && resSiswa.data[0]) || {
    nama_lengkap: '-',
    tingkat: '-',
    kelas: '-',
    ruang: '-',
  };
  const pkg = (resPkg.data && resPkg.data[0]) || { mata_pelajaran: cleanKode };

  let totalPoints = 0;
  let answeredCount = 0;
  const maxPoints = items.length || 1;

  items.forEach((item) => {
    const qId = String(item.id);
    const ans = studentAnswers[qId];
    if (ans === undefined || ans === null || ans === '') return;

    const qType = item.jenis_soal || 'PG';
    const kunci = String(item.kunci_jawaban || '').trim();

    if (qType === 'PG') {
      answeredCount++;
      if (String(ans).trim().toUpperCase() === kunci.toUpperCase()) {
        totalPoints += 1;
      }
    } else if (qType === 'PGK_MCMA') {
      const arr = Array.isArray(ans) ? ans : [];
      if (arr.length > 0) answeredCount++;
      const expected = kunci
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .sort();
      const actual = arr.map((s) => String(s).trim().toUpperCase()).sort();
      if (
        expected.length > 0 &&
        expected.length === actual.length &&
        expected.every((v, i) => v === actual[i])
      ) {
        totalPoints += 1;
      }
    } else if (qType === 'PGK_KATEGORI') {
      const obj = (typeof ans === 'object' && !Array.isArray(ans) ? ans : {}) as Record<
        string,
        string
      >;
      const keys = Object.keys(obj);
      if (keys.length > 0) answeredCount++;
      try {
        // Real Supabase schema stores kunci as JSON object {"0":"Benar","1":"Salah",...}
        const kunciObj = kunci.startsWith('{') ? JSON.parse(kunci) : null;
        if (kunciObj && typeof kunciObj === 'object' && !Array.isArray(kunciObj)) {
          const expectedKeys = Object.keys(kunciObj);
          if (expectedKeys.length > 0) {
            let correctSubs = 0;
            expectedKeys.forEach((k) => {
              const expectedVal = String(kunciObj[k] || '').trim().toLowerCase();
              const actualVal = String(obj[k] || '').trim().toLowerCase();
              if (expectedVal && actualVal === expectedVal) {
                correctSubs++;
              }
            });
            totalPoints += correctSubs / expectedKeys.length;
          }
        } else {
          const parsed = JSON.parse(item.opsi_a || '[]');
          if (Array.isArray(parsed) && parsed.length > 0) {
            let correctSubs = 0;
            parsed.forEach((p, idx) => {
              const expectedVal = String(p.kunci || '').trim().toLowerCase();
              const actualVal = String(obj[idx] || '').trim().toLowerCase();
              if (expectedVal && actualVal === expectedVal) {
                correctSubs++;
              }
            });
            totalPoints += correctSubs / parsed.length;
          }
        }
      } catch {
        // ignore
      }
    } else if (qType === 'PGK_MENJODOHKAN') {
      const obj = (typeof ans === 'object' && !Array.isArray(ans) ? ans : {}) as Record<
        string,
        string
      >;
      const keys = Object.keys(obj);
      if (keys.length > 0) answeredCount++;
      try {
        // Real Supabase schema stores kunci as JSON object {"0":"meter","1":"kilogram",...}
        const kunciObj = kunci.startsWith('{') ? JSON.parse(kunci) : null;
        if (kunciObj && typeof kunciObj === 'object' && !Array.isArray(kunciObj)) {
          const expectedKeys = Object.keys(kunciObj);
          if (expectedKeys.length > 0) {
            let correctPairs = 0;
            expectedKeys.forEach((k) => {
              const expectedRight = String(kunciObj[k] || '').trim().toLowerCase();
              const actualRight = String(obj[k] || '').trim().toLowerCase();
              if (expectedRight && actualRight === expectedRight) {
                correctPairs++;
              }
            });
            totalPoints += correctPairs / expectedKeys.length;
          }
        } else {
          const parsed = JSON.parse(item.opsi_a || '[]');
          if (Array.isArray(parsed) && parsed.length > 0) {
            let correctPairs = 0;
            parsed.forEach((p, idx) => {
              const expectedRight = String(p.kanan || '').trim();
              const actualRight = String(obj[idx] || '').trim();
              if (expectedRight && actualRight === expectedRight) {
                correctPairs++;
              }
            });
            totalPoints += correctPairs / parsed.length;
          }
        }
      } catch {
        // ignore
      }
    }
  });

  const finalScore = Math.round((totalPoints / maxPoints) * 10000) / 100;

  const { error: insertError } = await supabase.from('nilai').insert([
    {
      no_peserta: cleanNisn,
      nama_siswa: st.nama_lengkap,
      kelas: st.kelas || '-',
      ruang: st.ruang || '-',
      mata_pelajaran: pkg.mata_pelajaran || cleanKode,
      kode_soal: cleanKode,
      skor: finalScore,
      waktu_selesai: formatWibTimestamp(),
      detail_jawaban_json: JSON.stringify(studentAnswers),
    },
  ]);

  if (insertError) {
    throw new Error(
      getErrorMessage(insertError) || 'Gagal menyimpan jawaban ke server.'
    );
  }

  return {
    success: true,
    score: finalScore,
    answered: answeredCount,
    total: items.length,
  };
}

// ============================================================================
// LOCAL-FIRST EXAM STORAGE
// ============================================================================

export function getLocalExamStorageKey(nisn: string, mapel: string): string {
  return `sipena_exam_v1_${String(nisn).trim()}_${String(mapel).trim()}`;
}

export function saveExamProgressLocalOnly(
  nisn: string,
  mapel: string,
  snapshot: LocalExamSnapshot
): void {
  try {
    const key = getLocalExamStorageKey(nisn, mapel);
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
}

export function loadLocalExamSession(nisn: string, mapel: string): LocalExamSnapshot | null {
  try {
    const key = getLocalExamStorageKey(nisn, mapel);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const snap = JSON.parse(raw) as LocalExamSnapshot;
    if (snap && Array.isArray(snap.questions) && snap.questions.length > 0) {
      return snap;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearLocalExamSession(nisn: string, mapel: string): void {
  try {
    const key = getLocalExamStorageKey(nisn, mapel);
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
