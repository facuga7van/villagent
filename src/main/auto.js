// Automated driver (ALDEA_AUTO=1), ported from the spike's auto.js. Real input through sendInputEvent, terminals
// through __t.create (never the native dialog), the fake clipboard from main. Every check logs one line
// `PASS|FAIL|KNOWN <name> <detail>` to <logDir>/auto.log; the exit code is 0 only with no FAIL.
//
// Checks (plan Task 9 + its BINDING review fixes):
//   hooks-settings  StopFailure/PostToolUseFailure load without a settings warning (Task 5 fix)
//   1 listo-hidden  "say hi" reaches listo on the hidden claude
//   2 shift-enter, paste-no-submit, ctrlc-copy
//   3 focus-ctrl2, focus-strip-click, focus-divider-release
//     TODO(Task 12): focus-context-menu, focus in the terminal after a context-menu action
//   4 scroll-kept (shell: claude's alternate screen has no viewportY)
//   5 no-resize-on-switch, show-under-50ms
//   6 ctrl-r, ctrl-w reach the PTY and the window stays open
//   7 scrollback-resize (KNOWN, never blocks)
//   8 next-oldest-attn, attn-stays (focus reports must not clear it)
//   + hold-ctrl-shift-w closes ONE terminal
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SANDBOX = process.env.ALDEA_SANDBOX || 'D:\\tmp\\aldea-spikes\\sandbox';
const SCREENS = fileURLToPath(new URL('../../docs/screens/', import.meta.url));
const WATCHDOG_MS = 8 * 60 * 1000;

export function runAuto(win, { log, logDir, shutdown }) {
  const wc = win.webContents;
  const EVENTS = path.join(logDir, 'events.log');
  const AUTO_LOG = path.join(logDir, 'auto.log');
  let fails = 0;
  const check = (verdict, name, detail = '') => {
    const v = verdict === true ? 'PASS' : verdict === false ? 'FAIL' : verdict;
    if (v === 'FAIL') fails++;
    const line = `${v} ${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
    fs.appendFileSync(AUTO_LOG, line + '\n');
    log(`auto ${line}`);
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (s) => wc.executeJavaScript(s);
  const q = JSON.stringify;
  const ev = (o) => wc.sendInputEvent(o);
  const press = (keyCode, modifiers = []) => { ev({ type: 'keyDown', keyCode, modifiers }); ev({ type: 'keyUp', keyCode, modifiers }); };
  const type = async (s) => { for (const ch of s) { ev({ type: 'keyDown', keyCode: ch }); ev({ type: 'char', keyCode: ch }); ev({ type: 'keyUp', keyCode: ch }); await sleep(15); } };
  const since = (t0) => fs.readFileSync(EVENTS, 'utf8').split('\n').filter((l) => +l.split(' ')[0] >= t0);
  const waitLog = async (re, t0, ms = 60000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
      const hit = since(t0).find((l) => re.test(l));
      if (hit) return +hit.split(' ')[0];
    }
    return 0;
  };
  const waitFor = async (expr, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await js(expr)) return true; return false; };
  const dump = async (id) => (await js(`__t.dump(${q(id)})`)) ?? '';
  const active = () => js('__t.active()');
  // the keyboard is in the VISIBLE view's xterm textarea (only one view is visible)
  const focusOk = () => js(`(() => { const a = document.activeElement; return !!a && a.classList.contains('xterm-helper-textarea') && a.closest('.term')?.style.display !== 'none'; })()`);
  const markClass = (id) => js(`document.querySelector('.mark[data-id=${q(id)}]')?.className ?? null`);
  const rect = (sel) => js(`(() => { const r = document.querySelector(${q(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  const shot = async (name) => {
    try { fs.mkdirSync(SCREENS, { recursive: true }); fs.writeFileSync(path.join(SCREENS, `chunk1-${name}.png`), (await wc.capturePage()).toPNG()); }
    catch (e) { log(`auto shot-error ${name} ${e.message}`); }
  };

  async function claudeReady(id) {
    if (!(await waitFor(`/trust|❯/i.test(__t.dump(${q(id)}) || '')`, 60000))) return false;
    // a folder Claude hasn't seen asks to trust it first
    if (!/❯/.test(await dump(id))) { await sleep(500); press('Enter'); }
    return waitFor(`/❯/.test(__t.dump(${q(id)}) || '')`, 30000);
  }

  async function run() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    await shot('boot');

    // ---- setup: t1, t2 claude, t3 shell (list positions 1, 2, 3) ----
    const mk = async (kind) => {
      const r = await js(`__t.create({ group: 'g1', cwd: ${q(SANDBOX)}, kind: ${q(kind)} })`);
      if (!r?.terminal) throw new Error(`create ${kind}: ${q(r)}`);
      return r.terminal.id;
    };
    const t1 = await mk('claude');
    if (!(await claudeReady(t1))) throw new Error(`${t1} never showed the prompt`);
    const t2 = await mk('claude');
    if (!(await claudeReady(t2))) throw new Error(`${t2} never showed the prompt`);
    const t3 = await mk('shell');
    if (!(await waitFor(`/PS /.test(__t.dump(${q(t3)}) || '')`))) throw new Error(`${t3} never showed the prompt`);
    log(`auto terminals ${t1} ${t2} ${t3}`);

    const warn = /^.*(invalid|settings? (error|warning)|hook.*(error|unknown)).*$/im.exec((await dump(t1)) + '\n' + (await dump(t2)));
    check(!warn, 'hooks-settings', warn ? warn[0].trim() : 'no settings warning in either claude at boot');

    // ---- 2a + 1 + 3a: Shift+Enter, say hi, then hide it with Ctrl+2 ----
    press('1', ['control']); await sleep(400);
    let t0 = Date.now();
    await type('say hi'); press('Enter', ['shift']); await type('in one word'); await sleep(300);
    const early = await waitLog(new RegExp(`hook ${t1} UserPromptSubmit`), t0, 300);
    press('Enter');
    const ups = await waitLog(new RegExp(`hook ${t1} UserPromptSubmit`), t0, 20000);
    const upsLine = since(t0).find((l) => l.includes(`hook ${t1} UserPromptSubmit`)) ?? '';
    check(!early && !!ups && upsLine.includes('say hi\\nin one word'), 'shift-enter', upsLine.split(' UserPromptSubmit ')[1] ?? 'no UserPromptSubmit');
    press('2', ['control']); await sleep(400);
    check((await active()) === t2 && (await focusOk()), 'focus-ctrl2', { active: await active(), focus: await focusOk() });
    const listo = await waitLog(new RegExp(`state ${t1} listo`), t0, 120000);
    check(!!listo && (await active()) !== t1, 'listo-hidden', { ms: listo ? listo - t0 : null, active: await active() });

    // ---- 2b, 2c: on t2, multi-line paste doesn't submit; Ctrl+C with a selection copies, no \x03 ----
    await js(`window.api.send('clipWrite', 'paste line A\\r\\npaste line B\\r\\n')`); await sleep(200);
    t0 = Date.now();
    press('V', ['control']); await sleep(2000);
    const pasted = /paste line B/.test(await dump(t2));
    const submitted = since(t0).some((l) => l.includes(`hook ${t2} UserPromptSubmit`));
    check(pasted && !submitted, 'paste-no-submit', { pasted, submitted, input: since(t0).filter((l) => l.includes(`input ${t2} `)).map((l) => l.split(' ').slice(3).join(' ')) });
    const row = (await dump(t2)).split('\n').findIndex((l) => /paste line A/.test(l));
    const col = (await dump(t2)).split('\n')[row]?.indexOf('paste line A') ?? 0;
    await js(`__t.select(${q(t2)}, ${col}, ${row}, 12)`); await sleep(100);
    t0 = Date.now();
    press('C', ['control']); await sleep(500);
    const clip = await js(`window.api.invoke('clipRead')`);
    const etx = since(t0).some((l) => l.includes('\\u0003'));
    check(clip === 'paste line A' && !etx, 'ctrlc-copy', { clip, sentETX: etx });
    press('C', ['control']); await sleep(800); // no selection now: a real \x03 clears the draft

    // ---- 6: Ctrl+R and Ctrl+W reach the PTY, the window stays open ----
    press('1', ['control']); await sleep(400);
    t0 = Date.now();
    press('R', ['control']); await sleep(500);
    press('Escape'); await sleep(400);
    press('W', ['control']); await sleep(500);
    const lines = since(t0);
    const open = !win.isDestroyed() && win.isVisible();
    check(lines.some((l) => l.includes(`input ${t1} "\\u0012"`)) && open, 'ctrl-r', { open });
    check(lines.some((l) => l.includes(`input ${t1} "\\u0017"`)) && open, 'ctrl-w', { open });

    await shot('claude');

    // ---- 3b: a click on a strip mark ----
    const m2 = await rect(`.mark[data-id="${t2}"]`);
    ev({ type: 'mouseDown', x: m2.x, y: m2.y, button: 'left', clickCount: 1 });
    ev({ type: 'mouseUp', x: m2.x, y: m2.y, button: 'left', clickCount: 1 });
    await sleep(500);
    check((await active()) === t2 && (await focusOk()), 'focus-strip-click', { active: await active(), focus: await focusOk() });

    // ---- 3c: a divider drag, released (pointer events through the real input path) ----
    const d = await rect('#divider');
    const h0 = await js(`document.getElementById('village').offsetHeight`);
    ev({ type: 'mouseDown', x: d.x, y: d.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 6; k++) { ev({ type: 'mouseMove', x: d.x, y: d.y - k * 10, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(30); }
    ev({ type: 'mouseUp', x: d.x, y: d.y - 60, button: 'left', clickCount: 1 });
    await sleep(600);
    const h1 = await js(`document.getElementById('village').offsetHeight`);
    check(h1 > h0 && (await active()) === t2 && (await focusOk()), 'focus-divider-release', { village: `${h0}->${h1}`, active: await active(), focus: await focusOk() });
    await sleep(500); // the refit's resizeAll (80 ms debounce) lands before check 5 starts counting

    // ---- 4: scroll kept across switches (shell) ----
    press('3', ['control']); await sleep(400);
    await type('1..200'); press('Return');
    if (!(await waitFor(`/^200\\s*$/m.test(__t.dump(${q(t3)}) || '')`))) throw new Error('1..200 never printed');
    await sleep(500);
    await js(`__t.scrollLines(${q(t3)}, -10)`); await sleep(200);
    const y0 = await js(`__t.viewportY(${q(t3)})`);
    press('2', ['control']); await sleep(400);
    press('3', ['control']); await sleep(400);
    const y1 = await js(`__t.viewportY(${q(t3)})`);
    check(y0 > 0 && y0 === y1, 'scroll-kept', { before: y0, after: y1 });

    // ---- 5: 4 switches, zero resizeAll, every show() < 50 ms ----
    await js('__t.showMs()');
    t0 = Date.now();
    for (const n of ['1', '3', '2', '3']) { press(n, ['control']); await sleep(400); }
    const resizes = since(t0).filter((l) => / resizeAll /.test(l)).length;
    const ms = (await js('__t.showMs()')).map((x) => Math.round(x * 10) / 10);
    check(resizes === 0, 'no-resize-on-switch', { resizeAll: resizes });
    check(ms.length === 4 && ms.every((x) => x < 50), 'show-under-50ms', { ms });

    // ---- 7: scrollback after a shrink and a grow (shell); KNOWN, never blocks ----
    const [w, h] = win.getSize();
    win.setSize(Math.round(w * 0.6), Math.round(h * 0.5)); await sleep(1500);
    win.setSize(w, h); await sleep(1500);
    const buf = await dump(t3);
    const counts = new Map();
    for (const l of buf.split('\n')) { const m = /^\s*(\d+)\s*$/.exec(l); if (m) counts.set(+m[1], (counts.get(+m[1]) ?? 0) + 1); }
    const bad = Array.from({ length: 200 }, (_, i) => i + 1).filter((n) => counts.get(n) !== 1);
    if (!bad.length) check(true, 'scrollback-resize', 'every number 1..200 once');
    else {
      fs.writeFileSync(path.join(logDir, 'dump-scrollback.txt'), buf);
      check('KNOWN', 'scrollback-resize', { notOnce: bad.slice(0, 20), count: bad.length, dump: buf });
    }

    // ---- 8: two real attn (Write permission), Ctrl+Shift+A goes to the OLDEST, still attn 1 s later ----
    const ask = async (id, n, file) => {
      press(n, ['control']); await sleep(400);
      const s = Date.now();
      await type(`Use the Write tool to create ${file} containing hi. Nothing else.`); press('Enter');
      press('3', ['control']); await sleep(300); // hidden while it asks
      return waitLog(new RegExp(`state ${id} attn`), s, 120000);
    };
    const a2 = await ask(t2, '2', 'aldea-auto-b.txt');
    const a1 = a2 && (await ask(t1, '1', 'aldea-auto-a.txt'));
    if (!a2 || !a1) check(false, 'next-oldest-attn', { attn: { [t2]: !!a2, [t1]: !!a1 } });
    else {
      await sleep(800);
      await shot('attn');
      t0 = Date.now();
      press('A', ['control', 'shift']); await sleep(1000);
      const now = await active();
      check(now === t2 && (await focusOk()), 'next-oldest-attn', { active: now, oldest: t2, focus: await focusOk() });
      const cls = await markClass(t2);
      const moved = since(t0).filter((l) => l.includes(`state ${t2} `));
      check(/s-attn/.test(cls ?? '') && !moved.length, 'attn-stays', { mark: cls, stateLines: moved });
    }
    // deny both prompts: nothing gets written
    for (const n of ['2', '1']) { press(n, ['control']); await sleep(300); press('Escape'); await sleep(600); }
    for (const f of ['aldea-auto-a.txt', 'aldea-auto-b.txt']) fs.rmSync(path.join(SANDBOX, f), { force: true });

    // ---- collapsed ----
    press('H', ['control', 'shift']); await sleep(500);
    await shot('collapsed');
    press('H', ['control', 'shift']); await sleep(500);

    // ---- holding Ctrl+Shift+W closes ONE terminal (auto-repeat never fires close) ----
    press('3', ['control']); await sleep(400);
    const before = await js(`document.querySelectorAll('.term').length`);
    ev({ type: 'keyDown', keyCode: 'W', modifiers: ['control', 'shift'] });
    for (let k = 0; k < 5; k++) { await sleep(50); ev({ type: 'keyDown', keyCode: 'W', modifiers: ['control', 'shift', 'isAutoRepeat'] }); }
    ev({ type: 'keyUp', keyCode: 'W', modifiers: ['control', 'shift'] });
    await sleep(1000);
    const after = await js(`document.querySelectorAll('.term').length`);
    const left = await js(`[...document.querySelectorAll('.mark')].map((m) => m.dataset.id)`);
    check(before - after === 1 && !left.includes(t3) && left.includes(t1) && left.includes(t2), 'hold-ctrl-shift-w', { views: `${before}->${after}`, left });
  }

  const watchdog = setTimeout(() => { check(false, 'watchdog', `still running after ${WATCHDOG_MS / 1000} s`); finish(); }, WATCHDOG_MS);
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    const code = fails ? 1 : 0;
    fs.appendFileSync(AUTO_LOG, `DONE fails=${fails} exit=${code}\n`);
    log(`auto done fails=${fails}`);
    console.log(`aldea auto: ${fails} FAIL, log ${AUTO_LOG}`);
    shutdown(code);
  }

  wc.once('did-finish-load', () => {
    run().catch((e) => check(false, 'driver-error', e.stack.split('\n').slice(0, 3).join(' | '))).finally(finish);
  });
}
