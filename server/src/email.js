// email.js — monta o email do código e envia pelo POOL de provedores.
// Provedores grátis (sem cartão) suportados:
//   brevo     — 300/dia   (verifica só um email remetente, não precisa domínio)
//   mailjet   — 200/dia   (verifica o remetente)
//   sendgrid  — 100/dia   (Single Sender Verification)
//   dev       — não envia; imprime o código no log (para testes/desenvolvimento)
// A ordem e a escolha vêm de env.EMAIL_PROVIDERS (ex.: "brevo,mailjet,sendgrid").

import { sendWithPool } from './email_pool.js';

const DEFAULT_NAME = 'Pavima';

function body(env, code, purpose) {
  const brand = env.APP_NAME || DEFAULT_NAME;
  const titulo = purpose === 'reset' ? 'Redefinir sua senha' : 'Confirme seu email';
  const acao = purpose === 'reset'
    ? 'Use este código para redefinir sua senha:'
    : 'Use este código para confirmar seu email:';
  const text =
    `${brand}\n\n${titulo}\n${acao}\n\n    ${code}\n\n` +
    `O código expira em 15 minutos. Se não foi você, ignore este email.`;
  const html = `
    <div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="margin:0 0 8px">${brand}</h2>
      <p style="color:#444;margin:0 0 16px">${titulo}</p>
      <p style="color:#444;margin:0 0 8px">${acao}</p>
      <div style="font-size:32px;font-weight:700;letter-spacing:6px;background:#f4f6fb;border-radius:12px;padding:16px;text-align:center;margin:16px 0">${code}</div>
      <p style="color:#888;font-size:13px;margin:16px 0 0">O código expira em 15 minutos. Se não foi você, ignore este email.</p>
    </div>`;
  return { text, html };
}

// Converte "Nome <email@x.com>" em { name, email }.
function parseFrom(env) {
  const raw = env.EMAIL_FROM || `${DEFAULT_NAME} <nao-responda@localhost>`;
  const m = /^(.*)<(.+)>$/.exec(raw);
  if (m) return { name: m[1].trim() || DEFAULT_NAME, email: m[2].trim() };
  return { name: DEFAULT_NAME, email: raw.trim() };
}

// Marca erro como "quota" para o pool pular o provedor até a meia-noite.
async function httpError(res, label) {
  const text = await res.text().catch(() => '');
  const err = new Error(`${label} ${res.status}: ${text.slice(0, 180)}`);
  if (res.status === 429 || res.status === 402 || /quota|limit|exceed/i.test(text)) {
    err.quota = true;
  }
  throw err;
}

// ----- adaptadores -----
async function sendBrevo(env, p) {
  const from = parseFrom(env);
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: from,
      to: [{ email: p.to }],
      subject: p.subject,
      textContent: p.text,
      htmlContent: p.html,
    }),
  });
  if (!res.ok) await httpError(res, 'Brevo');
}

async function sendMailjetVia(env, p, keyName, secretName, fromEmail) {
  const from = fromEmail ? { name: DEFAULT_NAME, email: fromEmail } : parseFrom(env);
  const auth = 'Basic ' + btoa(`${env[keyName] || ''}:${env[secretName] || ''}`);
  const res = await fetch('https://api.mailjet.com/v3.1/send', {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      Messages: [{
        From: from,
        To: [{ Email: p.to }],
        Subject: p.subject,
        TextPart: p.text,
        HTMLPart: p.html,
      }],
    }),
  });
  if (!res.ok) await httpError(res, 'Mailjet');
}

async function sendMailjet(env, p) {
  return sendMailjetVia(env, p, 'MAILJET_API_KEY', 'MAILJET_SECRET_KEY');
}

// Segunda conta Mailjet (outro remetente verificado) — dobra a capacidade.
async function sendMailjetAlt(env, p) {
  return sendMailjetVia(env, p, 'MAILJET2_API_KEY', 'MAILJET2_SECRET_KEY', env.MAILJET2_FROM);
}

async function sendSendgrid(env, p) {
  const from = parseFrom(env);
  const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SENDGRID_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: p.to }] }],
      from,
      subject: p.subject,
      content: [
        { type: 'text/plain', value: p.text },
        { type: 'text/html', value: p.html },
      ],
    }),
  });
  if (!res.ok) await httpError(res, 'SendGrid');
}

async function sendDev(env, p) {
  console.log(`[pavima:dev-email] para=${p.to} assunto="${p.subject}" codigo=${p.code}`);
}

// Mapa de provedores: limite diário + como saber se está pronto + como enviar.
export const PROVIDERS = {
  dev: { limit: Number.MAX_SAFE_INTEGER, ready: () => true, send: sendDev },
  brevo: { limit: 300, ready: (e) => !!e.BREVO_API_KEY, send: sendBrevo },
  mailjet: { limit: 200, ready: (e) => !!(e.MAILJET_API_KEY && e.MAILJET_SECRET_KEY), send: sendMailjet },
  mailjet2: { limit: 200, ready: (e) => !!(e.MAILJET2_API_KEY && e.MAILJET2_SECRET_KEY && e.MAILJET2_FROM), send: sendMailjetAlt },
  sendgrid: { limit: 100, ready: (e) => !!e.SENDGRID_API_KEY, send: sendSendgrid },
};

export async function sendCode(env, to, code, purpose) {
  const brand = env.APP_NAME || DEFAULT_NAME;
  const subject = purpose === 'reset'
    ? `${brand}: código para redefinir a senha`
    : `${brand}: confirme seu email`;
  const { text, html } = body(env, code, purpose);

  // Provedores REAIS precisam de remetente verificado (EMAIL_FROM); sem ele
  // todos recusariam o envio. Falha claro em vez de erro confuso do provedor.
  const realProviders = String(env.EMAIL_PROVIDERS || 'dev')
    .split(',').map((s) => s.trim()).filter((n) => n && n !== 'dev');
  if (realProviders.length && !env.EMAIL_FROM) {
    throw new Error('EMAIL_FROM não configurado — defina o remetente verificado, ex.: "Pavima <voce@gmail.com>".');
  }

  const result = await sendWithPool(env, PROVIDERS, { to, subject, text, html, code });

  if (result.provider === 'dev' && Array.isArray(env.__devCodes)) {
    env.__devCodes.push({ to, code, purpose });
  }
  return result;
}
