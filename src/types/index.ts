export type QuestionType = 'PG' | 'PGK_MCMA' | 'PGK_KATEGORI' | 'PGK_MENJODOHKAN';

export type StaffRole = 'admin' | 'guru' | 'proktor';

export type ExamAccessMode = 'all' | 'exambro_only';

export interface AppSettings {
  logoUrl: string;
  title: string;
  subtitle: string;
  exitToken?: string;
  batasPelanggaran: number;
  modeAksesUjian: ExamAccessMode;
  loginSiswaAktif: boolean;
}

export interface Siswa {
  id?: number | string;
  nisn: string;
  nama: string;
  tingkat: string;
  kelas: string;
  ruang: string;
  status: 'Aktif' | 'Tidak Aktif' | string;
  catatan_pelanggaran?: string;
}

export interface PaketSoal {
  id?: number | string;
  kode_soal: string;
  tingkat: string;
  mata_pelajaran: string;
  token: string;
  waktu_menit: number;
  status: 'Aktif' | 'Nonaktif' | string;
  acak_soal?: boolean | string;
  acak_opsi?: boolean | string;
}

export interface KategoriStatement {
  pernyataan: string;
  kunci: 'Benar' | 'Salah' | string;
}

export interface MenjodohkanPair {
  kiri: string;
  kanan: string;
}

export interface ButirSoal {
  id?: number | string;
  kode_soal: string;
  nomor_soal?: number;
  jenis_soal: QuestionType;
  pertanyaan: string;
  gambar_url?: string;
  opsi_a?: string;
  opsi_b?: string;
  opsi_c?: string;
  opsi_d?: string;
  opsi_e?: string;
  kunci_jawaban: string;
  bobot?: number;
}

export interface ExamQuestion extends ButirSoal {
  shuffledOptions?: { key: string; text: string }[];
  kategoriStatements?: { index: number; text: string }[];
  menjodohkanLeft?: { index: number; text: string }[];
  menjodohkanRight?: { index: number; text: string }[];
}

export interface Guru {
  id?: number | string;
  username: string;
  password?: string;
  nama: string;
  mata_pelajaran: string;
  role?: StaffRole;
}

export interface StaffSession {
  username: string;
  nama: string;
  role: StaffRole;
  mata_pelajaran?: string;
}

export interface Nilai {
  id?: number | string;
  nisn: string;
  nama: string;
  tingkat: string;
  kelas: string;
  ruang: string;
  mata_pelajaran: string;
  kode_soal: string;
  nilai: number;
  benar: number;
  salah: number;
  kosong: number;
  jawaban_siswa?: string;
  waktu_selesai?: string;
}

export interface StudentSession {
  nisn: string;
  nama: string;
  tingkat: string;
  kelas: string;
  ruang: string;
  mataPelajaran: string;
  waktuMenit: number;
  kodeSoal?: string;
}

export type ExamAnswerValue =
  | string // PG: 'A' | 'B' | ...
  | string[] // PGK_MCMA: ['A', 'C']
  | Record<number, string>; // PGK_KATEGORI: {0: 'Benar', 1: 'Salah'} or PGK_MENJODOHKAN: {0: 'kananText'}

export interface LocalExamSnapshot {
  kodeSoal: string;
  questions: ExamQuestion[];
  currentIndex: number;
  answers: Record<string, ExamAnswerValue>;
  ragu: Record<string, boolean>;
  durationSeconds: number;
  savedAt: number;
}
