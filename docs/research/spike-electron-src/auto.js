// Scripted checklist driver (ALDEA_AUTO=1). Real input events via sendInputEvent, evidence to LOGDIR.
const fs = require('fs');
const path = require('path');
const { clipboard } = require('electron');

module.exports = (win, log, dir) => {
  const wc = win.webContents;
  const LOG = path.join(dir, 'events.log');
  const R = {};
  const res = (k, v) => { R[k] = v; log(`result ${k} ${JSON.stringify(v)}`); fs.writeFileSync(path.join(dir, 'auto-results.json'), JSON.stringify(R, null, 1)); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (s) => wc.executeJavaScript(s);
  const dump = (id) => js(`__t.dump(${JSON.stringify(id)})`);
  const save = async (id, name) => fs.writeFileSync(path.join(dir, `dump-${name}.txt`), await dump(id));
  const shot = async (name) => fs.writeFileSync(path.join(dir, `${name}.png`), (await wc.capturePage()).toPNG());
  const ev = (o) => wc.sendInputEvent(o);
  const press = (keyCode, modifiers = []) => { ev({ type: 'keyDown', keyCode, modifiers }); ev({ type: 'keyUp', keyCode, modifiers }); };
  const type = async (s) => { for (const ch of s) { ev({ type: 'keyDown', keyCode: ch }); ev({ type: 'char', keyCode: ch }); ev({ type: 'keyUp', keyCode: ch }); await sleep(15); } };
  const logSince = (t0) => fs.readFileSync(LOG, 'utf8').split('\n').filter((l) => +l.split(' ')[0] >= t0);
  async function waitLog(re, t0, ms = 60000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
      const hit = logSince(t0).find((l) => re.test(l));
      if (hit) return +hit.split(' ')[0];
    }
    return 0;
  }
  async function waitDump(id, re, ms = 30000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) if (re.test(await dump(id))) return true;
    return false;
  }
  const dupLines = (txt) => {
    const c = {};
    for (const l of txt.split('\n').map((s) => s.trim()).filter((s) => s.length > 12 && /[a-z]{3}/i.test(s))) c[l] = (c[l] || 0) + 1;
    return Object.entries(c).filter(([, n]) => n > 1);
  };
  const screenRect = () => js("(() => { const v = views[__t.active()]; const r = v.el.querySelector('.xterm-screen').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, rows: v.term.rows }; })()");

  wc.once('did-finish-load', async () => {
    // clipboard API is async in Electron 45; the user's clipboard is restored from Windows history after the run
    try {
      await sleep(1000);
      // boot both claudes; accept the folder-trust dialog if it shows
      for (const id of ['t2', 't1']) {
        await js(`show(${JSON.stringify(id)})`);
        const ready = await waitDump(id, /trust|❯/i, 40000);
        if (/trust/i.test(await dump(id)) && !/❯/.test(await dump(id))) { await sleep(500); press('Enter'); await waitDump(id, /❯/, 30000); }
        res(`boot-${id}`, { ready, msSinceBoot: Date.now() - +fs.readFileSync(LOG, 'utf8').split(' ')[0], sessionStartHook: logSince(0).some((l) => l.includes(`hook ${id} SessionStart`)) });
      }
      await sleep(2000);
      await shot('01-boot'); await save('t1', '01-boot');

      // 3. Shift+Enter newline, then Enter submits, unicode typed
      let t0 = Date.now();
      await type('say hi in one short line, include one emoji and the word ñandú'); press('Enter', ['shift']); await type('second line ok');
      await sleep(1200);
      res('shiftEnter-no-submit', !(await waitLog(/hook t1 UserPromptSubmit/, t0, 500)) && /second line ok/.test(await dump('t1')));
      t0 = Date.now(); press('Enter');
      const ups = await waitLog(/hook t1 UserPromptSubmit/, t0, 20000);
      res('enter-submits', { ok: !!ups, latencyMs: ups - t0, prompt: logSince(t0).find((l) => /UserPromptSubmit/.test(l)) });
      res('stop-after-hi', !!(await waitLog(/hook t1 Stop/, t0, 90000)));
      await sleep(1500); await shot('02-hi'); await save('t1', '02-hi');

      // paste: multi-line must NOT submit
      await clipboard.writeText('paste line A\r\npaste line B\r\n');
      t0 = Date.now(); press('V', ['control']); await sleep(2000);
      res('paste-no-submit', { noSubmit: !(await waitLog(/hook t1 UserPromptSubmit/, t0, 100)), input: logSince(t0).filter((l) => / input t1 /.test(l)) });
      await save('t1', '03-paste');
      // Ctrl+C without selection -> \x03 (claude clears the input)
      t0 = Date.now(); press('C', ['control']); await sleep(1000);
      res('ctrlC-no-sel-sends-ETX', { sent: logSince(t0).some((l) => l.includes('input t1 "\\u0003"')), cleared: !/paste line/.test((await dump('t1')).split('\n').slice(-12).join('\n')) });

      // arrows: abc <- <- X => aXbc ; Esc clears the draft? we just log what happens
      await type('abc'); press('Left'); press('Left'); await type('X'); await sleep(600);
      res('arrows', /axbc/i.test(await dump('t1')));
      press('C', ['control']); await sleep(600);
      const pre = await dump('t1'); press('Up'); await sleep(800); const post = await dump('t1');
      res('up-history', post !== pre && /second line ok/.test(post.split('\n').slice(-14).join('\n')));
      fs.writeFileSync(path.join(dir, 'dump-03b-up.txt'), post);
      press('C', ['control']); await sleep(600);
      // Esc interrupts a running turn
      t0 = Date.now(); await type('write the numbers 1 to 300 separated by spaces, no tools'); press('Enter');
      await waitLog(/hook t1 UserPromptSubmit/, t0, 20000); await sleep(2500);
      t0 = Date.now(); press('Escape'); await sleep(3000);
      const afterEsc = await dump('t1');
      res('esc-interrupts', { interruptedText: /interrupted/i.test(afterEsc), promptBackInInput: /❯ write the numbers 1 to 300/.test(afterEsc), noStopHook: !logSince(t0).some((l) => /hook t1 Stop/.test(l)), state: logSince(t0).filter((l) => /state t1/.test(l)) });
      press('C', ['control']); await sleep(600);
      await save('t1', '04-esc');

      // 5. content for scrollback, then wheel + selection
      t0 = Date.now(); await type('print the numbers 1 to 80, one per line, nothing else, no tools'); press('Enter');
      await waitLog(/hook t1 Stop/, t0, 120000); await sleep(1500);
      const before = await dump('t1');
      const r = await screenRect();
      const cx = Math.round(r.x + r.w / 2), cy = Math.round(r.y + r.h / 2);
      for (let i = 0; i < 6; i++) { ev({ type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 120, wheelTicksY: 1, canScroll: true }); await sleep(60); }
      await sleep(800); const up = await dump('t1'); await shot('03-wheel-up');
      for (let i = 0; i < 6; i++) { ev({ type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -120, wheelTicksY: -1, canScroll: true }); await sleep(60); }
      await sleep(800); const down = await dump('t1');
      res('wheel', { changedOnUp: up !== before, backOnDown: down === before || down !== up });
      fs.writeFileSync(path.join(dir, 'dump-05-wheel-up.txt'), up);
      // drag-select (claude owns the mouse -> OSC 52 on release)
      await clipboard.writeText('sentinel'); t0 = Date.now();
      const rowH = r.h / r.rows, y5 = Math.round(r.y + rowH * 4.5);
      ev({ type: 'mouseDown', x: Math.round(r.x + 10), y: y5, button: 'left', clickCount: 1 });
      for (let x = r.x + 10; x < r.x + 300; x += 30) { ev({ type: 'mouseMove', x: Math.round(x), y: y5, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(20); }
      ev({ type: 'mouseUp', x: Math.round(r.x + 300), y: y5, button: 'left', clickCount: 1 });
      await sleep(1200);
      res('drag-select-osc52', { clipboard: await clipboard.readText() });
      // xterm selection + Ctrl+C copies and does NOT send \x03
      await js(`__t.select('t1', 0, __t.dump('t1').split('\\n').length - 12, 20)`);
      await clipboard.writeText('sentinel'); t0 = Date.now(); press('C', ['control']); await sleep(500);
      res('ctrlC-with-sel-copies', { clipboard: await clipboard.readText(), sentETX: logSince(t0).some((l) => l.includes('\\u0003')) });

      // 4. resize reflow without duplicates
      const dBefore = dupLines(await dump('t1'));
      win.setSize(720, 560); await sleep(1500); await shot('04-resized-small'); const small = await dump('t1');
      win.setSize(1200, 820); await sleep(1500); const big = await dump('t1');
      win.setSize(1000, 760); await sleep(1500); const back = await dump('t1');
      fs.writeFileSync(path.join(dir, 'dump-06-resize.txt'), [small, '=====', big, '=====', back].join('\n'));
      res('resize-dups', { before: dBefore.length, small: dupLines(small), big: dupLines(big), back: dupLines(back), resizes: logSince(t0).filter((l) => / resize /.test(l)).length });

      // 6/7. t2: permission prompt -> attn latency, global global-guard hook, hidden terminal keeps receiving
      press('2', ['control']); await sleep(600);
      res('ctrl2-switch', (await js('__t.active()')) === 't2');
      t0 = Date.now(); await type('use the Bash tool to run exactly this command: echo hi > hi.txt'); press('Enter');
      const pr = await waitLog(/hook t2 PermissionRequest/, t0, 90000);
      const pp = await waitLog(/ptyprompt t2/, t0, 1000);
      const at = await waitLog(/state t2 attn/, t0, 1000);
      await sleep(1000); await shot('05-attn');
      const nt = await waitLog(/hook t2 Notification permission_prompt/, t0, 15000);
      res('attn-latency', { ptyPromptVisible: pp - t0, permissionRequest: pr - t0, attnState: at - t0, notification: nt ? nt - t0 : null, permReqMinusPrompt: pr - pp, notifMinusPrompt: nt ? nt - pp : null });
      t0 = Date.now(); press('Enter');
      res('after-approve', { postTool: !!(await waitLog(/hook t2 PostToolUse/, t0, 30000)), stop: !!(await waitLog(/hook t2 Stop/, t0, 90000)) });
      t0 = Date.now(); await type('use the Bash tool to run exactly this command: echo guarded_word --scenario x'); press('Enter');
      await waitLog(/hook t2 Stop/, t0, 120000); await sleep(1000);
      res('global-global-guard', { blocked: /Bloqueado/.test(await dump('t2')), ourPreToolUse: logSince(t0).some((l) => /hook t2 PreToolUse Bash/.test(l)), ourPermissionRequest: logSince(t0).some((l) => /hook t2 PermissionRequest/.test(l)) });
      await save('t2', '07-global-guard'); await shot('06-global-guard');

      const t1Before = await dump('t1');
      t0 = Date.now(); await type('print the numbers 1 to 40, one per line, nothing else, no tools'); press('Enter');
      await waitLog(/hook t2 UserPromptSubmit/, t0, 20000);
      press('1', ['control']); await sleep(300);
      const stop2 = await waitLog(/hook t2 Stop/, t0, 120000); await sleep(1000);
      const t2Hidden = await dump('t2');
      res('hidden-receives', { active: await js('__t.active()'), stop: !!stop2, has40: /^\s*40\s*$/m.test(t2Hidden), t1Kept: (await dump('t1')) === t1Before });
      await save('t2', '08-hidden');

      // 8. click a villager
      for (const i of [1, 0]) {
        const p = await js(`__t.villager(${i})`);
        ev({ type: 'mouseDown', x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 });
        ev({ type: 'mouseUp', x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 });
        await sleep(500);
        res(`click-villager-${i}`, await js('__t.active()'));
      }
      await shot('07-final');
    } catch (e) { log(`auto-error ${e.stack}`); }
    log('auto-done');
    // measurement phases, driven by flag files from outside
    const flag = async (f) => { while (!fs.existsSync(path.join(dir, f))) await sleep(500); };
    await flag('go-noanim'); await js('clearInterval(window.__anim)'); log('anim-stopped');
    await flag('go-exit');
    const t0 = Date.now(); await js('show("t2")'); await type('/exit'); await sleep(400); press('Enter');
    await waitLog(/exit t2/, t0, 20000); await sleep(800);
    res('exit', { sessionEndHook: logSince(t0).find((l) => /hook t2 SessionEnd/.test(l)) || null, ptyExit: logSince(t0).find((l) => /exit t2/.test(l)), state: logSince(t0).filter((l) => /state t2/.test(l)) });
    await js('window.__anim = setInterval(() => { tick++; draw(); }, 125)'); await sleep(500);
    await shot('08-closed');
    log('auto-exit-done');
  });
};
