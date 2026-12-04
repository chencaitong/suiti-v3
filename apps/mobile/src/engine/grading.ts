import type { AnswerResult, Question } from '../types';

export function normalizeText(str: string): string {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[\s，,。.;；、:：（）()【】[\]“”"''`·\-—_]/g, '');
}

export function gradeObjective(q: Question, selectedIndices: number[]): AnswerResult {
  const expected = [...(q.correct || [])].sort((a, b) => a - b);
  const actual = [...new Set(selectedIndices)].sort((a, b) => a - b);
  if (expected.length === actual.length && expected.every((v, i) => v === actual[i])) {
    return 'correct';
  }
  return 'wrong';
}

export function matchesBlank(input: string, expected: string | string[]): boolean {
  const norm = normalizeText(input);
  if (!norm) return false;
  const candidates = Array.isArray(expected) ? expected : [expected];
  return candidates.some((c) => {
    const parts = String(c)
      .split(/[\/|｜或、]/)
      .map((p) => normalizeText(p))
      .filter(Boolean);
    return parts.includes(norm) || normalizeText(c) === norm;
  });
}

export function gradeBlanks(q: Question, inputs: string[]): { result: AnswerResult; matched: boolean[] } {
  const blanks = q.blanks || [];
  if (blanks.length === 0) return { result: 'wrong', matched: [] };

  if (q.unordered) {
    const used = new Set<number>();
    const matched = inputs.map((val) => {
      for (let i = 0; i < blanks.length; i++) {
        if (!used.has(i) && matchesBlank(val, blanks[i])) {
          used.add(i);
          return true;
        }
      }
      return false;
    });
    const okCount = matched.filter(Boolean).length;
    return {
      result: okCount === blanks.length ? 'correct' : okCount > 0 ? 'partial' : 'wrong',
      matched,
    };
  }

  const matched = blanks.map((expected, idx) => matchesBlank(inputs[idx] || '', expected));
  const okCount = matched.filter(Boolean).length;
  return {
    result: okCount === blanks.length ? 'correct' : okCount > 0 ? 'partial' : 'wrong',
    matched,
  };
}

export function formatCorrectAnswer(q: Question): string {
  if (q.type === '单选' || q.type === '多选' || q.type === '判断') {
    const letters = (q.correct || []).map((idx) => String.fromCharCode(65 + idx));
    const texts = (q.correct || [])
      .map((idx) => (q.options && q.options[idx] ? `${String.fromCharCode(65 + idx)}. ${q.options[idx]}` : String.fromCharCode(65 + idx)))
      .join('；');
    return texts || letters.join('、');
  }
  if (q.type === '填空') {
    return (q.blanks || [])
      .map((b, i) => `(${i + 1}) ${Array.isArray(b) ? b.join(' / ') : b}`)
      .join('　');
  }
  return q.reference || '暂无参考答案';
}

export function getQuestionImages(q: Question): { src: string; label: string }[] {
  const list: { src: string; label: string }[] = [];
  const seen = new Set<string>();
  const add = (p: string | undefined, label: string) => {
    if (!p || seen.has(p)) return;
    seen.add(p);
    list.push({ src: `./${p.replace(/^\.?\//, '')}`, label });
  };
  if (q.figure) add(q.figure, '题图');
  if (Array.isArray(q.figures)) {
    q.figures.forEach((f, idx) => add(f, `题图 ${idx + 1}`));
  }
  if (q.original) add(q.original, '原题图');
  return list;
}
