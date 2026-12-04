import crypto from 'node:crypto';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, nStr, rStr, pStr, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, KEY_LEN, {
    N: Number(nStr),
    r: Number(rStr),
    p: Number(pStr),
  });
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function createSession(db, userId, deviceName = 'Android / Web') {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, device_name, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(tokenHash, userId, String(deviceName).slice(0, 80), now, expiresAt, now);
  return { token, expiresAt };
}

export function authenticateBearer(db, authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (token.length < 32) return null;
  const tokenHash = sha256(token);
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.expires_at, u.username, u.display_name, u.daily_goal, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash);
  if (!row) return null;
  if (row.expires_at < now) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, tokenHash);
  return {
    tokenHash,
    user: {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      dailyGoal: row.daily_goal,
      createdAt: row.created_at,
    },
  };
}

export function revokeSession(db, tokenHash) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function validateUsername(username) {
  const trimmed = String(username || '').trim();
  if (trimmed.length < 3 || trimmed.length > 32) {
    return '用户名长度需在 3 到 32 个字符之间';
  }
  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5.-]+$/.test(trimmed)) {
    return '用户名仅支持中英文、数字及 _ . -';
  }
  return null;
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    return '密码长度需在 6 到 128 个字符之间';
  }
  return null;
}
