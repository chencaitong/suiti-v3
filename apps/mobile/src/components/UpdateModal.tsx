import React from 'react';
import { Download, ExternalLink, Sparkles, X } from 'lucide-react';
import type { UpdateCheckResult } from '../engine/updater';

interface Props {
  update: UpdateCheckResult;
  onClose: () => void;
  onSkipVersion: (version: string) => void;
}

export const UpdateModal: React.FC<Props> = ({ update, onClose, onSkipVersion }) => {
  const downloadHref = update.apkDownloadUrl || update.htmlUrl || '#';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div className="row">
            <Sparkles size={18} color="var(--primary)" />
            <span style={{ fontWeight: 700, fontSize: 16 }}>发现新版本</span>
          </div>
          <button className="btn-icon" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="row wrap" style={{ marginBottom: 12 }}>
          <span className="chip">当前 v{update.currentVersion}</span>
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <span className="chip chip-primary">最新 v{update.latestVersion}</span>
        </div>

        {update.releaseName && (
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{update.releaseName}</div>
        )}

        <div
          style={{
            padding: 12,
            borderRadius: 12,
            background: 'var(--surface-alt)',
            fontSize: 13,
            color: 'var(--text-muted)',
            whiteSpace: 'pre-wrap',
            maxHeight: 220,
            overflowY: 'auto',
            marginBottom: 14,
          }}
        >
          {update.releaseNotes?.trim() || '包含题库修订与体验优化，建议及时更新。'}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <a
            href={downloadHref}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary"
            style={{ width: '100%', textDecoration: 'none' }}
          >
            <Download size={16} /> 下载新版 APK 安装包
          </a>
          {update.htmlUrl && update.htmlUrl !== downloadHref && (
            <a
              href={update.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-soft"
              style={{ width: '100%', textDecoration: 'none' }}
            >
              <ExternalLink size={15} /> 查看 GitHub Release 详情
            </a>
          )}
          <div className="row" style={{ marginTop: 4 }}>
            <button
              className="btn btn-ghost btn-sm"
              style={{ flex: 1 }}
              onClick={() => {
                if (update.latestVersion) onSkipVersion(update.latestVersion);
                onClose();
              }}
            >
              忽略此版本
            </button>
            <button className="btn btn-ghost btn-sm" style={{ flex: 1 }} onClick={onClose}>
              稍后提醒
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
