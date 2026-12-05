import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, LayoutGrid, Lock, RefreshCw, ShieldCheck, User } from 'lucide-react';
import { useStudyStore } from '../store/useStudyStore';

interface Props {
  initialMode?: 'login' | 'register';
  onSuccess: () => void;
  onSkipOffline: () => void;
}

export const LoginPage: React.FC<Props> = ({ initialMode = 'login', onSuccess, onSkipOffline }) => {
  const { login, register, fetchCaptcha } = useStudyStore();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setCaptchaCode('');
    try {
      const data = await fetchCaptcha();
      setCaptchaId(data.captchaId);
      setCaptchaSvg(data.svg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '验证码加载失败，请点击重试');
    } finally {
      setCaptchaLoading(false);
    }
  }, [fetchCaptcha]);

  useEffect(() => {
    if (mode === 'register' && !captchaSvg) {
      loadCaptcha();
    }
  }, [mode, captchaSvg, loadCaptcha]);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setErrorMsg('');
    if (next === 'register' && !captchaSvg) {
      loadCaptcha();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3) {
      setErrorMsg('用户名至少需要 3 个字符');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('密码长度至少需要 6 位');
      return;
    }

    if (mode === 'register') {
      if (password !== confirmPassword) {
        setErrorMsg('两次输入的密码不一致');
        return;
      }
      if (!captchaCode.trim()) {
        setErrorMsg('请输入图形验证码');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await login(trimmedUser, password);
      } else {
        await register(trimmedUser, password, trimmedUser, captchaId, captchaCode.trim());
      }
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失败，请稍后重试');
      if (mode === 'register') {
        loadCaptcha();
      }
    } finally {
      setBusy(false);
    }
  };

  const captchaImgSrc = captchaSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(captchaSvg)}`
    : '';

  return (
    <div className="auth-screen">
      {/* Top Medical Teal Hero Header with Subtle Line-Art */}
      <div className="auth-hero">
        <svg className="auth-hero-art auth-hero-art-left" viewBox="0 0 120 140" fill="none" aria-hidden="true">
          <path d="M28 18v34c0 22 14 36 32 36s32-14 32-36V18" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M20 18h16M84 18h16" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M60 88v20c0 12 10 20 22 20s20-8 20-18" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="102" cy="102" r="10" stroke="#ffffff" strokeWidth="2.2" />
          <circle cx="102" cy="102" r="4" fill="#ffffff" />
        </svg>

        <svg className="auth-hero-art auth-hero-art-right" viewBox="0 0 140 140" fill="none" aria-hidden="true">
          <circle cx="72" cy="70" r="52" stroke="#ffffff" strokeWidth="1.8" />
          <circle cx="72" cy="70" r="44" stroke="#ffffff" strokeWidth="1.2" strokeDasharray="4 4" />
          <circle cx="64" cy="64" r="18" stroke="#ffffff" strokeWidth="1.8" />
          <circle cx="60" cy="60" r="6" fill="#ffffff" fillOpacity="0.6" />
          <ellipse cx="96" cy="88" rx="11" ry="6" transform="rotate(-25 96 88)" stroke="#ffffff" strokeWidth="1.5" />
          <ellipse cx="44" cy="92" rx="8" ry="5" transform="rotate(20 44 92)" stroke="#ffffff" strokeWidth="1.4" />
          <circle cx="96" cy="48" r="5" stroke="#ffffff" strokeWidth="1.4" />
        </svg>

        <div className="auth-brand-badge">随</div>
        <h1 className="auth-brand-title">随题</h1>
        <p className="auth-brand-sub">人体解剖学与组织胚胎学 · 14 大章节</p>
      </div>

      {/* Overlapping Elevated Card */}
      <div className="auth-body">
        <div className="auth-card">
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              账号登录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => switchMode('register')}
            >
              新用户注册
            </button>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="auth-field">
              <User size={18} className="auth-field-icon" />
              <input
                className="auth-input"
                type="text"
                autoComplete="username"
                placeholder={mode === 'login' ? '请输入用户名' : '设置用户名（3-32位）'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>

            <div className="auth-field">
              <Lock size={18} className="auth-field-icon" />
              <input
                className="auth-input"
                type={showPwd ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'login' ? '请输入密码' : '设置密码（至少6位）'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="auth-eye-btn"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? '隐藏密码' : '显示密码'}
              >
                {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {mode === 'register' && (
              <>
                <div className="auth-field">
                  <ShieldCheck size={18} className="auth-field-icon" />
                  <input
                    className="auth-input"
                    type={showPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="确认密码"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>

                <div className="auth-captcha-row">
                  <div className="auth-field" style={{ flex: 1 }}>
                    <LayoutGrid size={17} className="auth-field-icon" />
                    <input
                      className="auth-input"
                      type="text"
                      inputMode="text"
                      maxLength={6}
                      autoComplete="off"
                      placeholder="图形验证码"
                      value={captchaCode}
                      onChange={(e) => setCaptchaCode(e.target.value.toUpperCase())}
                      required
                    />
                  </div>
                  <button
                    type="button"
                    className="auth-captcha-box"
                    onClick={loadCaptcha}
                    disabled={captchaLoading}
                    title="点击刷新验证码"
                  >
                    {captchaImgSrc ? (
                      <img src={captchaImgSrc} alt="图形验证码" className="auth-captcha-img" />
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--primary)' }}>
                        {captchaLoading ? '加载中...' : '点击获取'}
                      </span>
                    )}
                    <span className="auth-captcha-refresh">
                      <RefreshCw size={12} />
                    </span>
                  </button>
                </div>
              </>
            )}

            {errorMsg && <div className="auth-error">{errorMsg}</div>}

            <button className="btn btn-primary auth-submit-btn" type="submit" disabled={busy}>
              {busy
                ? '正在处理...'
                : mode === 'login'
                ? '登录并开启云同步'
                : '注册并开启云同步'}
            </button>

            <button type="button" className="auth-skip-link" onClick={onSkipOffline}>
              <span>暂不登录，先离线刷题</span>
              <ArrowRight size={15} />
            </button>
          </form>
        </div>

        {/* Bottom Feature Pills */}
        <div className="auth-footer-pills">
          <span className="auth-pill">1177 题离线可用</span>
          <span className="auth-pill">艾宾浩斯复习</span>
          <span className="auth-pill">多端云同步</span>
        </div>
      </div>
    </div>
  );
};
