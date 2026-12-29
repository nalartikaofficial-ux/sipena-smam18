# PRD — SIPENA SMA Muhammadiyah 18 Jakarta

## 1. Tujuan & Pengguna
**SIPENA** (*Sistem Penilaian Akademik*) adalah platform ujian berbasis komputer (CBT) resmi SMA Muhammadiyah 18 Jakarta yang dirancang stabil, aman, dan mudah dikelola antar periode ujian.
- **Siswa / Peserta Ujian:** Mengerjakan ujian secara fokus melalui mode terkunci (Exambro Android APK / Safe Exam Browser) dengan navigasi soal, timer, penanda ragu-ragu, dan penyimpanan jawaban lokal otomatis (*Local-First*).
- **Guru:** Mengelola paket & butir soal sesuai mata pelajaran serta memantau hasil/rekap nilai ujian.
- **Admin & Proktor:** Mengelola akun peserta & guru, membuka kunci akun siswa yang melanggar, memantau statistik ringkasan ujian, mengekspor rekap Excel, mengarsipkan data ke Google Drive, dan membersihkan tabel `nilai` untuk periode baru.

## 2. Tech Stack & Arsitektur
- **Frontend:** Next.js 15 (App Router, static export `out/`), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, KaTeX (render rumus matematika).
- **Backend & Database:** Supabase (PostgreSQL + REST API). Tabel utama: `paket_soal`, `butir_soal`, `nilai`, `siswa`, `guru`, `proktor`, `admin`, `pengaturan`.
- **Deployment Web:** Vercel (`https://sipena-smam18.vercel.app`), auto-deploy dari branch `main`.
- **Mobile Kiosk:** Capacitor 7 (Android) dengan `MainActivity.java` (Screen Pinning / Lock Task, `FLAG_SECURE`, alarm sirine `AudioTrack`, dan bridge JS `ExambroNative`).

## 3. Design System
- **Palet Warna:** Royal Navy `#1e3a5f` (hover `#162d4a`) sebagai warna jangkar, overlay gradasi horizontal gelap-ke-transparan (`from-[#0b192c]/95 via-[#1e3a5f]/75 to-[#1e3a5f]/15`) di atas foto suasana ujian `/images/bg-ujian-smam18.jpg` (`<img ... className="object-cover object-right" />`), sidebar admin navy medium `#1b3152`, latar konten `bg-slate-50` / `bg-slate-50/70`, dan kartu `bg-white` dengan border halus `border-slate-200/80`.
- **Estetika & Tata Letak:** Split-screen penuh `min-h-screen grid grid-cols-1 lg:grid-cols-12` — panel kiri (`lg:col-span-7`) menampilkan identitas SIPENA, headline, dan 3 kartu *glassmorphism* (`bg-[#0f2138]/55 backdrop-blur-md border border-white/15 rounded-xl`), panel kanan (`lg:col-span-5`) `bg-slate-50` bersih dengan kartu login terpusat (`rounded-2xl shadow-xl shadow-slate-900/5 p-8`) dan tautan ringkas **Portal Admin & Guru**. Bersih, resmi, tanpa badge teknis/prototype, dan pas 1 layar laptop (zoom 100%).
- **Footer Resmi:** `© 2026 SIPENA — SMA Muhammadiyah 18 Jakarta` / `Jl. Panjang No. 19, Cipulir, Kebayoran Lama, Jakarta Selatan.`
- **Tipografi & Aksen Status:** Hijau (`emerald`) untuk *Aktif/Benar*, Merah (`rose`) untuk *Salah/Terkunci/Zona Hapus*, Amber (`amber`) untuk *Ragu-Ragu*, dan Abu-abu (`slate`) untuk *Kosong/Belum Dijawab*.

## 4. Fitur Utama yang Sudah Berjalan
- **Pemisahan Website vs Exambro (`isExambroMode()`):** Browser biasa menampilkan landing page lengkap + tautan APK/SEB + Portal Pengawas & Guru (tanpa alarm/toolbar). Android APK & SEB otomatis redirect ke login siswa, menyembunyikan `/admin`, dan mengaktifkan `ExambroToolbar`.
- **Keamanan & Keluar Aman Exambro:** Guard `authorizedExit` + `isExitingRef` mencegah alarm sirine menyala kembali saat keluar dengan token pengawas (`SMAM18EXIT` / Supabase) maupun saat keluar otomatis via tombol **Selesai & Keluar Aplikasi** setelah submit dikonfirmasi server.
- **Ruang Ujian Siswa (Tahap 3):** Alur seragam Royal Navy `#1e3a5f` dan `slate-50` ringan (tanpa `backdrop-blur` berlapis berat agar mulus di WebView Android Exambro). Mencakup halaman **Konfirmasi Peserta & Token** (`max-w-2xl`), ruang pengerjaan responsif (timer `tabular-nums` normal/amber `< 10 mnt`/rose `< 5 mnt`, pengatur ukuran font `A- / A / A+` tersimpan di `localStorage`, zoom modal + fallback error pada `gambar_soal`, 1 tombol `Ragu-ragu` di footer, panel `Navigasi Soal` 5 kolom `aspect-square`, serta modal peringatan pelanggaran sesuai `batas_pelanggaran`), modal konfirmasi kumpul (`Terjawab` / `Ragu-ragu` / `Belum`) + **Coba Kirim Lagi** tanpa menghapus draf lokal, dan halaman selesai tenang (**Selesai & Keluar Aplikasi** di mode Exambro).
- **Dashboard `/admin` Modern:** Halaman awal **Ringkasan** chart-first (4 KPI cards dengan `tabular-nums`, grafik batang **Rata-rata Skor per Mata Pelajaran**, SVG donut **Distribusi Ketuntasan** + chip rata-rata tingkat `X/XI/XII`, tabel **Progres Pengerjaan Ujian** deduplikasi per `no_peserta` + modal `Daftar Peserta`, serta **Aktivitas Ujian Terbaru** lebar penuh). Sidebar `#1b3152` collapsible (`sipena_sidebar_hidden`) dengan profil nama akun dinamis dan indikator aktif `border-l-2 border-amber-400`.
- **Pengaturan Operasional Ujian (Key-Value):** Mengelola `exitToken` (default `SMAM18EXIT`), `batas_pelanggaran` (default `3`, rentang `1–10`), `mode_akses_ujian` (`Website & Exambro` / `Wajib Exambro / SEB`), dan `login_siswa_aktif` (`Dibuka` / `Ditutup Sementara`). Ketergantungan UI pada baris warisan `logoUrl`/`title`/`subtitle` dan URL eksternal `blogger.googleusercontent.com` telah diputus; seluruh logo memakai `/sipena-logo.jpeg` lokal.
- **Rekap Nilai & Detail Jawaban:** Pagination client-side (`25 / 50 / 100` baris, default `50`) dengan `useMemo`, fetch penuh seluruh baris `nilai` (>1.000 baris), modal **Detail Jawaban Peserta** dengan cache `butir_soal` dan ringkasan **Benar / Salah / Kosong** (nomor urut `1, 2, 3...`).
- **Ekspor Excel Konsisten Filter:** 3 opsi (`Unduh Sesuai Filter` 1 sheet, `Per Kelas`, dan `Per Mapel`) dengan kolom **Benar / Salah / Kosong** dan nama file dinamis.
- **Arsip & Pembersihan Database (Tab Pengaturan):** Unduh arsip lengkap 3 sheet (`Rekap_Nilai`, `Paket_Soal`, `Butir_Soal`) dalam 1 file `.xlsx` + tautan Google Drive, serta hapus khusus tabel `nilai` melalui modal konfirmasi ketat (checkbox + ketik `HAPUS NILAI`).

## 5. Aturan Teknis Penting
- **Jangan Ubah Skema Supabase Sembarangan:** Selalu sesuaikan kode dengan kolom asli di database:
  - `nilai`: `id, no_peserta, nama_siswa, kelas, ruang, mata_pelajaran, kode_soal, skor, waktu_selesai, detail_jawaban_json` *(tidak ada kolom `nama_lengkap`, `nilai`, `jawaban_siswa`, `tingkat`, `benar`, `salah`, `kosong`)*.
  - `butir_soal`: `id, kode_soal, tipe, pertanyaan, gambar_soal, opsi_a..e, kunci, pernyataan_json, kategori_json` *(tidak ada kolom `nomor_soal`; selalu urutkan berdasarkan `id`)*.
  - `guru`: `id, username, password, nama_guru, mata_pelajaran` *(urutkan berdasarkan `nama_guru`, bukan `nama`)*.
- **Error Handling Aman:** Wajib gunakan helper `getErrorMessage(err)` (`src/lib/supabase.ts`) di seluruh blok `catch` agar error PostgREST tidak pernah tampil sebagai `[object Object]`.
- **Performa & Limit PostgREST:** Untuk tabel besar (`nilai`, `butir_soal`), selalu gunakan pagination `.range(from, to)` per `1.000` baris saat fetch dan pagination client-side saat rendering tabel UI.
- **Build Android:** Gunakan **JDK 21** (`C:\Users\HP\.jdks\jbr-21.0.13.1`) karena default JVM Java 8 tidak kompatibel dengan AGP `8.7.2`.
