// The reply card's Markdown (a safe subset of what Claude writes): headings, paragraphs, lists (nested), quotes, rules,
// fenced code, tables, **bold**, *italic*, ~~struck~~, `code`, links. Pure: Markdown -> an HTML string the card sets as its
// content. The transcript is untrusted: EVERY character of it goes through esc(), raw HTML shows as text, and a link is
// never an <a>: a span with its URL in data-href (http/https only), opened by the card's Ctrl+click through main (it
// confirms). A single newline inside a paragraph is a line break (Claude's step lists rely on it).
// o.copy: the code blocks' copy button's word
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEAD = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:[ \t]+(.*))?$/;
const TSEP = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/;
const blank = (l) => !l.trim();
const starts = (l) => FENCE.test(l) || HEAD.test(l) || RULE.test(l) || QUOTE.test(l) || ITEM.test(l);

export function render(md, o = {}) {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000\u0001]/g, '').replace(/^\t+/gm, (t) => '    '.repeat(t.length)).split('\n');
  return blocks(lines, o);
}

function blocks(lines, o) {
  const out = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    let m;
    if (blank(l)) { i++; continue; }
    if ((m = FENCE.exec(l))) {
      const close = new RegExp(`^ {0,3}${m[1][0] === '`' ? '`' : '~'}{${m[1].length},}\\s*$`), code = [];
      for (i++; i < lines.length && !close.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push(`<div class="code"><button class="copy" type="button" tabindex="-1">${esc(o.copy ?? 'Copy')}</button><pre><code${m[2] ? ` data-lang="${esc(m[2])}"` : ''}>${esc(code.join('\n'))}</code></pre></div>`);
      continue;
    }
    if ((m = HEAD.exec(l))) { out.push(`<h${m[1].length}>${inline(m[2] ?? '')}</h${m[1].length}>`); i++; continue; }
    if (RULE.test(l)) { out.push('<hr>'); i++; continue; }
    if (QUOTE.test(l)) {
      const q = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i++) q.push(lines[i].replace(QUOTE, ''));
      out.push(`<blockquote>${blocks(q, o)}</blockquote>`);
      continue;
    }
    if (ITEM.test(l)) { const r = list(lines, i, o); out.push(r.html); i = r.i; continue; }
    if (l.includes('|') && i + 1 < lines.length && TSEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const head = cells(l), aligns = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
      const row = (cs, tag) => `<tr>${head.map((_, k) => `<${tag}${aligns[k] ? ` class="${aligns[k]}"` : ''}>${inline(cs[k] ?? '')}</${tag}>`).join('')}</tr>`;
      const body = [];
      for (i += 2; i < lines.length && !blank(lines[i]) && lines[i].includes('|'); i++) body.push(row(cells(lines[i]), 'td'));
      out.push(`<div class="tbl"><table><thead>${row(head, 'th')}</thead><tbody>${body.join('')}</tbody></table></div>`);
      continue;
    }
    const p = [];
    for (; i < lines.length && !blank(lines[i]) && (!p.length || !starts(lines[i])); i++) p.push(lines[i].trim());
    out.push(`<p>${p.map((x) => inline(x)).join('<br>')}</p>`);
  }
  return out.join('');
}

// one list from lines[i]: its items at this indent (a different marker kind ends it), each item's lines dedented and
// rendered as blocks (so a nested list, a code block or a second paragraph inside an item work); a one-paragraph item
// loses its <p> (a tight list)
function list(lines, i, o) {
  const first = ITEM.exec(lines[i]), indent = first[1].length, ordered = /\d/.test(first[2]), items = [];
  while (i < lines.length) {
    const m = ITEM.exec(lines[i]);
    if (!m || m[1].length > indent + 1 || m[1].length < indent || /\d/.test(m[2]) !== ordered) break;
    const pad = m[1].length + m[2].length + 1, item = [m[3] ?? ''];
    for (i++; i < lines.length; i++) {
      const l = lines[i], lead = l.length - l.trimStart().length;
      if (blank(l)) {
        let j = i + 1;
        while (j < lines.length && blank(lines[j])) j++;
        if (j < lines.length && lines[j].length - lines[j].trimStart().length > indent) { item.push(''); continue; }
        break;
      }
      if (lead > indent) { item.push(l.slice(Math.min(lead, pad))); continue; }
      if (starts(l) || item.at(-1) === '') break;
      item.push(l.trim()); // a lazy continuation of the item's paragraph
    }
    const html = blocks(item, o), tight = /^<p>((?:(?!<p>)[\s\S])*?)<\/p>(?=$|<ul|<ol)/.exec(html);
    items.push(`<li>${tight ? tight[1] + html.slice(tight[0].length) : html}</li>`);
  }
  const start = ordered ? parseInt(first[2], 10) : 1;
  return { html: ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`, i };
}

// a table row's cells: the outer pipes dropped, \| kept as a pipe
const cells = (l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

const URL_OK = /^https?:\/\/[^\s<>"'`]+$/i;
const BARE = /\bhttps?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}*_~]/gi;
const link = (url, text) => `<span class="lnk" data-href="${esc(url)}">${text}</span>`;

// the inline marks. Code spans, links and bare URLs are taken out first (placeholders \u0000n\u0001: the input has no
// such characters, render() strips them), the rest is escaped, then the emphasis marks (unaffected by escaping) become
// tags, then the placeholders come back. keep is shared with a link label's own inline() (its code spans, an image in it).
// A line past LONG characters is only escaped: the lazy patterns below are quadratic on one huge line (a minified dump)
const LONG = 20000;
function inline(s, keep = []) {
  if (s.length > LONG) return esc(s);
  const put =(html) => `\u0000${keep.push(html) - 1}\u0001`;
  s = s.replace(/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (_, _b, c) => put(`<code class="ic">${esc(c.length > 2 && c.startsWith(' ') && c.endsWith(' ') ? c.slice(1, -1) : c)}</code>`));
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt) => put(`<span class="img">[${esc(alt || 'image')}]</span>`));
  s = s.replace(/\[([^\]]+)\]\(\s*<?([^\s)>]*)>?(?:\s+"[^"]*")?\s*\)/g, (_, text, url) => put(URL_OK.test(url) ? link(url, inline(text, keep)) : inline(text, keep)));
  s = s.replace(/<(https?:\/\/[^\s<>]+)>/gi, (_, url) => put(link(url, esc(url))));
  s = s.replace(BARE, (url) => put(link(url, esc(url))));
  s = esc(s)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\w])__(?=\S)([\s\S]*?\S)__(?![\w])/g, '<strong>$1</strong>')
    .replace(/\*([^\s*](?:[^*]*?[^\s*])?)\*/g, '<em>$1</em>')
    .replace(/(?<![\w])_([^\s_](?:[^_]*?[^\s_])?)_(?![\w])/g, '<em>$1</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
  return s.replace(/\u0000(\d+)\u0001/g, (_, n) => keep[n]);
}
