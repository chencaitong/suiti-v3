export type QuestionType = '单选' | '多选' | '判断' | '填空' | '问答';

export interface ReferenceLink {
  title: string;
  url: string;
}

export interface Provenance {
  document?: string;
  number?: number;
  chapter?: string;
}

export interface Question {
  key: string; // e.g. "1:1", "3:146"
  bankId: '1' | '2' | '3';
  id: number;
  category: string;
  categoryId: string;
  subchapter?: string;
  type: QuestionType;
  text: string;
  initials?: string;
  options?: string[];
  correct?: number[];
  blanks?: (string | string[])[];
  unordered?: boolean;
  reference?: string;
  explanation?: string;
  figure?: string;
  figures?: string[];
  original?: string;
  chapter?: string;
  provenance?: Provenance | Provenance[];
  answerIncomplete?: boolean;
  supplemented?: boolean;
  references?: ReferenceLink[];
  sources?: number[];
  canonical?: number;
}

export interface CategoryMeta {
  id: string;
  code?: string;
  name: string;
  shortName: string;
  color: string;
  desc: string;
  count: number;
  byType: Record<string, number>;
  subchapters?: { name: string; count: number }[];
}

export interface BankManifest {
  version: number;
  total: number;
  categories: CategoryMeta[];
  banks: { id: string; name: string; count: number }[];
}

export interface SrsState {
  ease: number;
  interval: number; // days
  reps: number;
  nextReview: number; // unix ms
}

export type AnswerResult = 'correct' | 'wrong' | 'partial';

export interface QuestionState {
  key: string;
  attempts: number;
  wrongCount: number;
  streak: number;
  lastResult: AnswerResult | null;
  lastAnswer: unknown;
  lastAnsweredAt: number | null;
  srs: SrsState;
  isFavorite: boolean;
  note: string;
  updatedAt: number;
}

export interface ExamRecord {
  id: string;
  title: string;
  categoryId: string | null;
  total: number;
  correct: number;
  score: number;
  durationSec: number;
  details: {
    questionKeys: string[];
    results: Record<string, AnswerResult>;
  };
  createdAt: number;
}

export interface StudyLog {
  day: string; // YYYY-MM-DD
  answered: number;
  correct: number;
  durationSec: number;
  updatedAt: number;
}

export interface UserProfile {
  id: number;
  username: string;
  displayName: string;
  dailyGoal: number;
  createdAt: number;
}

export interface AuthSession {
  token: string;
  expiresAt: number;
  user: UserProfile;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  fontSize: 'sm' | 'md' | 'lg';
  dailyGoal: number;
  apiBase: string;
  githubRepo: string;
  skippedVersion: string;
}

export type StudyMode = 'practice' | 'flashcard' | 'review' | 'mistakes' | 'favorites';

export interface StudySessionConfig {
  mode: StudyMode;
  title: string;
  categoryId?: string | null;
  questionKeys: string[];
  shuffle?: boolean;
}
