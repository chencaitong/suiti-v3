import React, { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BarChart3, BookMarked, Compass, LogIn, Moon, Search, Sun } from 'lucide-react';
import type { StudySessionConfig } from './types';
import { StudyProvider, useStudyStore } from './store/useStudyStore';
import { HomePage } from './pages/HomePage';
import { SearchPage } from './pages/SearchPage';
import { ReviewHubPage } from './pages/ReviewHubPage';
import { StatsProfilePage } from './pages/StatsProfilePage';
import { StudySessionPage } from './pages/StudySessionPage';
import { ExamPage } from './pages/ExamPage';
import { LoginPage } from './pages/LoginPage';
import { UpdateModal } from './components/UpdateModal';
import { checkGithubUpdate, type UpdateCheckResult } from './engine/updater';
import { DEFAULT_GITHUB_REPO } from './config/appInfo';

type TabId = 'home' | 'search' | 'review' | 'stats';

const Shell: React.FC = () => {
  const { loading, loadError, session, settings, updateSettings, dueKeys } = useStudyStore();
  const [tab, setTab] = useState<TabId>('home');
  const [activeSession, setActiveSession] = useState<StudySessionConfig | null>(null);
  const [examCategory, setExamCategory] = useState<string | null | undefined>(undefined);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [showAuthScreen, setShowAuthScreen] = useState<boolean>(() => {
    try {
      const hasSession = Boolean(localStorage.getItem('suiti_v3_session') && localStorage.getItem('suiti_v3_session') !== 'null');
      const skipped = localStorage.getItem('suiti_v3_guest_skipped') === '1';
      return !hasSession && !skipped;
    } catch {
      return false;
    }
  });
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');

  // Auto-check GitHub Releases on every app launch
  useEffect(() => {
    const repo = settings.githubRepo || DEFAULT_GITHUB_REPO;
    if (!repo) return;
    let cancelled = false;
    checkGithubUpdate(repo).then((res) => {
      if (cancelled) return;
      if (
        res.status === 'update_available' &&
        res.latestVersion &&
        res.latestVersion !== settings.skippedVersion
      ) {
        setAvailableUpdate(res);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Android 8+ hardware back button support via Capacitor
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapApp.addListener('backButton', () => {
      if (activeSession) {
        setActiveSession(null);
      } else if (examCategory !== undefined) {
        setExamCategory(undefined);
      } else if (tab !== 'home') {
        setTab('home');
      } else {
        CapApp.exitApp();
      }
    });
    return () => {
      listener.then((h) => h.remove());
    };
  }, [activeSession, examCategory, tab]);

  if (loading) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
        正在加载 1177 道解剖学题库...
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ padding: 36, textAlign: 'center', color: 'var(--danger)' }}>
        题库加载失败：{loadError}
      </div>
    );
  }

  if (showAuthScreen && !session) {
    return (
      <>
        <LoginPage
          initialMode={authInitialMode}
          onSuccess={() => setShowAuthScreen(false)}
          onSkipOffline={() => {
            try {
              localStorage.setItem('suiti_v3_guest_skipped', '1');
            } catch {
              // ignore
            }
            setShowAuthScreen(false);
          }}
        />
        {availableUpdate && (
          <UpdateModal
            update={availableUpdate}
            onClose={() => setAvailableUpdate(null)}
            onSkipVersion={(v) => updateSettings({ skippedVersion: v })}
          />
        )}
      </>
    );
  }

  const inOverlay = activeSession !== null || examCategory !== undefined;

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand" style={{ cursor: 'pointer' }} onClick={() => { setActiveSession(null); setExamCategory(undefined); setTab('home'); }}>
            <div className="brand-mark">随</div>
            <div>
              <div className="brand-title">随题 v3</div>
              <div className="brand-sub">人体解剖学与组织胚胎学 · 14 章节</div>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {!session && (
              <button
                className="btn btn-soft btn-sm"
                onClick={() => {
                  setAuthInitialMode('login');
                  setShowAuthScreen(true);
                }}
              >
                <LogIn size={14} /> 登录
              </button>
            )}
            <button
              className="btn-icon"
              onClick={() => updateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })}
              title="切换深浅色主题"
            >
              {settings.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        {activeSession ? (
          <StudySessionPage config={activeSession} onExit={() => setActiveSession(null)} />
        ) : examCategory !== undefined ? (
          <ExamPage
            initialCategoryId={examCategory || undefined}
            onExit={() => setExamCategory(undefined)}
          />
        ) : tab === 'home' ? (
          <HomePage
            onStartSession={(cfg) => setActiveSession(cfg)}
            onOpenExam={(catId) => setExamCategory(catId || null)}
          />
        ) : tab === 'search' ? (
          <SearchPage />
        ) : tab === 'review' ? (
          <ReviewHubPage onStartSession={(cfg) => setActiveSession(cfg)} />
        ) : (
          <StatsProfilePage
            onOpenAuth={(mode) => {
              setAuthInitialMode(mode);
              setShowAuthScreen(true);
            }}
          />
        )}
      </main>

      {!inOverlay && (
        <nav className="bottom-nav">
          <button className={`nav-item ${tab === 'home' ? 'active' : ''}`} onClick={() => setTab('home')}>
            <Compass size={20} />
            <span>学习</span>
          </button>
          <button className={`nav-item ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>
            <Search size={20} />
            <span>搜题</span>
          </button>
          <button className={`nav-item ${tab === 'review' ? 'active' : ''}`} onClick={() => setTab('review')}>
            <BookMarked size={20} />
            <span>复习{dueKeys.length > 0 ? `(${dueKeys.length})` : ''}</span>
          </button>
          <button className={`nav-item ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>
            <BarChart3 size={20} />
            <span>看板</span>
          </button>
        </nav>
      )}
      {availableUpdate && (
        <UpdateModal
          update={availableUpdate}
          onClose={() => setAvailableUpdate(null)}
          onSkipVersion={(v) => updateSettings({ skippedVersion: v })}
        />
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <StudyProvider>
    <Shell />
  </StudyProvider>
);

export default App;
