// "Send feedback": POST { message, email ('' or an address), kind, source: 'landing', lang, website } to the feedback
// worker (website = the honeypot, empty for people). The text stays in the form until the server says it arrived (201);
// any failure says so and points at GitHub Issues. CORS only lets the real domain in: elsewhere this is the error state.
import { t, current } from './i18n.js';

export const ENDPOINT = 'https://villagent-feedback.wampaland.com.ar/api/feedback';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function init() {
  const form = document.getElementById('fb-form'), send = document.getElementById('fb-send'), status = document.getElementById('fb-status');
  const msg = form.elements.message, email = form.elements.email;
  const say = (text, cls = '') => { status.textContent = text; status.className = `fb-status ${cls}`; };
  for (const f of [msg, email]) f.addEventListener('input', () => f.removeAttribute('aria-invalid'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = msg.value.trim(), mail = email.value.trim();
    if (!message) { msg.setAttribute('aria-invalid', 'true'); msg.focus(); return say(t('fb.empty'), 'err'); }
    if (mail && !EMAIL.test(mail)) { email.setAttribute('aria-invalid', 'true'); email.focus(); return say(t('fb.bademail'), 'err'); }
    const body = { message, email: mail, kind: form.elements.kind.value, source: 'landing', lang: current(), website: form.elements.website.value };
    send.disabled = true; send.textContent = t('fb.sending'); say('');
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
      clearTimeout(timer);
      if (r.status === 429) return say(t('fb.slow'), 'err');
      if (!r.ok) throw new Error(String(r.status));
      form.reset(); say(t('fb.ok'), 'ok');
    } catch { say(t('fb.err'), 'err'); }
    finally { send.disabled = false; send.textContent = t('fb.send'); }
  });
}
