const VALID_QKEY = /^[123]:\d{1,4}$/;
const VALID_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function pullUserData(db, userId, since = 0) {
  const sinceNum = Number.isFinite(Number(since)) ? Math.max(0, Number(since)) : 0;

  const qRows = db
    .prepare(
      `SELECT question_key, attempts, wrong_count, streak, last_result, last_answer,
              last_answered_at, srs_ease, srs_interval, srs_reps, srs_next_review,
              is_favorite, note, updated_at
       FROM question_states
       WHERE user_id = ? AND updated_at > ?
       ORDER BY updated_at ASC`
    )
    .all(userId, sinceNum);

  const examRows = db
    .prepare(
      `SELECT id, title, category_id, total, correct, score, duration_sec, payload_json, created_at
       FROM exam_records
       WHERE user_id = ? AND created_at > ?
       ORDER BY created_at DESC
       LIMIT 200`
    )
    .all(userId, sinceNum);

  const logRows = db
    .prepare(
      `SELECT day, answered, correct, duration_sec, updated_at
       FROM study_logs
       WHERE user_id = ? AND updated_at > ?
       ORDER BY day ASC`
    )
    .all(userId, sinceNum);

  return {
    serverTime: Date.now(),
    questionStates: qRows.map((r) => ({
      key: r.question_key,
      attempts: r.attempts,
      wrongCount: r.wrong_count,
      streak: r.streak,
      lastResult: r.last_result,
      lastAnswer: r.last_answer ? JSON.parse(r.last_answer) : null,
      lastAnsweredAt: r.last_answered_at,
      srs: {
        ease: r.srs_ease,
        interval: r.srs_interval,
        reps: r.srs_reps,
        nextReview: r.srs_next_review,
      },
      isFavorite: Boolean(r.is_favorite),
      note: r.note || '',
      updatedAt: r.updated_at,
    })),
    examRecords: examRows.map((r) => ({
      id: r.id,
      title: r.title,
      categoryId: r.category_id,
      total: r.total,
      correct: r.correct,
      score: r.score,
      durationSec: r.duration_sec,
      details: JSON.parse(r.payload_json),
      createdAt: r.created_at,
    })),
    studyLogs: logRows.map((r) => ({
      day: r.day,
      answered: r.answered,
      correct: r.correct,
      durationSec: r.duration_sec,
      updatedAt: r.updated_at,
    })),
  };
}

export function pushUserData(db, userId, payload) {
  const now = Date.now();
  const questionStates = Array.isArray(payload?.questionStates) ? payload.questionStates.slice(0, 2000) : [];
  const examRecords = Array.isArray(payload?.examRecords) ? payload.examRecords.slice(0, 100) : [];
  const studyLogs = Array.isArray(payload?.studyLogs) ? payload.studyLogs.slice(0, 400) : [];

  const getExistingQ = db.prepare(
    'SELECT * FROM question_states WHERE user_id = ? AND question_key = ?'
  );
  const upsertQ = db.prepare(`
    INSERT INTO question_states (
      user_id, question_key, attempts, wrong_count, streak, last_result, last_answer,
      last_answered_at, srs_ease, srs_interval, srs_reps, srs_next_review,
      is_favorite, note, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, question_key) DO UPDATE SET
      attempts = excluded.attempts,
      wrong_count = excluded.wrong_count,
      streak = excluded.streak,
      last_result = excluded.last_result,
      last_answer = excluded.last_answer,
      last_answered_at = excluded.last_answered_at,
      srs_ease = excluded.srs_ease,
      srs_interval = excluded.srs_interval,
      srs_reps = excluded.srs_reps,
      srs_next_review = excluded.srs_next_review,
      is_favorite = excluded.is_favorite,
      note = excluded.note,
      updated_at = excluded.updated_at
  `);

  const upsertExam = db.prepare(`
    INSERT OR IGNORE INTO exam_records (
      id, user_id, title, category_id, total, correct, score, duration_sec, payload_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const getExistingLog = db.prepare('SELECT * FROM study_logs WHERE user_id = ? AND day = ?');
  const upsertLog = db.prepare(`
    INSERT INTO study_logs (user_id, day, answered, correct, duration_sec, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, day) DO UPDATE SET
      answered = excluded.answered,
      correct = excluded.correct,
      duration_sec = excluded.duration_sec,
      updated_at = excluded.updated_at
  `);

  let acceptedQuestions = 0;
  let acceptedExams = 0;
  let acceptedLogs = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const item of questionStates) {
      if (!item || typeof item.key !== 'string' || !VALID_QKEY.test(item.key)) continue;
      const incomingUpd = Number(item.updatedAt) || now;
      const existing = getExistingQ.get(userId, item.key);
      if (existing && existing.updated_at > incomingUpd) {
        // Keep newer server state, but still merge monotonic counters if needed
        continue;
      }
      const attempts = Math.max(Number(item.attempts) || 0, existing?.attempts || 0);
      const wrongCount = Math.max(Number(item.wrongCount) || 0, existing?.wrong_count || 0);
      const streak = Math.max(0, Number(item.streak) || 0);
      const srs = item.srs || {};
      const lastAnswerJson = item.lastAnswer != null ? JSON.stringify(item.lastAnswer) : null;
      upsertQ.run(
        userId,
        item.key,
        attempts,
        wrongCount,
        streak,
        item.lastResult ? String(item.lastResult).slice(0, 16) : null,
        lastAnswerJson,
        Number(item.lastAnsweredAt) || null,
        Number.isFinite(Number(srs.ease)) ? Number(srs.ease) : 2.5,
        Number.isFinite(Number(srs.interval)) ? Number(srs.interval) : 0,
        Number.isFinite(Number(srs.reps)) ? Number(srs.reps) : 0,
        Number.isFinite(Number(srs.nextReview)) ? Number(srs.nextReview) : 0,
        item.isFavorite ? 1 : 0,
        typeof item.note === 'string' ? item.note.slice(0, 4000) : '',
        Math.max(incomingUpd, now)
      );
      acceptedQuestions++;
    }

    for (const ex of examRecords) {
      if (!ex || typeof ex.id !== 'string' || ex.id.length < 4 || ex.id.length > 64) continue;
      const res = upsertExam.run(
        ex.id,
        userId,
        String(ex.title || '模拟考试').slice(0, 100),
        ex.categoryId ? String(ex.categoryId).slice(0, 40) : null,
        Math.max(0, Number(ex.total) || 0),
        Math.max(0, Number(ex.correct) || 0),
        Number.isFinite(Number(ex.score)) ? Number(ex.score) : 0,
        Math.max(0, Number(ex.durationSec) || 0),
        JSON.stringify(ex.details || {}),
        Number(ex.createdAt) || now
      );
      if (res.changes > 0) acceptedExams++;
    }

    for (const log of studyLogs) {
      if (!log || typeof log.day !== 'string' || !VALID_DAY.test(log.day)) continue;
      const existing = getExistingLog.get(userId, log.day);
      const answered = Math.max(Number(log.answered) || 0, existing?.answered || 0);
      const correct = Math.max(Number(log.correct) || 0, existing?.correct || 0);
      const durationSec = Math.max(Number(log.durationSec) || 0, existing?.duration_sec || 0);
      upsertLog.run(userId, log.day, answered, Math.min(correct, answered), durationSec, now);
      acceptedLogs++;
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    serverTime: now,
    accepted: {
      questionStates: acceptedQuestions,
      examRecords: acceptedExams,
      studyLogs: acceptedLogs,
    },
  };
}
