import React, { useMemo, useRef, useState } from 'react';
import { Cloud, Download, LogOut, Moon, RefreshCw, Sparkles, Sun, Upload, User } from 'lucide-react';
import { useStudyStore } from '../store/useStudyStore';
import { APP_VERSION, DEFAULT_GITHUB_REPO } from '../config/appInfo';
import { checkGithubUpdate, type UpdateCheckResult } from '../engine/updater';
import { UpdateModal } from '../components/UpdateModal';

export const StatsProfilePage: React.FC = () => {
  const {
    manifest,
    questions,
    states,
    exams,
    logs,
    session,
    settings,
    syncStatus,
    updateSettings,
    login,
    register,
    logout,
    syncNow,
    exportBackup,
    importBackup,
  } = useStudyStore();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');
  const [updateModal, setUpdateModal] = useState<UpdateCheckResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleManualUpdateCheck = async () => {
    const repo = settings.githubRepo || DEFAULT_GITHUB_REPO;
    setCheckingUpdate(true);
    setUpdateMsg('');
    const res = await checkGithubUpdate(repo);
    setCheckingUpdate(false);
    if (res.status === 'update_available') {
      setUpdateMsg(`发现新版本 v${res.latestVersion}`);
      setUpdateModal(res);
    } else if (res.status === 'up_to_date') {
      setUpdateMsg(`当前 v${res.currentVersion} 已是最新版本`);
    } else {
      setUpdateMsg(res.errorMessage || '检查更新失败');
    }
  };

  // 30-day heatmap
  const heatmapDays = useMemo(() => {
    const days: { day: string; label: string; count: number; level: string }[] = [];
    const now = new Date();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dayNum = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${dayNum}`;
      const count = logs[key]?.answered || 0;
      const level =
        count === 0 ? '' : count < 10 ? 'l1' : count < 25 ? 'l2' : count < 50 ? 'l3' : 'l4';
      days.push({ day: key, label: `${d.getDate()}`, count, level });
    }
    return days;
  }, [logs]);

  // 13-system mastery & accuracy ranking (weakest first if attempted)
  const categoryStats = useMemo(() => {
    return (manifest?.categories || []).map((cat) => {
      const qs = questions.filter((q) => q.categoryId === cat.id);
      let attempts = 0;
      let wrong = 0;
      let practiced = 0;
      for (const q of qs) {
        const st = states[q.key];
        if (st && st.attempts > 0) {
          practiced++;
          attempts += st.attempts;
          wrong += st.wrongCount;
        }
      }
      const accuracy = attempts > 0 ? Math.max(0, Math.round(((attempts - wrong) / attempts) * 100)) : null;
      return { ...cat, practiced, attempts, wrong, accuracy };
    });
  }, [manifest, questions, states]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg('');
    setBusy(true);
    try {
      if (authMode === 'login') {
        await login(username, password);
        setAuthMsg('登录并同步成功');
      } else {
        await register(username, password, displayName || username);
        setAuthMsg('注册并同步成功');
      }
      setPassword('');
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = () => {
    const json = exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `suiti-v3-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = importBackup(text);
      setAuthMsg(`导入成功：恢复 ${res.importedStates} 条做题状态、${res.importedExams} 条考试记录`);
    } catch {
      setAuthMsg('导入失败：JSON 文件格式不正确');
    }
    e.target.value = '';
  };

  return (
    <div>
      {/* Account & Cloud Sync */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div className="row">
            <Cloud size={18} color="var(--primary)" />
            <span style={{ fontWeight: 700 }}>账号与云端增量同步（v3 全新后端）</span>
          </div>
          {session && (
            <button className="btn btn-ghost btn-sm" onClick={logout}>
              <LogOut size={14} /> 退出
            </button>
          )}
        </div>

        {session ? (
          <div>
            <div className="row-between wrap" style={{ marginBottom: 10 }}>
              <div className="row">
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: 'var(--primary-soft)',
                    color: 'var(--primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <User size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700 }}>{session.user.displayName}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{session.user.username}</div>
                </div>
              </div>
              <button
                className="btn btn-primary btn-sm"
                disabled={syncStatus.state === 'syncing'}
                onClick={syncNow}
              >
                <RefreshCw size={14} /> {syncStatus.state === 'syncing' ? '同步中...' : '立即云同步'}
              </button>
            </div>
            {syncStatus.message && (
              <div style={{ fontSize: 12, color: syncStatus.state === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
                状态：{syncStatus.message}
                {syncStatus.lastSyncedAt
                  ? `（上次同步：${new Date(syncStatus.lastSyncedAt).toLocaleTimeString()}）`
                  : ''}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row">
              <button
                type="button"
                className={`filter-pill ${authMode === 'login' ? 'active' : ''}`}
                onClick={() => setAuthMode('login')}
              >
                账号登录
              </button>
              <button
                type="button"
                className={`filter-pill ${authMode === 'register' ? 'active' : ''}`}
                onClick={() => setAuthMode('register')}
              >
                新用户注册
              </button>
            </div>
            <input
              className="input"
              placeholder="用户名（3-32位中英文/数字）"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            {authMode === 'register' && (
              <input
                className="input"
                placeholder="昵称（选填）"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            )}
            <input
              className="input"
              type="password"
              placeholder="密码（至少 6 位）"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? '处理中...' : authMode === 'login' ? '登录并同步' : '注册并开启云同步'}
            </button>
          </form>
        )}

        {authMsg && (
          <div style={{ marginTop: 8, fontSize: 13, color: 'var(--primary)', fontWeight: 600 }}>
            {authMsg}
          </div>
        )}
      </div>

      {/* 30-Day Heatmap */}
      <div className="card">
        <div className="row-between">
          <span style={{ fontWeight: 700 }}>近 30 天学习热力图</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            累计答题 {Object.values(logs).reduce((acc, l) => acc + l.answered, 0)} 次
          </span>
        </div>
        <div className="heatmap-grid">
          {heatmapDays.map((d) => (
            <div
              key={d.day}
              className={`heatmap-cell ${d.level}`}
              title={`${d.day}：刷题 ${d.count} 题`}
            >
              {d.label}
            </div>
          ))}
        </div>
      </div>

      {/* 13 Systems Accuracy & Mastery */}
      <div className="card">
        <div style={{ fontWeight: 700, marginBottom: 10 }}>14 大章节掌握度与薄弱点分析</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {categoryStats.map((c) => {
            const pct = c.count > 0 ? Math.round((c.practiced / c.count) * 100) : 0;
            return (
              <div key={c.id}>
                <div className="row-between" style={{ fontSize: 13, marginBottom: 4 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="cat-dot" style={{ background: c.color }} />
                    <span style={{ fontWeight: 600 }}>{c.name}</span>
                  </div>
                  <div className="row" style={{ gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                    <span>已刷 {c.practiced}/{c.count}</span>
                    {c.accuracy !== null && (
                      <span
                        className={`chip ${
                          c.accuracy >= 80 ? 'chip-success' : c.accuracy >= 60 ? 'chip-warn' : 'chip-danger'
                        }`}
                      >
                        正确率 {c.accuracy}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: `${pct}%`, background: c.color }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Exam Records */}
      {exams.length > 0 && (
        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 10 }}>最近模拟考记录</div>
          {exams.slice(0, 6).map((ex) => (
            <div
              key={ex.id}
              className="row-between"
              style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{ex.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {new Date(ex.createdAt).toLocaleString()} · 对 {ex.correct}/{ex.total}
                </div>
              </div>
              <span className={`chip ${ex.score >= 60 ? 'chip-success' : 'chip-danger'}`}>
                {ex.score} 分
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Preferences & Local Backup */}
      <div className="card">
        <div style={{ fontWeight: 700, marginBottom: 12 }}>偏好设置与离线备份</div>

        <div className="row-between" style={{ marginBottom: 12 }}>
          <span style={{ fontSize: 14 }}>外观主题</span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => updateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })}
          >
            {settings.theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            {settings.theme === 'light' ? '切换深色模式' : '切换浅色模式'}
          </button>
        </div>

        <div className="row-between" style={{ marginBottom: 12 }}>
          <span style={{ fontSize: 14 }}>字体大小</span>
          <div className="row" style={{ gap: 6 }}>
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                className={`filter-pill ${settings.fontSize === sz ? 'active' : ''}`}
                onClick={() => updateSettings({ fontSize: sz })}
              >
                {sz === 'sm' ? '小' : sz === 'md' ? '标准' : '大'}
              </button>
            ))}
          </div>
        </div>

        <div className="row-between" style={{ marginBottom: 12 }}>
          <span style={{ fontSize: 14 }}>每日目标题数</span>
          <input
            className="input"
            type="number"
            min={5}
            max={500}
            style={{ width: 90, padding: '6px 10px' }}
            value={settings.dailyGoal}
            onChange={(e) => updateSettings({ dailyGoal: Math.max(5, Number(e.target.value) || 30) })}
          />
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 13, marginBottom: 4 }}>云同步后端地址（留空使用当前域名，安卓端填写服务器 URL）</div>
          <input
            className="input"
            placeholder="例如：https://api.example.com 或 http://127.0.0.1:8787"
            value={settings.apiBase}
            onChange={(e) => updateSettings({ apiBase: e.target.value.trim() })}
          />
        </div>

        <div style={{ marginBottom: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div className="row-between" style={{ marginBottom: 8 }}>
            <div className="row" style={{ gap: 6 }}>
              <Sparkles size={16} color="var(--primary)" />
              <span style={{ fontWeight: 700, fontSize: 14 }}>云端更新检测（GitHub）</span>
            </div>
            <span className="chip chip-primary">v{APP_VERSION}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
            每次打开软件自动检查 GitHub 最新 Release
          </div>
          <div className="row" style={{ marginBottom: 8 }}>
            <input
              className="input"
              placeholder="GitHub 仓库（owner/repo）"
              value={settings.githubRepo}
              onChange={(e) => updateSettings({ githubRepo: e.target.value.trim(), skippedVersion: '' })}
            />
            <button
              className="btn btn-soft btn-sm"
              disabled={checkingUpdate}
              onClick={handleManualUpdateCheck}
            >
              <RefreshCw size={14} /> {checkingUpdate ? '检测中...' : '检查更新'}
            </button>
          </div>
          {updateMsg && (
            <div style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 600 }}>{updateMsg}</div>
          )}
        </div>

        <div className="row wrap">
          <button className="btn btn-soft btn-sm" onClick={handleDownloadBackup}>
            <Download size={14} /> 导出本地 JSON 备份
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} /> 导入 JSON 备份
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
        </div>
      </div>
      {updateModal && (
        <UpdateModal
          update={updateModal}
          onClose={() => setUpdateModal(null)}
          onSkipVersion={(v) => updateSettings({ skippedVersion: v })}
        />
      )}
    </div>
  );
};
