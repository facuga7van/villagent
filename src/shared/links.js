// File and folder paths in one terminal line (the renderer's link provider sends these to main, which keeps the ones that
// exist: a candidate here costs one cached fs.stat, never an underline by itself). Pure: no node, no DOM.
//   findPaths(line) -> [{ start, end, path, line, col }]: line.slice(start, end) is what gets underlined (the path and
//   its :line:col), path is what main resolves, line/col the trailing numbers (null when absent)
// URLs are the web-links addon's: anything with a scheme is skipped here.

const ABS = /^(?:[A-Za-z]:[\\/]|\\\\[^\\/\s]|~[\\/]|\.{1,2}[\\/]|\/[A-Za-z]\/)/; // drive, UNC, home, ./ ../, Git Bash's /d/
const BARE = /^\w[\w.-]*\.[A-Za-z][A-Za-z0-9]{0,7}$/; // README.md, package.json
const MAX = 1024;

function pathLike(p, quoted) {
  if (!p || p.length > MAX || /[\0<>|*?"]/.test(p)) return false;
  if (/^[A-Za-z][\w+.-]+:/.test(p)) return false; // a scheme (https:, mailto:, file:): never a path here
  if (ABS.test(p)) return quoted || !/\s/.test(p);
  if (/\s/.test(p)) return false;
  return (/[\\/]/.test(p) && /[A-Za-z]/.test(p)) || BARE.test(p);
}

// a trailing :line or :line:col -> [path, line, col]
function lineCol(s) {
  const m = /:(\d{1,7})(?::(\d{1,5}))?$/.exec(s);
  if (!m || m.index < 1 || /^[A-Za-z]$/.test(s.slice(0, m.index))) return [s, null, null];
  return [s.slice(0, m.index), +m[1], m[2] ? +m[2] : null];
}

// what punctuation around a word in prose is not part of it: leading ([{< and trailing .,;:!?>]} always, a trailing ) only
// when it has no ( to close
function trim(s, start) {
  let a = 0, b = s.length;
  while (a < b && '([{<'.includes(s[a])) a++;
  for (;;) {
    const c = s[b - 1];
    if (b > a && '.,;:!?>]}'.includes(c)) { b--; continue; }
    if (b > a && c === ')') {
      const w = s.slice(a, b);
      if (w.split(')').length > w.split('(').length) { b--; continue; }
    }
    break;
  }
  return { text: s.slice(a, b), start: start + a };
}

export function findPaths(line) {
  const out = [], taken = [];
  const add = (text, start, quoted) => {
    const [p, ln, col] = lineCol(text);
    if (!pathLike(p, quoted)) return false;
    out.push({ start, end: start + text.length, path: p, line: ln, col });
    return true;
  };
  // quoted first ("", '', ``): the only way a path with spaces is one. Quoted prose isn't path-like and frees its words
  for (const m of line.matchAll(/(["'`])([^"'`\r\n]{1,1024}?)\1/g)) {
    if (add(m[2], m.index + 1, true)) taken.push([m.index, m.index + m[0].length]);
  }
  for (const m of line.matchAll(/[^\s"'`]+/g)) {
    if (taken.some(([a, b]) => m.index < b && m.index + m[0].length > a)) continue;
    if (m[0].includes('://')) continue;
    const t = trim(m[0], m.index);
    add(t.text, t.start, false);
  }
  return out.sort((x, y) => x.start - y.start);
}
