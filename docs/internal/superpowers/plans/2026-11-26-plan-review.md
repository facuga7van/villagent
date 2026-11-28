# Plan review: Chunks 4, 5 and 6 (2026-11-26)

Verdict: Issues Found (5 blockers). Every item here is BINDING for whoever fixes the plan.

The reviewer checked against `src/` and against Electron's `native_window_views.cc` and `native_window_views_win.cc`.

## Spec and chunk contradictions

1. **BLOCKER: the default sizes get the degraded band layout, not the approved island (Tasks 21 and 47).**
   - Vertical 1080x1920@125%: the work area is about 864x1488 DIP. Normal (30%) gives 446 DIP; at S=3 that's 360x186 logical, bucket 176. Since 176 − 34 < 192, the result is the band layout.
   - Landscape Normal on 1920x1080 also ends up as the band, at S=2.
   - The overlay spec says "360 x 187 como los mockups", but the mockups are 360x251.
   - Fix: vertical Normal = 100% × 40% (248 logical, bucket 240, 206 grass). Recheck the landscape fractions so Normal gives H ≥ 240 logical. Add a placement test: "Normal on 1080x1920@1.25 → H ≥ 240".
2. **BLOCKER: the band layout fails its own invariant loop (Task 47 Step 1 vs Step 2.2).** The band is the old `village.js` unchanged, with no footprints, doors, aprons or path ends, so `check()` fails at heights 176-224. Fix: either `band.js` emits the full contract (paths with `end`, footprints, doors, low island), or the loop runs `check()` only where H − 34 ≥ 192 and the band gets its own smaller test.
3. **BLOCKER: Task 48 alone breaks the real scene.** `sprites.js` `size()` reads `s.w` without a guard, so it throws on names missing from the manifest (e.g. `bld.hut-door.blue`). The scene also has to import `stamps.json` for `measure.catalog`. Fix: move Task 49 Step 1's recipe `size()` into Task 48, with a fallback for unknown names, and add `scene.js` and `sprites.js` to Task 48's files.
4. **MAJOR: no task owns `full` or the opaque backdrop.** Fix: add `opts.full` to `layout` and `generate` (Tasks 47 and 48), returning `ground.backdrop`, with a test that the back layer is fully opaque. Or: when `geometry.full`, the scene fills `--bg` under the island, and Task 24 says so.
5. **MAJOR: the generator range is smaller than the overlay sizes.** Landscape Grande at S=2 is about 768 wide, 1440p full is 853x469, and 4K@150% is about 768x420, but the Task 40/46/47 loops stop at 640x360. Fix: extend the loops to 1024x640, or cap the logical area at 640x360 and center it. Write down which.
6. **MAJOR: `villagerH` is undefined.** The spec examples assume 16 px, but `human.hitbox.h` is 22, so full 1920@1.0 gives S=2 (960x516), not S=3. Fix: add `human.figureH` to the manifest in Task 21 and recompute the Task 21 Step 2 test numbers.
7. **MAJOR: main can't get `need`.** `islandBox(…, need)` runs in main, but minW/minH come from the renderer's layout. Fix (Task 23): the renderer sends `need {minW, minH}` whenever groups or counts change; main uses a constant until the first report, then re-applies geometry. The spec must say that adding a group can grow the window.
8. **MAJOR: `T.show(active)` doesn't recreate WebGL (Task 26 Step 2).** Fix: export `attachGL(id)` and `detachGL()` from `terminals.js` and use them in open, close and `hidden`. This also covers spec §12 ("hidden → no WebGL").
9. **MINOR: kind name mismatch.** `hit()` returns `{kind:'ground'}` but `menus.build('ground')` returns null. Fix: use `{kind:'island'}` and rename `menu.js:13` (the strip's `'grass'`).
10. **MINOR: `lots` compatibility between Tasks 48 and 49.** Task 48 keeps `lot.house` (the main building rect) and `lot.door` until Task 49 moves to `buildings[]`.
11. **MINOR: three bubble-box sizes** (20x26 in Task 45, 18x26 in Task 50, 20x29 today). Fix: export one `BUBBLE` constant from `src/shared/`, used by Tasks 38, 45 and 50.
12. **MINOR: `minHeight` 170 vs bucket.** `bucket(170)` = 160. Fix: `minHeight = 176`, or check before bucketing. Also, `minWidth` ignores the 3-6 column stairs at each end. Fix: `minWidth = lots + 2*3*16`. And the Task 47 loop skips `w < minWidth(groups)`.
13. **MAJOR: coverage gaps against the generator spec.**
    - Neighbor houses by terminal count (§4: 0-1 none, 2-3 one, 4-6 two, 7+ three) are never placed. Add them to Task 46, including the removal order.
    - "Villagers don't jump" after a resize (§5.9) goes in Task 48.
    - Mushrooms (§7), the blue roof step `#32dce8 → #12a2d5` (§3) and `door.color: "kit"` go in Tasks 49 and 51.
    - The 4 door ramps are unspecified. List them in Task 39, or mark them "pick and show the author at Task 54".
14. **MAJOR: night only darkens the back row (Task 52 Step 4).** Front-row houses live in the middle layer. Fix: apply the moment's map to every static sprite (memoized per moment in `sprites.js`), never to villagers, benches, labels, numbers or bubbles.
15. **MINOR: Chunk 4 spec vs the author's decisions.**
    - Spec §14.6 says MIT and §17 asks for the author's OK. Add "plan beats spec §14.6/§17" to the Chunk 4 rules.
    - Task 36 Step 6: delete the author OK.
    - Task 36 Step 4 writes `CONTRIBUTING.md` while Files says none. Drop Step 4.

## Electron on Windows

16. **MAJOR: `setFocusable(true)` re-adds the taskbar button.** Electron's source has `SetFocusable` calling `SetSkipTaskbar(!focusable)`, and `setFocusable(false)` calling `Focus(false)`. Fix: in overlay mode, call `setSkipTaskbar(true)` after every `setFocusable(true)`, deduping the calls. New gate G9b: panel focused → no taskbar button.
17. **MAJOR: `skipTaskbar` doesn't remove the window from Alt+Tab** (it only calls `ITaskbarList::DeleteTab`). Fix: G9 checks Alt+Tab separately. If the window still shows, toggle `WS_EX_TOOLWINDOW` per mode via koffi.
18. **MAJOR: focus doesn't return to the previous app on close (G8, Task 23 Step 5).** Fix: move koffi to Task 20. Save `GetForegroundWindow()` before taking focus, and restore it with `SetForegroundWindow` on close or after a menu or dialog.
19. **MAJOR: click-through can stay stuck for good.** `forward:true` uses a `WH_MOUSE_LL` hook, which Windows removes silently when the main thread stalls (e.g. `showMessageBoxSync`). Fix: use async `dialog.showMessageBox` (Task 23 Step 7). Re-arm with `setIgnoreMouseEvents(true)` then `(true, {forward:true})` on `resume`, on `shown` and after any dialog.
20. **MAJOR: drag across monitors with different DPI (Task 25 Step 3).** `setBounds` every 16 ms fights Windows' DPI-change resize. Fix: use `setPosition` during the drag, and run the full `applyGeometry` with verify/retry only on drop.
21. **MINOR: window mode can't be minimized.** Fix: `setMinimizable(true)` in window mode and `false` in overlay. `minimize`/`restore` → `hidden`/`shown`.
22. **MAJOR: toasts and the AppUserModelID come too late.**
    - Move `setAppUserModelId(appId)` into Task 28.
    - Keep a reference to each `Notification` until click or close, so GC doesn't drop the click handler.
    - Portable and dev builds have no Start-menu shortcut, so toasts don't show. Fall back to `tray.displayBalloon`.
    - Freeze the appId (`ar.facu.villagent`) before the first published build.
23. **MINOR: tray icon sizes.** Fix: draw 16, 20, 24 and 32 px representations. Don't pass a tray GUID (unsigned builds tie the GUID to the exe path, which breaks the portable build).
24. **MAJOR: Task 28 Step 2 uses an API that doesn't exist** (main can't invoke the renderer). Fix: the renderer pushes `panelState {open, active, focused}` with `send` on every change, and main caches it.
25. **MINOR: hotkey capture (Task 33 Step 4).** Call `globalShortcut.unregisterAll()` during capture, then re-register. `Ctrl+Shift+Space` collides with Excel and VS Code: say so in the first-terminal tip.
26. **MAJOR: updates and the portable build.**
    - Skip the updater when `PORTABLE_EXECUTABLE_DIR` is set.
    - Grey out "Iniciar con Windows" in the portable build.
    - Leave `publisherName` unset.
    - After `quitAndInstall`, check that no `OpenConsole.exe` survives (it locks `app.asar.unpacked`).
27. **MAJOR: asset staging misses the templated paths (Task 18).**
    - `sheetsOf` must add `M.root` and expand `{layer}` over base, tools, every hair, goblin and strips. Make `sprites.js` `load()` use `sheetsOf` so the two can't drift.
    - `asarUnpack` globs: `node_modules/node-pty/**`, `node_modules/koffi/**`, `node_modules/@koromix/**`.
    - Use `npx @electron/asar list`.
28. **MINOR: koffi in tests.** Lazy-load it with `await import('koffi')` inside `probe()`.

## AUTO mode and the author's machine

29. **BLOCKER: the AUTO protections arrive too late.** Today they're in Task 30, but Tasks 20-29 already run AUTO with a topmost window, and injected mousemoves would call `setIgnoreMouseEvents(false)` for real and eat the author's cursor. Fix, in Task 20 Step 1, when AUTO:
    - `alwaysOnTop: false`
    - never call `setIgnoreMouseEvents(false)`, `setFocusable(true)`, `setSkipTaskbar(false)` or `setAlwaysOnTop`; only log `ignore 0|1` and `mode …`
    - Task 27's `full-is-window-mode` asserts on the log
30. **MAJOR: `ALDEA_DEBUG` opens detached DevTools, which steals focus.** Fix: split it into `ALDEA_LOG=1` (event log only), `ALDEA_DEVTOOLS=1` and `ALDEA_VILLAGE_DEBUG=1` (Task 53). Task 20's notebook gate uses `ALDEA_LOG=1`.
31. **BLOCKER: the notebook flow isn't documented in the repo.** Add a plan section covering:
    - `ssh <user>@<notebook-ip>`
    - a clone outside Syncthing (`C:\aldea-gate`) built with `git bundle` + `npm ci` (the notebook is the passive Syncthing side)
    - copying the gitignored `assets/sunnyside` over with scp
    - the exact `schtasks /create /it /tn AldeaGate /tr <cmd> /sc once /st 00:00 /ru <notebook>\<user> /f` plus `schtasks /run` (`/change` asks for a password; recreate with `/create /f` instead)
    - the session must be logged on and unlocked
    - copying evidence back with scp into `docs/`
    - cleanup
32. **MINOR: gate items with no trigger (Task 20).** Add a gate-only `ALDEA_GATE=1` with F6-F8 (mode switch, `setShape`, hide/show), plus "mousedown on the terminal block → `panelFocus(true)`".
33. **MINOR: driver checks that can't work as written.**
    - Task 24 Step 9: read the corner alpha with canvas `getImageData`.
    - Task 23 Step 10: log want/got and assert on want.
    - Task 30 Step 5: "really on top" needs `ALDEA_AUTO_REAL=1`, notebook only.
    - Move the Task 26 Step 11 `panel-focus` hotkey case to Task 28.
    - Task 47 Step 1: use one seed per (groups, size) from a hash, and keep the full sweep in `npm run test:village`.

## Self-containment

34. **MAJOR: `t()` is used before Task 32 exists.** Run Task 32 first, inside Chunk 5. Replace the `rg` accent check with a test that every `menus.build` and tray label is a table key.
35. **MAJOR: the renderer can't write places.** Add an `invoke('setPlace')` to the preload in Task 23, and `setPlace(data, key, place)` to `store.js` (Task 22).
36. **MINOR: other gaps.**
    - Worktree command: `git worktree add -b feat/village-generator ../aldea-village mvp`.
    - Task 41 Step 4: read the pack from `<repo>\assets\sunnyside`.
    - Task 38: compute `measure.js` from the manifest at import; move "every catalog name resolves" to Task 41.
    - Task 42 touches `layout-scene.js` (hard-coded `max(2, count)`, no compact tier): list it as a shared file.
    - "the author's 4 groups" means `sceneSeed()` in `auto.js` (5/1/2/1); the stamp type is `group.building`.
    - Task 24's mask and Task 25's `decide()` go in modules with no DOM at import.
    - Task 26 Step 8: add `placement.js` and its test to the files.
    - Task 52: add `ui.hemisphere` and `ui.ambience` to store, patch and Settings; the hemisphere defaults from the timezone.
    - Copy `<tmp>\aldea-mock\scene3.py`, `scene4.py` and the mockups into `docs/internal/research/village-mock/`.
    - Task 36 Step 5: audit `src/` for fixed paths (`auto.js` `SANDBOX` defaults to `<tmp>\…`).

## Ordering and parallelism

37. **MAJOR: the work can't be as parallel as the plan claims.**
    - Tasks 37-47 can run in parallel, except that Task 42 touches `layout-scene.js` and Task 47 copies `village.js`. Freeze those two in Chunk 5, or rebase.
    - Tasks 49-53 aren't parallel with 28-30, because they share `auto.js`, the `__t` hooks, `main.js` and `preload.cjs`.
    - Task 51 Step 6 and Task 54 need Task 27, and Task 54 needs Task 53.
    - Task 31 must create `handoff.md`.
    - Tasks 28 and 35 use provisional tray faces from `badge.js`.

    Proposed order: 32 → 20 → 21 → 22 → 23 → 24 → 48 → 49 → 25 → 26 → 27 → 50 → 51 → 52 → 53 → 28 → 29 → 30 → 31 → 54 → 33 → 34 → 35 → 18 → 36 → 19, with 37-47 in the worktree alongside 20-24.

## Splits

38. **MAJOR: split tasks that are too big for one agent.**
    - 20 → 20a (shell, IPC, safety, AUTO rules), 20b (probe, notebook run, decision)
    - 23 → 23a (geometry, screen events, fake display), 23b (modes, visibility, focus helper, resume/crash, quit)
    - 26 → 26a (DOM, open/close, close rules, focus, driver), 26b (grips, unroll, title-bar buttons), 26c (keys, Ctrl+wheel, isla mini, screenshots)
    - 27 → 27a (presets, per-monitor, full = window mode), 27b (custom size frame)
    - 28 → 28a (summon, hotkey, island menu), 28b (tray, notification, sound)
    - 33 → 33a (shell, patch rules, General, Sonido), 33b (hotkey capture, Isla, Acerca de, screenshots)
    - 41 → 41a (format, load, expand, validate, 4 mockup stamps), 41b-d (about 3 types each plus neighbors)
    - 46 → forest/groves/flats vs fields/pens/props/density
    - 47 → 47a (`generate`, band, invariants), 47b (stability, goldens, mockup compare)

## Ownership for the fix pass

- Overlay/distribution author (Chunks 4 and 5): 1 (preset fractions), 7, 8, 9, 15, 16-35, 36 (the Chunk 5/4 parts), 37 (the overall order section), 38 (splits for 20, 23, 26, 27, 28, 33).
- Generator author (Chunk 6): 1 (band threshold and test), 2, 3, 4, 5, 6, 10-14, 36 (the Chunk 6 parts), 37 (Chunk 6 dependencies), 38 (splits for 41, 46, 47).
