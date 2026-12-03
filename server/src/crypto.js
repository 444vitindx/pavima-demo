// crypto.js — funções de criptografia sem dependências.
// Roda igual em Cloudflare Workers e em Node (usa o Web Crypto global).
// Escolha de hash: PBKDF2-SHA256 (nativo e rápido) — bcrypt estoura o limite
// de 10ms de CPU do plano grátis do Workers.

const ENC = new TextEncoder();

export function randomBytes(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function bytesToHex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

function bytesToB64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32) {
  return bytesToB64url(randomBytes(bytes));
}

// Código OTP de 6 dígitos (numérico, seguro).
export function randomCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return n.toString().padStart(6, '0');
}

export async function sha256Hex(str) {
  const d = await crypto.subtle.digest('SHA-256', ENC.encode(str));
  return bytesToHex(new Uint8Array(d));
}

// Compara duas strings em tempo constante (evita timing attack).
export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const PBKDF2_ITER = 100000;

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    'raw', ENC.encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256
  );
  return new Uint8Array(bits);
}

// Formato armazenado: pbkdf2$<iter>$<saltB64url>$<hashB64url>
// O "pepper" (env.PEPPER) é opcional e fica no segredo, não no banco.
export async function hashPassword(password, pepper = '') {
  const salt = randomBytes(16);
  const hash = await pbkdf2(password + pepper, salt, PBKDF2_ITER);
  return `pbkdf2$${PBKDF2_ITER}$${bytesToB64url(salt)}$${bytesToB64url(hash)}`;
}

export async function verifyPassword(password, stored, pepper = '') {
  try {
    const parts = String(stored).split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const iter = parseInt(parts[1], 10);
    const salt = b64urlToBytes(parts[2]);
    const expected = parts[3];
    const got = bytesToB64url(await pbkdf2(password + pepper, salt, iter));
    return constantTimeEqual(got, expected);
  } catch {
    return false;
  }
}

// UUID v4 (para ids de linha), sem dependência.
export function uuid() {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = bytesToHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
