import http from 'node:http';
import crypto from 'node:crypto';
import { openDatabase } from './db.mjs';
import {
  authenticateBearer,
  createSession,
  hashPassword,
  revokeSession,
  validatePassword,
  validateUsername,
  verifyPassword,
} from './auth.mjs';
import { pullUserData, pushUserData } from './sync.mjs';

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const CAPTCHA_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function createCaptchaStore() {
  const store = new Map();
  const generate = () => {
    const now = Date.now();
    for (const [k, v] of store.entries()) {
      if (v.exp < now) store.delete(k);
    }
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CAPTCHA_ALPHABET[crypto.randomInt(CAPTCHA_ALPHABET.length)];
    }
    const captchaId = crypto.randomBytes(12).toString('hex');
    store.set(captchaId, { code, exp: now + CAPTCHA_TTL_MS });
    const colors = ['#0f766e', '#115e59', '#0369a1', '#334155', '#047857'];
    const chars = [...code]
      .map((ch, idx) => {
        const x = 16 + idx * 24 + crypto.randomInt(5);
        const y = 28 + crypto.randomInt(7);
        const rot = crypto.randomInt(33) - 16;
        const c = colors[crypto.randomInt(colors.length)];
        return `<text x="${x}" y="${y}" fill="${c}" font-family="monospace,sans-serif" font-size="23" font-weight="800" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
      })
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 44" width="120" height="44"><rect width="120" height="44" rx="8" fill="#e6f4f1"/>${chars}</svg>`;
    return { captchaId, svg, expiresIn: 300, _code: code };
  };
  const verify = (captchaId, captchaCode) => {
    if (!captchaId || !captchaCode) return '请输入图形验证码';
    const entry = store.get(String(captchaId).trim());
    store.delete(String(captchaId).trim());
    if (!entry || entry.exp < Date.now()) return '验证码已失效，请点击图片刷新';
    if (String(captchaCode).trim().toUpperCase() !== entry.code) return '图形验证码不正确，请重新输入';
    return null;
  };
  return { generate, verify };
}

function createRateLimiter(maxHits, windowMs) {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxHits) return false;
    list.push(now);
    buckets.set(key, list);
    return true;
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('无效的 JSON 请求体'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data, origin) {
  const body = JSON.stringify(data);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, OPTIONS';
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(body);
}

export function createApiServer({ dbPath = ':memory:', allowedOrigins = ['*'] } = {}) {
  const db = openDatabase(dbPath);
  const authRateLimit = createRateLimiter(20, 60 * 1000);
  const captcha = createCaptchaStore();

  const resolveCorsOrigin = (req) => {
    const reqOrigin = req.headers.origin;
    if (!reqOrigin) return allowedOrigins.includes('*') ? '*' : null;
    if (allowedOrigins.includes('*') || allowedOrigins.includes(reqOrigin)) return reqOrigin;
    return null;
  };

  const server = http.createServer(async (req, res) => {
    const corsOrigin = resolveCorsOrigin(req);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...(corsOrigin
          ? {
              'Access-Control-Allow-Origin': corsOrigin,
              'Access-Control-Allow-Headers': 'Content-Type, Authorization',
              'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
              'Access-Control-Max-Age': '86400',
            }
          : {}),
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;
    const method = req.method || 'GET';
    const clientIp = req.headers['x-real-ip'] || req.socket.remoteAddress || 'unknown';

    try {
      if (method === 'GET' && pathname === '/api/v1/health') {
        return sendJson(res, 200, { ok: true, version: '3.3.0', time: Date.now() }, corsOrigin);
      }

      if (method === 'GET' && pathname === '/api/v1/auth/captcha') {
        const { captchaId, svg, expiresIn } = captcha.generate();
        return sendJson(res, 200, { captchaId, svg, expiresIn }, corsOrigin);
      }

      if (method === 'POST' && pathname === '/api/v1/auth/register') {
        if (!authRateLimit(`reg:${clientIp}`)) {
          return sendJson(res, 429, { error: '操作过于频繁，请稍后再试' }, corsOrigin);
        }
        const body = await readJsonBody(req);
        const capErr = captcha.verify(body.captchaId, body.captchaCode);
        if (capErr) return sendJson(res, 400, { error: capErr }, corsOrigin);
        const uErr = validateUsername(body.username);
        if (uErr) return sendJson(res, 400, { error: uErr }, corsOrigin);
        const pErr = validatePassword(body.password);
        if (pErr) return sendJson(res, 400, { error: pErr }, corsOrigin);

        const username = String(body.username).trim();
        const displayName = String(body.displayName || username).trim().slice(0, 32) || username;
        const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
        if (exists) {
          return sendJson(res, 409, { error: '该用户名已被注册' }, corsOrigin);
        }
        const now = Date.now();
        const pwHash = hashPassword(body.password);
        const info = db
          .prepare(
            'INSERT INTO users (username, display_name, password_hash, daily_goal, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(username, displayName, pwHash, 30, now, now);
        const userId = Number(info.lastInsertRowid);
        const session = createSession(db, userId, body.deviceName || 'Android / Web');
        return sendJson(
          res,
          201,
          {
            token: session.token,
            expiresAt: session.expiresAt,
            user: { id: userId, username, displayName, dailyGoal: 30, createdAt: now },
          },
          corsOrigin
        );
      }

      if (method === 'POST' && pathname === '/api/v1/auth/login') {
        if (!authRateLimit(`login:${clientIp}`)) {
          return sendJson(res, 429, { error: '登录尝试过多，请稍后再试' }, corsOrigin);
        }
        const body = await readJsonBody(req);
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        const userRow = db
          .prepare(
            'SELECT id, username, display_name, password_hash, daily_goal, created_at FROM users WHERE username = ?'
          )
          .get(username);
        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
          return sendJson(res, 401, { error: '用户名或密码错误' }, corsOrigin);
        }
        const session = createSession(db, userRow.id, body.deviceName || 'Android / Web');
        return sendJson(
          res,
          200,
          {
            token: session.token,
            expiresAt: session.expiresAt,
            user: {
              id: userRow.id,
              username: userRow.username,
              displayName: userRow.display_name,
              dailyGoal: userRow.daily_goal,
              createdAt: userRow.created_at,
            },
          },
          corsOrigin
        );
      }

      // Authenticated routes below
      const auth = authenticateBearer(db, req.headers.authorization);
      if (!auth) {
        return sendJson(res, 401, { error: '未登录或会话已过期' }, corsOrigin);
      }

      if (method === 'GET' && pathname === '/api/v1/auth/me') {
        return sendJson(res, 200, { user: auth.user }, corsOrigin);
      }

      if (method === 'POST' && pathname === '/api/v1/auth/logout') {
        revokeSession(db, auth.tokenHash);
        return sendJson(res, 200, { ok: true }, corsOrigin);
      }

      if (method === 'PATCH' && pathname === '/api/v1/auth/profile') {
        const body = await readJsonBody(req);
        const displayName =
          body.displayName != null
            ? String(body.displayName).trim().slice(0, 32) || auth.user.displayName
            : auth.user.displayName;
        const dailyGoal =
          body.dailyGoal != null
            ? Math.min(500, Math.max(5, Math.round(Number(body.dailyGoal) || 30)))
            : auth.user.dailyGoal;
        db.prepare('UPDATE users SET display_name = ?, daily_goal = ?, updated_at = ? WHERE id = ?').run(
          displayName,
          dailyGoal,
          Date.now(),
          auth.user.id
        );
        return sendJson(
          res,
          200,
          { user: { ...auth.user, displayName, dailyGoal } },
          corsOrigin
        );
      }

      if (method === 'POST' && pathname === '/api/v1/auth/password') {
        const body = await readJsonBody(req);
        const pErr = validatePassword(body.newPassword);
        if (pErr) return sendJson(res, 400, { error: pErr }, corsOrigin);
        const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(auth.user.id);
        if (!row || !verifyPassword(String(body.currentPassword || ''), row.password_hash)) {
          return sendJson(res, 400, { error: '当前密码不正确' }, corsOrigin);
        }
        const newHash = hashPassword(body.newPassword);
        db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
          newHash,
          Date.now(),
          auth.user.id
        );
        return sendJson(res, 200, { ok: true }, corsOrigin);
      }

      if (method === 'POST' && pathname === '/api/v1/sync/pull') {
        const body = await readJsonBody(req);
        const data = pullUserData(db, auth.user.id, body.since || 0);
        return sendJson(res, 200, data, corsOrigin);
      }

      if (method === 'POST' && pathname === '/api/v1/sync/push') {
        const body = await readJsonBody(req);
        const result = pushUserData(db, auth.user.id, body);
        return sendJson(res, 200, result, corsOrigin);
      }

      return sendJson(res, 404, { error: '接口不存在' }, corsOrigin);
    } catch (err) {
      const status = err?.status || 500;
      return sendJson(res, status, { error: status === 500 ? '服务器内部错误' : err.message }, corsOrigin);
    }
  });

  return { server, db };
}
