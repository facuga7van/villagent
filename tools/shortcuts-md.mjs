// Writes the README's shortcut tables from src/shared/shortcuts.js (b1: one table for every key). Run after changing it:
// node tools/shortcuts-md.mjs (test/shortcuts.test.js fails while the README is behind)
import fs from 'node:fs';
import { markdown } from '../src/shared/shortcuts.js';

const file = new URL('../README.md', import.meta.url);
let s = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n'); // git puts the checkout's line ends back
for (const lang of ['en', 'es']) s = s.replace(new RegExp(`(<!-- shortcuts:${lang} -->\\n)[\\s\\S]*?(<!-- /shortcuts:${lang} -->)`), (_, a, b) => a + markdown(lang) + b);
fs.writeFileSync(file, s);
