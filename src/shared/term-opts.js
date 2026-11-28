// Opciones > Terminal (audit power item 18), pure: the xterm options from ui, the monospace fonts a PC has, and the extra
// `claude` arguments. Main re-validates everything the renderer sends (patch.js) and parses the arguments again at every
// spawn: they become an argv array for node-pty, never a command line through a shell.

export const FONTS = ['Cascadia Mono', 'Cascadia Code', 'Consolas', 'JetBrains Mono'];
const FONT_FILE = { 'Cascadia Mono': /^cascadiamono/i, 'Cascadia Code': /^cascadiacode/i, Consolas: /^consola/i, 'JetBrains Mono': /^jetbrainsmono/i };
export const CURSORS = ['block', 'bar', 'underline'];
export const SCROLLBACK = [1000, 5000, 10000, 50000];

// the file names in the font folders -> the families found, in FONTS order. Cascadia Mono is always offered: it is the
// default and the font stack falls back to Consolas when it's missing
export const fontsIn = (files) => FONTS.filter((f, i) => !i || files.some((n) => FONT_FILE[f].test(n)));

// the xterm options Opciones sets (the rest are terminals.js's own)
export function xtermOptions(ui = {}) {
  const font = FONTS.includes(ui.termFont) ? ui.termFont : FONTS[0];
  return {
    fontFamily: `${font === FONTS[0] ? '' : `'${font}', `}'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace`,
    cursorStyle: CURSORS.includes(ui.cursorStyle) ? ui.cursorStyle : 'block',
    cursorBlink: ui.cursorBlink === true,
    scrollback: SCROLLBACK.includes(ui.scrollback) ? ui.scrollback : 5000,
  };
}

// ---- the extra `claude` arguments (global): a whitelist of flags, each value checked by its own pattern ----
const MODEL = /^[\w.:[\]-]{1,80}$/;
const PATH = /^[\p{L}\p{N}_ .\\/:~()-]{1,260}$/u; // a folder: letters, digits and path punctuation only
const VALUED = { '--model': MODEL, '--fallback-model': MODEL, '--permission-mode': /^[A-Za-z]{1,40}$/, '--add-dir': PATH };
const FLAGS = new Set(['--verbose']);
// what a shell would read as code: never accepted anywhere, quoted or not ('"' only quotes a value)
const META = /[&|<>^%!;$`'\r\n\0]/;
export const ARGS_MAX = 500;

// s -> { args } or { error: an i18n key, arg: what was refused }
export function parseClaudeArgs(s) {
  if (typeof s !== 'string' || s.length > ARGS_MAX) return { error: 'set.args.long', arg: '' };
  if (META.test(s)) return { error: 'set.args.chars', arg: META.exec(s)[0].trim() || ' ' };
  if ((s.match(/"/g) ?? []).length % 2) return { error: 'set.args.quote', arg: '"' };
  const toks = [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => ({ v: m[1] ?? m[2], quoted: m[1] !== undefined }));
  const args = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const [flag, inline] = !t.quoted && t.v.startsWith('--') && t.v.includes('=') ? [t.v.slice(0, t.v.indexOf('=')), t.v.slice(t.v.indexOf('=') + 1)] : [t.v, null];
    if (t.quoted || !(Object.hasOwn(VALUED, flag) || FLAGS.has(flag))) return { error: 'set.args.flag', arg: t.v };
    if (FLAGS.has(flag)) { if (inline !== null) return { error: 'set.args.flag', arg: t.v }; args.push(flag); continue; }
    const v = inline ?? toks[++i]?.v;
    if (v === undefined || v.startsWith('-') || !VALUED[flag].test(v)) return { error: 'set.args.value', arg: flag };
    args.push(flag, v);
  }
  return { args };
}
