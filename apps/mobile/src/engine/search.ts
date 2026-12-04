import type { Question, QuestionState } from '../types';

export interface SearchFilter {
  query: string;
  categoryId: string; // 'all' or categoryId
  type: string; // 'all' or QuestionType
  onlyWrong: boolean;
  onlyFavorite: boolean;
  onlyNoted: boolean;
}

export function searchQuestions(
  questions: Question[],
  states: Record<string, QuestionState>,
  filter: SearchFilter
): Question[] {
  const raw = filter.query.trim().toLowerCase();
  const tokens = raw ? raw.split(/\s+/).filter(Boolean) : [];

  return questions.filter((q) => {
    if (filter.categoryId !== 'all' && q.categoryId !== filter.categoryId) return false;
    if (filter.type !== 'all' && q.type !== filter.type) return false;

    const st = states[q.key];
    if (filter.onlyWrong && (!st || st.wrongCount <= 0)) return false;
    if (filter.onlyFavorite && (!st || !st.isFavorite)) return false;
    if (filter.onlyNoted && (!st || !st.note.trim())) return false;

    if (tokens.length === 0) return true;

    const haystack = [
      q.key,
      String(q.id),
      q.category,
      q.subchapter || '',
      q.chapter || '',
      q.text,
      q.initials || '',
      (q.options || []).join(' '),
      q.explanation || '',
      q.reference || '',
      st?.note || '',
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((t) => haystack.includes(t));
  });
}
