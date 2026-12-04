import React, { useMemo, useState } from 'react';
import { Brain, Play, RotateCcw, Star, StickyNote } from 'lucide-react';
import type { Question, StudySessionConfig } from '../types';
import { useStudyStore } from '../store/useStudyStore';
import { QuestionDetailModal } from '../components/QuestionDetailModal';

interface Props {
  onStartSession: (config: StudySessionConfig) => void;
}

export const ReviewHubPage: React.FC<Props> = ({ onStartSession }) => {
  const { manifest, questionByKey, states, dueKeys, wrongKeys, favoriteKeys } = useStudyStore();
  const [tab, setTab] = useState<'srs' | 'mistakes' | 'favorites'>('srs');
  const [catFilter, setCatFilter] = useState('all');
  const [previewQ, setPreviewQ] = useState<Question | null>(null);

  const notedKeys = useMemo(
    () =>
      Object.values(states)
        .filter((s) => s.note && s.note.trim().length > 0)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((s) => s.key),
    [states]
  );

  const activeKeys = useMemo(() => {
    const raw =
      tab === 'srs'
        ? dueKeys
        : tab === 'mistakes'
        ? wrongKeys
        : [...new Set([...favoriteKeys, ...notedKeys])];
    if (catFilter === 'all') return raw;
    return raw.filter((k) => questionByKey.get(k)?.categoryId === catFilter);
  }, [catFilter, dueKeys, favoriteKeys, notedKeys, questionByKey, tab, wrongKeys]);

  return (
    <div>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <button
          className={`filter-pill ${tab === 'srs' ? 'active' : ''}`}
          onClick={() => setTab('srs')}
        >
          <Brain size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          智能复习 ({dueKeys.length})
        </button>
        <button
          className={`filter-pill ${tab === 'mistakes' ? 'active' : ''}`}
          onClick={() => setTab('mistakes')}
        >
          <RotateCcw size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          错题本 ({wrongKeys.length})
        </button>
        <button
          className={`filter-pill ${tab === 'favorites' ? 'active' : ''}`}
          onClick={() => setTab('favorites')}
        >
          <Star size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          收藏与笔记 ({new Set([...favoriteKeys, ...notedKeys]).size})
        </button>
      </div>

      <div className="card">
        <div className="row-between wrap">
          <select
            className="input"
            style={{ width: 'auto', minWidth: 160, padding: '6px 10px', fontSize: 13 }}
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
          >
            <option value="all">全部 14 个章节</option>
            {(manifest?.categories || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            className="btn btn-primary btn-sm"
            disabled={activeKeys.length === 0}
            onClick={() =>
              onStartSession({
                mode: tab === 'srs' ? 'review' : tab === 'mistakes' ? 'mistakes' : 'favorites',
                title:
                  tab === 'srs'
                    ? `艾宾浩斯智能复习 (${activeKeys.length} 题)`
                    : tab === 'mistakes'
                    ? `错题专项强化 (${activeKeys.length} 题)`
                    : `收藏与笔记复习 (${activeKeys.length} 题)`,
                questionKeys: activeKeys,
              })
            }
          >
            <Play size={14} /> 一键开始 ({activeKeys.length} 题)
          </button>
        </div>
      </div>

      {activeKeys.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
          {tab === 'srs'
            ? '当前没有到期的智能复习题，去首页刷些新题吧！'
            : tab === 'mistakes'
            ? '暂无错题记录，继续保持！'
            : '暂无收藏或笔记，做题时点击星标或笔记图标即可添加。'}
        </div>
      ) : (
        activeKeys.slice(0, 80).map((key) => {
          const q = questionByKey.get(key);
          const st = states[key];
          if (!q) return null;
          return (
            <div
              key={key}
              className="card"
              style={{ cursor: 'pointer' }}
              onClick={() => setPreviewQ(q)}
            >
              <div className="row-between" style={{ marginBottom: 6 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="chip chip-primary">{q.category}</span>
                  <span className="chip">{q.type}</span>
                  <span className="chip">#{q.key}</span>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {st?.wrongCount ? <span className="chip chip-danger">错 {st.wrongCount} 次</span> : null}
                  {st?.isFavorite ? <Star size={14} color="var(--warn)" fill="var(--warn)" /> : null}
                </div>
              </div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{q.text}</div>
              {st?.note && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--surface-alt)',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  <StickyNote size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  {st.note}
                </div>
              )}
            </div>
          );
        })
      )}

      {previewQ && <QuestionDetailModal question={previewQ} onClose={() => setPreviewQ(null)} />}
    </div>
  );
};
