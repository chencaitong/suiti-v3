import React from 'react';
import { BookOpen, Brain, ClipboardCheck, Flame, Layers, Play, RotateCcw } from 'lucide-react';
import type { StudySessionConfig } from '../types';
import { useStudyStore } from '../store/useStudyStore';

interface Props {
  onStartSession: (config: StudySessionConfig) => void;
  onOpenExam: (categoryId?: string) => void;
}

export const HomePage: React.FC<Props> = ({ onStartSession, onOpenExam }) => {
  const { manifest, questions, states, settings, dueKeys, wrongKeys, todayLog } = useStudyStore();

  const totalAnswered = Object.values(states).filter((s) => s.attempts > 0).length;
  const masteredCount = Object.values(states).filter((s) => s.streak >= 2).length;
  const goalPct = Math.min(100, Math.round((todayLog.answered / Math.max(1, settings.dailyGoal)) * 100));

  const startCategory = (categoryId: string, name: string, mode: 'practice' | 'flashcard') => {
    const keys = questions.filter((q) => q.categoryId === categoryId).map((q) => q.key);
    onStartSession({
      mode,
      title: `${name} · ${mode === 'flashcard' ? '背题闪卡' : '专项刷题'}`,
      categoryId,
      questionKeys: keys,
      shuffle: false,
    });
  };

  return (
    <div>
      {/* Hero Progress Banner */}
      <div className="hero-card">
        <div className="row-between">
          <div>
            <div style={{ fontSize: 13, opacity: 0.9 }}>今日学习进度</div>
            <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>
              {todayLog.answered} <span style={{ fontSize: 14, fontWeight: 500, opacity: 0.85 }}>/ {settings.dailyGoal} 题</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                background: 'rgba(255,255,255,0.18)',
                padding: '5px 10px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <Flame size={14} /> 完成 {goalPct}%
            </span>
          </div>
        </div>

        <div
          style={{
            height: 7,
            background: 'rgba(255,255,255,0.22)',
            borderRadius: 999,
            marginTop: 10,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${goalPct}%`,
              background: '#ffffff',
              borderRadius: 999,
              transition: 'width 0.3s ease',
            }}
          />
        </div>

        <div className="hero-stats">
          <div className="hero-stat-box">
            <div className="hero-stat-val">{dueKeys.length}</div>
            <div className="hero-stat-lbl">待智能复习</div>
          </div>
          <div className="hero-stat-box">
            <div className="hero-stat-val">{wrongKeys.length}</div>
            <div className="hero-stat-lbl">错题待攻克</div>
          </div>
          <div className="hero-stat-box">
            <div className="hero-stat-val">
              {masteredCount}
              <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.8 }}>/{questions.length}</span>
            </div>
            <div className="hero-stat-lbl">已掌握 ({totalAnswered} 已刷)</div>
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="row wrap" style={{ marginTop: 14 }}>
        <button
          className="btn btn-primary"
          style={{ flex: '1 1 150px' }}
          onClick={() => {
            const keys = dueKeys.length > 0 ? dueKeys : questions.slice(0, 30).map((q) => q.key);
            onStartSession({
              mode: 'review',
              title: dueKeys.length > 0 ? `智能间隔复习 (${dueKeys.length} 题)` : '每日推荐练习 (30 题)',
              questionKeys: keys,
            });
          }}
        >
          <Brain size={17} />
          {dueKeys.length > 0 ? `智能复习 (${dueKeys.length})` : '开始每日刷题'}
        </button>

        <button
          className="btn btn-soft"
          style={{ flex: '1 1 130px' }}
          disabled={wrongKeys.length === 0}
          onClick={() =>
            onStartSession({
              mode: 'mistakes',
              title: `错题专项强化 (${wrongKeys.length} 题)`,
              questionKeys: wrongKeys,
            })
          }
        >
          <RotateCcw size={16} /> 刷错题 ({wrongKeys.length})
        </button>

        <button
          className="btn btn-ghost"
          style={{ flex: '1 1 120px' }}
          onClick={() => onOpenExam()}
        >
          <ClipboardCheck size={16} /> 模拟考试
        </button>

        <button
          className="btn btn-ghost"
          style={{ flex: '1 1 120px' }}
          onClick={() =>
            onStartSession({
              mode: 'flashcard',
              title: '全题库背题闪卡',
              questionKeys: questions.map((q) => q.key),
            })
          }
        >
          <Layers size={16} /> 闪卡背题
        </button>
      </div>

      {/* 14 Anatomy Chapters */}
      <div className="section-title">
        <span>14 大章节分类（按 Word 章节体系）</span>
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>
          共 {manifest?.total || questions.length} 题
        </span>
      </div>

      <div className="category-grid">
        {(manifest?.categories || []).map((cat) => {
          const catQuestions = questions.filter((q) => q.categoryId === cat.id);
          const done = catQuestions.filter((q) => (states[q.key]?.attempts || 0) > 0).length;
          const pct = cat.count > 0 ? Math.round((done / cat.count) * 100) : 0;

          return (
            <div key={cat.id} className="cat-card">
              <div className="row-between">
                <div className="row" style={{ gap: 7, minWidth: 0 }}>
                  <span className="cat-dot" style={{ background: cat.color }} />
                  <span className="cat-name">{cat.code ? `${cat.code} ` : ''}{cat.name}</span>
                </div>
                <span className="chip">{cat.count} 题</span>
              </div>
              <div className="cat-desc">{cat.desc}</div>

              <div className="progress-bar" style={{ marginTop: 4 }}>
                <div className="progress-fill" style={{ width: `${pct}%`, background: cat.color }} />
              </div>
              <div className="row-between" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                <span>已刷 {done}/{cat.count}</span>
                <span>{pct}%</span>
              </div>

              {cat.subchapters && cat.subchapters.length > 0 && (
                <div className="row wrap" style={{ gap: 4, marginTop: 2 }}>
                  {cat.subchapters.map((sub) => (
                    <button
                      key={sub.name}
                      className="chip"
                      style={{ fontSize: 11, padding: '2px 7px', cursor: 'pointer' }}
                      onClick={() => {
                        const subKeys = catQuestions
                          .filter((q) => q.subchapter === sub.name)
                          .map((q) => q.key);
                        onStartSession({
                          mode: 'practice',
                          title: `${cat.name} · ${sub.name}`,
                          categoryId: cat.id,
                          questionKeys: subKeys,
                        });
                      }}
                    >
                      {sub.name} ({sub.count})
                    </button>
                  ))}
                </div>
              )}

              <div className="row" style={{ marginTop: 4, gap: 6 }}>
                <button
                  className="btn btn-soft btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => startCategory(cat.id, cat.name, 'practice')}
                >
                  <Play size={13} /> 刷题
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => startCategory(cat.id, cat.name, 'flashcard')}
                >
                  <BookOpen size={13} /> 背题
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
