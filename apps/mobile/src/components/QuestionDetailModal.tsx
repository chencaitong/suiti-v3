import React, { useState } from 'react';
import { AlertTriangle, BookOpen, ExternalLink, Star, StickyNote, X } from 'lucide-react';
import type { Question } from '../types';
import { formatCorrectAnswer, getQuestionImages } from '../engine/grading';
import { useStudyStore } from '../store/useStudyStore';
import { ImageLightbox } from './ImageLightbox';

interface Props {
  question: Question;
  onClose: () => void;
}

export const QuestionDetailModal: React.FC<Props> = ({ question, onClose }) => {
  const { states, toggleFavorite, saveNote } = useStudyStore();
  const st = states[question.key];
  const [noteDraft, setNoteDraft] = useState(st?.note || '');
  const [savedTip, setSavedTip] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(null);
  const images = getQuestionImages(question);

  const handleSaveNote = () => {
    saveNote(question.key, noteDraft.trim());
    setSavedTip(true);
    setTimeout(() => setSavedTip(false), 1500);
  };

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div className="row wrap">
              <span className="chip chip-primary">{question.category}</span>
              <span className="chip">{question.type}</span>
              <span className="chip">#{question.key}</span>
            </div>
            <div className="row">
              <button
                className={`btn-icon ${st?.isFavorite ? 'active' : ''}`}
                onClick={() => toggleFavorite(question.key)}
                title={st?.isFavorite ? '取消收藏' : '收藏此题'}
              >
                <Star size={18} fill={st?.isFavorite ? 'currentColor' : 'none'} />
              </button>
              <button className="btn-icon" onClick={onClose} title="关闭">
                <X size={18} />
              </button>
            </div>
          </div>

          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 12 }}>{question.text}</div>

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

          {question.options && question.options.length > 0 && (
            <div style={{ marginTop: 12 }}>
              {question.options.map((opt, idx) => {
                const isCorrect = (question.correct || []).includes(idx);
                return (
                  <div key={idx} className={`q-option ${isCorrect ? 'correct' : ''}`}>
                    <span className="q-opt-letter">{String.fromCharCode(65 + idx)}</span>
                    <span>{opt}</span>
                  </div>
                );
              })}
            </div>
          )}

          {question.answerIncomplete && (
            <div className="warn-banner">
              <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              原资料仅提供部分答案（B–F 待人工核验补充），请结合教材图谱核对。
            </div>
          )}

          <div className="explain-box">
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              <BookOpen size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              参考答案
            </div>
            <div style={{ marginBottom: 10 }}>{formatCorrectAnswer(question)}</div>
            {question.explanation && (
              <>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>解析</div>
                <div style={{ color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>
                  {question.explanation}
                </div>
              </>
            )}
            {question.references && question.references.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>教学参考链接</div>
                {question.references.map((ref, i) => (
                  <div key={i} style={{ fontSize: 12 }}>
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

          <div style={{ marginTop: 14 }}>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                <StickyNote size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                我的记忆笔记 / 口诀
              </span>
              {savedTip && <span style={{ fontSize: 12, color: 'var(--success)' }}>已保存</span>}
            </div>
            <textarea
              className="textarea"
              placeholder="记录助记口诀、易混点或教材页码..."
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
            />
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button className="btn btn-primary btn-sm" onClick={handleSaveNote}>
                保存笔记
              </button>
            </div>
          </div>
        </div>
      </div>

      {lightbox && (
        <ImageLightbox src={lightbox.src} label={lightbox.label} onClose={() => setLightbox(null)} />
      )}
    </>
  );
};
