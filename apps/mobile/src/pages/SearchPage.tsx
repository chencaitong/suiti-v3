import React, { useMemo, useState } from 'react';
import { Search, Star, StickyNote, X } from 'lucide-react';
import type { Question } from '../types';
import { searchQuestions } from '../engine/search';
import { useStudyStore } from '../store/useStudyStore';
import { QuestionDetailModal } from '../components/QuestionDetailModal';

const TYPES = ['all', '单选', '多选', '判断', '填空', '问答'];

export const SearchPage: React.FC = () => {
  const { manifest, questions, states } = useStudyStore();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [type, setType] = useState('all');
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [onlyNoted, setOnlyNoted] = useState(false);
  const [activeQuestion, setActiveQuestion] = useState<Question | null>(null);
  const [limit, setLimit] = useState(50);

  const results = useMemo(() => {
    return searchQuestions(questions, states, {
      query,
      categoryId,
      type,
      onlyWrong,
      onlyFavorite,
      onlyNoted,
    });
  }, [categoryId, onlyFavorite, onlyNoted, onlyWrong, query, questions, states, type]);

  return (
    <div>
      <div className="card">
        <div style={{ position: 'relative' }}>
          <Search
            size={18}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 38, paddingRight: 36 }}
            placeholder="搜索题干、选项、解析、题号(如 3:146) 或拼音首字母(如 fdx)..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(50);
            }}
          />
          {query && (
            <button
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
              onClick={() => setQuery('')}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
          <select
            className="input"
            style={{ width: 'auto', minWidth: 150, padding: '6px 10px', fontSize: 13 }}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="all">全部 14 个章节</option>
            {(manifest?.categories || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.count})
              </option>
            ))}
          </select>

          <select
            className="input"
            style={{ width: 'auto', padding: '6px 10px', fontSize: 13 }}
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'all' ? '全部题型' : t}
              </option>
            ))}
          </select>

          <button
            className={`filter-pill ${onlyWrong ? 'active' : ''}`}
            onClick={() => setOnlyWrong((v) => !v)}
          >
            仅错题
          </button>
          <button
            className={`filter-pill ${onlyFavorite ? 'active' : ''}`}
            onClick={() => setOnlyFavorite((v) => !v)}
          >
            仅收藏
          </button>
          <button
            className={`filter-pill ${onlyNoted ? 'active' : ''}`}
            onClick={() => setOnlyNoted((v) => !v)}
          >
            有笔记
          </button>
        </div>
      </div>

      <div className="section-title">
        <span>搜索结果</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>共 {results.length} 条</span>
      </div>

      {results.slice(0, limit).map((q) => {
        const st = states[q.key];
        return (
          <div
            key={q.key}
            className="card"
            style={{ cursor: 'pointer' }}
            onClick={() => setActiveQuestion(q)}
          >
            <div className="row-between" style={{ marginBottom: 6 }}>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="chip chip-primary">{q.category}</span>
                <span className="chip">{q.type}</span>
                <span className="chip">#{q.key}</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {st?.wrongCount ? <span className="chip chip-danger">错{st.wrongCount}</span> : null}
                {st?.isFavorite ? <Star size={15} color="var(--warn)" fill="var(--warn)" /> : null}
                {st?.note ? <StickyNote size={15} color="var(--primary)" /> : null}
              </div>
            </div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{q.text}</div>
          </div>
        );
      })}

      {results.length > limit && (
        <button
          className="btn btn-ghost"
          style={{ width: '100%', marginTop: 12 }}
          onClick={() => setLimit((l) => l + 50)}
        >
          加载更多（剩余 {results.length - limit} 条）
        </button>
      )}

      {activeQuestion && (
        <QuestionDetailModal question={activeQuestion} onClose={() => setActiveQuestion(null)} />
      )}
    </div>
  );
};
