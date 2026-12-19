'use client';

import React, { useState } from 'react';
import { Eye, Image as ImageIcon, Plus, Sigma, Trash2, X } from 'lucide-react';
import type { ButirSoal, QuestionType } from '@/types';
import { MathRenderer } from '@/components/MathRenderer';

interface QuestionEditorModalProps {
  kodeSoal: string;
  initialItem?: ButirSoal | null;
  nextNumber: number;
  onClose: () => void;
  onSave: (payload: Partial<ButirSoal>) => Promise<void>;
}

const MATH_SNIPPETS = [
  { label: 'a/b', code: '$\\frac{a}{b}$' },
  { label: '√x', code: '$\\sqrt{x}$' },
  { label: 'x²', code: '$x^{2}$' },
  { label: 'xₙ', code: '$x_{n}$' },
  { label: '∑', code: '$\\sum_{i=1}^{n}$' },
  { label: '∫', code: '$\\int_{a}^{b}$' },
  { label: '×', code: '$\\times$' },
  { label: '÷', code: '$\\div$' },
  { label: '≤', code: '$\\le$' },
  { label: '≥', code: '$\\ge$' },
  { label: '≠', code: '$\\neq$' },
  { label: 'π', code: '$\\pi$' },
];

export function QuestionEditorModal({
  kodeSoal,
  initialItem,
  nextNumber,
  onClose,
  onSave,
}: QuestionEditorModalProps) {
  const [nomorSoal, setNomorSoal] = useState(initialItem?.nomor_soal || nextNumber);
  const [jenisSoal, setJenisSoal] = useState<QuestionType>(
    (initialItem?.jenis_soal as QuestionType) || 'PG'
  );
  const [pertanyaan, setPertanyaan] = useState(initialItem?.pertanyaan || '');
  const [gambarUrl, setGambarUrl] = useState(initialItem?.gambar_url || '');
  const [opsiA, setOpsiA] = useState(initialItem?.opsi_a || '');
  const [opsiB, setOpsiB] = useState(initialItem?.opsi_b || '');
  const [opsiC, setOpsiC] = useState(initialItem?.opsi_c || '');
  const [opsiD, setOpsiD] = useState(initialItem?.opsi_d || '');
  const [opsiE, setOpsiE] = useState(initialItem?.opsi_e || '');
  const [kunci, setKunci] = useState(initialItem?.kunci_jawaban || 'A');

  const [kategoriRows, setKategoriRows] = useState<{ pernyataan: string; kunci: string }[]>(() => {
    if (initialItem?.jenis_soal === 'PGK_KATEGORI' && initialItem.opsi_a) {
      try {
        return JSON.parse(initialItem.opsi_a);
      } catch {
        return [{ pernyataan: '', kunci: 'Benar' }];
      }
    }
    return [{ pernyataan: '', kunci: 'Benar' }];
  });

  const [matchRows, setMatchRows] = useState<{ kiri: string; kanan: string }[]>(() => {
    if (initialItem?.jenis_soal === 'PGK_MENJODOHKAN' && initialItem.opsi_a) {
      try {
        return JSON.parse(initialItem.opsi_a);
      } catch {
        return [{ kiri: '', kanan: '' }];
      }
    }
    return [{ kiri: '', kanan: '' }];
  });

  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Partial<ButirSoal> = {
        ...(initialItem?.id ? { id: initialItem.id } : {}),
        kode_soal: kodeSoal,
        nomor_soal: Number(nomorSoal),
        jenis_soal: jenisSoal,
        pertanyaan,
        gambar_url: gambarUrl,
      };

      if (jenisSoal === 'PG' || jenisSoal === 'PGK_MCMA') {
        payload.opsi_a = opsiA;
        payload.opsi_b = opsiB;
        payload.opsi_c = opsiC;
        payload.opsi_d = opsiD;
        payload.opsi_e = opsiE;
        payload.kunci_jawaban = kunci;
      } else if (jenisSoal === 'PGK_KATEGORI') {
        payload.opsi_a = JSON.stringify(kategoriRows);
        payload.kunci_jawaban = 'KATEGORI';
      } else if (jenisSoal === 'PGK_MENJODOHKAN') {
        payload.opsi_a = JSON.stringify(matchRows);
        payload.kunci_jawaban = 'MENJODOHKAN';
      }

      await onSave(payload);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200/90 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-950 via-blue-700 to-indigo-600 shrink-0" />

        {/* Header */}
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-black text-blue-950 tracking-tight">
                {initialItem ? 'Edit Butir Soal' : 'Tambah Butir Soal'}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[11px] font-bold font-mono">
                {kodeSoal}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Mendukung HTML, rumus matematika LaTeX, serta 4 tipe soal CBT-SNBT
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-7 overflow-y-auto space-y-6 flex-1">
          {/* Row 1: Nomor & Jenis Soal */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Nomor Soal
              </label>
              <input
                type="number"
                required
                value={nomorSoal}
                onChange={(e) => setNomorSoal(Number(e.target.value))}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Jenis Soal
              </label>
              <select
                value={jenisSoal}
                onChange={(e) => setJenisSoal(e.target.value as QuestionType)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all cursor-pointer"
              >
                <option value="PG">Pilihan Ganda (PG)</option>
                <option value="PGK_MCMA">Pilihan Ganda Kompleks (MCMA)</option>
                <option value="PGK_KATEGORI">PGK Kategori (Benar / Salah)</option>
                <option value="PGK_MENJODOHKAN">PGK Menjodohkan</option>
              </select>
            </div>
          </div>

          {/* Pertanyaan + Math Toolbar + Live Preview */}
          <div className="space-y-3">
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <Sigma className="w-4 h-4 text-blue-700" />
                  <span>Pertanyaan (HTML &amp; LaTeX)</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  Klik simbol untuk menyisipkan rumus
                </span>
              </div>

              {/* Math Snippet Toolbar */}
              <div className="flex flex-wrap gap-1.5">
                {MATH_SNIPPETS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setPertanyaan((prev) => prev + ' ' + s.code)}
                    className="min-w-[38px] px-2.5 py-1.5 text-xs font-mono font-bold bg-white text-slate-700 hover:bg-blue-700 hover:text-white hover:border-blue-700 rounded-lg border border-slate-200 shadow-2xs transition-colors cursor-pointer"
                    title={s.code}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={5}
              required
              value={pertanyaan}
              onChange={(e) => setPertanyaan(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-white text-sm font-mono leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all"
              placeholder="Tulis pertanyaan di sini... Contoh: Hitung nilai dari $\frac{3}{4} + \sqrt{16}$"
            />

            {pertanyaan && (
              <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 text-sm">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 mb-2">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Live Preview</span>
                </div>
                <div className="text-slate-800 leading-relaxed rich-content">
                  <MathRenderer html={pertanyaan} />
                </div>
              </div>
            )}
          </div>

          {/* URL Gambar */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
              <span>URL Gambar Soal (Opsional, mendukung link Google Drive)</span>
            </label>
            <input
              type="text"
              value={gambarUrl}
              onChange={(e) => setGambarUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/..."
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all"
            />
          </div>

          {/* PG & PGK_MCMA */}
          {(jenisSoal === 'PG' || jenisSoal === 'PGK_MCMA') && (
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 sm:p-5 space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Opsi Jawaban &amp; Kunci
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {[
                  { label: 'Opsi A', key: 'A', val: opsiA, set: setOpsiA },
                  { label: 'Opsi B', key: 'B', val: opsiB, set: setOpsiB },
                  { label: 'Opsi C', key: 'C', val: opsiC, set: setOpsiC },
                  { label: 'Opsi D', key: 'D', val: opsiD, set: setOpsiD },
                  { label: 'Opsi E', key: 'E', val: opsiE, set: setOpsiE },
                ].map((o) => (
                  <div key={o.label} className={o.key === 'E' ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      {o.label}
                    </label>
                    <input
                      type="text"
                      value={o.val}
                      onChange={(e) => o.set(e.target.value)}
                      placeholder={`Isi ${o.label}...`}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-600 transition-all"
                    />
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-200/70">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Kunci Jawaban{' '}
                  <span className="font-normal normal-case text-slate-500">
                    {jenisSoal === 'PGK_MCMA'
                      ? '(Pisahkan dengan koma, misal: A,C)'
                      : '(Misal: A)'}
                  </span>
                </label>
                <input
                  type="text"
                  required
                  value={kunci}
                  onChange={(e) => setKunci(e.target.value.toUpperCase())}
                  className="w-full sm:w-56 px-4 py-2.5 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 text-sm font-mono font-bold uppercase tracking-widest text-emerald-900 focus:bg-white focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10 focus:outline-none transition-all"
                />
              </div>
            </div>
          )}

          {/* PGK_KATEGORI */}
          {jenisSoal === 'PGK_KATEGORI' && (
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Daftar Pernyataan (Benar / Salah)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setKategoriRows((r) => [...r, { pernyataan: '', kunci: 'Benar' }])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/70 text-xs font-bold hover:bg-blue-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Baris
                </button>
              </div>
              <div className="space-y-2.5">
                {kategoriRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row gap-2 sm:items-center bg-white p-2.5 rounded-xl border border-slate-200/80"
                  >
                    <span className="hidden sm:inline-flex w-7 h-7 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      placeholder={`Pernyataan ${idx + 1}`}
                      value={row.pernyataan}
                      onChange={(e) => {
                        const next = [...kategoriRows];
                        next[idx].pernyataan = e.target.value;
                        setKategoriRows(next);
                      }}
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <div className="flex items-center gap-2">
                      <select
                        value={row.kunci}
                        onChange={(e) => {
                          const next = [...kategoriRows];
                          next[idx].kunci = e.target.value;
                          setKategoriRows(next);
                        }}
                        className="flex-1 sm:w-28 px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      >
                        <option value="Benar">Benar</option>
                        <option value="Salah">Salah</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setKategoriRows((r) => r.filter((_, i) => i !== idx))}
                        className="p-2.5 text-rose-500 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                        title="Hapus baris"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PGK_MENJODOHKAN */}
          {jenisSoal === 'PGK_MENJODOHKAN' && (
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Pasangan Menjodohkan (Kiri – Kanan)
                </label>
                <button
                  type="button"
                  onClick={() => setMatchRows((r) => [...r, { kiri: '', kanan: '' }])}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/70 text-xs font-bold hover:bg-blue-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Pasangan
                </button>
              </div>
              <div className="space-y-2.5">
                {matchRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center bg-white p-2.5 rounded-xl border border-slate-200/80"
                  >
                    <input
                      type="text"
                      placeholder={`Pernyataan Kiri ${idx + 1}`}
                      value={row.kiri}
                      onChange={(e) => {
                        const next = [...matchRows];
                        next[idx].kiri = e.target.value;
                        setMatchRows(next);
                      }}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder={`Pasangan Kanan ${idx + 1}`}
                        value={row.kanan}
                        onChange={(e) => {
                          const next = [...matchRows];
                          next[idx].kanan = e.target.value;
                          setMatchRows(next);
                        }}
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setMatchRows((r) => r.filter((_, i) => i !== idx))}
                        className="p-2.5 text-rose-500 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                        title="Hapus pasangan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-900 to-indigo-700 hover:from-blue-950 hover:to-indigo-800 shadow-md shadow-blue-900/15 transition-all disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Soal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
