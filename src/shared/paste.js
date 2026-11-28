// What a paste or a drop writes to a PTY (renderer/terminals.js). Pure.

// the clipboard can't close the bracket early, and a paste never submits (its trailing newline goes)
export const clean = (txt) => String(txt ?? '').replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]+$/, '');

// dropped files: quoted when they have spaces, space-separated (Windows Terminal's drop)
export const quotePaths = (paths) => (paths || []).filter((p) => typeof p === 'string' && p).map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(' ');

// a shell that doesn't do bracketed paste (PowerShell) runs each line of a paste: more than one asks first, unless the
// setting says never (warn === false)
export const askPaste = ({ kind, text, bracketed, warn }) => kind !== 'claude' && !bracketed && warn !== false && /[\r\n]/.test(text);

// the confirm's preview: how many lines, the first 3 (60 characters each at most)
export function preview(text) {
  const lines = text.split(/\r\n|\r|\n/);
  return { count: lines.length, first: lines.slice(0, 3).map((l) => (l.length > 60 ? `${l.slice(0, 57)}...` : l)) };
}
