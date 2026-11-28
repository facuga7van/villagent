// In-app feedback (the tray's "Enviar comentarios", Acerca de's button): the draft's shape, the payload main posts, what
// the server's answer means. Pure except send(), whose fetch is injected. Only the seven payload fields ever leave the PC:
// the text, the email if given, the kind, where from, the UI language, the app version and the Windows version. Never a
// log, a path, terminal content or a project name
export const FEEDBACK_URL = 'https://villagent-feedback.wampaland.com.ar/api/feedback';
export const KINDS = ['bug', 'idea', 'other'];
export const MAX = 4000;
export const EMAIL_MAX = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emptyDraft = () => ({ kind: 'bug', message: '', email: '' });

// the stored draft (ui.feedback), as typed: what the patch rule takes. Exactly these three keys
export const isDraft = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 3 && KINDS.includes(v.kind)
  && typeof v.message === 'string' && v.message.length <= MAX && typeof v.email === 'string' && v.email.length <= EMAIL_MAX;

// the body main posts, or null when the draft can't go (no text or too long, an unknown kind, an email that isn't one).
// ctx = { lang: the UI's, appVersion, os } from main
export function payload(d, { lang, appVersion, os }) {
  if (!d || typeof d !== 'object') return null;
  const message = typeof d.message === 'string' ? d.message.trim() : '';
  const email = typeof d.email === 'string' ? d.email.trim() : null;
  if (!message || message.length > MAX || !KINDS.includes(d.kind) || email === null || (email && (email.length > EMAIL_MAX || !EMAIL.test(email)))) return null;
  return { message, email, kind: d.kind, source: 'app', lang: lang === 'en' ? 'en' : 'es', appVersion: String(appVersion), os: String(os) };
}

// the server's status -> { ok: true } | { ok: false, reason: 'rate_limited' | 'invalid' | 'server' }
// ponytail: 429's Retry-After isn't read; the form just says "in a few minutes"
export function result(status) {
  if (status >= 200 && status < 300) return { ok: true };
  if (status === 429) return { ok: false, reason: 'rate_limited' };
  if (status === 400 || status === 413 || status === 415) return { ok: false, reason: 'invalid' };
  return { ok: false, reason: 'server' };
}

// main's POST: an invalid draft never reaches the network; a network error or the 10 s timeout = 'offline'
export async function send(draft, ctx, { url = FEEDBACK_URL, fetch = globalThis.fetch, timeout = 10000 } = {}) {
  const body = payload(draft, ctx);
  if (!body) return { ok: false, reason: 'invalid' };
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  } catch { return { ok: false, reason: 'offline' }; }
  return result(res.status);
}
