'use client';

import React, { useState } from 'react';
import { Check, X, GripVertical } from 'lucide-react';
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

  const qType = question.jenis_soal || 'PG';
  const imgUrl = normalizeDriveImageUrl(question.gambar_url);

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
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex justify-center">
          <img
            src={imgUrl}
            alt="Gambar Soal"
            className="max-h-72 object-contain rounded-lg"
            loading="lazy"
          />
        </div>
      )}

      {/* Teks Pertanyaan */}
      <div className="text-slate-800 font-medium leading-relaxed">
        <MathRenderer html={question.pertanyaan || ''} />
      </div>

      {/* 1. PILIHAN GANDA (PG) */}
      {qType === 'PG' && (
        <div className="space-y-3">
          {(question.shuffledOptions || []).map((opt) => {
            const isSelected = String(answer || '').toUpperCase() === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handlePgSelect(opt.key)}
                className={`w-full text-left flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border-2 transition-all ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <span
                  className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  {opt.key}
                </span>
                <div className="flex-1 pt-0.5 text-slate-800">
                  <MathRenderer html={opt.text} />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 2. PILIHAN GANDA KOMPLEKS (PGK_MCMA) */}
      {qType === 'PGK_MCMA' && (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 bg-blue-50 inline-block px-3 py-1 rounded-full">
            Pilih lebih dari satu jawaban yang benar
          </p>
          {(question.shuffledOptions || []).map((opt) => {
            const currentArr = Array.isArray(answer) ? answer : [];
            const isSelected = currentArr.includes(opt.key);
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleMcmaToggle(opt.key)}
                className={`w-full text-left flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border-2 transition-all ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <span
                  className={`shrink-0 w-7 h-7 mt-0.5 rounded-md flex items-center justify-center border-2 transition-colors ${
                    isSelected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-slate-300 text-transparent'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                </span>
                <span className="shrink-0 font-bold text-slate-600 pt-0.5">{opt.key}.</span>
                <div className="flex-1 pt-0.5 text-slate-800">
                  <MathRenderer html={opt.text} />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. PGK KATEGORI (BENAR / SALAH) */}
      {qType === 'PGK_KATEGORI' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-xs sm:text-sm uppercase tracking-wider">
                <th className="p-3.5 font-semibold border-b border-slate-200">Pernyataan</th>
                <th className="p-3.5 font-semibold border-b border-slate-200 text-center w-24">
                  Benar
                </th>
                <th className="p-3.5 font-semibold border-b border-slate-200 text-center w-24">
                  Salah
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(question.kategoriStatements || []).map((st) => {
                const currentObj =
                  answer && typeof answer === 'object' && !Array.isArray(answer)
                    ? (answer as Record<number, string>)
                    : {};
                const val = currentObj[st.index] || '';
                return (
                  <tr key={st.index} className="hover:bg-slate-50/70">
                    <td className="p-3.5 text-slate-800">
                      <MathRenderer html={st.text} />
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleKategoriSelect(st.index, 'Benar')}
                        className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-all ${
                          val === 'Benar'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Benar
                      </button>
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleKategoriSelect(st.index, 'Salah')}
                        className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-all ${
                          val === 'Salah'
                            ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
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
      )}

      {/* 4. PGK MENJODOHKAN (DRAG & DROP / TAP-TO-MATCH) */}
      {qType === 'PGK_MENJODOHKAN' && (
        <div className="space-y-4">
          <p className="text-xs font-medium text-slate-600 bg-slate-100 px-3 py-2 rounded-lg">
            Seret (drag) pilihan di bawah ke kotak pasangan yang sesuai, atau ketuk pilihan lalu
            ketuk kotak tujuan.
          </p>

          {/* Bank Pilihan Kanan */}
          <div className="p-3.5 rounded-xl bg-slate-100/80 border border-slate-200 flex flex-wrap gap-2.5">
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
                  onClick={() =>
                    setSelectedMatchChip(isSelected ? null : rItem.text)
                  }
                  className={`cursor-grab active:cursor-grabbing select-none inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-all ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-700 shadow-md scale-[1.02]'
                      : 'bg-white text-slate-800 border-slate-300 hover:border-blue-400 shadow-xs'
                  }`}
                >
                  <GripVertical className="w-3.5 h-3.5 opacity-50 shrink-0" />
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
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-xl border border-slate-200 bg-white"
                >
                  <div className="text-slate-800 font-medium">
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
                    className={`min-h-[46px] rounded-lg border-2 border-dashed px-3 py-2 flex items-center justify-between gap-2 transition-all ${
                      isDragOver
                        ? 'border-blue-600 bg-blue-50'
                        : assignedVal
                        ? 'border-blue-500 bg-blue-50/50 border-solid'
                        : selectedMatchChip
                        ? 'border-blue-400 bg-blue-50/30 cursor-pointer'
                        : 'border-slate-300 bg-slate-50'
                    }`}
                  >
                    {assignedVal ? (
                      <>
                        <span className="text-sm font-semibold text-blue-900">
                          {assignedVal}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            clearMatchSlot(lItem.index);
                          }}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Hapus pasangan"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400 italic">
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
