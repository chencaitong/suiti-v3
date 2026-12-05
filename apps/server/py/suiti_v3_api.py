#!/usr/bin/env python3
"""Suiti v3 Account & Incremental Cloud Sync API (Python 3.8+ stdlib + SQLite WAL)."""

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

HOST = os.environ.get("SUITI_HOST", "127.0.0.1")
PORT = int(os.environ.get("SUITI_PORT", "8787"))
DB_PATH = os.environ.get("SUITI_DB_PATH", "/var/lib/suiti-v3/suiti-v3.sqlite3")
ALLOWED_ORIGINS = [
    s.strip() for s in os.environ.get("SUITI_ORIGINS", "*").split(",") if s.strip()
]

MAX_BODY_BYTES = 2 * 1024 * 1024
SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
CAPTCHA_TTL_MS = 5 * 60 * 1000
CAPTCHA_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
VALID_QKEY = re.compile(r"^[123]:\d{1,4}$")
VALID_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
VALID_USERNAME = re.compile(r"^[a-zA-Z0-9_\u4e00-\u9fa5.-]{3,32}$")

DB_LOCK = threading.Lock()
RATE_LOCK = threading.Lock()
RATE_BUCKETS = {}
CAPTCHA_LOCK = threading.Lock()
CAPTCHA_STORE = {}


def generate_captcha():
    now = now_ms()
    code = "".join(secrets.choice(CAPTCHA_ALPHABET) for _ in range(4))
    cid = secrets.token_hex(12)
    with CAPTCHA_LOCK:
        # Prune expired entries
        expired = [k for k, v in CAPTCHA_STORE.items() if v["exp"] < now]
        for k in expired:
            CAPTCHA_STORE.pop(k, None)
        if len(CAPTCHA_STORE) > 5000:
            CAPTCHA_STORE.clear()
        CAPTCHA_STORE[cid] = {"code": code, "exp": now + CAPTCHA_TTL_MS}

    # Build anti-OCR SVG with rotation, jitter, curves and noise dots
    colors = ["#0f766e", "#115e59", "#0369a1", "#334155", "#047857"]
    lines = []
    for _ in range(4):
        x1 = secrets.randbelow(25)
        y1 = 6 + secrets.randbelow(32)
        cx = 30 + secrets.randbelow(60)
        cy = 4 + secrets.randbelow(36)
        x2 = 95 + secrets.randbelow(25)
        y2 = 6 + secrets.randbelow(32)
        c = secrets.choice(colors)
        lines.append(
            f'<path d="M{x1} {y1} Q{cx} {cy} {x2} {y2}" stroke="{c}" stroke-opacity="0.35" stroke-width="1.4" fill="none"/>'
        )
    dots = []
    for _ in range(18):
        dx = 4 + secrets.randbelow(112)
        dy = 4 + secrets.randbelow(36)
        r = 1 + (secrets.randbelow(10) / 10.0)
        c = secrets.choice(colors)
        dots.append(f'<circle cx="{dx}" cy="{dy}" r="{r:.1f}" fill="{c}" fill-opacity="0.35"/>')
    chars = []
    for idx, ch in enumerate(code):
        x = 16 + idx * 24 + secrets.randbelow(5)
        y = 28 + secrets.randbelow(7)
        rot = secrets.randbelow(33) - 16
        c = secrets.choice(colors)
        chars.append(
            f'<text x="{x}" y="{y}" fill="{c}" font-family="monospace,sans-serif" font-size="23" font-weight="800" transform="rotate({rot} {x} {y})">{ch}</text>'
        )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 44" width="120" height="44">'
        '<rect width="120" height="44" rx="8" fill="#e6f4f1"/>'
        + "".join(lines)
        + "".join(dots)
        + "".join(chars)
        + "</svg>"
    )
    return {"captchaId": cid, "svg": svg, "expiresIn": 300}


def verify_and_consume_captcha(captcha_id, captcha_code):
    if not captcha_id or not captcha_code:
        return False, "请输入图形验证码"
    now = now_ms()
    with CAPTCHA_LOCK:
        entry = CAPTCHA_STORE.pop(str(captcha_id).strip(), None)
    if not entry:
        return False, "验证码已失效，请点击图片刷新"
    if entry["exp"] < now:
        return False, "验证码已过期，请点击图片刷新"
    if str(captcha_code).strip().upper() != entry["code"]:
        return False, "图形验证码不正确，请重新输入"
    return True, None


def now_ms():
    return int(time.time() * 1000)


def check_rate_limit(key, max_hits=20, window_ms=60000):
    now = now_ms()
    with RATE_LOCK:
        hits = [t for t in RATE_BUCKETS.get(key, []) if now - t < window_ms]
        if len(hits) >= max_hits:
            RATE_BUCKETS[key] = hits
            return False
        hits.append(now)
        RATE_BUCKETS[key] = hits
        return True


def open_db(path):
    if path != ":memory:":
        os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          daily_goal INTEGER NOT NULL DEFAULT 30,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          device_name TEXT NOT NULL DEFAULT 'Android / Web',
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);

        CREATE TABLE IF NOT EXISTS question_states (
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          question_key TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          wrong_count INTEGER NOT NULL DEFAULT 0,
          streak INTEGER NOT NULL DEFAULT 0,
          last_result TEXT,
          last_answer TEXT,
          last_answered_at INTEGER,
          srs_ease REAL NOT NULL DEFAULT 2.5,
          srs_interval REAL NOT NULL DEFAULT 0,
          srs_reps INTEGER NOT NULL DEFAULT 0,
          srs_next_review INTEGER NOT NULL DEFAULT 0,
          is_favorite INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, question_key)
        );
        CREATE INDEX IF NOT EXISTS idx_qstate_user_upd ON question_states(user_id, updated_at);

        CREATE TABLE IF NOT EXISTS exam_records (
          id TEXT NOT NULL,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          category_id TEXT,
          total INTEGER NOT NULL,
          correct INTEGER NOT NULL,
          score REAL NOT NULL,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          payload_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, id)
        );
        CREATE INDEX IF NOT EXISTS idx_exam_user_time ON exam_records(user_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS study_logs (
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          day TEXT NOT NULL,
          answered INTEGER NOT NULL DEFAULT 0,
          correct INTEGER NOT NULL DEFAULT 0,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, day)
        );
        CREATE INDEX IF NOT EXISTS idx_logs_user_upd ON study_logs(user_id, updated_at);
        """
    )
    conn.commit()
    return conn


DB = open_db(DB_PATH)


def hash_password(password):
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64
    )
    return f"scrypt$16384$8$1${salt}${derived.hex()}"


def verify_password(password, stored):
    parts = str(stored or "").split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    _, n_str, r_str, p_str, salt, expected_hex = parts
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=int(n_str),
        r=int(r_str),
        p=int(p_str),
        dklen=64,
    )
    try:
        expected = bytes.fromhex(expected_hex)
    except ValueError:
        return False
    return hmac.compare_digest(derived, expected)


def sha256_hex(val):
    return hashlib.sha256(val.encode("utf-8")).hexdigest()


def create_session(user_id, device_name="Android / Web"):
    token = secrets.token_hex(32)
    token_hash = sha256_hex(token)
    now = now_ms()
    expires_at = now + SESSION_TTL_MS
    with DB_LOCK:
        DB.execute(
            "INSERT INTO sessions (token_hash, user_id, device_name, created_at, expires_at, last_seen_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (token_hash, user_id, str(device_name)[:80], now, expires_at, now),
        )
        DB.commit()
    return token, expires_at


def authenticate_bearer(auth_header):
    if not auth_header or not auth_header.startswith("Bearer "):
        return None
    token = auth_header[7:].strip()
    if len(token) < 32:
        return None
    token_hash = sha256_hex(token)
    now = now_ms()
    with DB_LOCK:
        row = DB.execute(
            """SELECT s.token_hash, s.user_id, s.expires_at, u.username, u.display_name, u.daily_goal, u.created_at
               FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?""",
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        if row["expires_at"] < now:
            DB.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
            DB.commit()
            return None
        DB.execute("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?", (now, token_hash))
        DB.commit()
    return {
        "tokenHash": token_hash,
        "user": {
            "id": row["user_id"],
            "username": row["username"],
            "displayName": row["display_name"],
            "dailyGoal": row["daily_goal"],
            "createdAt": row["created_at"],
        },
    }


def pull_user_data(user_id, since=0):
    try:
        since_num = max(0, int(since or 0))
    except (TypeError, ValueError):
        since_num = 0
    with DB_LOCK:
        q_rows = DB.execute(
            """SELECT question_key, attempts, wrong_count, streak, last_result, last_answer,
                      last_answered_at, srs_ease, srs_interval, srs_reps, srs_next_review,
                      is_favorite, note, updated_at
               FROM question_states WHERE user_id = ? AND updated_at > ? ORDER BY updated_at ASC""",
            (user_id, since_num),
        ).fetchall()
        exam_rows = DB.execute(
            """SELECT id, title, category_id, total, correct, score, duration_sec, payload_json, created_at
               FROM exam_records WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 200""",
            (user_id, since_num),
        ).fetchall()
        log_rows = DB.execute(
            """SELECT day, answered, correct, duration_sec, updated_at
               FROM study_logs WHERE user_id = ? AND updated_at > ? ORDER BY day ASC""",
            (user_id, since_num),
        ).fetchall()

    return {
        "serverTime": now_ms(),
        "questionStates": [
            {
                "key": r["question_key"],
                "attempts": r["attempts"],
                "wrongCount": r["wrong_count"],
                "streak": r["streak"],
                "lastResult": r["last_result"],
                "lastAnswer": json.loads(r["last_answer"]) if r["last_answer"] else None,
                "lastAnsweredAt": r["last_answered_at"],
                "srs": {
                    "ease": r["srs_ease"],
                    "interval": r["srs_interval"],
                    "reps": r["srs_reps"],
                    "nextReview": r["srs_next_review"],
                },
                "isFavorite": bool(r["is_favorite"]),
                "note": r["note"] or "",
                "updatedAt": r["updated_at"],
            }
            for r in q_rows
        ],
        "examRecords": [
            {
                "id": r["id"],
                "title": r["title"],
                "categoryId": r["category_id"],
                "total": r["total"],
                "correct": r["correct"],
                "score": r["score"],
                "durationSec": r["duration_sec"],
                "details": json.loads(r["payload_json"]),
                "createdAt": r["created_at"],
            }
            for r in exam_rows
        ],
        "studyLogs": [
            {
                "day": r["day"],
                "answered": r["answered"],
                "correct": r["correct"],
                "durationSec": r["duration_sec"],
                "updatedAt": r["updated_at"],
            }
            for r in log_rows
        ],
    }


def push_user_data(user_id, payload):
    now = now_ms()
    q_list = payload.get("questionStates") if isinstance(payload.get("questionStates"), list) else []
    ex_list = payload.get("examRecords") if isinstance(payload.get("examRecords"), list) else []
    log_list = payload.get("studyLogs") if isinstance(payload.get("studyLogs"), list) else []

    accepted_q = 0
    accepted_ex = 0
    accepted_logs = 0

    with DB_LOCK:
        cur = DB.cursor()
        try:
            for item in q_list[:2000]:
                if not isinstance(item, dict):
                    continue
                qkey = item.get("key")
                if not isinstance(qkey, str) or not VALID_QKEY.match(qkey):
                    continue
                incoming_upd = int(item.get("updatedAt") or now)
                existing = cur.execute(
                    "SELECT attempts, wrong_count, updated_at FROM question_states WHERE user_id = ? AND question_key = ?",
                    (user_id, qkey),
                ).fetchone()
                if existing and existing["updated_at"] > incoming_upd:
                    continue
                attempts = max(int(item.get("attempts") or 0), existing["attempts"] if existing else 0)
                wrong_count = max(int(item.get("wrongCount") or 0), existing["wrong_count"] if existing else 0)
                streak = max(0, int(item.get("streak") or 0))
                srs = item.get("srs") if isinstance(item.get("srs"), dict) else {}
                last_ans = json.dumps(item["lastAnswer"], ensure_ascii=False) if item.get("lastAnswer") is not None else None
                cur.execute(
                    """INSERT INTO question_states (
                         user_id, question_key, attempts, wrong_count, streak, last_result, last_answer,
                         last_answered_at, srs_ease, srs_interval, srs_reps, srs_next_review,
                         is_favorite, note, updated_at
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(user_id, question_key) DO UPDATE SET
                         attempts=excluded.attempts, wrong_count=excluded.wrong_count, streak=excluded.streak,
                         last_result=excluded.last_result, last_answer=excluded.last_answer,
                         last_answered_at=excluded.last_answered_at, srs_ease=excluded.srs_ease,
                         srs_interval=excluded.srs_interval, srs_reps=excluded.srs_reps,
                         srs_next_review=excluded.srs_next_review, is_favorite=excluded.is_favorite,
                         note=excluded.note, updated_at=excluded.updated_at""",
                    (
                        user_id,
                        qkey,
                        attempts,
                        wrong_count,
                        streak,
                        str(item["lastResult"])[:16] if item.get("lastResult") else None,
                        last_ans,
                        int(item["lastAnsweredAt"]) if item.get("lastAnsweredAt") else None,
                        float(srs.get("ease", 2.5)),
                        float(srs.get("interval", 0)),
                        int(srs.get("reps", 0)),
                        int(srs.get("nextReview", 0)),
                        1 if item.get("isFavorite") else 0,
                        str(item.get("note") or "")[:4000],
                        max(incoming_upd, now),
                    ),
                )
                accepted_q += 1

            for ex in ex_list[:100]:
                if not isinstance(ex, dict):
                    continue
                eid = ex.get("id")
                if not isinstance(eid, str) or not (4 <= len(eid) <= 64):
                    continue
                cur.execute(
                    """INSERT OR IGNORE INTO exam_records (
                         id, user_id, title, category_id, total, correct, score, duration_sec, payload_json, created_at
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        eid,
                        user_id,
                        str(ex.get("title") or "模拟考试")[:100],
                        str(ex["categoryId"])[:40] if ex.get("categoryId") else None,
                        max(0, int(ex.get("total") or 0)),
                        max(0, int(ex.get("correct") or 0)),
                        float(ex.get("score") or 0),
                        max(0, int(ex.get("durationSec") or 0)),
                        json.dumps(ex.get("details") or {}, ensure_ascii=False),
                        int(ex.get("createdAt") or now),
                    ),
                )
                if cur.rowcount > 0:
                    accepted_ex += 1

            for log in log_list[:400]:
                if not isinstance(log, dict):
                    continue
                day = log.get("day")
                if not isinstance(day, str) or not VALID_DAY.match(day):
                    continue
                existing = cur.execute(
                    "SELECT answered, correct, duration_sec FROM study_logs WHERE user_id = ? AND day = ?",
                    (user_id, day),
                ).fetchone()
                answered = max(int(log.get("answered") or 0), existing["answered"] if existing else 0)
                correct = max(int(log.get("correct") or 0), existing["correct"] if existing else 0)
                duration = max(int(log.get("durationSec") or 0), existing["duration_sec"] if existing else 0)
                cur.execute(
                    """INSERT INTO study_logs (user_id, day, answered, correct, duration_sec, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?)
                       ON CONFLICT(user_id, day) DO UPDATE SET
                         answered=excluded.answered, correct=excluded.correct,
                         duration_sec=excluded.duration_sec, updated_at=excluded.updated_at""",
                    (user_id, day, answered, min(correct, answered), duration, now),
                )
                accepted_logs += 1

            DB.commit()
        except Exception:
            DB.rollback()
            raise

    return {
        "serverTime": now,
        "accepted": {
            "questionStates": accepted_q,
            "examRecords": accepted_ex,
            "studyLogs": accepted_logs,
        },
    }


class SuitiHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        return  # Keep logs clean without leaking headers/tokens

    def _cors_origin(self):
        origin = self.headers.get("Origin")
        if not origin:
            return "*" if "*" in ALLOWED_ORIGINS else None
        if "*" in ALLOWED_ORIGINS or origin in ALLOWED_ORIGINS:
            return origin
        return None

    def _send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(body)))
        origin = self._cors_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length") or "0")
        if length > MAX_BODY_BYTES:
            raise ValueError("请求体过大")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(204)
        origin = self._cors_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
            self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PATCH(self):
        self._dispatch("PATCH")

    def _dispatch(self, method):
        path = urlparse(self.path).path
        client_ip = self.headers.get("X-Real-IP") or self.client_address[0]
        try:
            if method == "GET" and path == "/api/v1/health":
                return self._send_json(200, {"ok": True, "version": "3.3.0", "time": now_ms()})

            if method == "GET" and path == "/api/v1/auth/captcha":
                if not check_rate_limit(f"cap:{client_ip}", max_hits=60, window_ms=60000):
                    return self._send_json(429, {"error": "获取验证码过于频繁，请稍后再试"})
                return self._send_json(200, generate_captcha())

            if method == "POST" and path == "/api/v1/auth/register":
                if not check_rate_limit(f"reg:{client_ip}"):
                    return self._send_json(429, {"error": "操作过于频繁，请稍后再试"})
                body = self._read_json()
                cap_ok, cap_err = verify_and_consume_captcha(
                    body.get("captchaId"), body.get("captchaCode")
                )
                if not cap_ok:
                    return self._send_json(400, {"error": cap_err})
                username = str(body.get("username") or "").strip()
                password = body.get("password")
                if not VALID_USERNAME.match(username):
                    return self._send_json(400, {"error": "用户名需为 3-32 位中英文、数字或 _ . -"})
                if not isinstance(password, str) or not (6 <= len(password) <= 128):
                    return self._send_json(400, {"error": "密码长度需在 6 到 128 个字符之间"})
                display_name = str(body.get("displayName") or username).strip()[:32] or username
                now = now_ms()
                pw_hash = hash_password(password)
                with DB_LOCK:
                    exists = DB.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
                    if exists:
                        return self._send_json(409, {"error": "该用户名已被注册"})
                    cur = DB.execute(
                        "INSERT INTO users (username, display_name, password_hash, daily_goal, created_at, updated_at) "
                        "VALUES (?, ?, ?, ?, ?, ?)",
                        (username, display_name, pw_hash, 30, now, now),
                    )
                    user_id = cur.lastrowid
                    DB.commit()
                token, expires_at = create_session(user_id, body.get("deviceName") or "Android / Web")
                return self._send_json(
                    201,
                    {
                        "token": token,
                        "expiresAt": expires_at,
                        "user": {
                            "id": user_id,
                            "username": username,
                            "displayName": display_name,
                            "dailyGoal": 30,
                            "createdAt": now,
                        },
                    },
                )

            if method == "POST" and path == "/api/v1/auth/login":
                if not check_rate_limit(f"login:{client_ip}"):
                    return self._send_json(429, {"error": "登录尝试过多，请稍后再试"})
                body = self._read_json()
                username = str(body.get("username") or "").strip()
                password = str(body.get("password") or "")
                with DB_LOCK:
                    row = DB.execute(
                        "SELECT id, username, display_name, password_hash, daily_goal, created_at FROM users WHERE username = ?",
                        (username,),
                    ).fetchone()
                if not row or not verify_password(password, row["password_hash"]):
                    return self._send_json(401, {"error": "用户名或密码错误"})
                token, expires_at = create_session(row["id"], body.get("deviceName") or "Android / Web")
                return self._send_json(
                    200,
                    {
                        "token": token,
                        "expiresAt": expires_at,
                        "user": {
                            "id": row["id"],
                            "username": row["username"],
                            "displayName": row["display_name"],
                            "dailyGoal": row["daily_goal"],
                            "createdAt": row["created_at"],
                        },
                    },
                )

            auth = authenticate_bearer(self.headers.get("Authorization"))
            if not auth:
                return self._send_json(401, {"error": "未登录或会话已过期"})

            if method == "GET" and path == "/api/v1/auth/me":
                return self._send_json(200, {"user": auth["user"]})

            if method == "POST" and path == "/api/v1/auth/logout":
                with DB_LOCK:
                    DB.execute("DELETE FROM sessions WHERE token_hash = ?", (auth["tokenHash"],))
                    DB.commit()
                return self._send_json(200, {"ok": True})

            if method == "PATCH" and path == "/api/v1/auth/profile":
                body = self._read_json()
                display_name = (
                    str(body.get("displayName")).strip()[:32] or auth["user"]["displayName"]
                    if body.get("displayName") is not None
                    else auth["user"]["displayName"]
                )
                daily_goal = (
                    min(500, max(5, int(body.get("dailyGoal") or 30)))
                    if body.get("dailyGoal") is not None
                    else auth["user"]["dailyGoal"]
                )
                with DB_LOCK:
                    DB.execute(
                        "UPDATE users SET display_name = ?, daily_goal = ?, updated_at = ? WHERE id = ?",
                        (display_name, daily_goal, now_ms(), auth["user"]["id"]),
                    )
                    DB.commit()
                user = dict(auth["user"], displayName=display_name, dailyGoal=daily_goal)
                return self._send_json(200, {"user": user})

            if method == "POST" and path == "/api/v1/sync/pull":
                body = self._read_json()
                return self._send_json(200, pull_user_data(auth["user"]["id"], body.get("since", 0)))

            if method == "POST" and path == "/api/v1/sync/push":
                body = self._read_json()
                return self._send_json(200, push_user_data(auth["user"]["id"], body))

            return self._send_json(404, {"error": "接口不存在"})
        except Exception as err:
            return self._send_json(400, {"error": str(err)})


if __name__ == "__main__":
    httpd = ThreadingHTTPServer((HOST, PORT), SuitiHandler)
    print(f"Suiti v3 Python API listening on http://{HOST}:{PORT} (db: {DB_PATH})", flush=True)
    httpd.serve_forever()
