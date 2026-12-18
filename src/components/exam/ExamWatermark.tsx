'use client';

import React from 'react';
import type { StudentSession } from '@/types';

interface ExamWatermarkProps {
  student: StudentSession;
}

export function ExamWatermark({ student }: ExamWatermarkProps) {
  const label = `${student.nisn} • ${student.nama} • ${student.kelas}`;
  const items = Array.from({ length: 18 });

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-20 pointer-events-none overflow-hidden opacity-[0.07] select-none flex flex-wrap items-center justify-around gap-12 p-8"
    >
      {items.map((_, idx) => (
        <div
          key={idx}
          className="-rotate-24 text-xs sm:text-sm font-bold tracking-wider text-slate-900 whitespace-nowrap"
        >
          {label}
        </div>
      ))}
    </div>
  );
}
