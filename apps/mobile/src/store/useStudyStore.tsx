import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AnswerResult,
  AppSettings,
  AuthSession,
  BankManifest,
  ExamRecord,
  Question,
  QuestionState,
  StudyLog,
} from '../types';
import { defaultSrs, isDueForReview, scheduleSrs, type SrsRating } from '../engine/srs';
import { DEFAULT_API_BASE, DEFAULT_GITHUB_REPO } from '../config/appInfo';

const STORAGE_PREFIX = 'suiti_v3_';
const KEY_STATES = `${STORAGE_PREFIX}states`;
const KEY_EXAMS = `${STORAGE_PREFIX}exams`;
const KEY_LOGS = `${STORAGE_PREFIX}logs`;
const KEY_SESSION = `${STORAGE_PREFIX}session`;
const KEY_SETTINGS = `${STORAGE_PREFIX}settings`;
const KEY_LAST_SYNC = `${STORAGE_PREFIX}last_sync`;

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  fontSize: 'md',
  dailyGoal: 30,
  apiBase: DEFAULT_API_BASE,
  githubRepo: DEFAULT_GITHUB_REPO,
  skippedVersion: '',
};

export function todayDayString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

interface SyncStatus {
  state: 'idle' | 'syncing' | 'ok' | 'error';
  message: string;
  lastSyncedAt: number;
}

interface StudyContextValue {
  loading: boolean;
  loadError: string | null;
  manifest: BankManifest | null;
  questions: Question[];
  questionByKey: Map<string, Question>;
  states: Record<string, QuestionState>;
  exams: ExamRecord[];
  logs: Record<string, StudyLog>;
  session: AuthSession | null;
  settings: AppSettings;
  syncStatus: SyncStatus;
  dueKeys: string[];
  wrongKeys: string[];
  favoriteKeys: string[];
  todayLog: StudyLog;
  recordAnswer: (key: string, result: AnswerResult, answer: unknown, rating?: SrsRating) => void;
  rateSrs: (key: string, rating: SrsRating) => void;
  toggleFavorite: (key: string) => void;
  saveNote: (key: string, note: string) => void;
  addExamRecord: (record: ExamRecord) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  login: (username: string, password: string) => Promise<void>;
  register: (
    username: string,
    password: string,
    displayName: string,
    captchaId: string,
    captchaCode: string
  ) => Promise<void>;
  fetchCaptcha: () => Promise<{ captchaId: string; svg: string; expiresIn: number }>;
  logout: () => Promise<void>;
  syncNow: () => Promise<void>;
  exportBackup: () => string;
  importBackup: (jsonStr: string) => { importedStates: number; importedExams: number };
  resetLocalProgress: () => void;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<BankManifest | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);

  const [states, setStates] = useState<Record<string, QuestionState>>(() => readJson(KEY_STATES, {}));
  const [exams, setExams] = useState<ExamRecord[]>(() => readJson(KEY_EXAMS, []));
  const [logs, setLogs] = useState<Record<string, StudyLog>>(() => readJson(KEY_LOGS, {}));
  const [session, setSession] = useState<AuthSession | null>(() => readJson(KEY_SESSION, null));
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = readJson<Partial<AppSettings>>(KEY_SETTINGS, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      apiBase: saved.apiBase || DEFAULT_API_BASE,
      githubRepo: saved.githubRepo || DEFAULT_GITHUB_REPO,
    };
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => ({
    state: 'idle',
    message: '',
    lastSyncedAt: readJson<number>(KEY_LAST_SYNC, 0),
  }));

  // Apply theme & font size to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    document.documentElement.setAttribute('data-font', settings.fontSize);
  }, [settings.theme, settings.fontSize]);

  // Persist local state
  useEffect(() => writeJson(KEY_STATES, states), [states]);
  useEffect(() => writeJson(KEY_EXAMS, exams), [exams]);
  useEffect(() => writeJson(KEY_LOGS, logs), [logs]);
  useEffect(() => writeJson(KEY_SESSION, session), [session]);
  useEffect(() => writeJson(KEY_SETTINGS, settings), [settings]);

  // Load bundled question bank JSON
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [mRes, qRes] = await Promise.all([
          fetch('./banks/manifest.json'),
          fetch('./banks/questions.json'),
        ]);
        if (!mRes.ok || !qRes.ok) throw new Error('题库文件加载失败');
        const [mData, qData] = (await Promise.all([mRes.json(), qRes.json()])) as [
          BankManifest,
          Question[],
        ];
        if (!cancelled) {
          setManifest(mData);
          setQuestions(qData);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '题库加载失败');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const questionByKey = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of questions) map.set(q.key, q);
    return map;
  }, [questions]);

  const recordAnswer = useCallback(
    (key: string, result: AnswerResult, answer: unknown, explicitRating?: SrsRating) => {
      const now = Date.now();
      const rating: SrsRating =
        explicitRating || (result === 'correct' ? 'good' : result === 'partial' ? 'hard' : 'again');

      setStates((prev) => {
        const cur = prev[key];
        const nextSrs = scheduleSrs(cur?.srs, rating, now);
        const next: QuestionState = {
          key,
          attempts: (cur?.attempts || 0) + 1,
          wrongCount: (cur?.wrongCount || 0) + (result === 'wrong' ? 1 : 0),
          streak: result === 'correct' ? (cur?.streak || 0) + 1 : 0,
          lastResult: result,
          lastAnswer: answer,
          lastAnsweredAt: now,
          srs: nextSrs,
          isFavorite: cur?.isFavorite || false,
          note: cur?.note || '',
          updatedAt: now,
        };
        return { ...prev, [key]: next };
      });

      const day = todayDayString();
      setLogs((prev) => {
        const cur = prev[day] || { day, answered: 0, correct: 0, durationSec: 0, updatedAt: now };
        return {
          ...prev,
          [day]: {
            ...cur,
            answered: cur.answered + 1,
            correct: cur.correct + (result === 'correct' ? 1 : 0),
            durationSec: cur.durationSec + 18,
            updatedAt: now,
          },
        };
      });
    },
    []
  );

  const rateSrs = useCallback((key: string, rating: SrsRating) => {
    const now = Date.now();
    setStates((prev) => {
      const cur = prev[key];
      const nextSrs = scheduleSrs(cur?.srs, rating, now);
      return {
        ...prev,
        [key]: {
          key,
          attempts: cur?.attempts || 0,
          wrongCount: cur?.wrongCount || 0,
          streak: rating === 'again' ? 0 : (cur?.streak || 0) + 1,
          lastResult: cur?.lastResult || (rating === 'again' ? 'wrong' : 'correct'),
          lastAnswer: cur?.lastAnswer ?? null,
          lastAnsweredAt: now,
          srs: nextSrs,
          isFavorite: cur?.isFavorite || false,
          note: cur?.note || '',
          updatedAt: now,
        },
      };
    });
  }, []);

  const toggleFavorite = useCallback((key: string) => {
    const now = Date.now();
    setStates((prev) => {
      const cur = prev[key];
      return {
        ...prev,
        [key]: {
          key,
          attempts: cur?.attempts || 0,
          wrongCount: cur?.wrongCount || 0,
          streak: cur?.streak || 0,
          lastResult: cur?.lastResult || null,
          lastAnswer: cur?.lastAnswer ?? null,
          lastAnsweredAt: cur?.lastAnsweredAt || null,
          srs: cur?.srs || defaultSrs(),
          isFavorite: !(cur?.isFavorite || false),
          note: cur?.note || '',
          updatedAt: now,
        },
      };
    });
  }, []);

  const saveNote = useCallback((key: string, note: string) => {
    const now = Date.now();
    setStates((prev) => {
      const cur = prev[key];
      return {
        ...prev,
        [key]: {
          key,
          attempts: cur?.attempts || 0,
          wrongCount: cur?.wrongCount || 0,
          streak: cur?.streak || 0,
          lastResult: cur?.lastResult || null,
          lastAnswer: cur?.lastAnswer ?? null,
          lastAnsweredAt: cur?.lastAnsweredAt || null,
          srs: cur?.srs || defaultSrs(),
          isFavorite: cur?.isFavorite || false,
          note,
          updatedAt: now,
        },
      };
    });
  }, []);

  const addExamRecord = useCallback((record: ExamRecord) => {
    setExams((prev) => [record, ...prev].slice(0, 100));
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const apiRequest = useCallback(
    async <T,>(path: string, { method = 'GET', body, token }: { method?: string; body?: unknown; token?: string } = {}): Promise<T> => {
      const base = (settings.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '');
      const url = `${base}${path}`;
      const res = await fetch(url, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`);
      }
      return data as T;
    },
    [settings.apiBase]
  );

  const syncWithToken = useCallback(
    async (activeToken: string) => {
      setSyncStatus((s) => ({ ...s, state: 'syncing', message: '正在同步云端数据...' }));
      try {
        await apiRequest('/api/v1/sync/push', {
          method: 'POST',
          token: activeToken,
          body: {
            questionStates: Object.values(states),
            examRecords: exams,
            studyLogs: Object.values(logs),
          },
        });

        const pulled = await apiRequest<{
          serverTime: number;
          questionStates: QuestionState[];
          examRecords: ExamRecord[];
          studyLogs: StudyLog[];
        }>('/api/v1/sync/pull', {
          method: 'POST',
          token: activeToken,
          body: { since: 0 },
        });

        setStates((prev) => {
          const merged = { ...prev };
          for (const item of pulled.questionStates) {
            const cur = merged[item.key];
            if (!cur || item.updatedAt >= cur.updatedAt) {
              merged[item.key] = item;
            }
          }
          return merged;
        });

        setExams((prev) => {
          const byId = new Map<string, ExamRecord>();
          for (const e of [...pulled.examRecords, ...prev]) byId.set(e.id, e);
          return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
        });

        setLogs((prev) => {
          const merged = { ...prev };
          for (const l of pulled.studyLogs) {
            const cur = merged[l.day];
            if (!cur || l.answered >= cur.answered) merged[l.day] = l;
          }
          return merged;
        });

        const ts = pulled.serverTime || Date.now();
        writeJson(KEY_LAST_SYNC, ts);
        setSyncStatus({ state: 'ok', message: '云端同步成功', lastSyncedAt: ts });
      } catch (err) {
        setSyncStatus((s) => ({
          ...s,
          state: 'error',
          message: err instanceof Error ? err.message : '同步失败',
        }));
      }
    },
    [apiRequest, exams, logs, states]
  );

  const login = useCallback(
    async (username: string, password: string) => {
      const data = await apiRequest<AuthSession>('/api/v1/auth/login', {
        method: 'POST',
        body: { username, password, deviceName: navigator.userAgent.slice(0, 60) },
      });
      setSession(data);
      setSettings((s) => ({ ...s, dailyGoal: data.user.dailyGoal || s.dailyGoal }));
      await syncWithToken(data.token);
    },
    [apiRequest, syncWithToken]
  );

  const fetchCaptcha = useCallback(async () => {
    return apiRequest<{ captchaId: string; svg: string; expiresIn: number }>('/api/v1/auth/captcha', {
      method: 'GET',
    });
  }, [apiRequest]);

  const register = useCallback(
    async (
      username: string,
      password: string,
      displayName: string,
      captchaId: string,
      captchaCode: string
    ) => {
      const data = await apiRequest<AuthSession>('/api/v1/auth/register', {
        method: 'POST',
        body: {
          username,
          password,
          displayName,
          captchaId,
          captchaCode,
          deviceName: navigator.userAgent.slice(0, 60),
        },
      });
      setSession(data);
      await syncWithToken(data.token);
    },
    [apiRequest, syncWithToken]
  );

  const logout = useCallback(async () => {
    if (session?.token) {
      try {
        await apiRequest('/api/v1/auth/logout', { method: 'POST', token: session.token });
      } catch {
        // ignore network errors on logout
      }
    }
    setSession(null);
    setSyncStatus({ state: 'idle', message: '', lastSyncedAt: 0 });
  }, [apiRequest, session]);

  const syncNow = useCallback(async () => {
    if (!session?.token) return;
    await syncWithToken(session.token);
  }, [session, syncWithToken]);

  const exportBackup = useCallback(() => {
    return JSON.stringify(
      {
        app: 'suiti-v3',
        exportedAt: new Date().toISOString(),
        states,
        exams,
        logs,
        settings,
      },
      null,
      2
    );
  }, [exams, logs, settings, states]);

  const importBackup = useCallback((jsonStr: string) => {
    const parsed = JSON.parse(jsonStr);
    const incomingStates: Record<string, QuestionState> = parsed.states || {};
    const incomingExams: ExamRecord[] = Array.isArray(parsed.exams) ? parsed.exams : [];
    const incomingLogs: Record<string, StudyLog> = parsed.logs || {};
    setStates((prev) => ({ ...prev, ...incomingStates }));
    setExams((prev) => {
      const byId = new Map<string, ExamRecord>();
      for (const e of [...incomingExams, ...prev]) byId.set(e.id, e);
      return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
    });
    setLogs((prev) => ({ ...prev, ...incomingLogs }));
    return {
      importedStates: Object.keys(incomingStates).length,
      importedExams: incomingExams.length,
    };
  }, []);

  const resetLocalProgress = useCallback(() => {
    setStates({});
    setExams([]);
    setLogs({});
  }, []);

  const dueKeys = useMemo(() => {
    const now = Date.now();
    return Object.values(states)
      .filter((s) => isDueForReview(s.srs, now))
      .sort((a, b) => a.srs.nextReview - b.srs.nextReview)
      .map((s) => s.key);
  }, [states]);

  const wrongKeys = useMemo(() => {
    return Object.values(states)
      .filter((s) => s.wrongCount > 0)
      .sort((a, b) => b.wrongCount - a.wrongCount || (b.lastAnsweredAt || 0) - (a.lastAnsweredAt || 0))
      .map((s) => s.key);
  }, [states]);

  const favoriteKeys = useMemo(() => {
    return Object.values(states)
      .filter((s) => s.isFavorite)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((s) => s.key);
  }, [states]);

  const todayLog = useMemo<StudyLog>(() => {
    const day = todayDayString();
    return logs[day] || { day, answered: 0, correct: 0, durationSec: 0, updatedAt: 0 };
  }, [logs]);

  const value: StudyContextValue = {
    loading,
    loadError,
    manifest,
    questions,
    questionByKey,
    states,
    exams,
    logs,
    session,
    settings,
    syncStatus,
    dueKeys,
    wrongKeys,
    favoriteKeys,
    todayLog,
    recordAnswer,
    rateSrs,
    toggleFavorite,
    saveNote,
    addExamRecord,
    updateSettings,
    login,
    register,
    fetchCaptcha,
    logout,
    syncNow,
    exportBackup,
    importBackup,
    resetLocalProgress,
  };

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
};

export function useStudyStore(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudyStore must be used inside StudyProvider');
  return ctx;
}
