import React, { useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';

interface Props {
  src: string;
  label?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<Props> = ({ src, label, onClose }) => {
  const [zoomed, setZoomed] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        style={{
          position: 'relative',
          maxWidth: '95vw',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row" style={{ width: '100%', justifyContent: 'space-between', color: '#fff' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{label || '查看图片'}</span>
          <div className="row">
            <button
              className="btn-icon"
              style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
              onClick={() => setZoomed((z) => !z)}
              title="缩放"
            >
              {zoomed ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
            </button>
            <button
              className="btn-icon"
              style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
              onClick={onClose}
              title="关闭"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <div
          style={{
            overflow: 'auto',
            maxWidth: '94vw',
            maxHeight: '80vh',
            borderRadius: 12,
            background: '#fff',
            padding: 6,
          }}
        >
          <img
            src={src}
            alt={label || '题图'}
            onClick={() => setZoomed((z) => !z)}
            style={{
              display: 'block',
              maxWidth: zoomed ? 'none' : '88vw',
              maxHeight: zoomed ? 'none' : '76vh',
              width: zoomed ? '140%' : 'auto',
              cursor: zoomed ? 'zoom-out' : 'zoom-in',
            }}
          />
        </div>
      </div>
    </div>
  );
};
