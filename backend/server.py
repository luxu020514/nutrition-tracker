#!/usr/bin/env python3
"""营养记录统一后端（内测）：Python 标准库 + SQLite，零第三方依赖。

生产/内测部署必须置于 HTTPS 反向代理之后。配置全部走环境变量，
不要把邀请码、SMTP 密码等任何密钥写进仓库：
  INVITE_CODES        逗号分隔的邀请码明文（仅服务器环境变量；设置后注册必填）
  INVITE_CODE_HASHES  逗号分隔的邀请码 SHA-256（与 INVITE_CODES 二选一，优先用哈希）
  INVITE_MAX_USES     每个邀请码最多使用次数，默认 1；0 表示不限
  SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD/SMTP_FROM/SMTP_TLS
                      邮箱验证码发信配置；未配置时验证码无法送达（本地测试用 ALLOW_DEV_CODE）
  ALLOW_DEV_CODE=1    仅本地测试：注册返回 devCode 且视为已验证。生产禁止开启。
  AUTH_RATE_LIMIT     每 IP 每 10 分钟认证类请求上限，默认 30
  SYNC_RATE_LIMIT     每 IP 每分钟同步请求上限，默认 120
"""
import argparse, hashlib, hmac, json, os, re, secrets, smtplib, sqlite3, threading, time
from email.message import EmailMessage
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MAX_BODY = 2 * 1024 * 1024
TOKEN_TTL = 30 * 24 * 3600
CODE_TTL_MS = 30 * 60 * 1000
VERSION = "0.2.0"

def now_ms(): return int(time.time() * 1000)
def sha256_hex(s): return hashlib.sha256(s.encode()).hexdigest()
def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 210_000).hex()
    return salt, digest
def dev_mode(): return os.environ.get("ALLOW_DEV_CODE") == "1"

class RateLimiter:
    """进程内滑动窗口限流（单实例内测足够；多实例时换 Redis 等共享存储）。"""
    def __init__(self):
        self.lock = threading.Lock(); self.hits = {}
    def allow(self, key, limit, window_s):
        now = time.time(); cutoff = now - window_s
        with self.lock:
            lst = [t for t in self.hits.get(key, []) if t > cutoff]
            if len(lst) >= limit:
                self.hits[key] = lst; return False
            lst.append(now); self.hits[key] = lst; return True

LIMITER = RateLimiter()

def invite_hashes():
    hashes = [h.strip().lower() for h in os.environ.get("INVITE_CODE_HASHES", "").split(",") if h.strip()]
    hashes += [sha256_hex(c.strip()) for c in os.environ.get("INVITE_CODES", "").split(",") if c.strip()]
    return hashes

class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS users(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE NOT NULL,
          salt TEXT NOT NULL, password_hash TEXT NOT NULL,
          email_verified INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(
          token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL,
          expires_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS records(
          user_id INTEGER NOT NULL, record_id TEXT NOT NULL,
          payload TEXT, updated_at INTEGER NOT NULL,
          deleted_at INTEGER, server_seq INTEGER PRIMARY KEY AUTOINCREMENT,
          UNIQUE(user_id, record_id));
        CREATE INDEX IF NOT EXISTS idx_records_user_seq ON records(user_id, server_seq);
        CREATE TABLE IF NOT EXISTS email_codes(
          email TEXT PRIMARY KEY, code_hash TEXT NOT NULL,
          expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS invite_uses(
          code_hash TEXT PRIMARY KEY, uses INTEGER NOT NULL DEFAULT 0);
        """)
        self.db.commit()

    # ---- 邀请码 ----
    def check_invite(self, code):
        """返回 (ok, code_hash)。未配置邀请码时开放注册。"""
        hashes = invite_hashes()
        if not hashes: return True, None
        if not code: return False, None
        digest = sha256_hex(code.strip())
        matched = None
        for h in hashes:
            if hmac.compare_digest(digest, h): matched = h
        if not matched: return False, None
        max_uses = int(os.environ.get("INVITE_MAX_USES", "1") or "1")
        if max_uses > 0:
            with self.lock:
                row = self.db.execute("SELECT uses FROM invite_uses WHERE code_hash=?", (matched,)).fetchone()
                if row and row["uses"] >= max_uses: return False, None
        return True, matched
    def consume_invite(self, code_hash):
        if not code_hash: return
        with self.lock:
            self.db.execute("INSERT INTO invite_uses(code_hash,uses) VALUES(?,1) "
                            "ON CONFLICT(code_hash) DO UPDATE SET uses=uses+1", (code_hash,))
            self.db.commit()

    # ---- 用户与邮箱验证 ----
    def create_user(self, email, password):
        salt, digest = hash_password(password)
        with self.lock:
            try:
                cur = self.db.execute(
                    "INSERT INTO users(email,salt,password_hash,email_verified,created_at) VALUES(?,?,?,?,?)",
                    (email, salt, digest, 1 if dev_mode() else 0, now_ms()))
                self.db.commit(); return cur.lastrowid
            except sqlite3.IntegrityError:
                return None
    def get_user(self, email):
        return self.db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    def verify_user(self, email, password):
        row = self.get_user(email)
        if not row: return None
        _, digest = hash_password(password, row["salt"])
        return row if hmac.compare_digest(digest, row["password_hash"]) else None
    def issue_email_code(self, email):
        code = f"{secrets.randbelow(1000000):06d}"
        with self.lock:
            self.db.execute("INSERT INTO email_codes(email,code_hash,expires_at,attempts) VALUES(?,?,?,0) "
                            "ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,"
                            "expires_at=excluded.expires_at,attempts=0",
                            (email, sha256_hex(email + ":" + code), now_ms() + CODE_TTL_MS))
            self.db.commit()
        return code
    def verify_email_code(self, email, code):
        with self.lock:
            row = self.db.execute("SELECT * FROM email_codes WHERE email=?", (email,)).fetchone()
            if not row or row["expires_at"] < now_ms() or row["attempts"] >= 5: return False
            if not hmac.compare_digest(sha256_hex(email + ":" + str(code).strip()), row["code_hash"]):
                self.db.execute("UPDATE email_codes SET attempts=attempts+1 WHERE email=?", (email,))
                self.db.commit(); return False
            self.db.execute("DELETE FROM email_codes WHERE email=?", (email,))
            self.db.execute("UPDATE users SET email_verified=1 WHERE email=?", (email,))
            self.db.commit(); return True

    # ---- 会话 ----
    def create_session(self, user_id):
        token = secrets.token_urlsafe(32)
        with self.lock:
            self.db.execute("INSERT INTO sessions VALUES(?,?,?)",
                            (sha256_hex(token), user_id, now_ms() + TOKEN_TTL * 1000))
            self.db.commit()
        return token
    def user_for_token(self, token):
        if not token: return None
        return self.db.execute(
            "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id "
            "WHERE s.token_hash=? AND s.expires_at>?", (sha256_hex(token), now_ms())).fetchone()
    def revoke_session(self, token):
        with self.lock:
            self.db.execute("DELETE FROM sessions WHERE token_hash=?", (sha256_hex(token),))
            self.db.commit()
    def delete_account(self, user_id):
        with self.lock:
            self.db.execute("DELETE FROM records WHERE user_id=?", (user_id,))
            self.db.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
            self.db.execute("DELETE FROM users WHERE id=?", (user_id,))
            self.db.commit()

    # ---- 同步（沿用现有协议：id 去重、updatedAt 新者胜、墓碑删除）----
    def sync(self, user_id, records, deleted):
        with self.lock:
            for rec in records:
                if not isinstance(rec, dict): continue
                rid = str(rec.get("id", "")); updated = int(rec.get("updatedAt") or 0)
                if not rid: continue
                cur = self.db.execute("SELECT updated_at,deleted_at FROM records WHERE user_id=? AND record_id=?",
                                      (user_id, rid)).fetchone()
                if cur and updated < cur["updated_at"]: continue
                if cur and cur["deleted_at"] and updated <= cur["deleted_at"]: continue
                self.db.execute(
                    "INSERT INTO records(user_id,record_id,payload,updated_at,deleted_at) VALUES(?,?,?,?,NULL) "
                    "ON CONFLICT(user_id,record_id) DO UPDATE SET payload=excluded.payload,"
                    "updated_at=excluded.updated_at,deleted_at=NULL",
                    (user_id, rid, json.dumps(rec, ensure_ascii=False), updated))
            for tomb in deleted:
                if not isinstance(tomb, dict): continue
                rid = str(tomb.get("id", "")); at = int(tomb.get("at") or 0)
                if not rid: continue
                cur = self.db.execute("SELECT updated_at,deleted_at FROM records WHERE user_id=? AND record_id=?",
                                      (user_id, rid)).fetchone()
                if cur and cur["updated_at"] > at: continue
                if cur and cur["deleted_at"] and cur["deleted_at"] >= at: continue
                self.db.execute(
                    "INSERT INTO records(user_id,record_id,payload,updated_at,deleted_at) VALUES(?,?,NULL,?,?) "
                    "ON CONFLICT(user_id,record_id) DO UPDATE SET payload=NULL,"
                    "updated_at=excluded.updated_at,deleted_at=excluded.deleted_at",
                    (user_id, rid, at, at))
            self.db.commit()
            rows = self.db.execute("SELECT * FROM records WHERE user_id=? ORDER BY server_seq", (user_id,)).fetchall()
        out_records, out_deleted = [], []
        for r in rows:
            if r["deleted_at"]:
                rid = int(r["record_id"]) if r["record_id"].isdigit() else r["record_id"]
                out_deleted.append({"id": rid, "at": r["deleted_at"]})
            elif r["payload"]:
                out_records.append(json.loads(r["payload"]))
        return {"records": out_records, "deleted": out_deleted, "updatedAt": now_ms()}

def send_verification_email(email, code):
    """SMTP 配置齐全才真发；未配置返回 False（不把验证码写进日志）。"""
    host = os.environ.get("SMTP_HOST", "")
    if not host: return False
    msg = EmailMessage()
    msg["Subject"] = "营养记录邮箱验证码"
    msg["From"] = os.environ.get("SMTP_FROM") or os.environ.get("SMTP_USER", "")
    msg["To"] = email
    msg.set_content(f"你的营养记录邮箱验证码是 {code}，30 分钟内有效。如非本人操作请忽略。")
    port = int(os.environ.get("SMTP_PORT", "587"))
    with smtplib.SMTP(host, port, timeout=15) as smtp:
        if os.environ.get("SMTP_TLS", "1") == "1": smtp.starttls()
        user, password = os.environ.get("SMTP_USER", ""), os.environ.get("SMTP_PASSWORD", "")
        if user: smtp.login(user, password)
        smtp.send_message(msg)
    return True

STORE = None
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args): pass  # 日志脱敏：不记录请求内容
    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY: raise ValueError("body too large")
        return json.loads(self.rfile.read(length) or b"{}")
    def bearer(self):
        header = self.headers.get("Authorization") or ""
        return header[7:] if header.startswith("Bearer ") else ""
    def auth_user(self): return STORE.user_for_token(self.bearer())
    def rate_ok(self, bucket, limit_env, default, window_s):
        limit = int(os.environ.get(limit_env, str(default)) or str(default))
        ip = self.headers.get("X-Forwarded-For", "").split(",")[0].strip() or self.client_address[0]
        return LIMITER.allow(bucket + ":" + ip, limit, window_s)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/health":
            return self.send_json(200, {"ok": True, "service": "nutrition-backend", "version": VERSION,
                                        "inviteRequired": bool(invite_hashes())})
        if path == "/v1/sync":
            if not self.rate_ok("sync", "SYNC_RATE_LIMIT", 120, 60):
                return self.send_json(429, {"error": "too many requests"})
            user = self.auth_user()
            if not user: return self.send_json(401, {"error": "unauthorized"})
            return self.send_json(200, STORE.sync(user["id"], [], []))
        if path == "/v1/me":
            user = self.auth_user()
            if not user: return self.send_json(401, {"error": "unauthorized"})
            return self.send_json(200, {"userId": user["id"], "email": user["email"],
                                        "emailVerified": bool(user["email_verified"])})
        return self.send_json(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        try: data = self.read_json()
        except Exception: return self.send_json(400, {"error": "invalid json"})
        if path.startswith("/v1/auth/"):
            if not self.rate_ok("auth", "AUTH_RATE_LIMIT", 30, 600):
                return self.send_json(429, {"error": "too many requests, try later"})
            return self.handle_auth(path, data)
        if path == "/v1/sync":
            if not self.rate_ok("sync", "SYNC_RATE_LIMIT", 120, 60):
                return self.send_json(429, {"error": "too many requests"})
            user = self.auth_user()
            if not user: return self.send_json(401, {"error": "unauthorized"})
            records, deleted = data.get("records", []), data.get("deleted", [])
            if not isinstance(records, list) or not isinstance(deleted, list) or len(records) > 5000:
                return self.send_json(400, {"error": "invalid sync payload"})
            return self.send_json(200, STORE.sync(user["id"], records, deleted))
        if path == "/v1/account/delete":
            user = self.auth_user()
            if not user: return self.send_json(401, {"error": "unauthorized"})
            if not STORE.verify_user(user["email"], str(data.get("password", ""))):
                return self.send_json(403, {"error": "password incorrect"})
            STORE.delete_account(user["id"])
            return self.send_json(200, {"ok": True})
        return self.send_json(404, {"error": "not found"})

    def handle_auth(self, path, data):
        email = str(data.get("email", "")).strip().lower(); password = str(data.get("password", ""))
        if path == "/v1/auth/register":
            if not EMAIL_RE.match(email) or len(password) < 8:
                return self.send_json(400, {"error": "email invalid or password too short (min 8)"})
            ok, code_hash = STORE.check_invite(str(data.get("inviteCode", "")))
            if not ok: return self.send_json(403, {"error": "invite code invalid or used up"})
            uid = STORE.create_user(email, password)
            if uid is None: return self.send_json(409, {"error": "email already registered"})
            STORE.consume_invite(code_hash)
            resp = {"userId": uid, "email": email, "emailVerified": dev_mode()}
            if not dev_mode():
                code = STORE.issue_email_code(email)
                try: resp["emailSent"] = send_verification_email(email, code)
                except Exception: resp["emailSent"] = False
                resp["note"] = "verify email with the 6-digit code, then login"
            else:
                resp["devCode"] = STORE.issue_email_code(email)
            return self.send_json(201, resp)
        if path == "/v1/auth/verify-email":
            if not EMAIL_RE.match(email): return self.send_json(400, {"error": "email invalid"})
            if STORE.verify_email_code(email, data.get("code", "")):
                return self.send_json(200, {"ok": True, "emailVerified": True})
            return self.send_json(400, {"error": "code invalid or expired"})
        if path == "/v1/auth/resend-code":
            if not EMAIL_RE.match(email): return self.send_json(400, {"error": "email invalid"})
            user = STORE.get_user(email)
            resp = {"ok": True}  # 不泄露邮箱是否注册
            if user and not user["email_verified"]:
                code = STORE.issue_email_code(email)
                if dev_mode(): resp["devCode"] = code
                else:
                    try: resp["emailSent"] = send_verification_email(email, code)
                    except Exception: resp["emailSent"] = False
            return self.send_json(200, resp)
        if path == "/v1/auth/login":
            if not EMAIL_RE.match(email) or len(password) < 8:
                return self.send_json(400, {"error": "email invalid or password too short (min 8)"})
            user = STORE.verify_user(email, password)
            if not user: return self.send_json(401, {"error": "invalid credentials"})
            if not user["email_verified"] and not dev_mode():
                return self.send_json(403, {"error": "email not verified"})
            return self.send_json(200, {"token": STORE.create_session(user["id"]),
                                        "expiresIn": TOKEN_TTL, "email": email})
        if path == "/v1/auth/logout":
            if self.bearer(): STORE.revoke_session(self.bearer())
            return self.send_json(200, {"ok": True})
        return self.send_json(404, {"error": "not found"})

def main():
    global STORE
    ap = argparse.ArgumentParser(); ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8765); ap.add_argument("--db", default="nutrition.db")
    args = ap.parse_args(); STORE = Store(args.db)
    print(f"nutrition backend v{VERSION} on http://{args.host}:{args.port} db={args.db} "
          f"inviteRequired={bool(invite_hashes())} devMode={dev_mode()}", flush=True)
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
if __name__ == "__main__": main()
