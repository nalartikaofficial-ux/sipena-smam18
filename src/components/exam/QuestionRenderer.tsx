'use client';

import React, { useEffect, useState } from 'react';
import { Check, GripVertical, ImageOff, X, ZoomIn } from 'lucide-react';
import type { ExamAnswerValue, ExamQuestion } from '@/types';
import { MathRenderer } from '@/components/MathRenderer';
import { normalizeDriveImageUrl } from '@/lib/supabase';

interface QuestionRendererProps {
  question: ExamQuestion;
  answer: ExamAnswerValue | undefined;
  fontSizeClass: string;
  onChange: (val: ExamAnswerValue) => void;
}

export function QuestionRenderer({
  question,
  answer,
  fontSizeClass,
  onChange,
}: QuestionRendererProps) {
  const [selectedMatchChip, setSelectedMatchChip] = useState<string | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [imgError, setImgError] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  const qType = question.jenis_soal || 'PG';
  const imgUrl = normalizeDriveImageUrl(question.gambar_url);

  useEffect(() => {
    setImgError(false);
    setZoomOpen(false);
  }, [imgUrl, question.id]);

  const handlePgSelect = (letter: string) => {
    onChange(letter);
  };

  const handleMcmaToggle = (letter: string) => {
    const current = Array.isArray(answer) ? [...answer] : [];
    const idx = current.indexOf(letter);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(letter);
    onChange(current);
  };

  const handleKategoriSelect = (stIdx: number, val: 'Benar' | 'Salah') => {
    const current =
      answer && typeof answer === 'object' && !Array.isArray(answer)
        ? { ...(answer as Record<number, string>) }
        : {};
    current[stIdx] = val;
    onChange(current);
  };

  const assignMatchSlot = (lIdx: number, rightText: string) => {
    const current =
      answer && typeof answer === 'object' && !Array.isArray(answer)
        ? { ...(answer as Record<number, string>) }
        : {};
    current[lIdx] = rightText;
    onChange(current);
    setSelectedMatchChip(null);
  };

  const clearMatchSlot = (lIdx: number) => {
    const current =
      answer && typeof answer === 'object' && !Array.isArray(answer)
        ? { ...(answer as Record<number, string>) }
        : {};
    delete current[lIdx];
    onChange(current);
  };

  return (
    <div className={`space-y-6 ${fontSizeClass}`}>
      {/* Gambar Soal jika ada */}
      {imgUrl && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:p-4 flex flex-col items-center justify-center">
          {imgError ? (
            <div className="py-6 px-4 text-center space-y-1.5 text-slate-500">
              <ImageOff className="w-7 h-7 mx-auto text-slate-400" />
              <p className="text-xs font-semibold">Gambar soal gagal dimuat.</p>
              <p className="text-[11px] text-slate-400">
                Periksa koneksi internet Anda atau laporkan ke pengawas ruang.
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="group relative inline-flex justify-center max-w-full cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/30 rounded-xl"
              title="Ketuk untuk memperbesar gambar"
            >
              <img
                src={imgUrl}
                alt="Gambar Soal"
                onError={() => setImgError(true)}
                className="max-w-full max-h-80 object-contain rounded-xl"
                loading="lazy"
              />
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[10px] font-semibold opacity-90 group-hover:opacity-100">
                <ZoomIn className="w-3 h-3" />
                <span>Perbesar</span>
              </span>
            </button>
          )}
        </div>
      )}

      {/* Modal Zoom Gambar Ringan */}
      {zoomOpen && imgUrl && !imgError && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Tutup perbesaran gambar"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={imgUrl}
            alt="Perbesaran Gambar Soal"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] object-contain rounded-xl bg-white p-2 shadow-2xl"
          />
        </div>
      )}

      {/* Teks Pertanyaan */}
      <div className="text-slate-800 font-medium leading-relaxed tracking-[0.005em] rich-content">
        <MathRenderer html={question.pertanyaan || ''} />
      </div>

      {/* 1. PILIHAN GANDA (PG) */}
      {qType === 'PG' && (
        <div className="space-y-2.5">
          {(question.shuffledOptions || []).map((opt) => {
            const isSelected = String(answer || '').toUpperCase() === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handlePgSelect(opt.key)}
                className={`w-full min-h-[48px] text-left flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1e3a5f] bg-[#1e3a5f]/5 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-[#1e3a5f]/40 hover:bg-slate-50/80'
                }`}
              >
                <span
                  className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-sm font-extrabold transition-colors ${
                    isSelected
                      ? 'bg-[#1e3a5f] text-white'
                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  {opt.key}
                </span>
                <div className="flex-1 pt-0.5 text-slate-800 leading-relaxed min-w-0 break-words">
                  <MathRenderer html={opt.text} />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 2. PILIHAN GANDA KOMPLEKS (PGK_MCMA) */}
      {qType === 'PGK_MCMA' && (
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1e3a5f] bg-[#1e3a5f]/10 border border-[#1e3a5f]/15 px-3 py-1.5 rounded-full">
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Pilih lebih dari satu jawaban yang benar</span>
          </div>
          {(question.shuffledOptions || []).map((opt) => {
            const currentArr = Array.isArray(answer) ? answer : [];
            const isSelected = currentArr.includes(opt.key);
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleMcmaToggle(opt.key)}
                className={`w-full min-h-[48px] text-left flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1e3a5f] bg-[#1e3a5f]/5 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-[#1e3a5f]/40 hover:bg-slate-50/80'
                }`}
              >
                <span
                  className={`shrink-0 w-7 h-7 mt-0.5 rounded-lg flex items-center justify-center border-2 transition-colors ${
                    isSelected
                      ? 'bg-[#1e3a5f] border-[#1e3a5f] text-white'
                      : 'bg-white border-slate-300 text-transparent'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                </span>
                <span
                  className={`shrink-0 font-extrabold pt-0.5 ${
                    isSelected ? 'text-[#1e3a5f]' : 'text-slate-600'
                  }`}
                >
                  {opt.key}.
                </span>
                <div className="flex-1 pt-0.5 text-slate-800 leading-relaxed min-w-0 break-words">
                  <MathRenderer html={opt.text} />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. PGK KATEGORI (BENAR / SALAH) */}
      {qType === 'PGK_KATEGORI' && (
        <div className="space-y-3">
          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3">
            {(question.kategoriStatements || []).map((st) => {
              const currentObj =
                answer && typeof answer === 'object' && !Array.isArray(answer)
                  ? (answer as Record<number, string>)
                  : {};
              const val = currentObj[st.index] || '';
              return (
                <div
                  key={st.index}
                  className={`p-4 rounded-2xl border-2 space-y-3 transition-colors ${
                    val
                      ? 'border-indigo-200 bg-indigo-50/35'
                      : 'border-slate-200/90 bg-white'
                  }`}
                >
                  <div className="text-slate-800 leading-relaxed">
                    <MathRenderer html={st.text} />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleKategoriSelect(st.index, 'Benar')}
                      className={`py-2.5 px-3 rounded-xl text-sm font-bold border-2 transition-all cursor-pointer ${
                        val === 'Benar'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                      }`}
                    >
                      Benar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleKategoriSelect(st.index, 'Salah')}
                      className={`py-2.5 px-3 rounded-xl text-sm font-bold border-2 transition-all cursor-pointer ${
                        val === 'Salah'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
                      }`}
                    >
                      Salah
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop / Tablet clean table */}
          <div className="hidden sm:block overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                  <th className="p-4 font-bold border-b border-slate-200">Pernyataan</th>
                  <th className="p-4 font-bold border-b border-slate-200 text-center w-28">
                    Benar
                  </th>
                  <th className="p-4 font-bold border-b border-slate-200 text-center w-28">
                    Salah
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {(question.kategoriStatements || []).map((st) => {
                  const currentObj =
                    answer && typeof answer === 'object' && !Array.isArray(answer)
                      ? (answer as Record<number, string>)
                      : {};
                  const val = currentObj[st.index] || '';
                  return (
                    <tr
                      key={st.index}
                      className={val ? 'bg-indigo-50/30 transition-colors' : 'hover:bg-slate-50/70'}
                    >
                      <td className="p-4 text-slate-800 leading-relaxed">
                        <MathRenderer html={st.text} />
                      </td>
                      <td className="p-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleKategoriSelect(st.index, 'Benar')}
                          className={`min-w-[84px] px-4 py-2 rounded-xl text-sm font-bold border-2 transition-all cursor-pointer ${
                            val === 'Benar'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40'
                          }`}
                        >
                          Benar
                        </button>
                      </td>
                      <td className="p-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleKategoriSelect(st.index, 'Salah')}
                          className={`min-w-[84px] px-4 py-2 rounded-xl text-sm font-bold border-2 transition-all cursor-pointer ${
                            val === 'Salah'
                              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300 hover:bg-rose-50/40'
                          }`}
                        >
                          Salah
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. PGK MENJODOHKAN (DRAG & DROP / TAP-TO-MATCH) */}
      {qType === 'PGK_MENJODOHKAN' && (
        <div className="space-y-4">
          <p className="text-xs font-medium text-[#1e3a5f] bg-[#1e3a5f]/5 border border-[#1e3a5f]/15 px-3.5 py-2.5 rounded-xl leading-relaxed">
            Seret (drag) pilihan di bawah ke kotak pasangan yang sesuai, atau ketuk pilihan lalu
            ketuk kotak tujuan.
          </p>

          {/* Bank Pilihan Kanan */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-wrap gap-2.5">
            {(question.menjodohkanRight || []).map((rItem, idx) => {
              const isSelected = selectedMatchChip === rItem.text;
              return (
                <div
                  key={`${rItem.index}-${idx}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', rItem.text);
                    setSelectedMatchChip(rItem.text);
                  }}
                  onClick={() => setSelectedMatchChip(isSelected ? null : rItem.text)}
                  className={`cursor-grab active:cursor-grabbing select-none inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${
                    isSelected
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-xs scale-[1.02]'
                      : 'bg-white text-slate-800 border-slate-200 hover:border-[#1e3a5f]/50 hover:bg-[#1e3a5f]/5'
                  }`}
                >
                  <GripVertical className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  <span>{rItem.text}</span>
                </div>
              );
            })}
          </div>

          {/* Daftar Pasangan Kiri */}
          <div className="space-y-3">
            {(question.menjodohkanLeft || []).map((lItem) => {
              const currentObj =
                answer && typeof answer === 'object' && !Array.isArray(answer)
                  ? (answer as Record<number, string>)
                  : {};
              const assignedVal = currentObj[lItem.index] || '';
              const isDragOver = dragOverIdx === lItem.index;

              return (
                <div
                  key={lItem.index}
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3.5 sm:p-4 rounded-xl border-2 transition-colors ${
                    assignedVal
                      ? 'border-[#1e3a5f]/30 bg-[#1e3a5f]/5'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="text-slate-800 font-medium leading-relaxed">
                    <MathRenderer html={lItem.text} />
                  </div>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIdx(lItem.index);
                    }}
                    onDragLeave={() => setDragOverIdx(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverIdx(null);
                      const droppedText = e.dataTransfer.getData('text/plain');
                      if (droppedText) assignMatchSlot(lItem.index, droppedText);
                    }}
                    onClick={() => {
                      if (selectedMatchChip) {
                        assignMatchSlot(lItem.index, selectedMatchChip);
                      }
                    }}
                    className={`min-h-[48px] rounded-xl border-2 border-dashed px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      isDragOver
                        ? 'border-[#1e3a5f] bg-[#1e3a5f]/15'
                        : assignedVal
                        ? 'border-[#1e3a5f] bg-[#1e3a5f]/5 border-solid'
                        : selectedMatchChip
                        ? 'border-[#1e3a5f]/50 bg-[#1e3a5f]/5 cursor-pointer'
                        : 'border-slate-300 bg-slate-50/80'
                    }`}
                  >
                    {assignedVal ? (
                      <>
                        <span className="text-sm font-bold text-[#1e3a5f]">{assignedVal}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            clearMatchSlot(lItem.index);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Hapus pasangan"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-slate-400 italic">
                        {selectedMatchChip
                          ? 'Ketuk untuk menaruh pilihan'
                          : 'Lepas pasangan di sini'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
