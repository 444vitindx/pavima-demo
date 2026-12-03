// index.js — roteador da Pavima API (Cloudflare Worker).
// Entry: export default { fetch } — chamado pelo runtime do Workers.
// export { handle } é usado pelos testes locais em Node.

import { json, fail, applyCors } from './http.js';
import * as auth from './auth.js';

const ROUTES = [
  ['GET', '/api/health', async () => json({ ok: true, service: 'pavima-api', time: Date.now() })],
  ['POST', '/api/auth/register', auth.register],
  ['POST', '/api/auth/verify', auth.verify],
  ['POST', '/api/auth/resend', auth.resend],
  ['POST', '/api/auth/login', auth.login],
  ['GET', '/api/auth/me', auth.me],
  ['POST', '/api/auth/logout', auth.logout],
  ['POST', '/api/auth/forgot', auth.forgot],
  ['POST', '/api/auth/reset', auth.reset],
];

export async function handle(request, env) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return applyCors(new Response(null, { status: 204 }), request, env);
  }

  let response;
  try {
    const route = ROUTES.find(([m, path]) => m === method && path === url.pathname);
    response = route ? await route[2](request, env) : fail('Rota não encontrada.', 404);
  } catch (err) {
    console.error('pavima:erro', err && err.stack ? err.stack : err);
    response = fail('Erro interno do servidor.', 500);
  }
  return applyCors(response, request, env);
}

export default {
  fetch(request, env, ctx) {
    return handle(request, env, ctx);
  },
};
