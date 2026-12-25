import type { ButirSoal } from '@/types';

export type AnswerStatus = 'Benar' | 'Salah' | 'Kosong';

export interface GradedItem {
  no: number;
  questionId: string;
  tipe: string;
  jawabanText: string;
  kunciText: string;
  status: AnswerStatus;
}

export interface GradedSummary {
  benar: number;
  salah: number;
  kosong: number;
  total: number;
  items: GradedItem[];
}

export interface QuestionKeyRow extends Partial<ButirSoal> {
  tipe?: string;
  kunci?: string;
}

function tryParseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function isEmptyAnswer(val: unknown): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object') {
    const keys = Object.keys(val as Record<string, unknown>);
    if (keys.length === 0) return true;
    return keys.every((k) => {
      const v = (val as Record<string, unknown>)[k];
      return v === undefined || v === null || String(v).trim() === '';
    });
  }
  return String(val).trim() === '';
}

function formatKeyLabel(key: string): string {
  const trimmed = String(key).trim();
  if (/^\d+$/.test(trimmed)) {
    return String(Number(trimmed) + 1);
  }
  return trimmed;
}

export function formatAnswerValue(raw: unknown): string {
  const parsed = tryParseJson(raw);
  if (isEmptyAnswer(parsed)) return '-';

  if (Array.isArray(parsed)) {
    return parsed.map((v) => String(v).trim()).filter(Boolean).join(', ') || '-';
  }

  if (typeof parsed === 'object' && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    const entries = Object.entries(obj)
      .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
      .sort(([a], [b]) => {
        const na = Number(a);
        const nb = Number(b);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return a.localeCompare(b, 'id');
      });
    if (entries.length === 0) return '-';
    return entries.map(([k, v]) => `${formatKeyLabel(k)}: ${String(v).trim()}`).join(', ');
  }

  return String(parsed).trim() || '-';
}

function normalizeQuestionType(q: QuestionKeyRow): string {
  return String(q.jenis_soal || q.tipe || 'PG').trim().toUpperCase();
}

function normalizeQuestionKey(q: QuestionKeyRow): string {
  if (q.kunci_jawaban !== undefined && q.kunci_jawaban !== null && String(q.kunci_jawaban).trim() !== '') {
    return String(q.kunci_jawaban).trim();
  }
  if (q.kunci !== undefined && q.kunci !== null) {
    return String(q.kunci).trim();
  }
  return '';
}

function evaluateAnswer(
  tipe: string,
  studentVal: unknown,
  kunciRaw: string,
  opsiA?: string
): AnswerStatus {
  const parsedStudent = tryParseJson(studentVal);
  if (isEmptyAnswer(parsedStudent)) return 'Kosong';

  const cleanKunci = String(kunciRaw || '').trim();
  if (!cleanKunci && tipe !== 'PGK_KATEGORI' && tipe !== 'PGK_MENJODOHKAN') {
    return 'Salah';
  }

  if (tipe === 'PG') {
    return String(parsedStudent).trim().toUpperCase() === cleanKunci.toUpperCase()
      ? 'Benar'
      : 'Salah';
  }

  if (tipe === 'PGK_MCMA') {
    const actualArr = (
      Array.isArray(parsedStudent)
        ? parsedStudent
        : String(parsedStudent).split(',')
    )
      .map((s) => String(s).trim().toUpperCase())
      .filter(Boolean)
      .sort();

    const expectedArr = cleanKunci
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort();

    if (actualArr.length === 0) return 'Kosong';
    if (
      expectedArr.length > 0 &&
      expectedArr.length === actualArr.length &&
      expectedArr.every((v, i) => v === actualArr[i])
    ) {
      return 'Benar';
    }
    return 'Salah';
  }

  if (tipe === 'PGK_KATEGORI' || tipe === 'PGK_MENJODOHKAN') {
    const studentObj =
      parsedStudent && typeof parsedStudent === 'object' && !Array.isArray(parsedStudent)
        ? (parsedStudent as Record<string, unknown>)
        : {};
    const parsedKunci = tryParseJson(cleanKunci);

    if (parsedKunci && typeof parsedKunci === 'object' && !Array.isArray(parsedKunci)) {
      const kunciObj = parsedKunci as Record<string, unknown>;
      const expectedKeys = Object.keys(kunciObj);
      if (expectedKeys.length === 0) return 'Salah';
      const allMatch = expectedKeys.every((k) => {
        const exp = String(kunciObj[k] ?? '').trim().toLowerCase();
        const act = String(studentObj[k] ?? '').trim().toLowerCase();
        return exp !== '' && act === exp;
      });
      return allMatch ? 'Benar' : 'Salah';
    }

    // Legacy fallback: kunci stored inside opsi_a JSON array
    const legacyArr = tryParseJson(opsiA || '');
    if (Array.isArray(legacyArr) && legacyArr.length > 0) {
      const allMatch = legacyArr.every((item, idx) => {
        const objItem = item as { kunci?: unknown; kanan?: unknown };
        const exp = String(tipe === 'PGK_KATEGORI' ? objItem?.kunci : objItem?.kanan)
          .trim()
          .toLowerCase();
        const act = String(studentObj[String(idx)] ?? '').trim().toLowerCase();
        return exp !== '' && act === exp;
      });
      return allMatch ? 'Benar' : 'Salah';
    }
  }

  return String(parsedStudent).trim().toUpperCase() === cleanKunci.toUpperCase()
    ? 'Benar'
    : 'Salah';
}

export function gradeExamSubmission(
  detailJawabanJson: string | undefined,
  questions: QuestionKeyRow[]
): GradedSummary {
  const parsedMap = tryParseJson(detailJawabanJson || '{}');
  const answerMap: Record<string, unknown> =
    parsedMap && typeof parsedMap === 'object' && !Array.isArray(parsedMap)
      ? (parsedMap as Record<string, unknown>)
      : {};

  let benar = 0;
  let salah = 0;
  let kosong = 0;

  const items: GradedItem[] = questions.map((q, idx) => {
    const qId = String(q.id ?? idx + 1);
    const tipe = normalizeQuestionType(q);
    const kunciRaw = normalizeQuestionKey(q);
    const rawAns = answerMap[qId];
    const status = evaluateAnswer(tipe, rawAns, kunciRaw, q.opsi_a);

    if (status === 'Benar') benar++;
    else if (status === 'Salah') salah++;
    else kosong++;

    return {
      no: idx + 1,
      questionId: qId,
      tipe,
      jawabanText: formatAnswerValue(rawAns),
      kunciText: formatAnswerValue(kunciRaw),
      status,
    };
  });

  return {
    benar,
    salah,
    kosong,
    total: questions.length,
    items,
  };
}
