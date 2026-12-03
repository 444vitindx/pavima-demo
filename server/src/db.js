// db.js — consultas ao D1. Todas usam a API do Cloudflare D1:
//   db.prepare(sql).bind(...).first() | .all() | .run()

export function getUserByEmail(db, emailLc) {
  return db.prepare('SELECT * FROM users WHERE email_lc = ?').bind(emailLc).first();
}

export function getUserByUsername(db, usernameLc) {
  return db.prepare('SELECT * FROM users WHERE username_lc = ?').bind(usernameLc).first();
}

export function getUserById(db, id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
}

export function createUser(db, u) {
  return db
    .prepare(
      `INSERT INTO users (id, username, username_lc, email, email_lc, password_hash, email_verified, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(u.id, u.username, u.username_lc, u.email, u.email_lc, u.password_hash, u.email_verified, u.created_at)
    .run();
}

export function markEmailVerified(db, userId) {
  return db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(userId).run();
}

export function updatePassword(db, userId, passwordHash) {
  return db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(passwordHash, userId).run();
}

// ---- códigos (OTP) ----
export function createCode(db, c) {
  return db
    .prepare(
      `INSERT INTO email_codes (id, user_id, purpose, code_hash, expires_at, attempts, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    )
    .bind(c.id, c.user_id, c.purpose, c.code_hash, c.expires_at, c.created_at)
    .run();
}

export function getActiveCode(db, userId, purpose, now) {
  return db
    .prepare(
      `SELECT * FROM email_codes
       WHERE user_id = ? AND purpose = ? AND expires_at > ? AND attempts < 5
       ORDER BY created_at DESC LIMIT 1`
    )
    .bind(userId, purpose, now)
    .first();
}

export function bumpCodeAttempts(db, codeId) {
  return db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?').bind(codeId).run();
}

export function deleteCodes(db, userId, purpose) {
  return db.prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ?').bind(userId, purpose).run();
}

// ---- sessões ----
export function createSession(db, s) {
  return db
    .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(s.id, s.user_id, s.token_hash, s.expires_at, s.created_at)
    .run();
}

export function getSessionByToken(db, tokenHash) {
  return db.prepare('SELECT * FROM sessions WHERE token_hash = ?').bind(tokenHash).first();
}

export function deleteSession(db, tokenHash) {
  return db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export function deleteAllSessions(db, userId) {
  return db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

// ---- uso diário por provedor de email (pool) ----
export function getUsage(db, provider, day) {
  return db.prepare('SELECT * FROM email_usage WHERE provider = ? AND day = ?').bind(provider, day).first();
}

export function incrUsage(db, provider, day) {
  return db
    .prepare(
      `INSERT INTO email_usage (provider, day, used, cooldown_until) VALUES (?, ?, 1, 0)
       ON CONFLICT(provider, day) DO UPDATE SET used = used + 1`
    )
    .bind(provider, day)
    .run();
}

export function setUsageCooldown(db, provider, day, cooldownUntil, lastError) {
  return db
    .prepare(
      `INSERT INTO email_usage (provider, day, used, cooldown_until, last_error) VALUES (?, ?, 0, ?, ?)
       ON CONFLICT(provider, day) DO UPDATE SET cooldown_until = ?, last_error = ?`
    )
    .bind(provider, day, cooldownUntil, lastError || null, cooldownUntil, lastError || null)
    .run();
}

// ---- rate limit simples por chave ----
// Retorna { allowed } e contabiliza a tentativa na janela atual.
export async function rateLimit(db, key, max, windowMs, now) {
  const row = await db.prepare('SELECT * FROM rate_limits WHERE key = ?').bind(key).first();
  if (!row || now - row.window_start > windowMs) {
    await db
      .prepare('INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = ?')
      .bind(key, now, now)
      .run();
    return { allowed: true, remaining: max - 1 };
  }
  if (row.count >= max) return { allowed: false, remaining: 0 };
  await db.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return { allowed: true, remaining: max - row.count - 1 };
}
