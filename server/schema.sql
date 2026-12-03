-- Pavima API — schema do banco (Cloudflare D1 / SQLite)
-- Aplicar com: wrangler d1 execute pavima --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS users (
  id             TEXT    PRIMARY KEY,
  username       TEXT    NOT NULL,
  username_lc    TEXT    NOT NULL UNIQUE,
  email          TEXT    NOT NULL,
  email_lc       TEXT    NOT NULL UNIQUE,
  password_hash  TEXT    NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS email_codes (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  purpose    TEXT    NOT NULL,           -- 'verify' | 'reset'
  code_hash  TEXT    NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_codes_user ON email_codes(user_id, purpose);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Rate limiting simples por chave (ex.: 'register:1.2.3.4', 'resend:email')
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT    PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- Uso diário de cada provedor de email (para o pool de provedores)
CREATE TABLE IF NOT EXISTS email_usage (
  provider       TEXT    NOT NULL,
  day            TEXT    NOT NULL,          -- YYYY-MM-DD (UTC)
  used           INTEGER NOT NULL DEFAULT 0,
  cooldown_until INTEGER NOT NULL DEFAULT 0,
  last_error     TEXT,
  PRIMARY KEY (provider, day)
);
