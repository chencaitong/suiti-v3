import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Play, RotateCcw } from 'lucide-react';
import type { AnswerResult, Question } from '../types';
import { formatCorrectAnswer, getQuestionImages, gradeObjective } from '../engine/grading';
import { useStudyStore } from '../store/useStudyStore';

interface Props {
  initialCategoryId?: string;
  onExit: () => void;
}

interface ShuffledExamItem {
  question: Question;
  optionOrder: number[]; // maps display index -> original option index
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const ExamPage: React.FC<Props> = ({ initialCategoryId, onExit }) => {
  const { manifest, questions, recordAnswer, addExamRecord } = useStudyStore();

  const [categoryId, setCategoryId] = useState<string>(initialCategoryId || 'all');
  const [count, setCount] = useState<number>(20);
  const [stage, setStage] = useState<'setup' | 'running' | 'result'>('setup');
  const [items, setItems] = useState<ShuffledExamItem[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [results, setResults] = useState<Record<string, AnswerResult>>({});

  const objectivePool = useMemo(() => {
    return questions.filter(
      (q) =>
        (q.type === '单选' || q.type === '多选' || q.type === '判断') &&
        (categoryId === 'all' || q.categoryId === categoryId)
    );
  }, [categoryId, questions]);

  useEffect(() => {
    if (stage !== 'running') return;
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [stage]);

  const startExam = () => {
    const picked = shuffleArray(objectivePool).slice(0, Math.min(count, objectivePool.length));
    const prepared: ShuffledExamItem[] = picked.map((q) => ({
      question: q,
      optionOrder: shuffleArray((q.options || []).map((_, idx) => idx)),
    }));
    setItems(prepared);
    setAnswers({});
    setResults({});
    setIndex(0);
    setElapsedSec(0);
    setStage('running');
  };

  const toggleOption = (qKey: string, isMulti: boolean, origIdx: number) => {
    setAnswers((prev) => {
      const cur = prev[qKey] || [];
      if (!isMulti) return { ...prev, [qKey]: [origIdx] };
      return {
        ...prev,
        [qKey]: cur.includes(origIdx) ? cur.filter((x) => x !== origIdx) : [...cur, origIdx],
      };
    });
  };

  const submitExam = () => {
    const nextResults: Record<string, AnswerResult> = {};
    let correctCount = 0;
    for (const item of items) {
      const sel = answers[item.question.key] || [];
      const res = gradeObjective(item.question, sel);
      nextResults[item.question.key] = res;
      if (res === 'correct') correctCount++;
      recordAnswer(item.question.key, res, sel);
    }
    const score = items.length > 0 ? Math.round((correctCount / items.length) * 100) : 0;
    const catName =
      categoryId === 'all'
        ? '全题库综合模拟考'
        : `${manifest?.categories.find((c) => c.id === categoryId)?.name || '专项'}模拟考`;

    addExamRecord({
      id: `exam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: catName,
      categoryId: categoryId === 'all' ? null : categoryId,
      total: items.length,
      correct: correctCount,
      score,
      durationSec: elapsedSec,
      details: {
        questionKeys: items.map((i) => i.question.key),
        results: nextResults,
      },
      createdAt: Date.now(),
    });
    setResults(nextResults);
    setStage('result');
  };

  const formatClock = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  if (stage === 'setup') {
    return (
      <div>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <button className="btn btn-ghost btn-sm" onClick={onExit}>
            <ArrowLeft size={16} /> 返回
          </button>
          <span style={{ fontWeight: 700 }}>模拟考试配置</span>
          <span style={{ width: 64 }} />
        </div>

        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 8 }}>选择考试范围</div>
          <select
            className="input"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="all">全部 14 大章节综合（可用客观题 {questions.filter((q) => q.options?.length).length} 道）</option>
            {(manifest?.categories || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}（共 {c.count} 题）
              </option>
            ))}
          </select>

          <div style={{ fontWeight: 700, marginTop: 16, marginBottom: 8 }}>题量选择</div>
          <div className="row wrap">
            {[10, 20, 30, 50].map((n) => (
              <button
                key={n}
                className={`filter-pill ${count === n ? 'active' : ''}`}
                onClick={() => setCount(n)}
              >
                {n} 题
              </button>
            ))}
          </div>

          <div style={{ marginTop: 14, fontSize: 13, color: 'var(--text-muted)' }}>
            当前范围可用客观题（单选/多选/判断）：<strong>{objectivePool.length}</strong> 道。题目与选项顺序将自动随机打乱，交卷后自动收录错题。
          </div>

          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 18 }}
            disabled={objectivePool.length === 0}
            onClick={startExam}
          >
            <Play size={16} /> 开始模拟考试
          </button>
        </div>
      </div>
    );
  }

  if (stage === 'result') {
    const correctCount = Object.values(results).filter((r) => r === 'correct').length;
    const score = items.length > 0 ? Math.round((correctCount / items.length) * 100) : 0;

    return (
      <div>
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <div className="chip chip-primary">模拟考试成绩单</div>
          <div style={{ fontSize: 48, fontWeight: 800, color: score >= 60 ? 'var(--primary)' : 'var(--danger)', margin: '10px 0' }}>
            {score} 分
          </div>
          <div style={{ color: 'var(--text-muted)', marginBottom: 16 }}>
            答对 {correctCount} / {items.length} 题 · 用时 {formatClock(elapsedSec)}
          </div>
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => setStage('setup')}>
              <RotateCcw size={16} /> 再考一次
            </button>
            <button className="btn btn-ghost" onClick={onExit}>返回首页</button>
          </div>
        </div>

        <div className="section-title">逐题解析回顾</div>
        {items.map((item, i) => {
          const res = results[item.question.key];
          return (
            <div key={item.question.key} className="card">
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="chip">{i + 1}. {item.question.category} · {item.question.type}</span>
                <span className={`chip ${res === 'correct' ? 'chip-success' : 'chip-danger'}`}>
                  {res === 'correct' ? '正确' : '错误'}
                </span>
              </div>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>{item.question.text}</div>
              <div style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 600 }}>
                正确答案：{formatCorrectAnswer(item.question)}
              </div>
              {item.question.explanation && (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                  解析：{item.question.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const current = items[index];
  if (!current) return null;
  const sel = answers[current.question.key] || [];
  const answeredCount = Object.values(answers).filter((a) => a.length > 0).length;
  const images = getQuestionImages(current.question);

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <button className="btn btn-ghost btn-sm" onClick={() => setStage('setup')}>
          <ArrowLeft size={16} /> 退出
        </button>
        <div className="row" style={{ fontSize: 13, fontWeight: 700 }}>
          <Clock size={15} /> {formatClock(elapsedSec)}
        </div>
        <button className="btn btn-primary btn-sm" onClick={submitExam}>
          <CheckCircle2 size={15} /> 交卷 ({answeredCount}/{items.length})
        </button>
      </div>

      {/* Mini Answer Sheet */}
      <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
        {items.map((it, idx) => {
          const isDone = (answers[it.question.key] || []).length > 0;
          return (
            <button
              key={it.question.key}
              onClick={() => setIndex(idx)}
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                background:
                  idx === index
                    ? 'var(--primary)'
                    : isDone
                    ? 'var(--primary-soft)'
                    : 'var(--surface)',
                color:
                  idx === index
                    ? '#fff'
                    : isDone
                    ? 'var(--primary)'
                    : 'var(--text-muted)',
                border: '1px solid var(--border)',
              }}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      <div className="card">
        <div className="row wrap" style={{ marginBottom: 10 }}>
          <span className="chip chip-primary">{current.question.category}</span>
          <span className="chip">{current.question.type}</span>
          <span className="chip">第 {index + 1} / {items.length} 题</span>
        </div>

        <div style={{ fontSize: 16, fontWeight: 600 }}>{current.question.text}</div>

        {images.length > 0 && (
          <div className="q-image-strip">
            {images.map((img) => (
              <img key={img.src} src={img.src} alt={img.label} className="q-image-thumb" />
            ))}
          </div>
        )}

        <div style={{ marginTop: 12 }}>
          {current.optionOrder.map((origIdx, dispIdx) => {
            const picked = sel.includes(origIdx);
            return (
              <button
                key={origIdx}
                className={`q-option ${picked ? 'selected' : ''}`}
                onClick={() => toggleOption(current.question.key, current.question.type === '多选', origIdx)}
              >
                <span className="q-opt-letter">{String.fromCharCode(65 + dispIdx)}</span>
                <span style={{ flex: 1 }}>{current.question.options?.[origIdx]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="row-between" style={{ marginTop: 14 }}>
        <button className="btn btn-ghost" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
          上一题
        </button>
        {index + 1 < items.length ? (
          <button className="btn btn-primary" onClick={() => setIndex((i) => i + 1)}>
            下一题
          </button>
        ) : (
          <button className="btn btn-primary" onClick={submitExam}>
            提交试卷
          </button>
        )}
      </div>
    </div>
  );
};
