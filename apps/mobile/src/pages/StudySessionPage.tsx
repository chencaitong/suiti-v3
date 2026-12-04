import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  ExternalLink,
  RotateCcw,
  Shuffle,
  Star,
  StickyNote,
} from 'lucide-react';
import type { AnswerResult, StudySessionConfig } from '../types';
import { formatCorrectAnswer, getQuestionImages, gradeBlanks, gradeObjective } from '../engine/grading';
import { formatIntervalLabel, scheduleSrs, type SrsRating } from '../engine/srs';
import { useStudyStore } from '../store/useStudyStore';
import { ImageLightbox } from '../components/ImageLightbox';

interface Props {
  config: StudySessionConfig;
  onExit: () => void;
}

export const StudySessionPage: React.FC<Props> = ({ config, onExit }) => {
  const { questionByKey, states, recordAnswer, rateSrs, toggleFavorite, saveNote } = useStudyStore();

  const [orderKeys, setOrderKeys] = useState<string[]>(() => {
    const arr = [...config.questionKeys];
    if (config.shuffle) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
    }
    return arr;
  });

  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [blankInputs, setBlankInputs] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [lastResult, setLastResult] = useState<AnswerResult | null>(null);
  const [blankMatched, setBlankMatched] = useState<boolean[]>([]);
  const [flashRevealed, setFlashRevealed] = useState(false);
  const [showNoteBox, setShowNoteBox] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [roundResults, setRoundResults] = useState<Record<string, AnswerResult>>({});
  const [finished, setFinished] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(null);

  const isFlashcard = config.mode === 'flashcard';
  const currentKey = orderKeys[index];
  const question = currentKey ? questionByKey.get(currentKey) : undefined;
  const qState = currentKey ? states[currentKey] : undefined;

  useEffect(() => {
    setSelected([]);
    setBlankInputs(question?.blanks ? question.blanks.map(() => '') : []);
    setSubmitted(false);
    setLastResult(null);
    setBlankMatched([]);
    setFlashRevealed(false);
    setShowNoteBox(false);
    setNoteDraft(qState?.note || '');
  }, [currentKey, question?.blanks?.length]);

  const images = useMemo(() => (question ? getQuestionImages(question) : []), [question]);

  const handleToggleOption = useCallback(
    (optIdx: number) => {
      if (!question || submitted || isFlashcard) return;
      if (question.type === '多选') {
        setSelected((prev) =>
          prev.includes(optIdx) ? prev.filter((x) => x !== optIdx) : [...prev, optIdx]
        );
      } else {
        setSelected([optIdx]);
        const res = gradeObjective(question, [optIdx]);
        setSubmitted(true);
        setLastResult(res);
        setRoundResults((prev) => ({ ...prev, [question.key]: res }));
        recordAnswer(question.key, res, [optIdx]);
      }
    },
    [isFlashcard, question, recordAnswer, submitted]
  );

  const handleSubmit = useCallback(() => {
    if (!question || submitted) return;
    if (question.type === '多选') {
      if (selected.length === 0) return;
      const res = gradeObjective(question, selected);
      setSubmitted(true);
      setLastResult(res);
      setRoundResults((prev) => ({ ...prev, [question.key]: res }));
      recordAnswer(question.key, res, selected);
    } else if (question.type === '填空') {
      const { result, matched } = gradeBlanks(question, blankInputs);
      setSubmitted(true);
      setLastResult(result);
      setBlankMatched(matched);
      setRoundResults((prev) => ({ ...prev, [question.key]: result }));
      recordAnswer(question.key, result, blankInputs);
    } else if (question.type === '问答') {
      setSubmitted(true);
    }
  }, [blankInputs, question, recordAnswer, selected, submitted]);

  const handleSelfGrade = (res: AnswerResult, rating: SrsRating) => {
    if (!question) return;
    setLastResult(res);
    setRoundResults((prev) => ({ ...prev, [question.key]: res }));
    recordAnswer(question.key, res, 'self-graded', rating);
  };

  const handleNext = useCallback(() => {
    if (index + 1 < orderKeys.length) {
      setIndex((i) => i + 1);
    } else {
      setFinished(true);
    }
  }, [index, orderKeys.length]);

  const handlePrev = useCallback(() => {
    if (index > 0) setIndex((i) => i - 1);
  }, [index]);

  const handleShuffleRemaining = () => {
    const arr = [...orderKeys];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setOrderKeys(arr);
    setIndex(0);
    setFinished(false);
  };

  // Keyboard shortcuts (desktop & external Android keyboard)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!question) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ' && isFlashcard) {
        e.preventDefault();
        setFlashRevealed((r) => !r);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (isFlashcard) {
          if (!flashRevealed) setFlashRevealed(true);
          else handleNext();
        } else if (!submitted) {
          handleSubmit();
        } else {
          handleNext();
        }
      } else if (e.key.toLowerCase() === 'f') {
        toggleFavorite(question.key);
      } else if (e.key.toLowerCase() === 'n') {
        setShowNoteBox((v) => !v);
      } else if (!isFlashcard && !submitted && question.options) {
        const lower = e.key.toLowerCase();
        const numIdx = ['1', '2', '3', '4', '5'].indexOf(lower);
        const charIdx = ['a', 'b', 'c', 'd', 'e'].indexOf(lower);
        const pick = numIdx >= 0 ? numIdx : charIdx;
        if (pick >= 0 && pick < question.options.length) {
          handleToggleOption(pick);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flashRevealed, handleNext, handlePrev, handleSubmit, handleToggleOption, isFlashcard, question, submitted, toggleFavorite]);

  if (orderKeys.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 32 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>当前列表暂无题目</div>
        <button className="btn btn-primary" onClick={onExit}>返回</button>
      </div>
    );
  }

  if (finished) {
    const total = Object.keys(roundResults).length;
    const correct = Object.values(roundResults).filter((r) => r === 'correct').length;
    const wrongRoundKeys = Object.entries(roundResults)
      .filter(([, r]) => r !== 'correct')
      .map(([k]) => k);
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 20px' }}>
        <div className="chip chip-primary" style={{ marginBottom: 10 }}>本轮学习完成</div>
        <h2 style={{ margin: '6px 0' }}>{config.title}</h2>
        <div style={{ fontSize: 42, fontWeight: 800, color: 'var(--primary)', margin: '12px 0' }}>
          {total > 0 ? `${accuracy}%` : `${orderKeys.length} 题`}
        </div>
        <div style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
          {total > 0 ? `已判分 ${total} 题 · 答对 ${correct} 题 · 错题 ${wrongRoundKeys.length} 题` : '已完成全部卡片复习'}
        </div>
        <div className="row wrap" style={{ justifyContent: 'center' }}>
          {wrongRoundKeys.length > 0 && (
            <button
              className="btn btn-danger"
              onClick={() => {
                setOrderKeys(wrongRoundKeys);
                setIndex(0);
                setRoundResults({});
                setFinished(false);
              }}
            >
              <RotateCcw size={16} /> 只刷本轮错题 ({wrongRoundKeys.length})
            </button>
          )}
          <button
            className="btn btn-primary"
            onClick={() => {
              setIndex(0);
              setRoundResults({});
              setFinished(false);
            }}
          >
            开始新一轮
          </button>
          <button className="btn btn-ghost" onClick={onExit}>返回首页</button>
        </div>
      </div>
    );
  }

  if (!question) return null;

  const pct = Math.round(((index + 1) / orderKeys.length) * 100);
  const showAnswerPanel = isFlashcard ? flashRevealed : submitted;

  return (
    <div>
      {/* Session Header */}
      <div className="row-between" style={{ marginBottom: 10 }}>
        <button className="btn btn-ghost btn-sm" onClick={onExit}>
          <ArrowLeft size={16} /> 返回
        </button>
        <div style={{ fontSize: 13, fontWeight: 700, textAlign: 'center', flex: 1 }}>
          {config.title}
        </div>
        <button className="btn-icon" onClick={handleShuffleRemaining} title="随机打乱顺序">
          <Shuffle size={16} />
        </button>
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <div className="progress-bar" style={{ flex: 1 }}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {index + 1} / {orderKeys.length}
        </span>
      </div>

      {/* Main Question Card */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="chip chip-primary">{question.category}</span>
            <span className="chip">{question.type}</span>
            <span className="chip">#{question.key}</span>
            {(qState?.wrongCount || 0) > 0 && (
              <span className="chip chip-danger">错 {qState?.wrongCount} 次</span>
            )}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              className={`btn-icon ${qState?.isFavorite ? 'active' : ''}`}
              onClick={() => toggleFavorite(question.key)}
              title="收藏 (快捷键 F)"
            >
              <Star size={17} fill={qState?.isFavorite ? 'currentColor' : 'none'} />
            </button>
            <button
              className={`btn-icon ${showNoteBox || qState?.note ? 'active' : ''}`}
              onClick={() => setShowNoteBox((v) => !v)}
              title="记忆笔记 (快捷键 N)"
            >
              <StickyNote size={17} />
            </button>
          </div>
        </div>

        <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.6 }}>{question.text}</div>

        {/* Images */}
        {images.length > 0 && (
          <div className="q-image-strip">
            {images.map((img) => (
              <img
                key={img.src}
                src={img.src}
                alt={img.label}
                className="q-image-thumb"
                onClick={() => setLightbox(img)}
              />
            ))}
          </div>
        )}

        {/* Objective Options */}
        {question.options && question.options.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {question.options.map((opt, optIdx) => {
              const isSelected = selected.includes(optIdx);
              const isRight = (question.correct || []).includes(optIdx);
              let cls = 'q-option';
              if (showAnswerPanel) {
                if (isRight) cls += ' correct';
                else if (isSelected && !isRight) cls += ' wrong';
              } else if (isSelected) {
                cls += ' selected';
              }
              return (
                <button
                  key={optIdx}
                  className={cls}
                  onClick={() => handleToggleOption(optIdx)}
                  disabled={showAnswerPanel || isFlashcard}
                >
                  <span className="q-opt-letter">{String.fromCharCode(65 + optIdx)}</span>
                  <span style={{ flex: 1 }}>{opt}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Multi-select submit button */}
        {!isFlashcard && question.type === '多选' && !submitted && (
          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 14 }}
            disabled={selected.length === 0}
            onClick={handleSubmit}
          >
            提交多选答案 ({selected.length} 项)
          </button>
        )}

        {/* Fill-in-the-blank inputs */}
        {!isFlashcard && question.type === '填空' && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(question.blanks || []).map((_, bIdx) => (
              <div key={bIdx} className="row">
                <span className="chip">空 {bIdx + 1}</span>
                <input
                  className="input"
                  disabled={submitted}
                  placeholder={`请输入第 ${bIdx + 1} 空答案`}
                  value={blankInputs[bIdx] || ''}
                  onChange={(e) => {
                    const next = [...blankInputs];
                    next[bIdx] = e.target.value;
                    setBlankInputs(next);
                  }}
                  style={
                    submitted
                      ? {
                          borderColor: blankMatched[bIdx] ? 'var(--success)' : 'var(--danger)',
                        }
                      : undefined
                  }
                />
              </div>
            ))}
            {!submitted && (
              <button className="btn btn-primary" onClick={handleSubmit}>
                核对填空答案
              </button>
            )}
          </div>
        )}

        {/* Essay reveal */}
        {!isFlashcard && question.type === '问答' && !submitted && (
          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 14 }}
            onClick={handleSubmit}
          >
            <Eye size={16} /> 查看参考答案并自评
          </button>
        )}

        {/* Flashcard reveal button */}
        {isFlashcard && !flashRevealed && (
          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 16 }}
            onClick={() => setFlashRevealed(true)}
          >
            <Eye size={16} /> 显示答案与解析（空格键）
          </button>
        )}

        {/* Incomplete Answer Warning (Bank 3 Q146) */}
        {showAnswerPanel && question.answerIncomplete && (
          <div className="warn-banner">
            <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            原资料仅提供 A 的答案，B–F 尚待核验补充，请结合教材图谱对照学习。
          </div>
        )}

        {/* Answer & Explanation Panel */}
        {showAnswerPanel && (
          <div className="explain-box">
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span style={{ fontWeight: 700 }}>参考答案</span>
              {lastResult && (
                <span
                  className={`chip ${
                    lastResult === 'correct'
                      ? 'chip-success'
                      : lastResult === 'partial'
                      ? 'chip-warn'
                      : 'chip-danger'
                  }`}
                >
                  {lastResult === 'correct' ? '回答正确' : lastResult === 'partial' ? '部分正确' : '回答有误'}
                </span>
              )}
            </div>
            <div style={{ fontWeight: 600, marginBottom: 10, whiteSpace: 'pre-wrap' }}>
              {formatCorrectAnswer(question)}
            </div>

            {question.explanation && (
              <>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>解析</div>
                <div style={{ color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>
                  {question.explanation}
                </div>
              </>
            )}

            {question.references && question.references.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>参考资料</div>
                {question.references.map((ref, idx) => (
                  <div key={idx} style={{ fontSize: 12 }}>
                    <a href={ref.url} target="_blank" rel="noreferrer">
                      <ExternalLink size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {ref.title}
                    </a>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              const prov = Array.isArray(question.provenance) ? question.provenance[0] : question.provenance;
              return prov?.document ? (
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                  来源：{prov.document}（原第 {prov.number} 题）
                </div>
              ) : null;
            })()}
          </div>
        )}

        {/* Essay Self-Grade */}
        {!isFlashcard && question.type === '问答' && submitted && !lastResult && (
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => handleSelfGrade('wrong', 'again')}>
              没记住
            </button>
            <button className="btn btn-soft" style={{ flex: 1 }} onClick={() => handleSelfGrade('partial', 'hard')}>
              有点模糊
            </button>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => handleSelfGrade('correct', 'good')}>
              已掌握
            </button>
          </div>
        )}

        {/* SRS Spaced Repetition Feedback Bar */}
        {showAnswerPanel && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
              艾宾浩斯智能排期（点击调整下次复习间隔）
            </div>
            <div className="srs-grid">
              {(['again', 'hard', 'good', 'easy'] as SrsRating[]).map((rating) => {
                const preview = scheduleSrs(qState?.srs, rating);
                const labelMap: Record<SrsRating, string> = {
                  again: '重来',
                  hard: '困难',
                  good: '良好',
                  easy: '简单',
                };
                return (
                  <button
                    key={rating}
                    className={`srs-btn ${rating}`}
                    onClick={() => {
                      rateSrs(question.key, rating);
                      handleNext();
                    }}
                  >
                    <span>{labelMap[rating]}</span>
                    <small>{formatIntervalLabel(preview.interval)}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Inline Note Editor */}
        {showNoteBox && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>我的笔记 / 记忆口诀</div>
            <textarea
              className="textarea"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="输入个人笔记、口诀或易混概念..."
            />
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  saveNote(question.key, noteDraft.trim());
                  setShowNoteBox(false);
                }}
              >
                保存笔记
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Prev / Next Bar */}
      <div className="row-between" style={{ marginTop: 14 }}>
        <button className="btn btn-ghost" disabled={index === 0} onClick={handlePrev}>
          <ChevronLeft size={17} /> 上一题
        </button>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          快捷键：A-E / 1-5 · Enter · ← →
        </span>
        <button className="btn btn-primary" onClick={handleNext}>
          {index + 1 === orderKeys.length ? '完成本轮' : '下一题'} <ChevronRight size={17} />
        </button>
      </div>

      {lightbox && (
        <ImageLightbox src={lightbox.src} label={lightbox.label} onClose={() => setLightbox(null)} />
      )}
    </div>
  );
};
