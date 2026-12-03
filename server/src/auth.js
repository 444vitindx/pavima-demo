// auth.js — registro, verificação de email, login, sessão e senha.
// Cada handler recebe (request, env) e devolve um Response.

import {
  hashPassword, verifyPassword, sha256Hex, constantTimeEqual,
  randomToken, randomCode, uuid,
} from './crypto.js';
import {
  validateUsername, validateEmail, validatePassword,
  normalizeEmail, normalizeUsername,
} from './validate.js';
import * as db from './db.js';
import { sendCode } from './email.js';
import { json, fail, readJson, getBearer, clientIp } from './http.js';

const CODE_TTL = 15 * 60 * 1000;           // 15 min
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000; // 30 dias
const RESEND_COOLDOWN = 60 * 1000;         // 1 min

function publicUser(u) {
  return { id: u.id, username: u.username, email: u.email, emailVerified: !!u.email_verified };
}

function pepper(env) {
  return env.PEPPER || '';
}

async function hashCode(env, code) {
  return sha256Hex(String(code) + pepper(env));
}

let DUMMY_HASH = null;
async function dummyHash() {
  if (!DUMMY_HASH) DUMMY_HASH = await hashPassword('__dummy__' + uuid());
  return DUMMY_HASH;
}

async function issueSession(env, userId, now) {
  const token = randomToken(32);
  const token_hash = await sha256Hex(token);
  await db.createSession(env.DB, {
    id: uuid(), user_id: userId, token_hash, expires_at: now + SESSION_TTL, created_at: now,
  });
  return token;
}

async function issueCode(env, user, purpose, now) {
  const code = randomCode();
  await db.deleteCodes(env.DB, user.id, purpose);
  await db.createCode(env.DB, {
    id: uuid(), user_id: user.id, purpose,
    code_hash: await hashCode(env, code), expires_at: now + CODE_TTL, created_at: now,
  });
  await sendCode(env, user.email, code, purpose);
}

// Igual a issueCode, mas não derruba a requisição se o envio falhar
// (ex.: todos os provedores do pool estouraram). Devolve true/false.
async function tryIssueCode(env, user, purpose, now) {
  try {
    await issueCode(env, user, purpose, now);
    return true;
  } catch (e) {
    console.error('pavima:email-falhou', e && e.message);
    return false;
  }
}

// ---------------- POST /api/auth/register ----------------
export async function register(request, env) {
  const now = Date.now();
  const body = await readJson(request);
  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim();
  const password = String(body.password || '');

  const errU = validateUsername(username);
  if (errU) return fail(errU);
  const errE = validateEmail(email);
  if (errE) return fail(errE);
  const errP = validatePassword(password);
  if (errP) return fail(errP);

  const ip = clientIp(request);
  const rl = await db.rateLimit(env.DB, `register:${ip}`, 10, 60 * 60 * 1000, now);
  if (!rl.allowed) return fail('Muitas tentativas. Tente novamente mais tarde.', 429);

  const emailLc = normalizeEmail(email);
  const usernameLc = normalizeUsername(username);

  const byEmail = await db.getUserByEmail(env.DB, emailLc);
  if (byEmail) {
    if (byEmail.email_verified) {
      return fail('Este email já está cadastrado. Faça login.', 409);
    }
    // cadastro pendente: reenvia o código (com cooldown)
    const active = await db.getActiveCode(env.DB, byEmail.id, 'verify', now);
    if (active && now - active.created_at < RESEND_COOLDOWN) {
      return json({ ok: true, needsVerify: true, message: 'Código já enviado. Aguarde para reenviar.' }, 200);
    }
    const sent = await tryIssueCode(env, byEmail, 'verify', now);
    return json({ ok: true, needsVerify: true, message: sent ? 'Reenviamos o código de confirmação.' : 'Conta pendente. Não conseguimos enviar o email agora; tente reenviar em instantes.' }, 200);
  }
  const byName = await db.getUserByUsername(env.DB, usernameLc);
  if (byName) return fail('Este nome de usuário já está em uso.', 409);

  const user = {
    id: uuid(),
    username, username_lc: usernameLc,
    email, email_lc: emailLc,
    password_hash: await hashPassword(password, pepper(env)),
    email_verified: 0,
    created_at: now,
  };
  await db.createUser(env.DB, user);
  const sent = await tryIssueCode(env, user, 'verify', now);

  return json({ ok: true, needsVerify: true, message: sent ? 'Conta criada. Enviamos um código para o seu email.' : 'Conta criada, mas não conseguimos enviar o email agora. Use "reenviar código".' }, 201);
}

// ---------------- POST /api/auth/verify ----------------
export async function verify(request, env) {
  const now = Date.now();
  const body = await readJson(request);
  const emailLc = normalizeEmail(body.email || '');
  const code = String(body.code || '').trim();
  if (!emailLc || !code) return fail('Informe o email e o código.');

  const user = await db.getUserByEmail(env.DB, emailLc);
  if (!user) return fail('Código inválido ou expirado.', 400);
  if (user.email_verified) return fail('Este email já foi confirmado. Faça login.', 409);

  const row = await db.getActiveCode(env.DB, user.id, 'verify', now);
  if (!row) return fail('Código expirado. Peça um novo.', 400);

  const ok = constantTimeEqual(await hashCode(env, code), row.code_hash);
  if (!ok) {
    await db.bumpCodeAttempts(env.DB, row.id);
    return fail('Código incorreto.', 400);
  }

  await db.markEmailVerified(env.DB, user.id);
  await db.deleteCodes(env.DB, user.id, 'verify');
  const token = await issueSession(env, user.id, now);
  const fresh = await db.getUserById(env.DB, user.id);
  return json({ ok: true, token, user: publicUser(fresh) });
}

// ---------------- POST /api/auth/resend ----------------
export async function resend(request, env) {
  const now = Date.now();
  const body = await readJson(request);
  const emailLc = normalizeEmail(body.email || '');
  if (!emailLc) return fail('Informe o email.');

  const rl = await db.rateLimit(env.DB, `resend:${emailLc}`, 5, 60 * 60 * 1000, now);
  if (!rl.allowed) return fail('Muitos pedidos. Aguarde um pouco.', 429);

  const user = await db.getUserByEmail(env.DB, emailLc);
  // resposta genérica: não revela se o email existe
  if (!user || user.email_verified) return json({ ok: true, message: 'Se o email existir, o código foi reenviado.' });

  const active = await db.getActiveCode(env.DB, user.id, 'verify', now);
  if (active && now - active.created_at < RESEND_COOLDOWN) {
    return json({ ok: true, message: 'Aguarde 1 minuto para reenviar.' });
  }
  const sent = await tryIssueCode(env, user, 'verify', now);
  if (!sent) return fail('Não foi possível enviar o email agora. Tente em instantes.', 502);
  return json({ ok: true, message: 'Código reenviado.' });
}

// ---------------- POST /api/auth/login ----------------
export async function login(request, env) {
  const now = Date.now();
  const body = await readJson(request);
  const idRaw = String(body.identifier || body.email || body.username || '').trim();
  const password = String(body.password || '');
  if (!idRaw || !password) return fail('Informe usuário/email e senha.');

  const ip = clientIp(request);
  const rlIp = await db.rateLimit(env.DB, `login-ip:${ip}`, 30, 15 * 60 * 1000, now);
  if (!rlIp.allowed) return fail('Muitas tentativas. Aguarde alguns minutos.', 429);
  const rlId = await db.rateLimit(env.DB, `login-id:${idRaw.toLowerCase()}`, 10, 15 * 60 * 1000, now);
  if (!rlId.allowed) return fail('Muitas tentativas. Aguarde alguns minutos.', 429);

  const user = idRaw.includes('@')
    ? await db.getUserByEmail(env.DB, normalizeEmail(idRaw))
    : await db.getUserByUsername(env.DB, normalizeUsername(idRaw));

  if (!user) {
    await verifyPassword(password, await dummyHash(), pepper(env)); // equaliza o tempo
    return fail('Usuário ou senha incorretos.', 401);
  }
  if (!user.email_verified) {
    return json({ ok: false, error: 'Confirme seu email antes de entrar.', needsVerify: true, email: user.email }, 403);
  }

  const ok = await verifyPassword(password, user.password_hash, pepper(env));
  if (!ok) return fail('Usuário ou senha incorretos.', 401);

  const token = await issueSession(env, user.id, now);
  return json({ ok: true, token, user: publicUser(user) });
}

// ---------------- GET /api/auth/me ----------------
export async function me(request, env) {
  const now = Date.now();
  const token = getBearer(request);
  if (!token) return fail('Não autenticado.', 401);
  const session = await db.getSessionByToken(env.DB, await sha256Hex(token));
  if (!session || session.expires_at <= now) return fail('Sessão expirada. Faça login.', 401);
  const user = await db.getUserById(env.DB, session.user_id);
  if (!user) return fail('Não autenticado.', 401);
  return json({ ok: true, user: publicUser(user) });
}

// ---------------- POST /api/auth/logout ----------------
export async function logout(request, env) {
  const token = getBearer(request);
  if (token) await db.deleteSession(env.DB, await sha256Hex(token));
  return json({ ok: true });
}

// ---------------- POST /api/auth/forgot ----------------
export async function forgot(request, env) {
  const now = Date.now();
  const body = await readJson(request);
  const emailLc = normalizeEmail(body.email || '');
  if (!emailLc) return fail('Informe o email.');

  const rl = await db.rateLimit(env.DB, `forgot:${emailLc}`, 5, 60 * 60 * 1000, now);
  if (!rl.allowed) return fail('Muitos pedidos. Aguarde um pouco.', 429);

  const user = await db.getUserByEmail(env.DB, emailLc);
  if (user && user.email_verified) {
    const active = await db.getActiveCode(env.DB, user.id, 'reset', now);
    if (!active || now - active.created_at >= RESEND_COOLDOWN) {
      await tryIssueCode(env, user, 'reset', now);
    }
  }
  // sempre genérico
  return json({ ok: true, message: 'Se o email existir, enviamos um código de recuperação.' });
}

// ---------------- POST /api/auth/reset ----------------
export async function reset(request, env) {
  const now = Date.now();
  const body = await readJson(request);
  const emailLc = normalizeEmail(body.email || '');
  const code = String(body.code || '').trim();
  const password = String(body.password || '');

  if (!emailLc || !code) return fail('Informe o email e o código.');
  const errP = validatePassword(password);
  if (errP) return fail(errP);

  const user = await db.getUserByEmail(env.DB, emailLc);
  if (!user) return fail('Código inválido ou expirado.', 400);
  if (!user.email_verified) return fail('Confirme seu email primeiro.', 403);

  const row = await db.getActiveCode(env.DB, user.id, 'reset', now);
  if (!row) return fail('Código expirado. Peça um novo.', 400);

  const ok = constantTimeEqual(await hashCode(env, code), row.code_hash);
  if (!ok) {
    await db.bumpCodeAttempts(env.DB, row.id);
    return fail('Código incorreto.', 400);
  }

  await db.updatePassword(env.DB, user.id, await hashPassword(password, pepper(env)));
  await db.deleteCodes(env.DB, user.id, 'reset');
  await db.deleteAllSessions(env.DB, user.id); // força novo login em todos aparelhos

  return json({ ok: true, message: 'Senha alterada. Faça login novamente.' });
}
