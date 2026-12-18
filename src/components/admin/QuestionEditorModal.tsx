'use client';

import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {initialItem ? 'Edit Butir Soal' : 'Tambah Butir Soal'} ({kodeSoal})
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Soal</label>
              <input
                type="number"
                required
                value={nomorSoal}
                onChange={(e) => setNomorSoal(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Soal</label>
              <select
                value={jenisSoal}
                onChange={(e) => setJenisSoal(e.target.value as QuestionType)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="PG">Pilihan Ganda (PG)</option>
                <option value="PGK_MCMA">Pilihan Ganda Kompleks (MCMA)</option>
                <option value="PGK_KATEGORI">PGK Kategori (Benar / Salah)</option>
                <option value="PGK_MENJODOHKAN">PGK Menjodohkan</option>
              </select>
            </div>
          </div>

          {/* Math Toolbar */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Pertanyaan (Mendukung HTML & LaTeX)
              </label>
              <div className="flex flex-wrap gap-1">
                {MATH_SNIPPETS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setPertanyaan((prev) => prev + ' ' + s.code)}
                    className="px-2 py-0.5 text-xs font-mono bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded border border-slate-200"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={4}
              required
              value={pertanyaan}
              onChange={(e) => setPertanyaan(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
              placeholder="Tulis pertanyaan di sini..."
            />
            {pertanyaan && (
              <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Live Preview
                </span>
                <MathRenderer html={pertanyaan} />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              URL Gambar Soal (Opsional, mendukung Google Drive link)
            </label>
            <input
              type="text"
              value={gambarUrl}
              onChange={(e) => setGambarUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          {(jenisSoal === 'PG' || jenisSoal === 'PGK_MCMA') && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { label: 'Opsi A', val: opsiA, set: setOpsiA },
                  { label: 'Opsi B', val: opsiB, set: setOpsiB },
                  { label: 'Opsi C', val: opsiC, set: setOpsiC },
                  { label: 'Opsi D', val: opsiD, set: setOpsiD },
                  { label: 'Opsi E', val: opsiE, set: setOpsiE },
                ].map((o) => (
                  <div key={o.label}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {o.label}
                    </label>
                    <input
                      type="text"
                      value={o.val}
                      onChange={(e) => o.set(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kunci Jawaban{' '}
                  {jenisSoal === 'PGK_MCMA' ? '(Pisahkan dengan koma, misal: A,C)' : '(Misal: A)'}
                </label>
                <input
                  type="text"
                  required
                  value={kunci}
                  onChange={(e) => setKunci(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase"
                />
              </div>
            </div>
          )}

          {jenisSoal === 'PGK_KATEGORI' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Daftar Pernyataan (Benar / Salah)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setKategoriRows((r) => [...r, { pernyataan: '', kunci: 'Benar' }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Baris
                </button>
              </div>
              {kategoriRows.map((row, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder={`Pernyataan ${idx + 1}`}
                    value={row.pernyataan}
                    onChange={(e) => {
                      const next = [...kategoriRows];
                      next[idx].pernyataan = e.target.value;
                      setKategoriRows(next);
                    }}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <select
                    value={row.kunci}
                    onChange={(e) => {
                      const next = [...kategoriRows];
                      next[idx].kunci = e.target.value;
                      setKategoriRows(next);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="Benar">Benar</option>
                    <option value="Salah">Salah</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setKategoriRows((r) => r.filter((_, i) => i !== idx))
                    }
                    className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {jenisSoal === 'PGK_MENJODOHKAN' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Pasangan Menjodohkan (Kiri - Kanan)
                </label>
                <button
                  type="button"
                  onClick={() => setMatchRows((r) => [...r, { kiri: '', kanan: '' }])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Pasangan
                </button>
              </div>
              {matchRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <input
                    type="text"
                    placeholder={`Pernyataan Kiri ${idx + 1}`}
                    value={row.kiri}
                    onChange={(e) => {
                      const next = [...matchRows];
                      next[idx].kiri = e.target.value;
                      setMatchRows(next);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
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
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setMatchRows((r) => r.filter((_, i) => i !== idx))}
                      className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Soal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
