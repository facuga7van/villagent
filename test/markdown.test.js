import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, esc } from '../src/shared/markdown.js';

test('blocks: headings, paragraphs with line breaks, rules, quotes', () => {
  assert.equal(render('# Title\n\nline one\nline two\n\n---\n\n> quoted\n> more'), '<h1>Title</h1><p>line one<br>line two</p><hr><blockquote><p>quoted<br>more</p></blockquote>');
  assert.equal(render('### Pasos ###'), '<h3>Pasos</h3>');
});

test('lists: tight, ordered with a start, nested, an item with a code block, interrupting a paragraph', () => {
  assert.equal(render('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(render('3. three\n4. four'), '<ol start="3"><li>three</li><li>four</li></ol>');
  assert.equal(render('- a\n  - a1\n  - a2\n- b'), '<ul><li>a<ul><li>a1</li><li>a2</li></ul></li><li>b</li></ul>');
  assert.equal(render('1. Abrir WordPress\n   ```\n   wp-admin\n   ```\n2. Guardar'),
    '<ol><li><p>Abrir WordPress</p><div class="code"><button class="copy" type="button" tabindex="-1">Copy</button><pre><code>wp-admin</code></pre></div></li><li>Guardar</li></ol>');
  assert.equal(render('Pasos:\n1. uno\n2. dos'), '<p>Pasos:</p><ol><li>uno</li><li>dos</li></ol>');
  assert.equal(render('- a\n* b'), '<ul><li>a</li><li>b</li></ul>'); // same kind (bullets): one list
  assert.equal(render('- a\n1. b'), '<ul><li>a</li></ul><ol><li>b</li></ol>');
});

test('code: fences keep their text verbatim and escaped; the copy word; the language as data', () => {
  assert.equal(render('```js\nif (a < b && c) **x**\n```', { copy: 'Copiar' }),
    '<div class="code"><button class="copy" type="button" tabindex="-1">Copiar</button><pre><code data-lang="js">if (a &lt; b &amp;&amp; c) **x**</code></pre></div>');
  assert.equal(render('~~~\nunclosed'), '<div class="code"><button class="copy" type="button" tabindex="-1">Copy</button><pre><code>unclosed</code></pre></div>');
});

test('inline: bold, italic, struck, code, snake_case untouched', () => {
  assert.equal(render('**bold** and *it* and _it_ and ~~no~~ and `a*b*c` and snake_case_name'),
    '<p><strong>bold</strong> and <em>it</em> and <em>it</em> and <del>no</del> and <code class="ic">a*b*c</code> and snake_case_name</p>');
  assert.equal(render('``a ` b``'), '<p><code class="ic">a ` b</code></p>');
});

test('links: http(s) only, as spans with data-href; bare URLs; anything else shows as text', () => {
  assert.equal(render('[docs](https://x.dev/a?b=1&c=2) y https://ghl.com/x.'),
    '<p><span class="lnk" data-href="https://x.dev/a?b=1&amp;c=2">docs</span> y <span class="lnk" data-href="https://ghl.com/x">https://ghl.com/x</span>.</p>');
  assert.equal(render('[run](javascript:alert(1))'), '<p>run)</p>'); // never a link; the leftover paren is text
  assert.equal(render('[f](src/main.js)'), '<p>f</p>');
  assert.equal(render('![logo](https://x/y.png)'), '<p><span class="img">[logo]</span></p>');
  // a label with its own marks (code, an image) shares the placeholders: never "undefined"
  assert.equal(render('[`foo`](https://x.com/a)'), '<p><span class="lnk" data-href="https://x.com/a"><code class="ic">foo</code></span></p>');
  assert.equal(render('[`foo`](src/a.js) and `bar`'), '<p><code class="ic">foo</code> and <code class="ic">bar</code></p>');
  assert.equal(render('[![i](u)](https://b.com)'), '<p><span class="lnk" data-href="https://b.com"><span class="img">[i]</span></span></p>');
  assert.equal(render('[**b** `c`](https://b.com)'), '<p><span class="lnk" data-href="https://b.com"><strong>b</strong> <code class="ic">c</code></span></p>');
});

test('tables: a basic grid with alignments and inline marks', () => {
  assert.equal(render('| Campo | Valor |\n|:--|--:|\n| **a** | `b` |\n| c \\| d |'),
    '<div class="tbl"><table><thead><tr><th>Campo</th><th class="right">Valor</th></tr></thead><tbody><tr><td><strong>a</strong></td><td class="right"><code class="ic">b</code></td></tr><tr><td>c | d</td><td class="right"></td></tr></tbody></table></div>');
});

// every tag the renderer may write, with the only attributes it may carry: anything else came from the input
const TAGS = /^(p|br|h[1-6]|hr|blockquote|ul|ol|li|div|button|pre|code|table|thead|tbody|tr|th|td|strong|em|del|span)$/;
const ATTRS = /^(class|type|tabindex|data-href|data-lang|start)$/;
const badTags = (html) => [...html.matchAll(/<\/?([a-z0-9]+)([^>]*)>/gi)].filter(([, tag, attrs]) =>
  !TAGS.test(tag) || [...attrs.matchAll(/\s([^\s=]+)(?:="[^"]*")?/g)].some(([, a]) => !ATTRS.test(a)) || !/^(\s[a-z-]+(="[^"]*")?)*$/.test(attrs)).map((m) => m[0]);

// the transcript is untrusted: no tag, attribute or URL scheme of it may survive as markup
test('XSS: raw HTML, attributes and scripts render as text, everywhere', () => {
  const evil = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:alert(1)">x</a>', '"><svg onload=alert(1)>', '<iframe srcdoc="<script>x</script>">'];
  for (const e of evil) {
    for (const md of [e, `# ${e}`, `- ${e}`, `> ${e}`, `**${e}**`, `| ${e} | b |\n|--|--|\n| ${e} | c |`, `\`\`\`\n${e}\n\`\`\``, `\`${e}\``, `[${e}](https://x.dev)`]) {
      const html = render(md);
      assert.deepEqual(badTags(html), [], `${md} -> ${html}`);
    }
  }
  // a crafted URL can't break out of data-href
  const h = render('[x](https://a.dev/"onmouseover="alert(1))');
  assert.deepEqual(badTags(h), [], h);
  assert.equal(render('https://a.dev/<b>'), '<p><span class="lnk" data-href="https://a.dev/">https://a.dev/</span>&lt;b&gt;</p>');
  // the placeholder characters can't be smuggled in
  assert.equal(render('\u00000\u0001 `x`'), '<p>0 <code class="ic">x</code></p>');
  assert.equal(esc(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
});

test('a huge single line is only escaped, fast (the lazy patterns are quadratic on it)', () => {
  const line = '*a_ `b '.repeat(10000) + '<x>';
  const t0 = Date.now(), html = render(line);
  assert.ok(Date.now() - t0 < 500, `${Date.now() - t0} ms`);
  assert.ok(html.startsWith('<p>*a_ `b ') && html.endsWith('&lt;x&gt;</p>') && !html.includes('<em>'));
});
