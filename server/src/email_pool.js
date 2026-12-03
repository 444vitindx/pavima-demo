// email_pool.js — envia por vários provedores, trocando quando um estoura o
// limite diário ou dá erro de quota. Mesma ideia do pool de contas do Drive.
//
// Cada provedor no mapa tem: { limit, ready(env), send(env, payload) }.
// Os contadores ficam no D1 (tabela email_usage), por provedor e por dia (UTC),
// então reiniciar o Worker não zera nada.

import { getUsage, incrUsage, setUsageCooldown } from './db.js';

function dayUTC(now) {
  return new Date(now).toISOString().slice(0, 10);
}

function nextMidnightUTC(now) {
  const d = new Date(now);
  d.setUTCHours(24, 0, 0, 0);
  return d.getTime();
}

function providerOrder(env) {
  return String(env.EMAIL_PROVIDERS || 'dev')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// Tenta cada provedor na ordem configurada até um enviar.
// Devolve { provider } ou lança Error se nenhum conseguiu.
export async function sendWithPool(env, providers, payload, now = Date.now()) {
  const day = dayUTC(now);
  const errors = [];

  for (const name of providerOrder(env)) {
    const p = providers[name];
    if (!p) { errors.push(`${name}: desconhecido`); continue; }
    if (typeof p.ready === 'function' && !p.ready(env)) { errors.push(`${name}: sem chave`); continue; }

    // 'dev' não conta limite nem usa cooldown — só registra no console.
    if (name === 'dev') {
      await p.send(env, payload);
      return { provider: 'dev' };
    }

    const row = await getUsage(env.DB, name, day);
    if (row && row.cooldown_until > now) { errors.push(`${name}: em espera`); continue; }
    if (row && row.used >= p.limit) {
      await setUsageCooldown(env.DB, name, day, nextMidnightUTC(now), 'limite diário');
      errors.push(`${name}: limite diário`);
      continue;
    }

    try {
      await p.send(env, payload);
      await incrUsage(env.DB, name, day);
      return { provider: name };
    } catch (e) {
      const quota = e && e.quota === true;
      await setUsageCooldown(env.DB, name, day, quota ? nextMidnightUTC(now) : 0, String(e.message || e));
      errors.push(`${name}: ${e.message || e}`);
      // segue para o próximo provedor
    }
  }

  throw new Error('Nenhum provedor de email disponível -> ' + errors.join(' | '));
}
