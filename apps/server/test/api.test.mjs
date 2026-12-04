import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApiServer } from '../src/server.mjs';

describe('Suiti v3 API', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApiServer({ dbPath: ':memory:', allowedOrigins: ['*'] });
    server = app.server;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const api = async (path, { method = 'GET', token, body } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, data: json };
  };

  it('health check works without auth', async () => {
    const r = await api('/api/v1/health');
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.version, '3.0.0');
  });

  it('registers, logs in, updates profile, syncs questions/exams/logs, and isolates users', async () => {
    const reg = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { username: 'med_student', password: 'password123', displayName: '解剖学霸' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    const token1 = reg.data.token;

    // Duplicate registration blocked
    const dup = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { username: 'med_student', password: 'password123' },
    });
    assert.equal(dup.status, 409);

    // Update profile
    const prof = await api('/api/v1/auth/profile', {
      method: 'PATCH',
      token: token1,
      body: { dailyGoal: 50, displayName: '临床萌新' },
    });
    assert.equal(prof.status, 200);
    assert.equal(prof.data.user.dailyGoal, 50);

    // Push sync data from device A
    const now = Date.now();
    const push = await api('/api/v1/sync/push', {
      method: 'POST',
      token: token1,
      body: {
        questionStates: [
          {
            key: '3:146',
            attempts: 2,
            wrongCount: 1,
            streak: 1,
            lastResult: 'correct',
            lastAnsweredAt: now,
            srs: { ease: 2.5, interval: 1, reps: 1, nextReview: now + 86400000 },
            isFavorite: true,
            note: 'A为I型肺泡细胞，B-F待核验',
            updatedAt: now,
          },
        ],
        examRecords: [
          {
            id: 'exam-001',
            title: '神经系统模拟考',
            categoryId: 'nervous',
            total: 20,
            correct: 18,
            score: 90,
            durationSec: 420,
            details: { answers: {} },
            createdAt: now,
          },
        ],
        studyLogs: [{ day: '2026-12-04', answered: 25, correct: 22, durationSec: 600 }],
      },
    });
    assert.equal(push.status, 200);
    assert.equal(push.data.accepted.questionStates, 1);
    assert.equal(push.data.accepted.examRecords, 1);
    assert.equal(push.data.accepted.studyLogs, 1);

    // Login from device B and pull
    const login = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { username: 'med_student', password: 'password123', deviceName: 'Pixel Android 8' },
    });
    assert.equal(login.status, 200);
    const token2 = login.data.token;

    const pull = await api('/api/v1/sync/pull', {
      method: 'POST',
      token: token2,
      body: { since: 0 },
    });
    assert.equal(pull.status, 200);
    assert.equal(pull.data.questionStates.length, 1);
    assert.equal(pull.data.questionStates[0].isFavorite, true);
    assert.equal(pull.data.questionStates[0].note, 'A为I型肺泡细胞，B-F待核验');
    assert.equal(pull.data.examRecords.length, 1);
    assert.equal(pull.data.studyLogs[0].answered, 25);

    // Register another user and verify strict isolation
    const reg2 = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { username: 'other_user', password: 'password456' },
    });
    const pullOther = await api('/api/v1/sync/pull', {
      method: 'POST',
      token: reg2.data.token,
      body: { since: 0 },
    });
    assert.equal(pullOther.data.questionStates.length, 0);
    assert.equal(pullOther.data.examRecords.length, 0);

    // Logout revokes token1 only
    await api('/api/v1/auth/logout', { method: 'POST', token: token1 });
    const meAfterLogout = await api('/api/v1/auth/me', { token: token1 });
    assert.equal(meAfterLogout.status, 401);
    const meDevice2 = await api('/api/v1/auth/me', { token: token2 });
    assert.equal(meDevice2.status, 200);
  });
});
