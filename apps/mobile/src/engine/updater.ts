import { APP_VERSION } from '../config/appInfo';

export interface UpdateCheckResult {
  status: 'update_available' | 'up_to_date' | 'unconfigured' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  htmlUrl?: string;
  apkDownloadUrl?: string;
  errorMessage?: string;
}

export function normalizeVersion(v: string): string {
  return String(v || '')
    .trim()
    .replace(/^[vV]/, '')
    .split('-')[0];
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export async function checkGithubUpdate(repo: string): Promise<UpdateCheckResult> {
  const cleaned = String(repo || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (!cleaned || !cleaned.includes('/')) {
    return {
      status: 'unconfigured',
      currentVersion: APP_VERSION,
      errorMessage: '未配置 GitHub 仓库（格式：owner/repo）',
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;

  try {
    const res = await fetch(`https://api.github.com/repos/${cleaned}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (res.status === 404) {
      return {
        status: 'up_to_date',
        currentVersion: APP_VERSION,
        latestVersion: APP_VERSION,
        releaseName: '暂无已发布的 GitHub Release',
      };
    }

    if (!res.ok) {
      throw new Error(`GitHub 接口返回 ${res.status}`);
    }

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };

    const latestVersion = normalizeVersion(data.tag_name || data.name || '');
    const apkAsset = (data.assets || []).find((a) =>
      String(a.name || '')
        .toLowerCase()
        .endsWith('.apk')
    );

    const hasUpdate = latestVersion ? compareSemver(latestVersion, APP_VERSION) > 0 : false;

    return {
      status: hasUpdate ? 'update_available' : 'up_to_date',
      currentVersion: APP_VERSION,
      latestVersion: latestVersion || APP_VERSION,
      releaseName: data.name || data.tag_name || '',
      releaseNotes: data.body || '',
      publishedAt: data.published_at || '',
      htmlUrl: data.html_url || `https://github.com/${cleaned}/releases`,
      apkDownloadUrl: apkAsset?.browser_download_url || data.html_url || `https://github.com/${cleaned}/releases`,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      errorMessage: err instanceof Error ? err.message : '检查更新失败，请检查网络连接',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
