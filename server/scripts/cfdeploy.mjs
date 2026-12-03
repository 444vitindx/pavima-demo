// cfdeploy.mjs — publica a Pavima API no Cloudflare SEM wrangler (Termux não
// roda workerd). Usa só a REST API do Cloudflare com fetch/FormData do Node.
//
// Uso:
//   node cfdeploy.mjs schema   # aplica schema.sql no D1 remoto
//   node cfdeploy.mjs deploy   # envia o Worker (módulos + bindings + secrets)

import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

const ACC = '7b14c5a4cf12bb99365cf28e41eeee89';
const DB = 'd490b289-1560-42ea-91f0-306b4f3d37e6';
const SCRIPT = 'pavima-api';
const SERVER = '/data/data/com.termux/files/home/Pavima/server';

const TOKEN = readFileSync(join(homedir(), '.config/zyvo/.cf-token'), 'utf8').trim();
const mj = Object.fromEntries(
  readFileSync(join(homedir(), '.config/zyvo/.mailjet'), 'utf8')
    .split('\n').map((l) => l.trim()).filter((l) => l && l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; })
);
const mj2 = Object.fromEntries(
  readFileSync(join(homedir(), '.config/zyvo/.mailjet-alt'), 'utf8')
    .split('\n').map((l) => l.trim()).filter((l) => l && l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; })
);

function pepper() {
  const f = join(homedir(), '.config/zyvo/.pepper');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const v = randomBytes(32).toString('hex');
  writeFileSync(f, v + '\n', { mode: 0o600 });
  return v;
}

async function api(path, opts = {}) {
  const res = await fetch('https://api.cloudflare.com/client/v4' + path, {
    ...opts,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!body.success) {
    console.error('FALHOU', path, res.status, JSON.stringify(body.errors));
    process.exit(1);
  }
  return body;
}

async function schema() {
  const sql = readFileSync(join(SERVER, 'schema.sql'), 'utf8')
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  const stmts = sql.split(';').map((s) => s.trim()).filter(Boolean);
  for (const s of stmts) {
    const r = await api(`/accounts/${ACC}/d1/database/${DB}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: s }),
    });
    console.log('ok:', s.replace(/\s+/g, ' ').slice(0, 60));
  }
  const t = await api(`/accounts/${ACC}/d1/database/${DB}/query`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name" }),
  });
  console.log('tabelas:', t.result?.[0]?.results?.map((r) => r.name).join(', '));
}

async function deploy() {
  const meta = {
    main_module: 'src/index.js',
    compatibility_date: '2025-01-01',
    bindings: [
      { type: 'd1', name: 'DB', id: DB },
      { type: 'plain_text', name: 'APP_NAME', text: 'Pavima' },
      { type: 'plain_text', name: 'ALLOWED_ORIGINS', text: 'https://444vitindx.github.io,http://localhost:8484,http://127.0.0.1:8484' },
      { type: 'plain_text', name: 'EMAIL_FROM', text: mj.EMAIL_FROM },
      { type: 'plain_text', name: 'EMAIL_PROVIDERS', text: 'mailjet,mailjet2' },
      { type: 'plain_text', name: 'MAILJET2_FROM', text: mj2.EMAIL_FROM },
      { type: 'secret_text', name: 'MAILJET_API_KEY', text: mj.MAILJET_API_KEY },
      { type: 'secret_text', name: 'MAILJET_SECRET_KEY', text: mj.MAILJET_SECRET_KEY },
      { type: 'secret_text', name: 'MAILJET2_API_KEY', text: mj2.MAILJET_API_KEY },
      { type: 'secret_text', name: 'MAILJET2_SECRET_KEY', text: mj2.MAILJET_SECRET_KEY },
      { type: 'secret_text', name: 'PEPPER', text: pepper() },
    ],
  };

  const form = new FormData();
  form.append('metadata', JSON.stringify(meta));

  const files = readdirSync(join(SERVER, 'src')).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const name = 'src/' + f;
    conf(f);
    form.append(name, new Blob([readFileSync(join(SERVER, 'src', f), 'utf8')], { type: 'application/javascript+module' }), name);
  }
  function conf(f) { console.log('módulo:', 'src/' + f); }

  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACC}/workers/scripts/${SCRIPT}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!body.success) {
    console.error('deploy falhou', res.status, JSON.stringify(body.errors));
    process.exit(1);
  }
  console.log('deploy ok, script:', body.result?.id || SCRIPT);
}

const cmd = process.argv[2];
if (cmd === 'schema') await schema();
else if (cmd === 'deploy') await deploy();
else console.log('uso: node cfdeploy.mjs schema|deploy');
