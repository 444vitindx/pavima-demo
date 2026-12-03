// run.mjs — testa a API inteira localmente, sem Cloudflare.
// Usa node:sqlite como adaptador que imita a API do D1.
// Rodar: node test/run.mjs

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { handle } from '../src/index.js';
import { sendWithPool } from '../src/email_pool.js';
import { sendCode } from '../src/email.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---- adaptador D1 sobre node:sqlite ----
class Stmt {
  constructor(raw, args) { this.raw = raw; this.args = args || []; }
  bind(...a) { return new Stmt(this.raw, a); }
  first(col) {
    const r = this.raw.get(...this.args);
    if (!r) return null;
    return col ? r[col] : r;
  }
  all() { return { results: this.raw.all(...this.args) }; }
  run() {
    const r = this.raw.run(...this.args);
    return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } };
  }
}
class D1 {
  constructor(path) { this.db = new DatabaseSync(path); }
  prepare(sql) { return new Stmt(this.db.prepare(sql), []); }
  exec(sql) { this.db.exec(sql); return { count: 0, duration: 0 }; }
}

const db = new D1(':memory:');
db.exec(readFileSync(join(__dirname, '..', 'schema.sql'), 'utf8'));

const env = {
  DB: db,
  ALLOWED_ORIGINS: 'https://444vitindx.github.io,http://localhost:8484',
  EMAIL_PROVIDERS: 'dev',
  EMAIL_FROM: 'Pavima <nao-responda@pavima.test>',
  APP_NAME: 'Pavima',
  __devCodes: [],
};

const ORIGIN = 'https://444vitindx.github.io';
function buildReq(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': '10.0.0.1' };
  if (token) headers.Authorization = 'Bearer ' + token;
  return new Request('https://api.pavima.test' + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
}
async function call(method, path, body, token) {
  const res = await handle(buildReq(method, path, body, token), env);
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

let pass = 0, failc = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('ok - ' + label); }
  else { failc++; console.log('FAIL - ' + label + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}
function lastCode(purpose) {
  const list = env.__devCodes.filter((c) => c.purpose === purpose);
  return list.length ? list[list.length - 1].code : null;
}

// ================= fluxo =================
console.log('== health / CORS ==');
{
  const r = await call('GET', '/api/health');
  ok(r.status === 200 && r.data.ok === true, 'health 200');
  ok(r.headers.get('Access-Control-Allow-Origin') === ORIGIN, 'CORS devolve a origem permitida');
  const pre = await handle(buildReq('OPTIONS', '/api/auth/login'), env);
  ok(pre.status === 204, 'preflight OPTIONS 204');
}

console.log('== validação ==');
{
  ok((await call('POST', '/api/auth/register', { username: 'ab', email: 'x@y.com', password: '12345678' })).status === 400, 'usuário curto rejeitado');
  ok((await call('POST', '/api/auth/register', { username: 'yasu', email: 'naoeemail', password: '12345678' })).status === 400, 'email inválido rejeitado');
  ok((await call('POST', '/api/auth/register', { username: 'yasu', email: 'a@b.com', password: '123' })).status === 400, 'senha curta rejeitada');
}

console.log('== registro + verificação ==');
const USER = { username: 'yasu', email: 'Yasu@Example.com', password: 'senhaSegura123' };
let token1 = null;
{
  const t0 = Date.now();
  const r = await call('POST', '/api/auth/register', USER);
  ok(r.status === 201 && r.data.needsVerify === true, 'registro 201 needsVerify', r.data);
  console.log('   (hash+insert levou ' + (Date.now() - t0) + 'ms)');

  const code = lastCode('verify');
  ok(!!code && /^\d{6}$/.test(code), 'código OTP de 6 dígitos gerado (dev)');

  const before = await call('POST', '/api/auth/login', { email: USER.email, password: USER.password });
  ok(before.status === 403 && before.data.needsVerify === true, 'login antes de verificar bloqueado (403)');

  const wrong = await call('POST', '/api/auth/verify', { email: USER.email, code: '000000' });
  ok(wrong.status === 400, 'código errado rejeitado');

  const good = await call('POST', '/api/auth/verify', { email: USER.email, code });
  ok(good.status === 200 && !!good.data.token, 'verificação correta devolve token');
  ok(good.data.user.emailVerified === true, 'usuário marcado como verificado');
  token1 = good.data.token;
}

console.log('== sessão / me ==');
{
  const me = await call('GET', '/api/auth/me', null, token1);
  ok(me.status === 200 && me.data.user.username === 'yasu', 'me devolve o usuário');
  const noauth = await call('GET', '/api/auth/me');
  ok(noauth.status === 401, 'me sem token = 401');
}

console.log('== login ==');
{
  const okLogin = await call('POST', '/api/auth/login', { email: USER.email, password: USER.password });
  ok(okLogin.status === 200 && !!okLogin.data.token, 'login com email OK');
  const okUser = await call('POST', '/api/auth/login', { username: 'YASU', password: USER.password });
  ok(okUser.status === 200, 'login com nome de usuário (case-insensitive) OK');
  const badPass = await call('POST', '/api/auth/login', { email: USER.email, password: 'errada123' });
  ok(badPass.status === 401, 'senha errada = 401');
  const badUser = await call('POST', '/api/auth/login', { email: 'naoexiste@x.com', password: 'qualquer123' });
  ok(badUser.status === 401, 'usuário inexistente = 401 genérico');
  const dup = await call('POST', '/api/auth/register', USER);
  ok(dup.status === 409, 'registro duplicado (verificado) = 409');
}

console.log('== segurança do armazenamento ==');
{
  const row = db.prepare('SELECT token_hash FROM sessions LIMIT 1').first();
  ok(row && row.token_hash && row.token_hash !== token1, 'token salvo em hash (não em texto puro)');
  const u = db.prepare('SELECT password_hash FROM users WHERE email_lc = ?').bind('yasu@example.com').first();
  ok(u.password_hash.startsWith('pbkdf2$') && !u.password_hash.includes(USER.password), 'senha salva como hash PBKDF2');
}

console.log('== recuperação de senha ==');
{
  const f = await call('POST', '/api/auth/forgot', { email: USER.email });
  ok(f.status === 200 && f.data.ok === true, 'forgot responde genérico 200');
  const rcode = lastCode('reset');
  ok(!!rcode, 'código de reset gerado');
  const NEWPASS = 'novaSenha456';
  const r = await call('POST', '/api/auth/reset', { email: USER.email, code: rcode, password: NEWPASS });
  ok(r.status === 200 && r.data.ok === true, 'reset altera a senha');
  const oldSess = await call('GET', '/api/auth/me', null, token1);
  ok(oldSess.status === 401, 'sessões antigas invalidadas após reset');
  const oldPass = await call('POST', '/api/auth/login', { email: USER.email, password: USER.password });
  ok(oldPass.status === 401, 'senha antiga não funciona mais');
  const newPass = await call('POST', '/api/auth/login', { email: USER.email, password: NEWPASS });
  ok(newPass.status === 200, 'senha nova funciona');
  USER.password = NEWPASS;
}

console.log('== logout ==');
{
  const li = await call('POST', '/api/auth/login', { email: USER.email, password: USER.password });
  const tk = li.data.token;
  ok((await call('GET', '/api/auth/me', null, tk)).status === 200, 'token válido antes do logout');
  ok((await call('POST', '/api/auth/logout', null, tk)).status === 200, 'logout 200');
  ok((await call('GET', '/api/auth/me', null, tk)).status === 401, 'token inválido após logout');
}

console.log('== rate limit ==');
{
  // usa outro IP para não colidir com os logins anteriores
  const hdrs = { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': '9.9.9.9' };
  let got429 = false;
  for (let i = 0; i < 12; i++) {
    const req = new Request('https://api.pavima.test/api/auth/login', {
      method: 'POST', headers: hdrs,
      body: JSON.stringify({ email: USER.email, password: 'errada' }),
    });
    const res = await handle(req, env);
    if (res.status === 429) { got429 = true; break; }
  }
  ok(got429, 'excesso de tentativas de login = 429');
}

console.log('== pool de provedores de email ==');
{
  const calls = { pA: 0, pB: 0 };
  const providers = {
    pA: { limit: 1, ready: () => true, send: async () => { calls.pA++; } },
    pB: { limit: 1, ready: () => true, send: async () => { calls.pB++; } },
  };
  const envP = { ...env, EMAIL_PROVIDERS: 'pA,pB' };
  const r1 = await sendWithPool(envP, providers, { to: 'x@y.com' });
  ok(r1.provider === 'pA', 'usa o primeiro provedor da lista');
  const r2 = await sendWithPool(envP, providers, { to: 'x@y.com' });
  ok(r2.provider === 'pB', 'quando o 1o estoura o limite, cai para o 2o');
  let err = null;
  try { await sendWithPool(envP, providers, { to: 'x@y.com' }); } catch (e) { err = e; }
  ok(!!err, 'sem provedor disponível -> erro (não finge que enviou)');
  ok(calls.pA === 1 && calls.pB === 1, 'cada provedor enviou só dentro do limite');
}
{
  const providersQ = {
    qA: { limit: 100, ready: () => true, send: async () => { const e = new Error('quota'); e.quota = true; throw e; } },
    qB: { limit: 100, ready: () => true, send: async () => ({ ok: true }) },
  };
  const envQ = { ...env, EMAIL_PROVIDERS: 'qA,qB' };
  const r = await sendWithPool(envQ, providersQ, { to: 'x@y.com' });
  ok(r.provider === 'qB', 'provedor com quota estourada cai para o próximo');
  const r2 = await sendWithPool(envQ, providersQ, { to: 'x@y.com' });
  ok(r2.provider === 'qB', 'provedor em cooldown é pulado na próxima tentativa');
}
{
  // configuração: provedor real sem EMAIL_FROM -> erro claro (não erro do provedor)
  let err = null;
  try { await sendCode({ ...env, EMAIL_PROVIDERS: 'brevo', EMAIL_FROM: '', BREVO_API_KEY: 'x' }, 'a@b.com', '123456', 'verify'); } catch (e) { err = e; }
  ok(!!err && /EMAIL_FROM/.test(err.message), 'provedor real sem EMAIL_FROM -> erro claro');
  // e com 'dev' não exige EMAIL_FROM
  const d = await sendCode({ ...env, EMAIL_PROVIDERS: 'dev', EMAIL_FROM: '' }, 'a@b.com', '123456', 'verify');
  ok(d.provider === 'dev', 'modo dev funciona sem EMAIL_FROM');
}

console.log('\n== RESULTADO: ' + pass + ' ok, ' + failc + ' falhas ==');
process.exitCode = failc ? 1 : 0;
