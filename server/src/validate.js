// validate.js — validação simples de entrada.

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
// Regex de email pragmático (não tenta cobrir o RFC inteiro).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateUsername(username) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username.trim())) {
    return 'O nome de usuário deve ter 3 a 20 caracteres (letras, números ou _).';
  }
  return null;
}

export function validateEmail(email) {
  if (typeof email !== 'string' || email.length > 254 || !EMAIL_RE.test(email.trim())) {
    return 'Informe um email válido.';
  }
  return null;
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'A senha precisa ter pelo menos 8 caracteres.';
  }
  if (password.length > 200) return 'A senha é muito longa.';
  return null;
}

export function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

export function normalizeUsername(username) {
  return String(username).trim().toLowerCase();
}
