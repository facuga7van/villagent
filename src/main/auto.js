// Automated driver (ALDEA_AUTO=1), ported from the spike's auto.js. Real input through sendInputEvent, terminals
// through __t.create (never the native dialog), the fake clipboard from main. Every check logs one line
// `PASS|FAIL|KNOWN <name> <detail>` to <logDir>/auto.log; the exit code is 0 only when run() completed with no FAIL.
//
// Checks (plan Task 9 + its BINDING review fixes):
//   hooks-settings  StopFailure/PostToolUseFailure load without a settings warning (Task 5 fix)
//   1 listo-hidden  "say hi" reaches listo on the hidden claude
//   2 shift-enter, paste-no-submit, ctrlc-copy
//   3 focus-ctrl2, focus-strip-click, panel-grip-release (Task 26b: the far grip, one resizeAll, focus back; a column
//     beside a landscape corner box, Task 27a: the far grip sets the width),
//     panel-grip-grow-visible (growing: the guide past the edge sits inside the clip main widened to the biggest panel),
//     panel-grip-dblclick (max <-> the chosen size), panel-grip-width (landscape: a side edge sets the width)
//   + context menus (Task 12): a native menu can't be clicked by sendInputEvent, so main answers `menu` from
//     menuQueue (AUTO only, the real popup is never shown); the right-click, the target, the action and the rename
//     input are real. focus-menu-cancel, menu-rename-enter, menu-rename-esc (no Aldea key fires, no ESC in the PTY),
//     menu-new-group, menu-rename-group, menu-color, menu-move (dense order), menu-delete-refused, menu-delete-group;
//     every one also checks the keyboard is back in the terminal. chunk2-rename-{title,group}.png in the log dir
//   4 scroll-kept (shell: claude's alternate screen has no viewportY)
//   5 no-resize-on-switch, show-under-50ms (show() until the next frame)
//   6 ctrl-r, ctrl-w reach the PTY and the window stays open
//   7 scrollback-resize (KNOWN, never blocks)
//   8 next-attn-skip (a5: Ctrl+Shift+A goes to the next attn after the active one, cyclic, then skips it), attn-stays
//     (focus and mouse reports reach the PTY and must not clear attn)
//   + hold-ctrl-shift-w closes ONE terminal
//   + real-clipboard untouched (read-only proof); changed by someone else = KNOWN
//   + sound-synth (both voices rendered offline, silent), no-sound-in-auto (decided > 0, played 0)
//   + badge-2 (the overlay sent during check 8 is the dot: 16x16, a small dot with its ink outline, the same for 2 and 10, plus 32x32; badge-2/10[@2x].png in the log dir)
//   + auto-setters-logged (Task 20a: pointer and press on the title bar log `ignore 0` / `focusable 1` with auto-skip,
//     no dangerous setter was really called (setFocusable not even false: Electron's Deactivate hands the foreground to
//     the window below, Task 30), the window is still not focusable, not on top, click-through: ex-style)
//   + first-run (no aldea.json: no group at all (groups design 1.B), the welcome card instead of a hint, the panel open: Tasks 26a,
//     34), first-run-hint-gone (after __t.create: no card, no line)
//   Phase 1 ends writing <logDir>/seed-phase2.json: its t1 (answered "say hi") active, t2, a claude with a fake
//   sessionId, and the primary's place set to PLACE2 (a loose Chica island, a smaller panel).
//
// Phase 2 (ALDEA_AUTO_PHASE=2, SAME ALDEA_LOGDIR as phase 1; main copies the seed in as aldea.json before boot):
//   place-restored (Task 30, was bounds-primary: PLACE2 came back as saved, main applied its geometry, not the default's,
//   and the renderer got it), restore (only the active one spawns, the others dormido with z marks, its conversation is back, the
//   panel closed at boot: Task 26a; the driver opens it to type), panel-fit-webgl (that first open refits the view the
//   boot fitted with the DOM renderer),
//   resume-session-id (the resume's SessionStart id is stored), clear-session-id (/clear's new id is stored),
//   resume-failed (error sprite + "Ctrl+3 empieza de cero" line + tooltip), resume-failed-restart (a 2nd Ctrl+3 restarts fresh:
//   sessionId null until SessionStart, notice in the title bar, no error), notice-fades, dormido-active (/exit:
//   title bar "dormido", z mark). chunk2-error.png and chunk2-notice.png in the log dir.
//
// Scene phase (ALDEA_AUTO_PHASE=scene, Tasks 15-17, 24; main boots on sceneSeed(): the author's 4 groups, 9 shells, on the real
// screen's geometry; ALDEA_DSF=1.25 for 125%). Task 24: scene-island-box (the scene fills geometry.island at pickScale's
//   scale), scene-transparent (a canvas corner has alpha 0 on the canvas itself and no hit; #scene is transparent, opaque
//   --bg with a full geometry), scene-hit-mask (null where nothing is drawn, island on the ground, terminal on a villager;
//   main's ignore 0|1 follows the pointer), scene-no-trails (a villager's old spot is alpha 0 once it walked away),
//   town-whole-beside (Task 27a: at the default preset the town is whole, no crop or pan, and the panel is beside it),
//   scene-tip-side (the tooltip above the head with the dock at the bottom, under the feet at the top).
//   Task 30: capture-alpha (capturePage: the corner alpha 0, the open panel 255; flattened = KNOWN).
//   Task 71: plates-on-ctrl (no plates; Ctrl held draws one per shown villager; up, blur and 3 s with no key hide them;
//   the tooltip ends in "· Ctrl+n").
//   Task 70: apprentices-5 (5 subagents: 3 walk in and stand, "+2", none of their figures over another's or over a
//   villager standing still, the hit on one is its parent, its own tooltip, a click switches to the parent), apprentices-leave (down to 1: the other 2 walk out and are gone).
//   Task 25: hit-map (click-through's answer: a clear point false, island ground, a villager and the title bar true),
//   drag-threshold (a 2 px press stays a click; 12 px starts main's drag, the mouse stays ours off our pixels, the drop
//   over a villager doesn't switch to it, and with no fake cursor fed main stores nothing).
//   Then scene-click-switches (a click on each villager wakes and switches, focus stays), scene-right-click
//   (villager / island / house open their own menu). Task 26a (the panel, closed at boot: panel-boot-closed):
//   panel-close-rules (unfocused, a click on the active villager focuses and keeps it open; Esc never closes; focused,
//   the active villager or its mark closes it), panel-open-no-resize (0 resizeAll over 4 close/open), panel-open-under-50ms,
//   panel-gl (one WebGL context on the active view while open, none closed or hidden, none when opened while hidden
//   until shown), panel-fit-webgl (after a closed-panel refit with the DOM renderer, an open leaves the view at WebGL's
//   fit: run the phase with ALDEA_DSF=1.25 too, where the metrics differ), panel-focus (xterm's textarea
//   after a villager click, a mark click and a menu cancel), panel-closed-keeps-reading (a shell's output lands while
//   closed), panel-state-cached (main's cache and the clip follow open/close/switch), panel-closed-click-through (the
//   title bar's spot passes through once closed); Task 26b: panel-x-closes (the × closes it straight),
//   type-during-unroll (a key at the unroll's first step reaches the PTY), panel-unroll-steps (4 whole-pixel clip steps
//   from the island side, nothing cut after); scene-panel-open / -closed / -unroll shots. scene-loop-collapsed (frames while expanded, 0 in 1 s collapsed),
//   Task 26c: mini-stops-loop (replaces scene-loop-collapsed: the isla mini is the strip at geometry.island, framed,
//   shown with the panel closed, no frames; a mark opens the panel; a double click goes back), font-wheel-one-resize
//   (3 Ctrl+wheel notches: the font live, one resizeAll, the patch; scene-mini-* and scene-font-wheel shots).
//   Task 29: fullscreen-hides (an injected fullscreen app: hidden within 500 ms, 'hidden' once, 0 frames in 1 s; back to
//   0: 'shown' once, frames again, never focused).
//   scene-cpu, scene-cpu-full, scene-cpu-hidden (cost(): 10 shells, panel closed, 30 s each: Normal renderer < 5% of one
//   core; full only with ALDEA_AUTO_REAL, else KNOWN; hidden 0 frames, renderer < 0.5%; GPU < 3% asserted only when REAL),
//   scene-exit-home (exit in a shell: walks into its house, then dormido), scene-short-window (a 1440x236 island: the
//   ladder's last step, the floor scale panning on the active terminal, its villager in view), scene-too-short (under
//   64 logical px at the floor scale: strip only, no frames); the fake islands go through __t.setGeometry, the renderer's real path. The review shots
//   scene-*.png (hover, pressed, every state in the real window, and at a 1440x2560 display's default island through
//   sceneAt; collapsed, short) go to the log dir: the visual gate is a person looking at them.
//
// English phase (ALDEA_AUTO_PHASE=en; main boots on { ui: { language: 'en' } } and doesn't pin the language):
//   en-chrome (snapshot lang, first-run hint, empty title bar, strip count word), en-menus (grass and group labels
//   through main's menus.build), en-state-word (a shell's title bar word).
//
// Geometry phase (ALDEA_AUTO_PHASE=geo, Task 23a; fresh first run, main replaces the screen with GEO_DISPLAYS, or with
// ALDEA_FAKE_DISPLAY when set): geometry-want (the logged want = placement's windowRect on the fake primary, the
// renderer got the same geometry), geometry-need (a need with a bigger minH changes want; the old need puts it back),
// set-place (invoke('setPlace') stores the whole place with the display's bounds, re-applies and returns the geometry).
// Never asserts on `got`: the real screen may be smaller than the fake one. Task 23b: mode-log (a full place logs
// `mode window through` and its three setter lines, skipped in AUTO, and keeps ignoring the mouse (stream u); back to Normal logs `mode overlay`; the real window never
// became focusable or topmost), hidden-shown (tray + fullscreen reasons: hidden while any, one hidden and one shown
// event in the renderer, on top again and rearmed; G12: never hide(), opacity 0 while hidden), confirm-async (closing a "working" terminal asks main: a canned
// no keeps it, a canned yes closes it). Task 25: drag-moves-place (three title-bar drags with the driver's fake cursor:
// loose 10 under 2's top edge (no magnet, F2), loose in 2's middle, docked 5 past 1's bottom with 1's own size; the window never moved for real (the stage: a carry out of the monitor re-rects it once),
// no guide line, no clip while moving and island + panel after, nothing
// slides after any drop), move-to-menu ("Mover a" 2 brings back 2's place; "Volver al lugar por
// defecto" = the default on the primary). Task 26a: over-island-anchor (a full landscape place: the panel is the island's
// right column, the DOM follows it with the grip on its left edge). Task 26c: mini-geometry (the isla mini's want = the
// strip + the biggest panel), then geo-top-beside / geo-over / geo-top-mini shots on display 2. Task 27a: size-presets
// (each preset from the island menu on both displays: the island = placement's islandBox, the scene's S = pickScale's,
// never tiny, window mode only for full; no frames once the pops end), resize-one-bake (one layout per change),
// full-is-window-mode (the logged setters), size-per-monitor (Grande on 1 survives a trip to 2), size-wheel (Ctrl+wheel
// on the island: one step per 200 ms, both ways); geo-27a-<orientation>-<preset> shots (a vertical fake runs on a real
// vertical monitor when there is one). Task 27b (display 2): frame-release-one-bake ("Ajustar tamaño": the frame on its free edges,
// the window over the work area, a guide and a % plate while dragging the left grip, one layout on release, x stays
// null in the corner), frame-snaps-to-preset (a release 8 px from Normal stores 'normal'), frame-leave (Esc ends it,
// never reaches a PTY, the window is island + panel again), edge-band-waits (resting on an edge's 6 px band: not ours
// at 50 ms, the grip and zone 'frame' after 150 ms; the point there is transparent ground, so zone 'canvas' before);
// geo-27b-frame / -drag shots. Task 28a + r1: summon-cycle (the hotkey's handler 4 times, two attn shells: closed -> open
// on the oldest attn -> the other attn, unfocused and focused alike -> close once none waits), panel-focus-hotkey (xterm's textarea has the keyboard after a summon opens).
// Task 28b: tray-count (the tray's face and tooltip follow the pending count), notify-only-when-hidden (an attn while
// the island shows: none; hidden from the tray: one, and the tray menu says Mostrar).
//
// Gate phase (ALDEA_AUTO_PHASE=gate, Task 69; main boots on sceneSeed() on GEO_DISPLAYS or ALDEA_FAKE_DISPLAY, like shots).
// Run it twice, with and without ALDEA_VILLAGE_DEBUG=1 (the twins). Shots in the log dir, gate.json with each one's scale:
//   gate-landscape-<normal|corner-left|centered|band>-<open|closed>.png (Step 3: Normal on the landscape display and box
//   shapes), gate-facu-<2x|3x>.png (sceneAt), gate-8x3-<orientation>-<chica|normal|grande>.png and gate-8x3-town.png (4 more
//   groups, 3 terminals each), gate-12-town.png (stream p: Personal at 12 houses; gate-lanes: its street crossed by lanes),
//   gate-small-<orientation>-<normal|grande|full>.png and gate-small-3x.png (2 houses in the
//   big boxes, the panel closed), gate-stage-<1..5>[-vertical].png (the mock's 5 growth stages from that town up). gate-done:
//   every shot taken and 8 groups of 3. Full screen with the panel open, per orientation (gate-full-<orientation>-<closed|open>.png):
//   full-clear-<o> (stream u, panel closed: every pixel past what the town draws is alpha 0, canvas and window capture; a
//   point there is not ours: main ignores the mouse, WS_EX_TRANSPARENT, a press switches nothing),
//   full-panel-free-<o> (what the town draws, in its box, never meets the panel; a box corner past the town is alpha 0),
//   full-panel-back-<o> (closed: the box is the island, the same fit and town rect as before it opened), full-panel-click-<o>
//   (a villager's pixel switches the open panel to it; the panel's middle is the panel's zone, the scene hits nothing there).
//
// Pan phase (ALDEA_AUTO_PHASE=pan, stream v; main boots on sceneSeed() on PAN_DISPLAYS or ALDEA_FAKE_DISPLAY). The terminal
// always wins: the panel's grip reaches its maximum even where that cuts the town, and the cut town pans by hand. Real
// input (sendInputEvent) on the grip, the ground and the villagers; shots pan-<name>.png in the log dir, pan.json:
//   grow-max-vertical-normal (vertical Normal: the default is the room beside the island, the town whole; the grip dragged
//   to 70 % of the work area makes it that tall (F4: the cap is the work area but the strip's row), fit false, over the
//   island: the scene's box is the band it leaves, the town cut and panned there), pan-drag-<o> (a drag on the ground
//   moves the view by the drag, whole px, clamped; never the window, never the focus, nothing picked), pan-wheel-<o> (the wheel pans up and down, Shift sideways, to the town's edges and no
//   further), pan-drag-clamp (a drag past the edge stops at it), pan-held (a pan by hand survives a model change),
//   pan-click-<o> (a villager clicked after the pan opens it; the pan is let go), grow-max-landscape-full (landscape full:
//   the default is already the maximum; shrunk by the grip, then grown back past it: the maximum, the town cut),
//   bar-moves-when-cut (the title bar moves the window, the view stays), drag-whole-moves-window (the town whole: a drag on
//   its ground moves the window, as before).
//
// Grow phase (ALDEA_AUTO_PHASE=grow, Task 68; main boots on growSeed(): the author's 4 groups and no terminal, on the real
// screen's geometry): the author's 9 shells opened one by one (Personal, Colmena, horno, campanas, Personal, horno, Personal x3).
//   growth-houses-stay (each open: a change animates, after the box grew when the town needed it; from the build's start
//   every earlier house stays on its screen pixel (1 DIP of rounding) and the island is never cut at the box's edge (a
//   town that still wouldn't fit slides once before the build: its own slide, reported), and after it
//   every earlier house is on the same town point; the new one rose; its villager out of its door at the end),
//   growth-box-toward (the box in the left corner grows right, toward the new group: no slide past the room the town had
//   in its box on that side, nothing moved or cut),
//   growth-box-pinned (pinned in the right corner it grows left: the town slides once before the build, then nothing
//   moves and nothing is cut at the box's edge; grow-build-toward-* / grow-build-pinned-* frames),
//   growth-add (3 more and a new group: no earlier house moved), growth-box-first (a change whose town needs a bigger box
//   asks main first and animates in the grown box, every house on its screen pixel; KNOWN when no change needed one), growth-close-one (a closed terminal's villager walks in
//   first, then only its house goes), growth-reopen (the next one in that group comes back on the same plot).
//   Shots in the log dir: grow-seed-<1|7|42>.png (the author's 9 on three village seeds), grow-stage-<n>.png (the 5 stages of the strip: after opens 1, 2, 4, 6 and 9) and
//   grow-build-<which>-<k>.png (every stage of one change: a new neighborhood, a house in an old one).
//
// Life phase (ALDEA_AUTO_PHASE=life, Tasks 50-53; main boots on sceneSeed()): the review renders of village life, the author's town
//   at 3x with every state (life-town.png). Task 50: life-markers.png ("!" and ✓ at 400 %). Task 51: ambient-working (smoke
//   and fire only while their group works), ambient-bird; life-anim-*, life-anim-crop-*, life-gust-*, life-bird shots.
//   Task 52: life-ambience-<season>-<moment>.png (4 x 4, the clock fixed through __t.clock), ambience-markers (the "!" and
//   the ✓ the same pixels at night as at noon), ambience-houses (two houses of one recipe in different rows: the same night
//   pixels), ambience-off (ui.ambience false: day and summer whatever the clock). With ALDEA_VILLAGE_DEBUG=1 (Task 53): village-debug-<town|short|1080|tall|wide>.png
//   (the overlay at 3x and in debug.js's reference boxes), and in EVERY phase village-debug-clean (no layout any bake drew had
//   a check() fault or a lint failure).
//
// Themes phase (ALDEA_AUTO_PHASE=themes, stream x; main boots on sceneSeed()): the author's town with every state, the clock
//   pinned. themes-switch (Clásico -> Dark fantasy live, through ui.theme), themes-dissolve (the pixel dissolve; KNOWN under
//   reduced motion), themes-pixels (the "!" bubble, the check bubble and the "z" drawn alone: the same pixels; a villager: graded, so not), themes-nothing-moves (houses
//   and standing villagers), themes-props (dead trees, lanterns, spires, mushrooms on screen; no D1/D2 fault, no more faults
//   than classic), themes-ui (theme.css roles swapped, --attn untouched), themes-bang-onscreen (the "!" box the same at every
//   moment in both themes), themes-windows (ember inside the houses day and night; none in classic by day), themes-closeup,
//   themes-back (classic again, live), themes-8halls (8 groups: every hall type, clean in every graded theme). Shots:
//   themes-classic-<moment>, themes-dark-<season>-<moment> (January and July), themes-props-closeup, themes-dark-8halls-<day|night>.
//   Stream b-themes: Invierno nevado (live from dark fantasy): themes-<id>-switch, -pixels, -nothing-moves,
//   -props, -ui, -bang-onscreen, -windows (dark by day, lit at night), -snow-cpu (the falling snow: renderer < 5%, none with motion
//   off), -closeup; shots themes-<id>-<moment> (+ .json: where the "!" is),
//   themes-<id>-props-closeup-<day|night>, themes-<id>-8halls-<day|night>.
//
// (stream x: settings also walks the Isla tab's "Tema del pueblo" row: settings-theme)
//
// Aging phase (ALDEA_AUTO_PHASE=aging, the aging feature; main boots on sceneSeed()): fake records with a context % and
//   compactions, the clock at noon. aging-stages (0/25/50/75/85/95 % -> ages 0..4 and the stroll's pace), aging-marks (1..3
//   feathers, 7 compactions draw 3), aging-bang-same (the "!" box of a 95 % veteran = a young one's), aging-bang-wins (attn
//   while compacting: it stays out), aging-compact-home (compacting: it walks into its own house and stays; its glass lit,
//   its chimney smoking), aging-compact-out (done: out again, young, one feather; the glass dark), aging-compact-failed
//   (ended with the context still high: out, still old), aging-tooltip ("contexto 97 % · compactada 1 vez"), aging-off
//   (Opciones off: everyone young, no context in the tooltip). Crops in <logDir>/aging/: stage-<pct>, veteran-<n>,
//   bang-young, bang-old, cycle-NNN (the compaction cycle, for the GIF), failed-out, hearth (aging-hearth: a house with a
//   chimney smokes while its villager compacts, nobody of its group working).
//   aging-house-tip: hovering the house of one compacting inside shows its tooltip ("compactando").
//   aging-plaza-writes: a loose one (no house) compacting stays put on the plaza with its scroll, hovered and hit as ever
//   (crop plaza-compacting).
//
// Aging-real phase (ALDEA_AUTO_PHASE=aging-real, opt-in, never in a sweep: a REAL Claude Code, two tiny prompts and two
//   /compact; not ALDEA_AUTO_REAL, the window keeps AUTO's protections). aging-real-pct (the % main logged = the transcript's
//   last reply counted here), aging-real-compact (PreCompact, SessionStart compact, PostCompact; the villager went in and came
//   out young with one feather, or, loose, wrote its memories in place; the count saved on the terminal record), aging-real-cancel (/compact then Esc: compacting ends at once, a prompt after it leaves the
//   villager out and the count at 1; KNOWN if the compaction finished before the Esc landed).
// Settings phase (ALDEA_AUTO_PHASE=settings, Task 33a; a fresh first run and one shell, no claude): settings-open,
// settings-keys, settings-lang, settings-toggle, close-on-blur-guard, settings-volume, window-mode, settings-esc,
// settings-from-tray, settings-from-menu; Task 33b: hotkey-capture, settings-island, settings-ambience, settings-about (each one described
// at phaseSettings). It saves seed-settings.json in the log
// dir; then ALDEA_AUTO_PHASE=settings2 with the SAME ALDEA_LOGDIR boots on it: settings-restart (the round trip).
//
// Feedback phase (ALDEA_AUTO_PHASE=feedback; a fresh first run and one shell): feedback-tray, feedback-from-tray,
// feedback-from-about, feedback-draft, feedback-offline, feedback-keep, feedback-rate, feedback-invalid, feedback-sent,
// feedback-lang (each one described at phaseFeedback). It never posts to the real endpoint: a closed local port, then a
// local stand-in server.
//
// Terminal phase (ALDEA_AUTO_PHASE=terminal; a fresh first run and one shell in <sandbox>/links with real files):
// unicode11, link-hover (the plate, xterm's pointer), link-plain-click (nothing), link-confirm (Ctrl+click: name, folder,
// Abrir / Mostrar / Cancelar, the keyboard on Abrir), link-open (Enter: `open path` logged with auto-skip, never made),
// link-reveal, link-cancel (Esc, a press beside the box), link-exec (an .exe: Mostrar / Cancelar only), link-exec-main
// (main refuses an .exe and `tool.exe.` asked straight), link-relative (docs/a.md:12 against the terminal's folder),
// link-quoted-spaces, link-url (Ctrl+click only), link-osc8 (never xterm's confirm()), link-url-scheme (file:, javascript:
// refused), right-click-paste, right-click-copy, ctrl-shift-c, drop-paths, paste-confirm, paste-never-again, search
// ("n de m", Enter / Shift+Enter, Esc). Shots: t2-<hover|confirm|confirm-exe|paste-confirm|search>.png in the log dir.
//
// First-run phase (ALDEA_AUTO_PHASE=first, Task 34; a fresh first run on GEO_DISPLAYS, no claude spawned;
// ALDEA_FAKE_CLAUDE=missing|cmd sets what main's 'claude' check answers at boot, unset = the real one): first-run (the
// card up, no hint line, the panel open, the strip's "Personal"), welcome-boot (the card read main's check: the fake's
// status), tips-off-in-auto (a drag's drop shows no plate until the driver asks), welcome-missing / welcome-cmd (the fake
// flipped, then a real click on "Reintentar" re-reads: the guide and "Reintentar" buttons, the shell button; the guide's
// click logged, never opened), welcome-retry (the fake off: the same click turns it to the real check, ok on this PC,
// with its version and "Elegir carpeta"), welcome-map (2 displays: a click on 2 moves the island there, the card marks
// it), welcome-lang (English, live), first-run-hint-gone ("Abrir una shell" clicked: a shell, no card, no line),
// tip-terminal (its plate names the hotkey; a click ends it and it's in ui.tipsSeen), tip-anchor (the plate clear of
// every pixel the scene draws, a small gap over the town's top or beside it, inside the island's box, at most 2 lines,
// its center the 'tip' zone), tip-attn (queued behind nothing: an attn shows it), tip-drag (a drop), tip-hide (the island
// menu's Ocultar: the plate first, the island hides only after it), tips-again ("Volver a mostrarlos" empties the list
// and a tip shows again), tips-fit (all four tips and layout.plate as tip-anchor). Shots in the log dir:
// aldea-34-welcome-<missing|cmd|ok>-<es|en>.png, aldea-34-map.png, aldea-34-tip-<id>[-island].png,
// aldea-34-titlebar[-empty].png, aldea-34-strip.png, aldea-34-plate[-island].png (layout.plate in the tips' look),
// aldea-34-rename.png (the rename box over the title bar), aldea-34-strip-mini.png (the isla mini squeezed to 300 px).
//
// Life2 phase (ALDEA_AUTO_PHASE=life2, stream l "no perder trabajo"; main boots on a corrupt aldea.json, then a fresh first
// run with one claude and one shell in the sandbox, in a group the phase makes): config-bad-placa (the copy announced on
// the island, "Abrir carpeta" logged), hooks-placa (main's "no hooks" notice, "ver ayuda" logged), welcome-no-claude-hint
// (no Ctrl+Shift+O without Claude), spawn-missing (ALDEA_FAKE_CLAUDE's missing: no claude made; a folder that doesn't
// exist: no shell made), cwd-real (a shell's cd, read from its prompt's OSC 9;9: cwdOf, the hall menu's "Nueva claude en"
// and Ctrl+Shift+N open there), close-confirm-shell (a command running asks), close-confirm-attn (attn asks; closed, it's on the closed list
// with its sessionId), reopen-resume (Ctrl+Shift+T: same group and folder, --resume, the panel on it), dead-line-enter
// (an exited shell's line, Enter wakes it), dead-click-wakes (a click on its mark wakes it, the panel stays),
// error-buttons (the error in words, Reintentar / Empezar de cero / Cerrar, by keyboard too, Reintentar wakes it),
// sleep-wake (Dormir asks for a working one; asleep keeps the record and sessionId; Ctrl+n resumes; Dormir el grupo),
// close-shows-next (the next one in order shown asleep, never woken by the close), empty-state (tipsSeen: one line, no
// welcome; Recientes opens the picker), auto-sleep-row (Opciones > General, nunca). Shots life2-*.png in the log dir.
//
// Perf phase (ALDEA_AUTO_PHASE=perf; main boots on sceneSeed()): cost() alone. With ALDEA_AUTO_REAL=1 (main refuses it
// unless ALDEA_REAL_HOST names this machine) the AUTO protections are off: really topmost, transparent, focusable when asked.
//
// Motion phase (ALDEA_AUTO_PHASE=motion, the smoothness spec 2026-11-28; main boots on sceneSeed()): frame timing per
// transition and the review frame sequences (ALDEA_MOTION_SHOTS, ALDEA_MOTION_TAG), switch-cues, hud-motion,
// motion-reduced, motion-budget, motion-idle-zero; with the stage window (on by default, ALDEA_STAGE=0 = the tight window):
// stage-window, stage-glide, stage-drag, stage-failsafe; with ALDEA_AUTO_REAL=1 a real 1 kHz mouse drag
// (tools/drag-probe.mjs: injected input, it never presses unless Villagent's window is under the cursor) and
// stage-cross-monitor. Each phase's own motion checks are listed at phaseMotion and next to each check.
//
// Notify phase (ALDEA_AUTO_PHASE=notify, stream s; a fresh first run on GEO_DISPLAYS): the welcome card's login row
// (stubbed) and its install button, the hide text, Opciones > Terminal live, the claude arguments (screen, main, argv),
// relative links against a shell's real folder, sound decisions (logged), muted groups, the grouped attn toast, the update
// notices (a fake updater), the error line without Reintentar after a failed resume, Salir on attn, and the full vertical
// panel reaching the town (a vertical fake display at the real scale). Each check described at phaseNotify.
//
// Card phase (ALDEA_AUTO_PHASE=card; main boots on cardSeed(): a live shell t1, a dormant claude t2). The driver writes a
// fake transcript and posts real hooks to t1 (its port and nonce from main), so main's own path reads it. Checks:
//   card-claude-only (the renderer's invoke refuses a shell), card-open (main's explicit open: one frameless window at the
//   default spot, its minimum size, the explicit open asks for the
//   focus and the pin, both logged auto-skip: AUTO never focuses nor tops it), card-content (the final turn's text blocks
//   in Markdown: heading, nested list, code, table, link; never thinking, tool input or results, sidechain or synthetic
//   text; raw HTML shows as text and never runs), card-live (the same turn growing: in place, the scroll kept),
//   card-new-top (a new reply unscrolled: shown from its top), card-chip ("Nueva respuesta" while scrolled; its click shows
//   it from the top), card-state (escribiendo while working, gone after), card-font (Ctrl+= / Ctrl+- / Ctrl+0, Ctrl+wheel,
//   A+ / A-, stored), card-copy (a code block's button, a click on inline code, Ctrl+C on a selection: all through main's
//   stand-in clipboard), card-link (a plain click opens nothing; Ctrl+click asks, then main's link path logs the URL),
//   card-resize (64 scripted resizes under CDP tracing: renderer main-thread tasks, layouts, frames and the read paragraph's
//   drift; the numbers go to card/resize.json), card-pin (off and on: logged, stored, the button's word), card-again (a
//   second open focuses the same window), card-panel (its ↗ opens the panel on its terminal), card-persist (Esc closes it;
//   reopened at the same rect and size), card-lang (English live), card-close-with-terminal, card-button (the title bar's
//   pop-out on a claude), card-key (Ctrl+Shift+R), card-menu ("Ver respuesta en tarjeta" on an open one: the same window),
//   card-no-focus (the only focus requests were the explicit opens). Review fixes: card-selection-held (a reply while text
//   is selected waits for the selection to collapse), card-fullscreen (__t.fs: the topmost drops and comes back, never a
//   show or focus), card-resume (the topmost re-asserted), card-refit (a display change brings an off-screen card back),
//   card-double-open (two quick opens, one window), card-reset (a new transcript file: the empty line).
//   Shots in card/ (ALDEA_CARD_SHOTS overrides).
//
// Every phase: never-foreground (Task 20a, stays): sampled once a second, the foreground window is never one of ours.
//
// Each AUTO start deletes every previous aldea-auto-* temp folder, their logs included, unless ALDEA_LOGDIR is set.
//
// Manual checks for the author (they need the real window focus, which AUTO never takes):
//   - spec §5 flow 3: a terminal in `listo` turns `idle` when it is active AND the window gets focus.
//   - Task 25, on the main PC (three monitors, mixed DPI): drag the island by its ground and by the title bar, fast and
//     slow, across monitors; a drop stays exactly where it was let go (no magnet, F2), one past the dock edge sits on
//     it; the size and scale follow the new monitor on drop; clicks around the island reach the desktop.
//   - Task 25: drag from the 100 % monitor to a 125 % one: the island is never cut mid-drag (no clip while moving).
//   - Task 25 failsafe: start a drag, then release the button with the pointer outside the island (fast flick): the
//     drag ends there, the window doesn't stay glued to the cursor. Also with another app in the foreground.
//   - Task 29, on the main PC (the notebook's FS gate already passed with a synthetic borderless window): a real game in
//     borderless fullscreen on the island's monitor hides the island within half a second and it comes back on Alt+Tab
//     out and on quit, never taking the focus; exclusive fullscreen (D3D) and an F11 browser video hide it too; the same
//     game on ANOTHER monitor leaves the island visible; a maximized window with the taskbar on auto-hide doesn't hide it.
//   - Task 29 FPS risk (gate doc): PresentMon on that game, `PresentMode` with the island hidden over it vs. Villagent
//     closed. "Composed: Flip" only with Villagent = the invisible topmost window costs; then move it off the monitor
//     while hidden (never hide()). Also note the in-game FPS both ways.
//   - Task 28a: Ctrl+Shift+Space from another app: closed -> the panel opens on the next one that needs you with the
//     keyboard in it; again while it's focused -> it closes. A second launch does the same. With another program holding
//     the combination, the island says "El atajo ... está en uso por otro programa" once at boot.
//   - Task 28b: the tray icon at 100 / 125 / 150 % (crisp, no blur; the count, the muted x), its tooltip and right-click
//     menu (Mostrar / Ocultar follows); Ocultar from the island menu, then an attn: a toast (installed build) or the tray
//     balloon (run from the code, portable), and its click brings the island back on that terminal.
//   - Task 34 Step 7, on a machine or Windows account WITHOUT Claude Code: install Villagent -> the panel opens by itself
//     with the welcome card, "Falta Claude Code" in red; "Guía de instalación" opens code.claude.com/docs/en/setup in
//     the browser; install Claude Code (native installer) with Villagent still open -> "Reintentar" turns it green with
//     the version, no restart; "Elegir carpeta" opens the first claude and the card is gone. With only npm's claude.cmd:
//     the orange "instalado con npm" state, `claude install`, then "Reintentar". With 2+ monitors: a click on another one
//     in the mini map moves the island there. The four tips show once each (first terminal, first "!", first Ocultar from
//     the island menu: the plate shows 3 s BEFORE it hides, first drag), a click ends one, Opciones > Acerca de >
//     "Volver a mostrarlos" brings them back.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { app, clipboard, nativeImage, screen } from 'electron';
import { RESUME_FAILED } from '../shared/reducer.js';
import { ordered } from '../shared/order.js';
import { PALETTE, BUILDINGS } from '../shared/palette.js';
import * as menus from './menus.js';
import * as win32 from './win32.js';
import { fakeDisplays, geometry, forRenderer, shapeOf, NEED0, stageRect } from './overlay.js';
import { pickScale, floorScale, ladderFit } from '../shared/scale.js';
import { boxAt, hit, FIGURE, MINI } from '../shared/village/geom.js';
import { reconcile, islandBox, defaultPlace } from './placement.js';
import { xtermOptions } from '../shared/term-opts.js';
import { themeOf } from '../shared/themes.js';
import { t as tr } from '../shared/i18n.js';

// the terminals' folder: ALDEA_SANDBOX, else villagent-sandbox in the temp folder (not aldea-auto-*: every AUTO start deletes those)
const SANDBOX = process.env.ALDEA_SANDBOX || path.join(os.tmpdir(), 'villagent-sandbox');
// screenshots go to the log dir; docs/screens/ only when asked (ALDEA_SCREENS=1), so a plain run leaves git clean
const SCREENS = process.env.ALDEA_SCREENS === '1' ? fileURLToPath(new URL('../../docs/screens/', import.meta.url)) : null;
const WATCHDOG_MS = 8 * 60 * 1000;
const TRUST = /trust (the files in )?this folder|Do you trust|Yes, proceed|Yes, I trust/i; // Claude's folder-trust dialog
const PHASE2 = process.env.ALDEA_AUTO_PHASE === '2';
const SCENE = process.env.ALDEA_AUTO_PHASE === 'scene';
const EN = process.env.ALDEA_AUTO_PHASE === 'en';
const GEO = process.env.ALDEA_AUTO_PHASE === 'geo';
const SHOTS = process.env.ALDEA_AUTO_PHASE === 'shots';
const GATE = process.env.ALDEA_AUTO_PHASE === 'gate';
const PAN = process.env.ALDEA_AUTO_PHASE === 'pan';
const PERF = process.env.ALDEA_AUTO_PHASE === 'perf';
const LIFE = process.env.ALDEA_AUTO_PHASE === 'life';
const VDEBUG = process.env.ALDEA_VILLAGE_DEBUG === '1';
const GROW = process.env.ALDEA_AUTO_PHASE === 'grow';
const SETTINGS = process.env.ALDEA_AUTO_PHASE === 'settings';
const SETTINGS2 = process.env.ALDEA_AUTO_PHASE === 'settings2';
const FIRST = process.env.ALDEA_AUTO_PHASE === 'first';
const FEEDBACK = process.env.ALDEA_AUTO_PHASE === 'feedback';
const MOTION = process.env.ALDEA_AUTO_PHASE === 'motion'; // the smoothness spec: frame timing, motion checks, review frames
const LIFE2 = process.env.ALDEA_AUTO_PHASE === 'life2'; // stream l: "no perder trabajo"
const TERMINAL = process.env.ALDEA_AUTO_PHASE === 'terminal'; // terminal basics: links, right click, drop, paste confirm, search
const THEMES = process.env.ALDEA_AUTO_PHASE === 'themes'; // stream x: the world themes
const AGING = process.env.ALDEA_AUTO_PHASE === 'aging'; // the aging feature: context %, compactions
const AGING_REAL = process.env.ALDEA_AUTO_PHASE === 'aging-real'; // the same with a real Claude Code (opt-in: spends tokens)
const GROUPS = process.env.ALDEA_AUTO_PHASE === 'groups'; // the groups design: sin grupo, the picker, the well, the cap, the new-terminal hotkey
const NAV = process.env.ALDEA_AUTO_PHASE === 'nav'; // stream n: the switcher, Ctrl+Tab, Ctrl+Shift+A, the summon rule, Atajos, the strip
const NOTIFY = process.env.ALDEA_AUTO_PHASE === 'notify'; // stream s: sound, toasts, Opciones > Terminal, the welcome card, updates
const CARD = process.env.ALDEA_AUTO_PHASE === 'card'; // the reply card: Claude's last reply in its own window (main/card.js)
const TERMWIN = process.env.ALDEA_AUTO_PHASE === 'termwin'; // the terminal's own window (spec 2026-12-07-terminal-window)
const REAL = process.env.ALDEA_AUTO_REAL === '1'; // main refuses it off the notebook
// the geometry phase's displays: the author's vertical 1080x1920 @125 % (primary), a landscape 1080p with the taskbar on top
export const GEO_DISPLAYS = '1080x1920@1.25,bottom;1920x1080@1,top';
// the pan phase's (stream v): the vertical with its taskbar on top (the island at the top of the work area: its cut part
// stays inside this notebook's 912 DIP screen, where the bottom-dock one's falls past it) and a 1366x768 landscape (its
// full-screen panel column leaves 683 x 720: the 9 houses are cut there)
export const PAN_DISPLAYS = '1080x1920@1.25,top;1366x768@1,bottom';
const DSF = Number(process.env.ALDEA_DSF) || 1;
// the primary's place phase 1 saves and phase 2 must get back (place-restored): x, y are work-area offsets
// Chica: landscape Grande is the work area's full height (Task 27a), so a loose one can't sit at y 40
const PLACE2 = { docked: false, x: 40, y: 40, preset: 'chica' };
const FAKE_SESSION = '00000000-0000-4000-8000-000000000000'; // a valid uuid no claude ever had: its --resume fails

// the picker's Claude Code projects under AUTO (groups design 2.B): a fake ~/.claude/projects, never the real one. Four
// projects whose sessions point at folders in the sandbox (their uses and ages set their order: horno, colmena,
// campanas, faro), one whose folder is gone and one with no session (both never listed)
export const FIXTURE_NAMES = ['horno', 'colmena', 'campanas', 'faro'];
function projectsFixture() {
  const root = path.join(os.tmpdir(), 'villagent-projects-fixture');
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(path.join(SANDBOX, 'gone-folder'), { recursive: true, force: true });
  const mk = (folder, cwd, age, n) => {
    const d = path.join(root, folder);
    fs.mkdirSync(d, { recursive: true });
    for (let i = 0; i < n; i++) {
      const f = path.join(d, `s${i}.jsonl`), t = (Date.now() - age) / 1000;
      fs.writeFileSync(f, `{"type":"summary"}\n${JSON.stringify({ cwd, sessionId: `s${i}` })}\n`);
      fs.utimesSync(f, t, t);
    }
  };
  for (const n of FIXTURE_NAMES) fs.mkdirSync(path.join(SANDBOX, n), { recursive: true });
  mk('x--horno', path.join(SANDBOX, 'horno'), 5 * 60e3, 6);
  mk('x--colmena', path.join(SANDBOX, 'colmena'), 26 * 3600e3, 3);
  mk('x--campanas', path.join(SANDBOX, 'campanas'), 3 * 86400e3, 2);
  mk('x--faro', path.join(SANDBOX, 'faro'), 9 * 86400e3, 1);
  mk('x--gone', path.join(SANDBOX, 'gone-folder'), 3600e3, 1);
  fs.mkdirSync(path.join(root, 'only-memory', 'memory'), { recursive: true });
  return root;
}

// term = the terminal's own window (it loads the page: js() and the keyboard go there); island() = the island's window,
// the page's window.open child (its clicks: iev). `win` below stands for the island's window (the overlay the older
// phases measure); a phase that means the terminal's window says term
export function runAuto(term, { log, logDir, shutdown, menuQueue, confirmQueue, ov, island, drag, panel: panelCache, summon, fakeState, tray, notified, setHidden, trayChoose, hotkeyTaken, fakeClaude, newKey, keys, fakeLogin, toastClick, fakeUpdater, setFakeDisplays, cards, openCard, onResume, onScreen, hookOf }) {
  const wc = term.webContents;
  const isle = () => island?.() ?? null;
  const win = new Proxy({}, { get: (_t, k) => { const w = isle(); const v = w?.[k]; return typeof v === 'function' ? v.bind(w) : v; } });
  const iev = (o) => isle()?.webContents.sendInputEvent(o); // input into the island's window (its client points)
  fs.mkdirSync(SANDBOX, { recursive: true });
  process.env.ALDEA_CLAUDE_PROJECTS = projectsFixture(); // before main's first scan (it runs after the window loads)
  const T0 = Date.now(); // this boot: phase 2 shares events.log with phase 1
  const EVENTS = path.join(logDir, 'events.log');
  const AUTO_LOG = path.join(logDir, 'auto.log');
  const realClip = clipboard.readText(); // a Promise in Electron 45. Read-only: proof the run never wrote the author's clipboard
  let fails = 0, completed = false;
  const check = (verdict, name, detail = '') => {
    const v = verdict === true ? 'PASS' : verdict === false ? 'FAIL' : verdict;
    if (v === 'FAIL') fails++;
    const line = `${v} ${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
    fs.appendFileSync(AUTO_LOG, line + '\n');
    log(`auto ${line}`);
  };

  // never-foreground (Task 20a, stays for good): once a second and at the end, the foreground window is never one of ours
  const fg = { samples: 0, ours: [], last: null };
  const sampleFg = () => {
    const f = win32.foreground();
    if (!f) return;
    fg.samples++;
    if (f.hwnd !== fg.last) { fg.last = f.hwnd; log(`fg ${f.hwnd} ${f.pid} ${win32.className(f.hwnd)}`); } // other apps: class only, never a title
    if (f.pid !== process.pid && !app.getAppMetrics().some((m) => m.pid === f.pid)) return;
    // which of our windows: the overlay or another one of the process, and the overlay's state then (the evidence a
    // flake needs: a pid alone doesn't say why)
    const o = { at: Date.now() - T0, pid: f.pid, hwnd: f.hwnd, overlay: f.hwnd === win32.handle(win), cls: win32.className(f.hwnd), title: win32.title(f.hwnd),
      focusable: win.isFocusable(), focused: win.isFocused(), visible: win.isVisible(), opacity: win.getOpacity() };
    fg.ours.push(o);
    log(`fg-ours ${JSON.stringify(o)}`);
  };
  const fgTimer = setInterval(sampleFg, 1000);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (s) => wc.executeJavaScript(s);
  const q = JSON.stringify;
  const ev = (o) => wc.sendInputEvent(o);
  const press = (keyCode, modifiers = []) => { ev({ type: 'keyDown', keyCode, modifiers }); ev({ type: 'keyUp', keyCode, modifiers }); };
  const type = async (s) => { for (const ch of s) { ev({ type: 'keyDown', keyCode: ch }); ev({ type: 'char', keyCode: ch }); ev({ type: 'keyUp', keyCode: ch }); await sleep(15); } };
  const since = (t0) => fs.readFileSync(EVENTS, 'utf8').split('\n').filter((l) => +l.split(' ')[0] >= t0);
  // the renderer's need as main last logged it since t0: `need WxH`, with the uncut island's `needfull WxH` logged right
  // before it (stream w: placement's townBox reads both). None = main's starting NEED0
  const needSince = (t0) => {
    const ls = since(t0), i = ls.findLastIndex((l) => / need \d+x\d+$/.test(l));
    if (i < 0) return NEED0;
    const wh = (l) => l.split(' ').pop().split('x').map(Number), [minW, minH] = wh(ls[i]);
    const f = i > 0 && / needfull \d+x\d+$/.test(ls[i - 1]) ? wh(ls[i - 1]) : null;
    return f ? { minW, minH, fullW: f[0], fullH: f[1] } : { minW, minH };
  };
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
  // Ctrl+n, and the switch must land: a step that acts on the wrong terminal can't pass
  const goto = async (n, id) => {
    press(String(n), ['control']);
    if (!(await waitFor(`__t.active() === ${q(id)}`, 5000))) throw new Error(`Ctrl+${n} never landed on ${id} (active ${await active()})`);
  };
  // the keyboard is in the VISIBLE view's xterm textarea (only one view is visible)
  const focusOk = () => js(`(() => { const a = document.activeElement; return !!a && a.classList.contains('xterm-helper-textarea') && a.closest('.term')?.style.display !== 'none'; })()`);
  const fromMain = () => js(`window.api.invoke('snapshot')`);
  const stateIn = (snap, id) => snap.states.find((x) => x.id === id);
  const msgText = () => js(`(() => { const m = document.getElementById('msg'); return m.hidden ? null : m.textContent; })()`);
  // stream l: the line's text (without its buttons) and its buttons' words
  const msgLine = () => js(`(() => { const m = document.getElementById('msg'); if (m.hidden) return null; const s = m.querySelector('span');
    return { text: [...s.childNodes].filter((n) => n.nodeType === 3 || n.tagName === 'SPAN').map((n) => n.textContent).join('').trim(), btns: [...s.querySelectorAll('.line-btn')].map((b) => b.textContent), error: m.classList.contains('error') }; })()`);
  const sessionOf = async (id) => (await fromMain()).terminals.find((t) => t.id === id)?.sessionId;
  // the session id logged by `hook <id> SessionStart <source> <session_id>` since t0, or null
  const sessionStart = async (id, source, t0, ms = 30000) => {
    const re = new RegExp(`hook ${id} SessionStart +${source} `); // two spaces: the empty tool slot
    if (!(await waitLog(re, t0, ms))) return null;
    return since(t0).find((l) => re.test(l)).split(' ').pop();
  };
  const markClass = (id) => js(`document.querySelector('.mark[data-id=${q(id)}]')?.className ?? null`);
  const rect = (sel) => js(`(() => { const r = document.querySelector(${q(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  // a plate up over the island (#tip, #plate): its rect, how many lines, and the scene's own pixels against it: covered =
  // drawn under it, clear = from its bottom to the first pixel drawn below it in its columns, gap = to the town's top
  // (negative: it sits beside the town's top, not over it), zone = click-through's answer at its center (Task 34)
  // (measured once its pop-in landed: the smoothness spec's plates rise 3 --px into place)
  const plateFit = (sel) => js(`(async () => {
    await Promise.all(document.querySelector(${q(sel)}).getAnimations().map((a) => a.finished.catch(() => {})));
    const t = document.querySelector(${q(sel)}).getBoundingClientRect(), cv = __t.idoc.querySelector('#scene canvas'), r = cv.getBoundingClientRect(), d = devicePixelRatio;
    const px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')), i = __t.geometry().island;
    const a = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let top = null, covered = 0, below = Infinity;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
      if (!a[(y * cv.width + x) * 4 + 3]) continue;
      const cx = r.left + x / d, cy = r.top + y / d;
      if (top === null) top = cy;
      if (cx >= t.left && cx < t.right) { if (cy >= t.top && cy < t.bottom) covered++; else if (cy >= t.bottom) below = Math.min(below, cy); }
    }
    const wa = __t.geometry().area, inBox = t.top >= wa.y - 0.5 && t.left >= wa.x - 0.5 && t.right <= wa.x + wa.width + 0.5 && t.bottom <= wa.y + wa.height + 0.5; // the work area (stream w): seen whole on an uncut window
    return { text: document.querySelector(${q(sel)}).textContent, lines: Math.round((t.height / px - 15) / 9) + 1, tip: { top: t.top, bottom: t.bottom, left: t.left, right: t.right },
      box: i, inBox, townTop: __t.townTop(), drawnTop: top, covered, clear: below === Infinity ? null : below - t.bottom, gap: top === null ? null : top - t.bottom,
      zone: __t.decideAt(t.x + t.width / 2, t.y + t.height / 2) };
  })()`);
  // clear of the town (nothing drawn under it, a pixel or more over what's below it), inside the box, at most 2 lines;
  // over the town (gap >= 0) it sits close to it (gap <= 40)
  // (first-hide may take 3 lines: the three ways back, audit first item 12)
  const fits = (f, lines = 2) => f.inBox && !f.covered && f.lines <= lines && (f.clear === null || f.clear >= 1) && (f.gap === null || f.gap < 0 || f.gap <= 40);
  const shot = async (name, chunk = 'chunk1') => {
    const dir = SCREENS ?? logDir;
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${chunk}-${name}.png`), (await wc.capturePage()).toPNG()); }
    catch (e) { log(`auto shot-error ${name} ${e.message}`); }
  };

  // a device-px rect cut from a fresh capture, kept to what the capture holds. E.g. with a fake display bigger than the real
  // screen the window is cut to the screen (main's target(): the notebook's 912 DIP), and a rect past it would crop to
  // nothing, a 0-byte PNG: then no file (one left by an earlier run goes too), a shot-cut line says so (a part past it:
  // the part that shows, also said)
  const cutShot = async (file, r) => {
    const img = nativeImage.createFromBuffer((await wc.capturePage()).toPNG()), { width, height } = img.getSize();
    const x = Math.max(0, r.x), y = Math.max(0, r.y), w = Math.min(width, r.x + r.width) - x, h = Math.min(height, r.y + r.height) - y;
    const why = `${path.basename(file)} ${r.x},${r.y},${r.width}x${r.height} past the ${width}x${height} capture`;
    if (w <= 0 || h <= 0) { fs.rmSync(file, { force: true }); log(`auto shot-cut ${why}: none written`); return; }
    if (w < r.width || h < r.height) log(`auto shot-cut ${why}: ${w}x${h} written`);
    fs.writeFileSync(file, img.crop({ x, y, width: w, height: h }).toPNG());
  };
  // cut from the whole page in device pixels (capturePage(rect) at 125 % resamples a CSS rect, blurring the pixel grid):
  // an element (a selector) or a client rect { x, y, width, height }
  const shotEl = async (name, sel) => {
    const r = await js(`(() => { const r = ${typeof sel === 'string' ? `document.querySelector(${q(sel)}).getBoundingClientRect()` : q(sel)}, d = devicePixelRatio, x = Math.max(0, Math.round(r.x * d)), y = Math.max(0, Math.round(r.y * d));
      return { x, y, width: Math.round((r.x + r.width) * d) - x, height: Math.round((r.y + r.height) * d) - y }; })()`);
    try { await cutShot(path.join(SCREENS ?? logDir, `${name}.png`), r); }
    catch (e) { log(`auto shot-error ${name} ${e.message}`); }
  };
  // "Nuevo grupo" from the island menu (groups design 3.A: its name box opens at once, prefilled and selected): typed
  // over, or Esc keeps the prefilled one. -> the new group (null: none made)
  const newGroupMenu = async (name = null) => {
    const before = new Set((await fromMain()).groups.map((g) => g.id));
    menuQueue.push({ action: 'newGroup' });
    const done = js(`__t.menu('island', null)`);
    if (await waitFor(`!!document.querySelector('.rename')`, 3000)) { if (name) { await type(name); press('Enter'); } else press('Escape'); }
    await done; await sleep(300);
    return (await fromMain()).groups.find((g) => !before.has(g.id)) ?? null;
  };

  // ready = the input prompt and no trust dialog. A folder Claude hasn't seen asks to trust it first (Enter = yes)
  async function claudeReady(id) {
    const ready = `(() => { const d = __t.dump(${q(id)}) || ''; return /❯/.test(d) && !${TRUST}.test(d); })()`;
    const end = Date.now() + 90000;
    let trusted = false;
    while (Date.now() < end) {
      if (await js(ready)) return true;
      if (!trusted && TRUST.test(await dump(id))) { trusted = true; log(`auto trust-dialog ${id}`); await sleep(500); press('Enter'); }
      await sleep(300);
    }
    return false;
  }

  // the first run (phase 1 and the first-run phase): no group (groups design 1.B: nothing imposed; the strip says "sin
  // grupo"), the panel open by itself, the welcome card in it (Task 34) with the picker embedded (2.4), no hint line
  async function firstRun() {
    const fresh = await fromMain();
    const names = await js(`[...document.querySelectorAll('#strip .grp .gname')].map((g) => g.textContent)`);
    const hint = await msgText(), firstPanel = await js('__t.panel()'), w = await js('__t.welcome()');
    check(!fresh.groups.length && !fresh.terminals.length && q(names) === '["sin grupo"]' && hint === null && w.shown && firstPanel.open,
      'first-run', { groups: fresh.groups.map((g) => g.name), terminals: fresh.terminals.length, strip: names, hint, welcome: w, panel: firstPanel });
  }
  // a terminal exists: no card, no line
  async function hintGone() {
    await sleep(200);
    const msg = await msgText(), w = await js('__t.welcome()'), el = await js(`document.getElementById('welcome').hidden`);
    check(msg === null && !w.shown && el, 'first-run-hint-gone', { msg, welcome: w.shown, hidden: el });
  }

  async function phase1() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    await shot('boot');

    // ---- first run: no aldea.json -> one empty "Personal" group and the welcome card (Task 34) ----
    await firstRun();

    // both voices render into an OfflineAudioContext: the synthesis runs, nothing is heard
    const snd = await js('__t.sound()');
    check(snd.peak.bell > 0.05 && snd.peak.bell < 0.3 && snd.peak.soft > 0.03 && snd.peak.soft < 0.15 && snd.state === 'running', 'sound-synth', snd);

    // ---- setup: t1, t2 claude, t3 shell (list positions 1, 2, 3) ----
    const mk = async (kind) => {
      const r = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: ${q(kind)} })`);
      if (!r?.terminal) throw new Error(`create ${kind}: ${q(r)}`);
      return r.terminal.id;
    };
    const t1 = await mk('claude');
    await hintGone();
    if (!(await claudeReady(t1))) throw new Error(`${t1} never showed the prompt`);
    const t2 = await mk('claude');
    if (!(await claudeReady(t2))) throw new Error(`${t2} never showed the prompt`);
    const t3 = await mk('shell');
    if (!(await waitFor(`/PS /.test(__t.dump(${q(t3)}) || '')`))) throw new Error(`${t3} never showed the prompt`);
    log(`auto terminals ${t1} ${t2} ${t3}`);

    const warn = /^.*(invalid|settings? (error|warning)|hook.*(error|unknown)).*$/im.exec((await dump(t1)) + '\n' + (await dump(t2)));
    check(!warn, 'hooks-settings', warn ? warn[0].trim() : 'no settings warning in either claude at boot');

    // ---- 2a + 1 + 3a: Shift+Enter, say hi, then hide it with Ctrl+2 ----
    await goto(1, t1);
    let t0 = Date.now();
    await type('say hi'); press('Enter', ['shift']); await type('in one word'); await sleep(300);
    const early = await waitLog(new RegExp(`hook ${t1} UserPromptSubmit`), t0, 300);
    press('Enter');
    const ups = await waitLog(new RegExp(`hook ${t1} UserPromptSubmit`), t0, 20000);
    const upsLine = since(t0).find((l) => l.includes(`hook ${t1} UserPromptSubmit`)) ?? '';
    check(!early && !!ups && upsLine.includes('say hi\\nin one word'), 'shift-enter', upsLine.split(' UserPromptSubmit ')[1] ?? 'no UserPromptSubmit');
    await goto(2, t2);
    check(await focusOk(), 'focus-ctrl2', { active: await active(), focus: await focusOk() });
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
    await goto(1, t1);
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

    // ---- AUTO safety (Task 20a; spec 2026-12-07-terminal-window): over island ground the island's setters are logged,
    // never made (ignore 0 skipped; out to a transparent pixel, ignore 1 is made: the safe direction). A press on the
    // terminal window's title bar asks nothing of the island (its own window: no focusable 1 anywhere in this boot)
    const ground = await js('__t.island()'), gap = await js('__t.clear()');
    if (!ground || !gap) throw new Error('no island ground or transparent pixel to move to');
    iev({ type: 'mouseMove', x: gap.x, y: gap.y }); await sleep(100); // a known start: earlier steps may have left the pointer on us
    t0 = Date.now();
    iev({ type: 'mouseMove', x: ground.x, y: ground.y }); await sleep(150);
    iev({ type: 'mouseMove', x: gap.x, y: gap.y }); await sleep(300);
    const tbar = await rect('#titlebar .tb-fill');
    ev({ type: 'mouseDown', x: tbar.x, y: tbar.y, button: 'left', clickCount: 1 });
    ev({ type: 'mouseUp', x: tbar.x, y: tbar.y, button: 'left', clickCount: 1 });
    await sleep(400);
    const set = since(t0).map((l) => l.split(' ').slice(1).join(' ')).filter((l) => /^(ignore|focusable|skipTaskbar|alwaysOnTop|focus) /.test(l));
    // a dangerous setter logged WITHOUT auto-skip, anywhere in this boot, means it was really called
    const boot = since(T0).map((l) => l.split(' ').slice(1).join(' '));
    const made = boot.filter((l) => /^(ignore 0|focusable [01]|skipTaskbar 0|alwaysOnTop [01])/.test(l) && !/auto-skip$/.test(l));
    const ex = win32.exStyle(win32.handle(isle())) ?? 0;
    const real = { focusable: win.isFocusable(), onTop: win.isAlwaysOnTop(), focused: win.isFocused(),
      clickThrough: !!(ex & 0x20), noActivate: !!(ex & 0x08000000), topmost: !!(ex & 0x8), termFocusable: term.isFocusable(), termFocused: term.isFocused() }; // WS_EX_TRANSPARENT, NOACTIVATE, TOPMOST
    check(set.includes('ignore 1') && set.includes('ignore 0 auto-skip') && !boot.some((l) => /^focusable 1/.test(l)) && !made.length && win32.available
      && !real.focusable && !real.onTop && !real.focused && real.clickThrough && real.noActivate && !real.topmost && !real.termFocusable && !real.termFocused,
      'auto-setters-logged', { logged: set, made, real, ex: `0x${(ex >>> 0).toString(16)}` });
    await sleep(300);

    // ---- 4: scroll kept across switches (shell) ----
    await goto(3, t3);
    await type('1..200'); press('Return');
    if (!(await waitFor(`/^200\\s*$/m.test(__t.dump(${q(t3)}) || '')`))) throw new Error('1..200 never printed');
    await sleep(500);
    await js(`__t.scrollLines(${q(t3)}, -10)`); await sleep(200);
    const y0 = await js(`__t.viewportY(${q(t3)})`);
    await goto(2, t2);
    await goto(3, t3);
    const y1 = await js(`__t.viewportY(${q(t3)})`);
    check(y0 > 0 && y0 === y1, 'scroll-kept', { before: y0, after: y1 });

    // ---- 5: 4 switches, zero resizeAll, every show() < 50 ms until its next frame ----
    await sleep(200);
    await js('__t.showMs()');
    t0 = Date.now();
    for (const [n, id] of [[1, t1], [3, t3], [2, t2], [3, t3]]) { await goto(n, id); await sleep(200); }
    const resizes = since(t0).filter((l) => / resizeAll /.test(l)).length;
    const ms = (await js('__t.showMs()')).map((x) => Math.round(x * 10) / 10);
    check(resizes === 0, 'no-resize-on-switch', { resizeAll: resizes });
    check(ms.length === 4 && ms.every((x) => x < 50), 'show-under-50ms', { ms });

    // ---- 7: scrollback after a shrink and a grow (shell); KNOWN, never blocks ----
    const [w, h] = term.getSize(); // the terminal's own window (the page)
    term.setSize(Math.round(w * 0.6), Math.round(h * 0.5)); await sleep(1500);
    term.setSize(w, h); await sleep(1500);
    const buf = await dump(t3);
    const counts = new Map();
    for (const l of buf.split('\n')) { const m = /^\s*(\d+)\s*$/.exec(l); if (m) counts.set(+m[1], (counts.get(+m[1]) ?? 0) + 1); }
    const bad = Array.from({ length: 200 }, (_, i) => i + 1).filter((n) => counts.get(n) !== 1);
    if (!bad.length) check(true, 'scrollback-resize', 'every number 1..200 once');
    else {
      const file = path.join(logDir, 'dump-scrollback.txt');
      fs.writeFileSync(file, buf);
      check('KNOWN', 'scrollback-resize', { notOnce: bad.slice(0, 20), count: bad.length, dump: file });
    }

    // ---- 8: two real attn (Write permission), Ctrl+Shift+A goes to the next one after the active (a5), reports don't clear it ----
    const ask = async (id, n, file) => {
      await goto(n, id);
      const s = Date.now();
      await type(`Use the Write tool to create ${file} containing hi. Nothing else.`); press('Enter');
      await goto(3, t3); // hidden while it asks
      return waitLog(new RegExp(`state ${id} attn`), s, 120000);
    };
    const a2 = await ask(t2, 2, 'aldea-auto-b.txt');
    const a1 = a2 && (await ask(t1, 1, 'aldea-auto-a.txt'));
    if (!a2 || !a1) check(false, 'next-attn-skip', { attn: { [t2]: !!a2, [t1]: !!a1 } });
    else {
      await sleep(800);
      await shot('attn');
      // two attn = pending 2: the overlay last sent must be the dot: 16x16, small, with its ink outline, no count (10 gives the same), plus its 32x32
      const sent = await js('__t.badge()');
      const img = sent ? nativeImage.createFromDataURL(sent[0]) : null;
      const img2 = sent ? nativeImage.createFromDataURL(sent[1]) : null;
      const px = img?.toBitmap() ?? Buffer.alloc(0); // BGRA
      let opaque = 0, dark = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) { opaque++; if (px[i + 2] < 0x40) dark++; }
      const size = (m) => m && `${m.getSize().width}x${m.getSize().height}`;
      const ten = await js('__t.badge(10)');
      check(size(img) === '16x16' && size(img2) === '32x32' && opaque > 40 && opaque < 80 && dark > 0 && q(sent) === q(await js('__t.badge(2)')) && q(sent) === q(ten),
        'badge-2', { size: size(img), size2x: size(img2), opaque, outlinePx: dark });
      for (const [n, pair] of [[2, sent], [10, ten]]) if (pair) pair.forEach((u, k) => fs.writeFileSync(path.join(logDir, `badge-${n}${k ? '@2x' : ''}.png`), nativeImage.createFromDataURL(u).toPNG()));
      t0 = Date.now();
      // from t3: the next attn after it is t1 (cyclic); again skips t1 for t2 (a question left for later never traps you)
      press('A', ['control', 'shift']); await sleep(1000);
      const first = await active();
      press('A', ['control', 'shift']); await sleep(1000);
      const now = await active();
      check(first === t1 && now === t2 && (await focusOk()), 'next-attn-skip', { first, then: now, want: [t1, t2], focus: await focusOk() });
      // AUTO never has the window focus, so xterm never sends ESC[I by itself: inject a focus report and a
      // wheel report through the same IPC xterm uses. They must reach the PTY and leave attn alone
      await js(`window.api.send('write', ${q(t2)}, '\\x1b[I'); window.api.send('write', ${q(t2)}, '\\x1b[<64;10;5M')`);
      await sleep(1000);
      const after = since(t0);
      const reached = after.some((l) => l.includes(`input ${t2} "\\u001b[I"`)) && after.some((l) => l.includes(`input ${t2} "\\u001b[<64;10;5M"`));
      const cls = await markClass(t2);
      const moved = after.filter((l) => l.includes(`state ${t2} `));
      check(reached && /s-attn/.test(cls ?? '') && !moved.length, 'attn-stays', { reached, mark: cls, stateLines: moved });
    }
    // deny both prompts: nothing gets written
    for (const [n, id] of [[2, t2], [1, t1]]) {
      await goto(n, id);
      const s = Date.now();
      press('Escape');
      if (!(await waitLog(new RegExp(`state ${id} (idle|working)`), s, 5000))) log(`auto deny-unconfirmed ${id}`);
      await sleep(400);
    }
    const written = ['aldea-auto-a.txt', 'aldea-auto-b.txt'].filter((f) => fs.existsSync(path.join(SANDBOX, f)));
    for (const f of written) fs.rmSync(path.join(SANDBOX, f), { force: true });
    if (written.length) check(false, 'deny-prompts', { written });

    // ---- context menus (Task 12) on t1 active: the choice comes from menuQueue, everything else is real ----
    await goto(1, t1);
    const renameOpen = () => js(`!!document.activeElement?.classList.contains('rename')`);
    const covers = (sel) => js(`(() => { const a = document.querySelector(${q(sel)})?.getBoundingClientRect(), b = document.querySelector('.rename')?.getBoundingClientRect();
      return !!a && !!b && b.left <= a.left + 1 && b.right >= a.left + 8 && b.top <= a.top + a.height / 2 && b.bottom >= a.top + a.height / 2; })()`);
    const leaks = (s, id) => since(s).filter((l) => l.includes(`input ${id} `) && !/"\\u001b\[[IO]"$/.test(l)); // focus reports aside
    // right-click sel with the next choice queued; -> the action main answered ('null' = cancel, or missing/disabled)
    const viaMenu = async (sel, choice) => {
      // a selector (the terminal's window), or a client point (the island's ground, in the island's own window)
      const s = Date.now(), p = typeof sel === 'string' ? await rect(sel) : sel, put = typeof sel === 'string' ? ev : iev;
      menuQueue.push(choice);
      put({ type: 'mouseDown', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      put({ type: 'mouseUp', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      if (!(await waitLog(/^\d+ menu /, s, 5000))) { menuQueue.length = 0; throw new Error(`no menu after a right-click on ${sel}`); }
      await sleep(400); // the action and its focusActive
      return since(s).find((l) => /^\d+ menu /.test(l)).split(' ').pop();
    };
    const markSel = (id) => `.mark[data-id="${id}"]`;

    let r = await viaMenu(markSel(t2), null);
    check(r === 'null' && (await active()) === t1 && (await focusOk()), 'focus-menu-cancel', { menu: r, active: await active(), focus: await focusOk() });

    // rename t1 (active: the input goes over the title bar), Enter
    t0 = Date.now();
    r = await viaMenu(markSel(t1), { action: 'rename' });
    const opened = await renameOpen(), overTitle = await covers('#titlebar .tb-label');
    await type('api');
    await shot('rename-title', 'chunk2');
    press('Enter');
    // the repaint lands after the patch round trip: a fixed 400 ms flaked on the notebook
    await waitFor(`document.querySelector('#titlebar .tb-label').textContent === 'api'`, 3000);
    const tbLabel = await js(`document.querySelector('#titlebar .tb-label').textContent`);
    const tip = await js(`document.querySelector(${q(markSel(t1))}).title`);
    const saved = (await fromMain()).terminals.find((t) => t.id === t1)?.label;
    let leaked = leaks(t0, t1);
    check(r === 'rename' && opened && overTitle && tbLabel === 'api' && tip.includes(' · api · ') && saved === 'api' && !leaked.length && !(await renameOpen()) && (await focusOk()),
      'menu-rename-enter', { menu: r, opened, overTitle, tbLabel, tip, saved, leaked, focus: await focusOk() });

    // rename again, type, Ctrl+2 must not switch, Esc cancels and never reaches the PTY
    t0 = Date.now();
    r = await viaMenu(markSel(t1), { action: 'rename' });
    const opened2 = await renameOpen();
    await type('zzz');
    press('2', ['control']); await sleep(300);
    const keptBox = (await renameOpen()) && (await active()) === t1;
    press('Escape'); await sleep(400);
    const tbAfter = await js(`document.querySelector('#titlebar .tb-label').textContent`);
    leaked = leaks(t0, t1);
    check(r === 'rename' && opened2 && keptBox && tbAfter === 'api' && !leaked.length && !(await renameOpen()) && (await focusOk()),
      'menu-rename-esc', { menu: r, opened: opened2, ctrl2Ignored: keptBox, tbLabel: tbAfter, leaked, focus: await focusOk() });

    // groups (groups design): new from the island menu (its name box opens at once, prefilled "Grupo 1" and selected: typed
    // over), rename, color, move a middle terminal in (sin grupo stays dense), back to "sin grupo (plaza)", delete (empty)
    t0 = Date.now();
    menuQueue.push({ action: 'newGroup' });
    const making = js(`__t.menu('island', null)`);
    const boxed = await waitFor(`!!document.querySelector('.rename')`, 3000);
    const pre = await js(`(() => { const b = document.querySelector('.rename'); return b && { value: b.value, all: b.selectionStart === 0 && b.selectionEnd === b.value.length }; })()`);
    await type('Colmena'); press('Enter'); await making; await sleep(400);
    const ng = (await fromMain()).groups[0];
    if (!ng) throw new Error('newGroup made nothing');
    const gSel = `.grp[data-id="${ng.id}"] .gname`;
    check(boxed && pre?.value === 'Grupo 1' && pre.all && ng.name === 'Colmena' && ng.color === '#E69F00' && ng.building === 'granja' && (await js(`!!document.querySelector(${q(gSel)})`)) && !leaks(t0, t1).length && (await focusOk()),
      'menu-new-group', { prefilled: pre, group: ng, leaked: leaks(t0, t1), focus: await focusOk() });

    r = await viaMenu(gSel, { action: 'renameGroup' });
    const overGroup = await covers(gSel);
    await type('Colmena2');
    await shot('rename-group', 'chunk2');
    press('Enter'); await sleep(400);
    const gText = await js(`document.querySelector(${q(gSel)}).textContent`);
    const gSaved = (await fromMain()).groups.find((g) => g.id === ng.id)?.name;
    check(r === 'renameGroup' && overGroup && gText === 'Colmena2' && gSaved === 'Colmena2' && (await focusOk()), 'menu-rename-group', { menu: r, overGroup, gText, gSaved, focus: await focusOk() });

    r = await viaMenu(gSel, { action: 'color', value: '#009E73' });
    const gColor = await js(`document.querySelector(${q(gSel)}).style.color`);
    check(r === 'color' && gColor === 'rgb(0, 158, 115)' && (await fromMain()).groups.find((g) => g.id === ng.id)?.color === '#009E73' && (await focusOk()),
      'menu-color', { menu: r, gColor, focus: await focusOk() });

    r = await viaMenu(markSel(t2), { action: 'move', value: ng.id });
    let ts = (await fromMain()).terminals;
    const at = (id) => ts.find((t) => t.id === id);
    const inGroup = await js(`!!document.querySelector('.grp[data-id="${ng.id}"] .mark[data-id="${t2}"]')`);
    check(r === 'move' && at(t2).group === ng.id && at(t2).order === 0 && at(t1).order === 0 && at(t3).order === 1 && inGroup && (await active()) === t1 && (await focusOk()),
      'menu-move', { menu: r, orders: ts.map((t) => `${t.id}:${t.group}/${t.order}`), inGroup, focus: await focusOk() });

    r = await viaMenu(markSel(t2), { action: 'move', value: null });
    ts = (await fromMain()).terminals;
    const back = r === 'move' && at(t2).group === null && at(t2).order === 2 && (await js(`!!document.querySelector('.grp.loose .mark[data-id="${t2}"]')`));
    r = await viaMenu(gSel, { action: 'deleteGroup' }); // empty: no question
    const gone = !(await fromMain()).groups.some((g) => g.id === ng.id) && !(await js(`!!document.querySelector(${q(gSel)})`));
    check(back && r === 'deleteGroup' && gone && (await focusOk()), 'menu-delete-group', { movedBack: back, menu: r, gone, orders: ts.map((t) => `${t.id}:${t.group}/${t.order}`), focus: await focusOk() });

    // ---- collapsed ----
    press('H', ['control', 'shift']); await sleep(500);
    await shot('collapsed');
    press('H', ['control', 'shift']); await sleep(500);

    // ---- holding Ctrl+Shift+W closes ONE terminal (auto-repeat never fires close) ----
    await goto(2, t3); // the menu checks moved t2 out and back in: t3 is 2nd now
    const before = await js(`document.querySelectorAll('.term').length`);
    ev({ type: 'keyDown', keyCode: 'W', modifiers: ['control', 'shift'] });
    for (let k = 0; k < 5; k++) { await sleep(50); ev({ type: 'keyDown', keyCode: 'W', modifiers: ['control', 'shift', 'isAutoRepeat'] }); }
    ev({ type: 'keyUp', keyCode: 'W', modifiers: ['control', 'shift'] });
    await sleep(1000);
    const after = await js(`document.querySelectorAll('.term').length`);
    const left = await js(`[...document.querySelectorAll('.mark')].map((m) => m.dataset.id)`);
    check(before - after === 1 && !left.includes(t3) && left.includes(t1) && left.includes(t2), 'hold-ctrl-shift-w', { views: `${before}->${after}`, left });
    const sounds = await js('__t.sounds()');
    check(sounds.decided > 0 && sounds.played === 0, 'no-sound-in-auto', sounds);

    // ---- the place phase 2 restores (place-restored): a loose Chica island near the primary's top-left. Last, so
    // nothing above runs on it. Stream w (feedback item 1): the size by setPlace, the spot by a real drag of the island's
    // ground in its own window (the driver's cursor), so phase 2 proves a drop survives a relaunch ----
    {
      await js(`window.api.invoke('setPlace', ${q({ preset: PLACE2.preset })})`); await sleep(800);
      const g = await js('__t.geometry()'), gp = await js('__t.island()'), wa = screen.getPrimaryDisplay().workArea, s1 = Date.now();
      if (!gp) throw new Error('no island ground to drag');
      iev({ type: 'mouseDown', x: gp.x, y: gp.y, button: 'left', clickCount: 1 });
      iev({ type: 'mouseMove', x: gp.x + 10, y: gp.y, button: 'left', modifiers: ['leftButtonDown'] });
      await waitLog(/ drag start /, s1, 3000);
      // the cursor where the island's top-left lands on PLACE2 with the press point under it (island client = window rel)
      drag.to({ x: wa.x + PLACE2.x + (gp.x - g.island.x), y: wa.y + PLACE2.y + (gp.y - g.island.y) });
      iev({ type: 'mouseMove', x: gp.x + 12, y: gp.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(250);
      iev({ type: 'mouseUp', x: gp.x + 12, y: gp.y, button: 'left', clickCount: 1 });
      await waitLog(/ drag end /, s1, 3000); await sleep(600);
      const l = (await fromMain()).layout, p = l.places[l.display];
      check(p?.docked === false && p.x === PLACE2.x && p.y === PLACE2.y && p.preset === PLACE2.preset, 'drag-place2', { place: p, end: since(s1).find((x) => / drag end /.test(x)) });
    }

    // ---- the seed for phase 2: what main holds now (= what it saves, the place above included), t1 active, a dead session ----
    const end = await fromMain();
    const keep = [t1, t2].map((id) => end.terminals.find((t) => t.id === id));
    if (keep.some((t) => !t?.sessionId)) throw new Error(`no sessionId to resume: ${q(keep)}`);
    const seed = {
      version: 1, groups: end.groups, ui: { ...end.ui, active: t1 },
      layout: end.layout,
      terminals: [...keep.map((t, i) => ({ ...t, group: null, order: i })),
        { id: 'tfake', group: null, order: 2, kind: 'claude', cwd: SANDBOX, label: 'fake', sessionId: FAKE_SESSION }],
    };
    fs.writeFileSync(path.join(logDir, 'seed-phase2.json'), JSON.stringify(seed, null, 1));
    log(`auto seed t1=${t1} session=${keep[0].sessionId}`);
    completed = true;
  }

  // ---- phase 2: a second boot on phase 1's seed ----
  async function phase2() {
    const seed = JSON.parse(fs.readFileSync(path.join(logDir, 'seed-phase2.json'), 'utf8'));
    const [t1, t2, tf] = seed.terminals.map((t) => t.id);
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');

    // place-restored (Task 30; replaces bounds-primary): the primary's place comes back as phase 1 saved it (position,
    // preset, panel size), and what main applied at boot is that place's geometry, not the default's. The need is the
    // renderer's last report (none = main's starting constant)
    {
      await waitLog(/ need \d+x\d+$/, T0, 15000); await sleep(300);
      const s2 = await fromMain(), pd = screen.getPrimaryDisplay(), ds = screen.getAllDisplays(), k = String(pd.id);
      const need = needSince(T0);
      const scale = { figureH: JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')).human.figureH, size: s2.ui.villagerSize };
      const stg = !!(await js('__t.geometry()'))?.stage; // the stage window: the work area either way, the island differs
      const g = geometry(s2.layout, ds, pd.id, need, scale, false, null, false, stg), gDef = geometry({ ...s2.layout, places: {} }, ds, pd.id, need, scale, false, null, false, stg);
      const want = since(T0).map((l) => / geometry want=(-?\d+),(-?\d+),(\d+)x(\d+) /.exec(l)).filter(Boolean).at(-1);
      const w = want && { x: +want[1], y: +want[2], width: +want[3], height: +want[4] };
      const saved = seed.layout.places?.[k], now = s2.layout.places?.[k], rend = await js('__t.geometry()');
      const at = { x: g.want.x + g.island.x - pd.workArea.x, y: g.want.y + g.island.y - pd.workArea.y };
      check(!!saved && isDeepStrictEqual(now, saved) && isDeepStrictEqual({ ...saved, bounds: undefined }, { ...defaultPlace(), ...PLACE2, bounds: undefined }) && s2.layout.display === k
        && q(w) === q(g.want) && (stg ? q(g.island) !== q(gDef.island) : q(g.want) !== q(gDef.want)) && q(rend?.island) === q(g.island) && q(rend?.panel) === q(g.panel) && at.x === PLACE2.x && at.y === PLACE2.y,
        'place-restored', { saved, now, want: w, expected: g.want, defaultWant: gDef.want, islandAt: at, need });
    }

    // only ui.active wakes; it resumes its conversation; the others stay dormido with a z
    const back = await waitFor(`/say hi|aldea-auto-a/.test(__t.dump(${q(t1)}) || '')`, 60000);
    const snap = await fromMain();
    const spawns = since(T0).filter((l) => / spawn /.test(l)).map((l) => l.split(' ')[2]);
    const zs = await js(`${q([t2, tf])}.map((id) => { const m = document.querySelector('.mark[data-id="' + id + '"]'); return !!m && m.classList.contains('s-dormido') && !!m.querySelector('.g-dormido'); })`);
    const st = (id) => stateIn(snap, id) ?? {};
    const bootPanel = await js('__t.panel()'); // the panel isn't saved: closed at boot, the active one woken behind it
    check(back && (await active()) === t1 && st(t1).alive && q(spawns) === q([t1]) && [t2, tf].every((id) => !st(id).alive && st(id).state === 'dormido') && zs.every(Boolean)
      && !bootPanel.open && bootPanel.gl === 0,
      'restore', { resumed: back, active: await active(), spawns, states: snap.states.map((x) => `${x.id}:${x.state}${x.alive ? '+' : ''}`), zMarks: zs, panel: bootPanel });
    await js('__t.panel(true)'); await sleep(300); // the keyboard reaches xterm only with the panel open
    // the boot view was fitted with the panel closed (the DOM renderer): the first open refits once with WebGL's metrics
    const fit2 = await js('__t.fit()');
    check(!!fit2?.gl && fit2.cols === fit2.fit?.cols && fit2.rows === fit2.fit?.rows, 'panel-fit-webgl', { ...fit2, dpr: await js('devicePixelRatio') });

    // the resume's SessionStart id is what's stored (same or new: --resume decides)
    const rsId = await sessionStart(t1, 'resume', T0);
    const rsStored = await sessionOf(t1);
    check(!!rsId && rsStored === rsId, 'resume-session-id', { seeded: seed.terminals[0].sessionId, sessionStart: rsId, stored: rsStored });

    // /clear starts a new session: the stored id follows (no model call)
    if (!(await claudeReady(t1))) throw new Error(`${t1} never showed the prompt after the resume`);
    let t0 = Date.now();
    await type('/clear'); await sleep(300); press('Enter');
    const clId = await sessionStart(t1, 'clear', t0, 20000);
    const clStored = await sessionOf(t1);
    check(!!clId && clId !== rsId && clStored === clId, 'clear-session-id', { before: rsId, sessionStart: clId, stored: clStored });

    // a dead session: go to it -> error, the line says what to do, the tooltip carries it
    t0 = Date.now();
    await goto(3, tf);
    const errAt = await waitLog(new RegExp(`state ${tf} error`), t0, 30000);
    await sleep(400);
    const e = stateIn(await fromMain(), tf) ?? {};
    const sprite = await js(`!!document.querySelector('#msg .g-error')`); // the pixel x, not a text one
    // stream l (d3): the error in words, then its buttons in the same line (stream s: no Reintentar, the same resume fails again)
    const line = await msgLine(), tip = await js(`document.querySelector('.mark[data-id="${tf}"]').title`);
    check(!!errAt && e.state === 'error' && !e.alive && e.error === RESUME_FAILED && line?.text === 'no se pudo retomar la sesión' && q(line.btns) === q(['Empezar de cero', 'Cerrar']) && sprite && tip.split('\n')[0].endsWith('error: no se pudo retomar la sesión') && (await focusOk()),
      'resume-failed', { sprite, state: `${e.state}${e.alive ? '+' : ''}`, error: e.error, line, tip, focus: await focusOk() });
    await shot('error', 'chunk2');

    // Ctrl+3 again: a fresh claude (sessionId null until its SessionStart), a notice, no error
    t0 = Date.now();
    press('3', ['control']);
    let sid0;
    for (const stop = Date.now() + 10000; Date.now() < stop; await sleep(100)) {
      const s = await fromMain();
      if (stateIn(s, tf)?.alive) { sid0 = s.terminals.find((t) => t.id === tf).sessionId; break; }
    }
    const noteOf = () => js(`(() => { const n = document.querySelector('#titlebar .tb-note'); return { shown: !!n && n.offsetWidth > 0, text: n?.textContent }; })()`);
    const note = await noteOf();
    const ssId = await sessionStart(tf, 'startup', t0);
    await sleep(800);
    const r = stateIn(await fromMain(), tf) ?? {}, stored = await sessionOf(tf), line2 = await msgText();
    check(sid0 === null && !!ssId && stored === ssId && stored !== FAKE_SESSION && r.alive && r.state !== 'error' && line2 === null && note.shown && /no se pudo retomar/.test(note.text) && (await focusOk()),
      'resume-failed-restart', { sessionIdWhenAlive: sid0, sessionStart: ssId, stored, state: `${r.state}${r.alive ? '+' : ''}`, msg: line2, note, focus: await focusOk() });
    await shot('notice', 'chunk2');
    await sleep(6000);
    const later = await noteOf();
    check(!later.shown, 'notice-fades', { after: `${Date.now() - t0} ms`, note: later });

    // /exit on the active terminal: it sleeps, and the title bar and its mark both say so
    if (!(await claudeReady(tf))) throw new Error(`${tf} never showed the prompt after the restart`);
    t0 = Date.now();
    await type('/exit'); await sleep(300); press('Enter');
    const slept = await waitLog(new RegExp(`state ${tf} dormido`), t0, 20000);
    await sleep(300);
    const tb = await js(`(() => ({ word: document.querySelector('#titlebar .tb-word').textContent, cls: document.querySelector('#titlebar .tb-state').className, z: !!document.querySelector('#titlebar .tb-state .g-dormido') }))()`);
    const mk = await markClass(tf), mz = await js(`!!document.querySelector('.mark[data-id="${tf}"] .g-dormido')`);
    check(!!slept && (await active()) === tf && tb.word === 'dormido' && /s-dormido/.test(tb.cls) && tb.z && /s-dormido/.test(mk ?? '') && mz,
      'dormido-active', { titlebar: tb, mark: mk, z: mz });
    completed = true;
  }


  // ---- English phase (ALDEA_AUTO_PHASE=en): the language comes from ui.language, not the system locale and not a pin ----
  async function phaseEn() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    const s = await fromMain(), hint = await js(`document.querySelector('#welcome .pk-input')?.placeholder ?? document.querySelector('#welcome .wc-foot')?.textContent ?? null`); // Task 34: the card's picker (groups design 2.4)
    const none = await js(`document.querySelector('#titlebar .tb-none')?.textContent ?? null`);
    const pend = await js(`document.querySelector('#strip .pend .w')?.textContent ?? null`);
    check(s.lang === 'en' && s.ui.language === 'en' && ['Search a project or paste a path', 'Click the well or Ctrl+Shift+O: new terminal · right-click the village: groups'].includes(hint) && none === 'no active terminal' && pend === 'pending',
      'en-chrome', { lang: s.lang, setting: s.ui.language, hint, none, pend });
    const labels = (target, id) => menus.build(target, id, s, os.homedir()).map((i) => i.label ?? '-');
    const withG = { ...s, groups: [{ id: 'gx', name: 'X', color: '#E69F00', order: 0, site: 0 }] };
    const island = labels('island', null), group = menus.build('group', 'gx', withG, os.homedir()).map((i) => i.label ?? '-');
    check(q(island) === q(['New group', 'Reopen the last closed', '-', 'Size', 'Adjust size', 'Move to', 'Back to the default place', 'Hide village', '-', 'Mute', 'Settings…', '-', 'Hide', 'Quit']) && group[1] === 'New terminal here…' && group.at(-1) === 'Delete group…', 'en-menus', { island, group });
    const r = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`);
    const word = (await waitFor(`document.querySelector('#titlebar .tb-word')?.textContent === 'idle'`, 10000))
      ? 'idle' : await js(`document.querySelector('#titlebar .tb-word')?.textContent ?? null`);
    check(!!r?.terminal && word === 'idle', 'en-state-word', { created: !!r?.terminal, word });
    completed = true;
  }

  // ---- Opciones (ALDEA_AUTO_PHASE=settings, Task 33a; a fresh first run, one shell, no claude) ----
  // settings-open (Ctrl+Shift+, opens it, the keyboard inside it, on General), settings-keys (Left/Right switch tabs on
  // the bar, Down reaches the first row, Up goes back), settings-lang (End on Idioma = English: a title-bar word, a tab
  // name, main's language and the tray menu change, no restart; back to Español), settings-toggle (Space on "Cerrar el
  // panel al perder el foco" patches it), close-on-blur-guard (with it on, a blur during a menu that settles with the
  // focus still ours leaves the panel open; one that settles with the focus gone closes it; a plain blur closes it),
  // settings-volume (3 x Left = 85 once the keys stop, never a sound), window-mode (the toggle: window mode logged with
  // its setters skipped, an opaque page, the tray's check on; the tray's item turns it off again and Opciones follows),
  // settings-esc (Esc closes it, the keyboard is back in the terminal, no ESC reached the PTY), settings-from-tray and
  // settings-from-menu ("Opciones…" in the tray and the island menu), then the values to keep: phase settings2 boots on
  // the aldea.json main saved. Screenshots settings-<tab>-<lang>.png in the log dir (docs/screens with ALDEA_SCREENS=1)
  async function phaseSettings() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    const st = () => js('__t.settings()');
    const r = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`);
    const id = r?.terminal?.id;
    if (!id || !(await waitFor(`/PS /.test(__t.dump(${q(id)}) || '')`))) throw new Error('the shell never showed the prompt');
    const tabNow = () => js(`document.activeElement?.closest('.st-tabs') ? document.activeElement.dataset.tab : null`);
    const rowNow = () => js(`document.activeElement?.closest('[data-row]')?.dataset.row ?? null`);

    // open with the key, from the terminal
    press(',', ['control', 'shift']); await sleep(400);
    let s = await st();
    check(s.open && s.focusIn && s.tab === 'general' && (await tabNow()) === 'general' && (await js('__t.panel().open')), 'settings-open', { ...s, rows: s.rows.map((x) => x.id) });

    // the tab bar: Right / Left switch, Down to the first row, Up back to the bar
    press('Right'); await sleep(150);
    const t1 = await tabNow();
    press('Left'); await sleep(150);
    const t2 = await tabNow();
    press('Down'); await sleep(150);
    const r1 = await rowNow();
    press('Up'); await sleep(150);
    const t3 = await tabNow();
    check(t1 === 'island' && t2 === 'general' && r1 === 'language' && t3 === 'general', 'settings-keys', { right: t1, left: t2, down: r1, up: t3 });
    for (const tab of ['general', 'island', 'terminal', 'sound', 'about']) await shotSettings(tab, 'es');
    await js(`document.querySelector('.st-tab[data-tab="general"]').click()`); await sleep(150);

    // the language, live: End on Idioma = English
    press('Down'); await sleep(150); // Idioma
    const word = () => js(`document.querySelector('#titlebar .tb-word')?.textContent ?? null`);
    const tabName = () => js(`document.querySelector('.st-tab[data-tab="sound"]')?.textContent ?? null`);
    const before = { word: await word(), tab: await tabName(), lang: (await fromMain()).lang, tray: tray.menu.find((i) => i.action === 'settings')?.label };
    press('End'); await sleep(500);
    const after = { word: await word(), tab: await tabName(), lang: (await fromMain()).lang, tray: tray.menu.find((i) => i.action === 'settings')?.label, focus: await rowNow() };
    check(before.word === 'libre' && after.word === 'idle' && before.tab === 'Sonido' && after.tab === 'Sound' && before.lang === 'es' && after.lang === 'en'
      && before.tray === 'Opciones…' && after.tray === 'Settings…' && after.focus === 'language', 'settings-lang', { before, after });
    for (const tab of ['general', 'island', 'terminal', 'sound', 'about']) await shotSettings(tab, 'en');
    await js(`document.querySelector('.st-tab[data-tab="general"]').click()`); await sleep(150);
    press('Down'); await sleep(100);
    press('Left'); await sleep(500); // English -> Español
    const back = { lang: (await fromMain()).lang, word: await word() };

    // the login row is greyed out here (not packaged), so Down goes Idioma, Atajo, Nueva terminal (global) (groups design
    // 4.A), closeOnBlur (stream w: a choice, Auto first; Right = Siempre), then a toggle with Space: notify
    press('Down'); await sleep(150); press('Down'); await sleep(150); press('Down'); await sleep(150);
    const on = await rowNow();
    press('Right'); await sleep(400);
    const cob = (await fromMain()).ui.closeOnBlur;
    press('Down'); await sleep(150);
    const on2 = await rowNow(), n0 = (await fromMain()).ui.notify;
    press(' '); await sleep(400);
    const n1 = (await fromMain()).ui.notify;
    press(' '); await sleep(400); // notify back as it was
    const login = (await st()).rows.find((x) => x.id === 'login');
    check(back.lang === 'es' && back.word === 'libre' && on === 'closeOnBlur' && cob === 'always' && on2 === 'notify' && n1 === !n0 && login?.disabled === true,
      'settings-toggle', { back, focus: on, closeOnBlur: cob, toggle: { focus: on2, before: n0, after: n1 }, login });

    // closeOnBlur vs our own menus (Step 5b): AUTO never has the real focus, __t.fakeFocus stands in for it
    const blurDuring = async (focused) => {
      await js('__t.fakeFocus(true)');
      menuQueue.push(null); // the menu is cancelled
      return js(`(async () => { __t.fakeFocus(${focused}); const p = __t.menu('island', null); window.dispatchEvent(new Event('blur')); await p; await new Promise((r) => setTimeout(r, 100)); return __t.panel().open; })()`);
    };
    const keptOpen = await blurDuring(true);
    await js('__t.panel(true)'); await sleep(100);
    const closedGone = !(await blurDuring(false));
    await js('__t.panel(true)'); await sleep(100);
    const plain = !(await js(`(async () => { window.dispatchEvent(new Event('blur')); await new Promise((r) => setTimeout(r, 50)); return __t.panel().open; })()`));
    await js('__t.fakeFocus(null)');
    check(keptOpen && closedGone && plain, 'close-on-blur-guard', { menuCancelKeepsOpen: keptOpen, focusGoneCloses: closedGone, plainBlurCloses: plain });
    // stream w: Auto (the default) closes on a landscape monitor and keeps the panel on a vertical one (a geometry through
    // the real path, its orientation flipped); Nunca never closes. Back to Auto
    {
      const blurOpen = async (patch, flip) => {
        await js(`__t.ui({ closeOnBlur: ${q(patch)} })`); await sleep(100);
        const g = await js('__t.geometry()');
        if (flip) await js(`__t.setGeometry(${q({ ...g, vertical: !g.vertical })})`);
        await js('__t.panel(true)'); await sleep(150);
        const v = !!(await js('__t.geometry()')).vertical;
        const open = await js(`(async () => { window.dispatchEvent(new Event('blur')); await new Promise((r) => setTimeout(r, 50)); return __t.panel().open; })()`);
        if (flip) await js(`__t.setGeometry(${q(g)})`);
        return { vertical: v, open };
      };
      const a = await blurOpen('auto', false), b = await blurOpen('auto', true), n = await blurOpen('never', false);
      const land = a.vertical ? b : a, vert = a.vertical ? a : b;
      check(a.vertical !== b.vertical && !land.open && vert.open && n.open, 'close-on-blur-auto', { auto: [a, b], never: n });
      await js(`__t.ui({ closeOnBlur: 'auto' })`);
      await js('__t.panel(true)'); await sleep(150);
    }

    // the volume by keys: one patch when they stop, never a sound in AUTO
    await js('__t.panel(true)');
    press(',', ['control', 'shift']); await sleep(400);
    if (!(await st()).open) { press(',', ['control', 'shift']); await sleep(400); } // the panel reopened on the terminal
    await js(`document.querySelector('.st-tab[data-tab="sound"]').click()`); await sleep(150);
    press('Down'); press('Down'); await sleep(150);
    const vrow = await rowNow();
    for (let k = 0; k < 3; k++) { press('Left'); await sleep(60); }
    const mid = (await fromMain()).ui.volume;
    await sleep(700);
    const vol = (await fromMain()).ui.volume, snd = await js('__t.sounds()');
    check(vrow === 'volume' && mid === 100 && vol === 85 && snd.played === 0, 'settings-volume', { focus: vrow, whileKeys: mid, after: vol, sounds: snd });

    // window mode, on from Opciones, off from the tray
    await js(`document.querySelector('.st-tab[data-tab="general"]').click()`); await sleep(150);
    let t0 = Date.now();
    await js(`document.querySelector('[data-row="windowMode"] [data-stop]').focus()`);
    press(' '); await sleep(600);
    const wmOn = {
      ui: (await fromMain()).ui.windowMode, mode: await js('__t.mode()'), logged: !!(await waitLog(/ mode window$/, t0, 2000)),
      skipped: ['alwaysOnTop 0', 'ignore 0', 'skipTaskbar 0'].every((x) => since(t0).some((l) => l.includes(`${x} auto-skip`))),
      bg: await js('getComputedStyle(document.body).backgroundColor'), tray: tray.menu.find((i) => i.action === 'windowMode')?.checked,
      focusable: win.isFocusable(), onTop: win.isAlwaysOnTop(),
    };
    await shotSettings('general-windowed', 'es');
    t0 = Date.now();
    trayChoose('windowMode'); await sleep(600);
    const wmOff = {
      ui: (await fromMain()).ui.windowMode, mode: await js('__t.mode()'), logged: !!(await waitLog(/ mode overlay$/, t0, 2000)),
      row: (await st()).rows.find((x) => x.id === 'windowMode')?.value, renderer: await js(`document.querySelector('[data-row="windowMode"] [role="switch"]').getAttribute('aria-checked')`),
      tray: tray.menu.find((i) => i.action === 'windowMode')?.checked, bg: await js('getComputedStyle(document.body).backgroundColor'),
    };
    check(wmOn.ui === true && wmOn.mode === 'window' && wmOn.logged && wmOn.skipped && wmOn.bg === 'rgb(24, 20, 37)' && wmOn.tray === true && !wmOn.focusable && !wmOn.onTop
      && wmOff.ui === false && wmOff.mode === 'overlay' && wmOff.logged && wmOff.row === false && wmOff.renderer === 'false' && wmOff.tray === false && wmOff.bg === 'rgba(0, 0, 0, 0)',
    'window-mode', { on: wmOn, off: wmOff });

    // ---- Task 33b: the hotkey capture, Isla, Acerca de ----
    // hotkey-capture: Enter listens (main let go of every shortcut); Ctrl+Alt+K is refused (AltGr) and the old one is
    // back; Ctrl+Shift+M (an Aldea key: mute) becomes the hotkey and never mutes; a combination another program holds
    // (the driver's fake) leaves the current one with a note; Esc while listening cancels and Opciones stays
    const hk = async () => { const x = await st(); return { rec: x.recording, row: x.rows.find((y) => y.id === 'hotkey'), ui: (await fromMain()).ui.hotkey, open: x.open }; };
    await js(`document.querySelector('[data-row="hotkey"] [data-stop]').focus()`);
    t0 = Date.now();
    press('Enter'); await sleep(300);
    const h1 = { ...(await hk()), paused: since(t0).some((l) => l.endsWith(' hotkey pause')) };
    await shotSettings('general-hotkey', 'es', false);
    press('K', ['control', 'alt']); await sleep(400);
    const h2 = await hk();
    press('Enter'); await sleep(300);
    press('M', ['control', 'shift']); await sleep(500);
    const h3 = { ...(await hk()), muted: (await fromMain()).ui.muted, main: (await fromMain()).hotkey };
    hotkeyTaken.add('Ctrl+Shift+J');
    press('Enter'); await sleep(300);
    press('J', ['control', 'shift']); await sleep(500);
    const h4 = await hk();
    press('Enter'); await sleep(300);
    press('Escape'); await sleep(300);
    const h5 = await hk();
    check(h1.rec && h1.paused && h1.row.note === 'set.hotkey.recording'
      && !h2.rec && h2.row.note === 'set.hotkey.altgr' && h2.ui === 'Ctrl+Shift+Space'
      && !h3.rec && h3.ui === 'Ctrl+Shift+M' && h3.muted === false && h3.main?.accel === 'Ctrl+Shift+M' && h3.main?.ok
      && h4.row.note === 'set.hotkey.taken' && q(h4.row.noteArgs) === q(['Ctrl+Shift+J', 'Ctrl+Shift+M']) && h4.ui === 'Ctrl+Shift+M'
      && !h5.rec && h5.open && h5.ui === 'Ctrl+Shift+M', 'hotkey-capture', { h1, h2, h3, h4, h5 });

    // Isla: the island's size live (main's geometry follows; stream w: a town that fits whole keeps its own box, so Grande
    // never makes it smaller), villager size, hide on fullscreen, reduce motion, font size
    await js(`document.querySelector('.st-tab[data-tab="island"]').click()`); await sleep(500);
    const isl = () => js('__t.settings().rows');
    const islandH = async () => (await js('__t.geometry()'))?.island?.height;
    const h0 = await islandH();
    await js(`document.querySelector('[data-row="islandSize"] [data-stop]').focus()`);
    press('Right'); await sleep(600);
    const big = { preset: (await isl()).find((x) => x.id === 'islandSize').value, h: await islandH(), focus: await rowNow() };
    press('Left'); await sleep(600);
    const back2 = { preset: (await isl()).find((x) => x.id === 'islandSize').value, h: await islandH() };
    press('Down'); await sleep(100); press('Left'); await sleep(400); // villagers: normal -> chico
    const vs = (await fromMain()).ui.villagerSize;
    // settings-ambience (Task 52's rows): Space turns time of day and seasons off (the scene: day and summer, the
    // hemisphere row greyed out), on again; then the hemisphere by arrows, auto -> south -> north
    press('Down'); await sleep(100);
    const ambRow = await rowNow();
    press(' '); await sleep(500);
    const ambOff = { ui: (await fromMain()).ui.ambience, light: await js('__t.clock(null)'), hemiOff: (await isl()).find((x) => x.id === 'hemisphere').disabled };
    press(' '); await sleep(500);
    const ambOn = (await fromMain()).ui.ambience;
    press('Down'); await sleep(100);
    const hemiRow = await rowNow();
    press('Right'); await sleep(400);
    const south = (await fromMain()).ui.hemisphere;
    press('Right'); await sleep(400);
    const north = { ui: (await fromMain()).ui.hemisphere, row: (await isl()).find((x) => x.id === 'hemisphere').value, focus: await rowNow() };
    check(ambRow === 'ambience' && ambOff.ui === false && ambOff.light?.moment === 'day' && ambOff.light?.season === 'summer' && ambOff.hemiOff && ambOn === true
      && hemiRow === 'hemisphere' && south === 'south' && north.ui === 'north' && north.row === 'north' && north.focus === 'hemisphere', 'settings-ambience',
    { ambRow, off: ambOff, on: ambOn, hemiRow, south, north });
    // stream x: the town's theme by arrows, live (Clásico -> Dark fantasy -> Clásico), the scene's theme following
    // (stream b-themes: on to Invierno nevado, the last wraps to Clásico, then back by Left)
    press('Down'); await sleep(100);
    const themeRow = await rowNow();
    const walk = [];
    for (const key of ['Right', 'Right', 'Right', 'Left']) {
      press(key); await sleep(900);
      walk.push({ ui: (await fromMain()).ui.theme, scene: (await js('__t.themeInfo()')).theme, row: (await isl()).find((x) => x.id === 'theme').value });
    }
    const light = { ...walk.at(-1), focus: await rowNow() };
    press('Right'); await sleep(900);   // back on Clásico for the rest of the phase
    const order = ['dark-fantasy', 'winter', 'classic', 'winter'];
    check(themeRow === 'theme' && walk.every((w, i) => w.ui === order[i] && w.scene === order[i] && w.row === order[i]) && light.focus === 'theme' && (await fromMain()).ui.theme === 'classic',
      'settings-theme', { themeRow, walk, focus: light.focus });
    press('Down'); await sleep(100); press(' '); await sleep(400); // hide on fullscreen: off
    const hf = (await fromMain()).ui.hideFullscreen;
    press('Down'); await sleep(100); press(' '); await sleep(400); // reduce motion: on
    const mo = { ui: (await fromMain()).ui.motion, still: await js(`document.body.classList.contains('still')`) };
    // the font size moved to Opciones > Terminal (stream s): there, by keys as before
    await js(`document.querySelector('.st-tab[data-tab="terminal"]').click()`); await sleep(200);
    await js(`document.querySelector('[data-row="fontSize"] [data-stop]').focus()`); await sleep(100);
    const fr = await rowNow();
    press('Right'); await sleep(60); press('Right'); await sleep(700); // font 14 -> 16, one patch
    const fs2 = { ui: (await fromMain()).ui.fontSize, fit: await js('__t.fit()') };
    check(big.preset === 'grande' && big.h >= h0 && big.focus === 'islandSize' && back2.preset === 'normal' && back2.h === h0 && vs === 'chico' && hf === false
      && mo.ui === false && mo.still && fr === 'fontSize' && fs2.ui === 16 && fs2.fit?.fit?.cols === fs2.fit?.cols, 'settings-island', { h0, big, back: back2, villagers: vs, hideFullscreen: hf, motion: mo, font: fs2 });

    // Acerca de: the version, the update row (AUTO = no updater: greyed out with why), the opt-out greyed out too, the
    // data folder (logged, never opened in AUTO), the tips button empties ui.tipsSeen and greys itself out
    await js(`__t.setUi({ tipsSeen: ['first-attn'] })`); // as Task 34's tips will (the renderer's path)
    await js(`document.querySelector('.st-tab[data-tab="about"]').click()`); await sleep(600);
    const ab = await isl(), get = (x) => ab.find((y) => y.id === x);
    const version = await js(`document.querySelector('[data-row="version"] .st-name')?.textContent`);
    t0 = Date.now();
    await js(`document.querySelector('[data-row="data"] button').click()`); await sleep(300);
    await js(`document.querySelector('[data-row="tips"] button').click()`); await sleep(400);
    const ab2 = { tips: (await fromMain()).ui.tipsSeen, tipsOff: (await isl()).find((x) => x.id === 'tips').disabled, data: since(t0).some((l) => l.endsWith('open data auto-skip')) };
    check(version === `Villagent v${app.getVersion()}` && get('update').label === 'set.upd.dev' && get('update').disabled && get('updates').disabled
      && q(ab2.tips) === '[]' && ab2.tipsOff && ab2.data, 'settings-about', { version, update: get('update'), updates: get('updates'), after: ab2 });
    await js(`document.querySelector('.st-tab[data-tab="general"]').click()`); await sleep(200);
    await js(`document.querySelector('[data-row="windowMode"] [data-stop]').focus()`);

    // Esc: Opciones goes, the keyboard is back in the shell, nothing reached its PTY
    t0 = Date.now();
    press('Escape'); await sleep(400);
    s = await st();
    const esc = since(t0).some((l) => l.includes(`input ${id} `) && l.includes('\\u001b'));
    check(!s.open && (await focusOk()) && !esc && (await js('__t.panel().open')), 'settings-esc', { open: s.open, focus: await focusOk(), escInPty: esc });

    trayChoose('settings'); await sleep(500);
    s = await st();
    check(s.open && s.focusIn, 'settings-from-tray', s.open);
    press('Escape'); await sleep(300);
    menuQueue.push({ action: 'settings' });
    await js(`__t.menu('island', null)`); await sleep(500);
    s = await st();
    check(s.open && s.focusIn, 'settings-from-menu', s.open);
    press('Escape'); await sleep(300);

    // the values phase settings2 must get back from aldea.json
    await js(`window.api.invoke('patch', { ui: { language: 'en', notify: false, muteFullscreen: true, closeOnBlur: 'always', windowMode: false } })`);
    await sleep(800); // main's save is debounced 300 ms
    fs.copyFileSync(path.join(app.getPath('userData'), 'aldea.json'), path.join(logDir, 'seed-settings.json'));
    completed = true;
  }

  // the screenshot of Opciones on `tab` (the panel's rect only)
  async function shotSettings(tab, lang, click = true) {
    if (click) { await js(`document.querySelector('.st-tab[data-tab="${tab.split('-')[0]}"]').click()`); await sleep(250); }
    const r = await js(`(() => { const r = document.getElementById('panel').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }; })()`);
    const dir = SCREENS ?? logDir;
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `settings-${tab}-${lang}.png`), (await wc.capturePage(r)).toPNG()); }
    catch (e) { log(`auto shot-error settings-${tab}-${lang} ${e.message}`); }
  }

  // ---- Opciones' round trip (ALDEA_AUTO_PHASE=settings2, SAME ALDEA_LOGDIR as the settings phase): settings-restart
  // (every value patched there came back from aldea.json; the language is the saved one, not the AUTO pin) ----
  async function phaseSettings2() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(300);
    const s = await fromMain(), u = s.ui;
    const got = { lang: s.lang, language: u.language, volume: u.volume, notify: u.notify, muteFullscreen: u.muteFullscreen, closeOnBlur: u.closeOnBlur, windowMode: u.windowMode,
      mode: await js('__t.mode()'), hotkey: u.hotkey, villagerSize: u.villagerSize, motion: u.motion, fontSize: u.fontSize, hideFullscreen: u.hideFullscreen, tipsSeen: u.tipsSeen,
      ambience: u.ambience, hemisphere: u.hemisphere };
    check(isDeepStrictEqual(got, { lang: 'en', language: 'en', volume: 85, notify: false, muteFullscreen: true, closeOnBlur: 'always', windowMode: false, mode: 'overlay',
      hotkey: 'Ctrl+Shift+M', villagerSize: 'chico', motion: false, fontSize: 16, hideFullscreen: false, tipsSeen: [], ambience: true, hemisphere: 'north' }), 'settings-restart', got);
    completed = true;
  }

  // ---- the feedback page (ALDEA_AUTO_PHASE=feedback; a fresh first run, one shell) ----
  // feedback-tray (the tray's item, right after Opciones), feedback-from-tray (Opciones opens on the page, Acerca de
  // marked on the bar, the keyboard in the message box), feedback-from-about (Acerca de's button), feedback-draft (the
  // kind by arrows, the text typed: the count follows and main's ui.feedback once the keys stop), feedback-offline
  // (VILLAGENT_FEEDBACK_URL on a closed port: the failure says so, the text stays on screen and in aldea.json),
  // feedback-keep (closed and reopened: all of it back, the note gone), feedback-rate (the stand-in answers 429),
  // feedback-invalid (main refuses an empty message, a bad email and an unknown kind with no request; a 400 reads invalid
  // too), feedback-sent (201: exactly the seven fields arrived as JSON, no Origin; the message box and main's copy are
  // empty, the kind and the email stay), feedback-lang (English, live: the page, the tray item, a failure). Shots
  // settings-feedback-<empty|failed|sent>-<es|en>.png and settings-about-<es|en>.png in the log dir
  async function phaseFeedback() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    const r = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`);
    const id = r?.terminal?.id;
    if (!id || !(await waitFor(`/PS /.test(__t.dump(${q(id)}) || '')`))) throw new Error('the shell never showed the prompt');
    // the endpoint's stand-in: answers `status`, keeps every request as it came
    let status = 201;
    const got = [];
    const srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        got.push({ method: req.method, url: req.url, type: req.headers['content-type'], origin: req.headers.origin ?? null, body });
        res.writeHead(status, { 'Content-Type': 'application/json', ...(status === 429 && { 'Retry-After': '60' }) });
        res.end(status === 201 ? '{"ok":true}' : '{"error":"x"}');
      });
    });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    const LOCAL = `http://127.0.0.1:${srv.address().port}/api/feedback`;
    const st = () => js('__t.settings()');
    const page = async () => { const s = await st(); return { open: s.open, tab: s.tab, bar: await js(`document.querySelector('.st-tab[aria-selected="true"]')?.dataset.tab ?? null`), focus: await js(`document.activeElement?.closest('[data-row]')?.dataset.row ?? null`) }; };
    const sendRow = async () => (await st()).rows.find((x) => x.id === 'fbSend');
    const box = (sel) => js(`document.querySelector('#settings ${sel}')?.value ?? null`);
    const text = (sel) => js(`document.querySelector('#settings ${sel}')?.textContent ?? null`);
    const draft = async () => (await fromMain()).ui.feedback;
    // a click on Enviar, then its answer (the state turns 'sending' at the click itself)
    const sendNow = async () => {
      await js(`document.querySelector('[data-row="fbSend"] button').click()`);
      await waitFor(`__t.settings().rows.find((x) => x.id === 'fbSend')?.note !== 'fb.sending'`, 15000);
      await sleep(150);
      return sendRow();
    };
    try {
      const item = tray.menu.find((i) => i.action === 'feedback'), order = tray.menu.filter((i) => i.action).map((i) => i.action);
      check(item?.label === 'Enviar comentarios…' && order.indexOf('feedback') === order.indexOf('settings') + 1, 'feedback-tray', { label: item?.label, order });

      trayChoose('feedback'); await sleep(500);
      const p1 = await page();
      check(p1.open && p1.tab === 'feedback' && p1.bar === 'about' && p1.focus === 'fbMessage' && (await js('__t.panel().open')), 'feedback-from-tray', p1);
      await shotSettings('feedback-empty', 'es', false);

      await js(`document.querySelector('.st-tab[data-tab="about"]').click()`); await sleep(400);
      const onAbout = (await st()).tab;
      await shotSettings('about', 'es', false);
      await js(`document.querySelector('[data-row="feedback"] button').click()`); await sleep(400);
      const p2 = await page();
      check(onAbout === 'about' && p2.tab === 'feedback' && p2.bar === 'about' && p2.focus === 'fbMessage', 'feedback-from-about', { onAbout, ...p2 });

      await js(`document.querySelector('[data-row="fbKind"] [data-stop]').focus()`);
      press('Right'); await sleep(300); // Error -> Idea
      await js(`document.querySelector('#settings textarea').focus()`);
      await type('hola desde AUTO');
      await js(`document.querySelector('#settings .st-input').focus()`);
      await type('a@b.co');
      const mid = (await draft()).message; // the keys just stopped: not kept yet
      await sleep(700);
      const d1 = await draft(), left = await text('.st-left');
      check(isDeepStrictEqual(d1, { kind: 'idea', message: 'hola desde AUTO', email: 'a@b.co' }) && left === 'Quedan 3985 caracteres', 'feedback-draft', { draft: d1, beforeKeep: mid, left });

      process.env.VILLAGENT_FEEDBACK_URL = 'http://127.0.0.1:9/'; // nothing listens there: a network failure
      const t0 = Date.now();
      const off = await sendNow();
      const offSeen = { note: off?.note, warn: off?.warn, box: await box('textarea'), draft: (await draft()).message, logged: since(t0).some((l) => l.endsWith(' feedback offline')), words: await text('[data-row="fbSend"] .st-note') };
      check(offSeen.note === 'fb.offline' && offSeen.warn && offSeen.box === 'hola desde AUTO' && offSeen.draft === 'hola desde AUTO' && offSeen.logged, 'feedback-offline', offSeen);
      await shotSettings('feedback-failed', 'es', false);

      press('Escape'); await sleep(300);
      const closed = !(await st()).open;
      trayChoose('feedback'); await sleep(500);
      const kept = { closed, box: await box('textarea'), email: await box('.st-input'), kind: (await st()).rows.find((x) => x.id === 'fbKind')?.value, note: (await sendRow())?.note };
      check(closed && kept.box === 'hola desde AUTO' && kept.email === 'a@b.co' && kept.kind === 'idea' && kept.note === null, 'feedback-keep', kept);

      process.env.VILLAGENT_FEEDBACK_URL = LOCAL;
      status = 429;
      const rate = await sendNow();
      check(rate?.note === 'fb.rate_limited' && rate.warn && (await box('textarea')) === 'hola desde AUTO' && got.length === 1, 'feedback-rate', { note: rate?.note, requests: got.length });

      const n0 = got.length;
      const refused = await js(`(async () => [await window.api.sendFeedback({ kind: 'bug', message: '   ', email: '' }), await window.api.sendFeedback({ kind: 'bug', message: 'x', email: 'nope' }), await window.api.sendFeedback({ kind: 'rant', message: 'x', email: '' })])()`);
      status = 400;
      const bad = await sendNow();
      check(refused.every((x) => x.ok === false && x.reason === 'invalid') && got.length === n0 + 1 && bad?.note === 'fb.invalid' && bad.warn, 'feedback-invalid', { refused, requests: got.length - n0, note: bad?.note });

      status = 201;
      const sent = await sendNow();
      const last = got.at(-1), body = (() => { try { return JSON.parse(last.body); } catch { return null; } })();
      const want = { message: 'hola desde AUTO', email: 'a@b.co', kind: 'idea', source: 'app', lang: 'es', appVersion: app.getVersion(), os: `Windows ${os.release()}` };
      const after = { note: sent?.note, warn: sent?.warn, box: await box('textarea'), email: await box('.st-input'), draft: await draft(), left: await text('.st-left') };
      check(sent?.note === 'fb.sent' && !sent.warn && last.method === 'POST' && last.url === '/api/feedback' && last.type === 'application/json' && last.origin === null
        && isDeepStrictEqual(body, want) && q(Object.keys(body)) === q(Object.keys(want)) && after.box === '' && after.email === 'a@b.co'
        && isDeepStrictEqual(after.draft, { kind: 'idea', message: '', email: 'a@b.co' }) && after.left === 'Quedan 4000 caracteres', 'feedback-sent', { request: { ...last, body }, after });
      await shotSettings('feedback-sent', 'es', false);

      // English, live: the open page relabels (the send's answer included), then a fresh open and a failure
      await js(`__t.setUi({ language: 'en' })`); await sleep(500);
      const en1 = { title: await text('[data-row="fbTitle"] .st-name'), note: await text('[data-row="fbSend"] .st-note'), tray: tray.menu.find((i) => i.action === 'feedback')?.label };
      await shotSettings('feedback-sent', 'en', false);
      press('Escape'); await sleep(300);
      trayChoose('feedback'); await sleep(500);
      await shotSettings('feedback-empty', 'en', false);
      await type('the town is lovely');
      process.env.VILLAGENT_FEEDBACK_URL = 'http://127.0.0.1:9/';
      await sendNow();
      const en2 = { note: await text('[data-row="fbSend"] .st-note'), privacy: await text('[data-row="fbSend"] .st-name') };
      await shotSettings('feedback-failed', 'en', false);
      await js(`document.querySelector('.st-tab[data-tab="about"]').click()`); await sleep(400);
      await shotSettings('about', 'en', false);
      check(en1.title === 'Send feedback' && en1.note === 'Sent. Thank you!' && en1.tray === 'Send feedback…' && /^No connection/.test(en2.note ?? '') && /^We only send/.test(en2.privacy ?? ''), 'feedback-lang', { en1, en2 });
      press('Escape'); await sleep(300);
      completed = true;
    } finally {
      srv.close();
      delete process.env.VILLAGENT_FEEDBACK_URL;
    }
  }

  // ---- the cost (spec §12, Task 30 Step 5): a 10th shell, the panel closed, 30 s per case, app.getAppMetrics.
  // scene-cpu: Normal, renderer < 5% of one core. scene-cpu-full: the island at full screen (window mode), the same limits;
  // only with ALDEA_AUTO_REAL, anywhere else an opaque work-area window would cover the screen for 30 s (KNOWN).
  // scene-cpu-hidden: another app fullscreen (__t.fs), 0 scene frames and renderer < 0.5%. The GPU process < 3% is
  // asserted only with ALDEA_AUTO_REAL (a really topmost transparent window); always reported. The numbers go to
  // <logDir>/perf.json. Called by the scene phase and, alone, by the perf phase ----
  let readyAt = 0; // perf phase: when __t.ready resolved
  async function cost() {
    await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`);
    await waitFor('__t.scene().villagers === 10', 5000);
    if ((await js('__t.panel()')).open) await js('__t.panel(false)');
    await sleep(2000);
    const pid = wc.getOSProcessId();
    // REAL: the desktop compositor's own CPU too (dwm.exe, the stage window's composition cost: the smoothness spec §3.3)
    const dwmMs = () => { try { return +execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Process dwm).TotalProcessorTime.TotalMilliseconds'], { encoding: 'utf8' }).trim(); } catch { return null; } };
    const measure = async () => {
      const d0 = null; // dwmMs(): unreadable without admin (always 0); kept off
      app.getAppMetrics(); const f0 = await js('__t.frames()');
      await sleep(30000);
      const ms = app.getAppMetrics(), f1 = await js('__t.frames()');
      const d1 = null;
      const r = ms.find((m) => m.pid === pid)?.cpu.percentCPUUsage;
      const g = ms.filter((m) => m.type === 'GPU').reduce((n, m) => n + m.cpu.percentCPUUsage, 0);
      return { rendererPct: r === undefined ? null : +r.toFixed(2), gpuPct: +g.toFixed(2), drawsPerSec: +((f1 - f0) / 30).toFixed(1), frames: f1 - f0,
        ...(d0 !== null && d1 !== null && { dwmPct: +(((d1 - d0) / 30000) * 100).toFixed(2) }), window: win.getBounds() };
    };
    const ok = (m) => m.rendererPct !== null && m.rendererPct < 5 && (!REAL || m.gpuPct < 3);
    const out = { host: os.hostname(), real: REAL, stage: !!(await js('__t.geometry()'))?.stage, dsf: DSF, packaged: app.isPackaged, villagers: (await js('__t.scene()')).villagers, seconds: 30 };
    // the app tree's memory (no claude: shells only) and the boot: process creation to the renderer's __t.ready
    out.ramMB = Math.round(app.getAppMetrics().reduce((n, m) => n + m.memory.workingSetSize, 0) / 1024);
    out.privateMB = Math.round(app.getAppMetrics().reduce((n, m) => n + (m.memory.privateBytes ?? 0), 0) / 1024);
    out.readyMs = readyAt ? Math.round(readyAt - process.getCreationTime()) : null;
    // REAL: dwm.exe's GPU engines during that window (performance counters: its CPU time isn't readable without admin)
    if (REAL && process.env.ALDEA_DWM_PS1) spawn('powershell', ['-NoProfile', '-File', process.env.ALDEA_DWM_PS1, '-Delay', '3', '-Seconds', '22', '-Out', path.join(logDir, 'dwm.json')], { stdio: 'ignore' });
    out.normal = await measure();
    check(ok(out.normal), 'scene-cpu', { case: 'normal, panel closed', ...out.normal, real: REAL });
    if (REAL) {
      const s = await fromMain(), prev = s.layout.places?.[s.layout.display]?.preset ?? 'normal';
      await js(`window.api.invoke('setPlace', { preset: 'full' })`); await sleep(1500);
      out.full = { mode: await js('__t.mode()'), ...(await measure()) };
      await js(`window.api.invoke('setPlace', ${q({ preset: prev })})`); await sleep(1500);
      check(out.full.mode === 'window' && ok(out.full), 'scene-cpu-full', out.full);
    } else check('KNOWN', 'scene-cpu-full', 'needs ALDEA_AUTO_REAL=1 (notebook): a full island would cover this screen for 30 s');
    const t0 = Date.now();
    await js('__t.fs(true)');
    const hid = await waitLog(/ hide fullscreen$/, t0, 2000); await sleep(500);
    out.hidden = await measure();
    await js('__t.fs(false)'); await sleep(500);
    check(!!hid && out.hidden.frames === 0 && out.hidden.rendererPct !== null && out.hidden.rendererPct < 0.5, 'scene-cpu-hidden', out.hidden);
    fs.writeFileSync(path.join(logDir, 'perf.json'), JSON.stringify(out, null, 1));
  }

  // ---- perf phase (ALDEA_AUTO_PHASE=perf; main boots on sceneSeed() like the scene phase): the cost alone. With
  // ALDEA_AUTO_REAL=1 on the notebook it is Task 30 Step 5 ----
  async function phasePerf() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    readyAt = Date.now();
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    await cost();
    completed = true;
  }

  // ---- scene phase (ALDEA_AUTO_PHASE=scene): the village, its input, its loop, its cost, and the review shots ----
  async function phaseScene() {
    const { app } = await import('electron');
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ids = (await fromMain()).terminals.map((t) => t.id); // seed order = Aldea order
    const tag = DSF === 1 ? '' : `@${DSF}`;
    const sceneShot = (name) => shot(`${name}${tag}`, 'scene');
    const figureH = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')).human.figureH;
    const vsize = (await fromMain()).ui.villagerSize;
    // the island is main's geometry.island (the real screen here); a fake one goes through the renderer's real path
    const geo0 = await js('__t.geometry()');
    const setGeo = async (g) => { await js(`__t.setGeometry(${q(g)})`); await sleep(500); };
    const lines = (from) => since(from).map((l) => l.split(' ').slice(1).join(' '));
    const bootPanel = await js('__t.panel()'); // checked with the panel block below
    // the renderer's need now: the last one main logged (it logs only a change from its starting NEED0). It is the town's
    // cut island (village.js ladder, step 3): what main grows the box to
    const needNow = () => needSince(T0);
    const need0 = needNow();
    // what the renderer's fit ladder picks for a box (village.js): the whole island (__t.scene().need) at the largest scale
    // in the villager range, else the cut one (the need it reports), else the floor scale, panning; under 64 logical px
    // at the floor: strip only
    const ladderOf = async (boxW, boxH, d) => {
      const full = (await js('__t.scene()')).need, cut = needNow(), fl = floorScale(d, figureH, vsize);
      const at = (n) => pickScale({ boxW, boxH, scaleFactor: d, figureH, size: vsize, need: n });
      const a = at({ minW: full.w, minH: full.h });
      if (a.S >= fl) return { ...a, crop: false, pan: false };
      const b = at(cut);
      if (b.S >= fl) return { ...b, crop: true, pan: false };
      const w = Math.floor(Math.round(boxW * d) / fl), h = Math.floor(Math.round(boxH * d) / fl);
      return w >= 64 && h >= 64 ? { S: fl, w, h, crop: true, pan: true } : { S: 0, w: 0, h: 0, crop: true, pan: true };
    };

    // ---- Task 24: the scene is an island ----
    // its box is geometry.island, its scale pickScale's (overlay spec §5)
    await waitFor('!__t.scene().pop', 2000); // the first layout's pop (stream w: it waits for the box sized to the town)
    const box = await js(`(() => { const f = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      return { scene: f(__t.idoc.getElementById('scene')), canvas: f(__t.idoc.querySelector('#scene canvas')) }; })()`);
    const i0 = await js('__t.scene()');
    const p0 = await ladderOf(geo0.island.width, geo0.island.height, i0.dpr);
    const near = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1);
    check(near(box.scene, geo0.island) && i0.S === p0.S && i0.W === p0.w && i0.H === p0.h && i0.crop === p0.crop && i0.pan === p0.pan && Math.abs(box.canvas.x - box.scene.x) < 1 && Math.abs(box.canvas.y - box.scene.y) < 1
      && box.canvas.width <= box.scene.width + 0.5 && box.canvas.height <= box.scene.height + 0.5,
      'scene-island-box', { island: geo0.island, box, scene: i0, pickScale: p0 });
    // Task 27a's presets: the author's 4-group town sits whole (no crop, no pan) at the default preset, the panel beside it
    // (landscape: next to the corner box; vertical: above the band), never over it
    {
      const i = geo0.island, p = geo0.panelMax, apart = i.x >= p.x + p.width || p.x >= i.x + i.width || i.y >= p.y + p.height || p.y >= i.y + i.height;
      check(!geo0.over && apart && !i0.crop && !i0.pan && !i0.tiny, 'town-whole-beside',
        { side: geo0.side, over: geo0.over, vertical: geo0.vertical, island: i, panelMax: p, S: i0.S, crop: i0.crop, pan: i0.pan, need: i0.need });
    }

    // transparent around the island: a canvas corner is alpha 0 on the canvas itself, and not ours; full screen too (stream u,
    // the owner's decision: the island floats over the desktop, no fill behind the scene or the page)
    const c0 = { x: Math.ceil(box.canvas.x) + 1, y: Math.ceil(box.canvas.y) + 1 };
    const corner = await js(`__t.alphaAt(${c0.x}, ${c0.y})`), cornerHit = await js(`__t.hitAt(${c0.x}, ${c0.y})`);
    const bg = () => js(`[getComputedStyle(__t.idoc.getElementById('scene')).backgroundColor, getComputedStyle(document.body).backgroundColor].join(' / ')`);
    const bgOverlay = await bg();
    await setGeo({ ...geo0, full: true });
    const bgFull = await bg();
    await setGeo(geo0);
    check(corner === 0 && cornerHit === null && bgOverlay === 'rgba(0, 0, 0, 0) / rgba(0, 0, 0, 0)' && bgFull === bgOverlay && (await bg()) === bgOverlay,
      'scene-transparent', { corner: { at: c0, alpha: corner, hit: cornerHit }, bgOverlay, bgFull });

    // capture-alpha (Task 30): what capturePage gets from the window. The corner above is alpha 0, the open panel's middle
    // 255; a capture that flattens alpha (every pixel 255) is KNOWN: scene-transparent's canvas read is the one that must pass
    {
      const pr = (await js('__t.panel(true)')).rect; await sleep(300);
      const img = await wc.capturePage(), bmp = img.toBitmap(), sz = img.getSize(), k = sz.width / win.getContentBounds().width;
      const alpha = (x, y) => { const px = Math.min(sz.width - 1, Math.round(x * k)), py = Math.min(sz.height - 1, Math.round(y * k)); return bmp[(py * sz.width + px) * 4 + 3]; };
      const a = { corner: alpha(c0.x, c0.y), panel: alpha(pr.x + pr.width / 2, pr.y + pr.height / 2), size: `${sz.width}x${sz.height}`, k };
      await js('__t.panel(false)'); await sleep(300);
      check(a.corner === 0 && a.panel === 255 ? true : a.corner === 255 && a.panel === 255 ? 'KNOWN' : false, 'capture-alpha', a);
    }

    // the hit mask: nothing drawn -> null, island ground -> island, a villager -> terminal; main's click-through follows
    const clear = await js('__t.clear()'), isl = await js('__t.island()');
    const hitOf = (p) => (p ? js(`__t.hitAt(${p.x}, ${p.y})`) : null);
    const move = async (p) => { ev({ type: 'mouseMove', x: p.x, y: p.y }); await sleep(150); };
    if (clear) await move(clear); // a known start
    let t0 = Date.now();
    const vp = await js('__t.villager(5)'); // Colmena's only villager: nobody stands in front of it
    await move(vp);
    if (clear) await move(clear);
    if (isl) await move(isl);
    if (clear) await move(clear);
    const ign = lines(t0).filter((l) => /^ignore /.test(l));
    const [hc, hi, hv] = [await hitOf(clear), await hitOf(isl), await hitOf(vp)];
    check(!!clear && !!isl && hc === null && hi?.kind === 'island' && hv?.kind === 'terminal' && q(ign) === q(['ignore 0 auto-skip', 'ignore 1', 'ignore 0 auto-skip', 'ignore 1']),
      'scene-hit-mask', { clear: [clear, hc], island: [isl, hi], villager: [vp, hv], ignore: ign });

    // ---- Task 25: click-through's answer at a point (hit.js zones + hit-rule.js), and the island drag's threshold ----
    // the title bar is only ours while the panel shows (Task 26a). With the panel over the island (a town taller than
    // its box: the island takes the window and the panel opens over its side, overlay `over`), the island's points are
    // read with the panel closed: under it they are the panel's, as they should be
    const dAt = (p) => (p ? js(`__t.decideAt(${p.x}, ${p.y})`) : null);
    await js(`__t.panel(${!geo0.over})`); await sleep(200);
    const [dc, di, dv] = [await dAt(clear), await dAt(isl), await dAt(await js('__t.villager(5)'))];
    await js('__t.panel(true)'); await sleep(200);
    const dp = await dAt(await rect('#titlebar'));
    await js(`__t.panel(${!geo0.over})`); await sleep(200);
    check(dc?.zone === 'canvas' && dc.on === false && di?.on === true && dv?.on === true && dv.sceneHit?.kind === 'terminal' && dp?.zone === 'panel' && dp.on === true,
      'hit-map', { clear: dc, island: di, villager: dv, titlebar: dp });
    // a press on island ground: under 4 px it stays a click; past it main hears dragStart (offset = the press), the mouse
    // stays ours off our pixels (rule 1), and the drop over a villager is no click on it. AUTO main never reads the real
    // cursor, so with no fake one fed the drop stores nothing ('still')
    if (isl && clear) {
      const a0 = await active(), dragLines = (from) => lines(from).filter((l) => /^drag /.test(l));
      t0 = Date.now();
      ev({ type: 'mouseDown', x: isl.x, y: isl.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseMove', x: isl.x + 2, y: isl.y, button: 'left' }); await sleep(150);
      const small = { dragging: await js('__t.dragging()'), drag: dragLines(t0) };
      ev({ type: 'mouseUp', x: isl.x + 2, y: isl.y, button: 'left', clickCount: 1 }); await sleep(150);
      t0 = Date.now();
      ev({ type: 'mouseDown', x: isl.x, y: isl.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseMove', x: isl.x + 12, y: isl.y, button: 'left' }); await sleep(150);
      ev({ type: 'mouseMove', x: clear.x, y: clear.y, button: 'left' }); await sleep(150);
      const during = { dragging: await js('__t.dragging()'), atClear: await dAt(clear), main: drag.active() };
      const v5 = await js('__t.villager(5)');
      ev({ type: 'mouseMove', x: v5.x, y: v5.y, button: 'left' }); await sleep(100);
      ev({ type: 'mouseUp', x: v5.x, y: v5.y, button: 'left', clickCount: 1 }); await sleep(400);
      const dl = dragLines(t0), a1 = await active();
      check(!small.dragging && !small.drag.length && during.dragging && during.main && during.atClear?.on === true
        && q(dl) === q([`drag start ${isl.x},${isl.y}`, 'drag end still']) && a1 === a0 && !(await js('__t.dragging()')) && !drag.active(),
        'drag-threshold', { small, during, drag: dl, active: [a0, a1] });
      if (clear) await move(clear);
    } else check(false, 'drag-threshold', 'no island or clear point');

    // the tooltip goes on the panel's side: above the head with the island docked at the bottom, under the feet at the top
    // villager 5 wanders: move onto it, then read in ONE call that the pointer still hits it, where it is and the tip;
    // retried until it holds still long enough
    const tipVs = async () => {
      let last = null;
      for (let k = 0; k < 20; k++) {
        const p = await js('__t.villager(5)');
        if (!p) { await sleep(100); continue; }
        await move(p);
        last = await js(`(() => { const t = __t.idoc.getElementById('scene-tip'), p = __t.villager(5), h = __t.hitAt(${p.x}, ${p.y});
          if (t.hidden || !p || h?.id !== ${q(ids[5])}) return { hidden: t.hidden, hit: h, p };
          const r = t.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, villager: p }; })()`);
        if (last.top !== undefined) return last;
      }
      return last;
    };
    const above = await tipVs();
    const ti = geo0.island, tp = geo0.panel; // the island on top: the panel goes under it
    await setGeo({ ...geo0, dock: 'top', island: { ...ti, y: 0 }, panel: { ...tp, y: ti.height } });
    const below = await tipVs();
    if (clear) await move(clear);
    await setGeo(geo0);
    check(geo0.dock === 'bottom' && !!above && above.bottom <= above.villager.y && !!below && below.top >= below.villager.y, 'scene-tip-side', { dock: geo0.dock, above, below });

    // ---- Task 71: number plates only while Ctrl is held; the tooltip carries the shortcut ----
    {
      const plates = async () => { await sleep(120); return (await js('__t.scene()')).plates; };
      const p0 = await plates();
      ev({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
      const held = await plates();
      await sceneShot('plates-ctrl-held');
      ev({ type: 'keyUp', keyCode: 'Control', modifiers: [] });
      const up = await plates();
      await sceneShot('plates-ctrl-released');
      ev({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
      const again = await plates();
      await js('window.dispatchEvent(new Event("blur"))');
      const blurred = await plates();
      ev({ type: 'keyUp', keyCode: 'Control', modifiers: [] });
      ev({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] }); await sleep(3300);
      const timedOut = await plates();
      ev({ type: 'keyUp', keyCode: 'Control', modifiers: [] });
      const tipText = async () => {
        for (let k = 0; k < 20; k++) {
          const p = await js('__t.villager(5)');
          if (p) { await move(p); const t = await js(`(() => { const t = __t.idoc.getElementById('scene-tip'); return t.hidden ? null : t.textContent; })()`); if (t) return t; }
          await sleep(100);
        }
        return null;
      };
      const tip6 = await tipText(), shown = (await js('__t.villagers()')).filter((v) => v.home !== 'inside').length;
      if (clear) await move(clear);
      check(p0 === 0 && held > 0 && held === shown && up === 0 && again === held && blurred === 0 && timedOut === 0 && / · Ctrl\+6$/.test(tip6 ?? ''),
        'plates-on-ctrl', { before: p0, held, shown, released: up, again, blurred, timedOut, tip: tip6 });
    }

    // ---- Task 70: apprentices. 5 subagents on villager 1: 3 walk in from its door and stand by its bench, "+2" beside
    // it; the hit on one is its parent (a click switches to the parent), its tooltip is its own; 4 ending walk out ----
    {
      const pid = ids[0], subs = (n) => Array.from({ length: n }, (_, i) => ({ id: `toolu_${i}`, agent: `a${i}`, desc: `subagente ${i + 1}`, since: Date.now(), bg: true }));
      const crew = () => js('__t.apprentices()'), mine = (c) => c.crew.filter((m) => m.parent === pid && !m.leaving);
      await js(`__t.fakeState(${q({ id: pid, kind: 'shell', state: 'working', tool: 'Agent', error: null, since: Date.now(), alive: true, apprentices: subs(5) })})`);
      await sleep(150);
      const walkingIn = mine(await crew()).filter((m) => m.walking).length;
      await waitFor(`__t.apprentices().crew.every((m) => !m.walking)`, 8000); await sleep(300);
      const c5 = await crew(), m5 = mine(c5), v5 = (await js('__t.villagers()')).filter((v) => v.home !== 'inside' && v.still);
      await sceneShot('apprentices-5');
      if ((await active()) === pid) await goto(2, ids[1]);
      const p = m5[0]?.at, h = p && (await js(`__t.hitAt(${p.x}, ${p.y})`));
      let tipA = null;
      if (p) {
        await move(p);
        tipA = await js(`(() => { const t = __t.idoc.getElementById('scene-tip'); return t.hidden ? null : t.textContent; })()`);
        ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      }
      const clicked = await waitFor(`__t.active() === ${q(pid)}`, 5000);
      if (clear) await move(clear);
      // lint V4: no two of their 16x11 figures touch
      const overlap = c5.crew.filter((a, i) => c5.crew.slice(i + 1).some((b) => Math.abs(a.x - b.x) < 16 && Math.abs(a.y - b.y) < 11)).length;
      // lint V5: none of their figures over a villager's standing still (its parent at the bench included)
      const overV = c5.crew.filter((m) => !m.leaving).flatMap((m) => v5.filter((v) => hit(boxAt(MINI, m.x, m.y), boxAt(FIGURE, v.x, v.y))).map((v) => `${m.id} over ${v.id}`));
      check(walkingIn === 3 && c5.drawn === 3 && m5.length === 3 && c5.more[pid] === 2 && overlap === 0 && !overV.length && h?.kind === 'terminal' && h.id === pid && !!h.app && /^subagente: subagente \d$/.test(tipA ?? '') && clicked,
        'apprentices-5', { walkingIn, drawn: c5.drawn, mine: m5.length, more: c5.more, overlap, overV, hit: h, tip: tipA, clicked });
      await js(`__t.fakeState(${q({ id: pid, kind: 'shell', state: 'working', tool: 'Agent', error: null, since: Date.now(), alive: true, apprentices: subs(1) })})`);
      await sleep(150);
      const c1 = await crew(), leaving = c1.crew.filter((m) => m.parent === pid && m.leaving).length;
      await waitFor(`__t.apprentices().crew.length === 1`, 8000);
      const c1b = await crew();
      check(leaving === 2 && c1.more[pid] === undefined && c1b.crew.length === 1 && c1b.drawn === 1, 'apprentices-leave', { leaving, more: c1.more, after: c1b });
      await js(`__t.fakeState(${q({ id: pid, kind: 'shell', state: 'idle', tool: null, error: null, since: Date.now(), alive: true })})`);
      await waitFor(`__t.apprentices().crew.length === 0`, 8000);
    }

    // hover = a 1 px light outline, pressed = 1 px down (looked at in the shots)
    const hv5 = await js('__t.villager(5)');
    await move(hv5); await sceneShot('hover');
    ev({ type: 'mouseDown', x: hv5.x, y: hv5.y, button: 'left', clickCount: 1 }); await sleep(150); await sceneShot('pressed');
    if (clear) await move(clear);
    ev({ type: 'mouseUp', x: clear?.x ?? hv5.x, y: clear?.y ?? hv5.y, button: 'left', clickCount: 1 }); await sleep(200);

    // clicking a villager wakes and switches to it, and the keyboard stays in the terminal (spec §4.1). In `over` mode a
    // villager under the open panel is reached the way a person does: the panel closed first
    const reach = async (p) => {
      if (!geo0.over || !p || !(await js('__t.panel()')).open) return;
      const r = await js(`(() => { const b = document.getElementById('panel').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; })()`);
      if (p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height) { await js('__t.panel(false)'); await sleep(250); }
    };
    let clicks = 0;
    const missed = [];
    for (let i = 0; i < ids.length; i++) {
      await reach(await js(`__t.villager(${i})`));
      const p = await js(`__t.villager(${i})`);
      if (!p) { missed.push({ i, why: 'no point' }); continue; }
      const h = await js(`__t.hitAt(${p.x}, ${p.y})`);
      ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      if (await waitFor(`__t.active() === ${q(ids[i])}`, 5000)) clicks++; else missed.push({ i, id: ids[i], at: p, hit: h, v: (await js('__t.villagers()'))[i] });
      await sleep(300);
    }
    check(clicks === ids.length && (await focusOk()), 'scene-click-switches', { clicks, of: ids.length, focus: await focusOk(), missed });

    // a right-click opens the menu of what's under it (the menu queue answers), and the keyboard comes back
    const rightClick = async (p) => {
      const s0 = Date.now();
      menuQueue.push(null);
      ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'right', clickCount: 1 });
      await waitLog(/^\d+ menu /, s0, 5000); await sleep(300);
      return (since(s0).find((l) => /^\d+ menu /.test(l)) ?? '').split(' ').slice(1).join(' ');
    };
    // villager 5's point once it really hits it (it may stand behind its house a moment: villagers wander)
    let v5p = null;
    for (let k = 0; k < 50 && !v5p; k++, await sleep(100)) { const p = await js('__t.villager(5)'); if (p && (await js(`__t.hitAt(${p.x}, ${p.y})`))?.id === ids[5]) v5p = p; }
    if (geo0.over) { await js('__t.panel(false)'); await sleep(250); }   // the island's own points, nothing over them
    const mv = await rightClick(v5p ?? await js('__t.villager(5)'));
    const mi = await rightClick(await js('__t.island()'));
    const mh = await rightClick(await js(`__t.house('g1')`));
    if (geo0.over) { await js('__t.panel(true)'); await sleep(250); }   // back to the terminal: the keyboard is checked there
    check(mv === `menu terminal ${ids[5]} null` && mi === 'menu island null null' && mh === 'menu group g1 null' && (await focusOk()),
      'scene-right-click', { villager: mv, island: mi, house: mh, focus: await focusOk() });

    // ---- Task 26a: the panel ----
    check(!bootPanel.open && bootPanel.gl === 0, 'panel-boot-closed', bootPanel);
    {
      const P = () => js('__t.panel()');
      const click = async (p) => {
        ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        await sleep(300);
      };
      // the active villager's point once it really hits it (it may stand behind a house a moment: villagers wander)
      const activeVillager = async () => {
        for (let k = 0; k < 50; k++, await sleep(100)) {
          const id = await active(), p = await js(`__t.villager(${ids.indexOf(id)})`);
          if (p && (await js(`__t.hitAt(${p.x}, ${p.y})`))?.id === id) return p;
        }
        throw new Error(`the active villager ${await active()} never stood clear to click`);
      };
      const activeMark = async () => rect(`.mark[data-id="${await active()}"]`);
      const shapes = (from) => lines(from).filter((l) => /^shape /.test(l)).map((l) => l.split(' ').length - 1); // rects per clip
      // these checks click the active villager with the panel open: at the default preset the panel is beside the island
      // (Task 27a's corner boxes on landscape), never over it
      if (geo0.over) throw new Error(`the default preset put the panel over the island: ${q(geo0)}`);
      if (clear) await move(clear);
      const a = await active();

      // the close rule through real clicks. Unfocused (AUTO's truth): the active villager focuses, never closes; Esc is
      // Claude's (here a shell's), never the panel's
      await js('__t.fakeFocus(false)');
      let s0 = Date.now();
      await click(await activeVillager());
      const unfocused = { panel: await P(), asked: lines(s0).includes('focus auto-skip') };
      press('Escape'); await sleep(300);
      const esc = await P();
      // focused: the active villager closes, a click opens it again; its strip mark closes it too
      await js('__t.fakeFocus(true)');
      await click(await activeVillager());
      const byVillager = await P();
      await click(await activeVillager());
      const reopened = await P();
      await click(await activeMark());
      const byMark = await P();
      check(unfocused.panel.open && unfocused.asked && esc.open && !byVillager.open && reopened.open && !byMark.open && (await active()) === a,
        'panel-close-rules', { unfocused, esc, byVillager, reopened, byMark, active: [a, await active()] });

      // 4 open/close through the rule: no PTY resize, each open under 50 ms, one WebGL context only while open; main's
      // cache and the clip (island alone closed, island + panel open) follow
      await js('__t.openMs()');
      s0 = Date.now();
      const seq = [], cached = [];
      for (let k = 0; k < 4; k++) {
        await click(await activeVillager()); seq.push(await P()); cached.push(panelCache()); // open
        await click(await activeVillager()); seq.push(await P()); cached.push(panelCache()); // close
      }
      const resizes = lines(s0).filter((l) => /^resizeAll /.test(l)).length, opens = (await js('__t.openMs()')).map((x) => Math.round(x * 10) / 10);
      const clips = shapes(s0);
      check(resizes === 0 && seq.every((x, i) => x.open === (i % 2 === 0)), 'panel-open-no-resize', { resizeAll: resizes, seq: seq.map((x) => x.open) });
      check(opens.length === 4 && opens.every((x) => x < 50), 'panel-open-under-50ms', { ms: opens });

      // hidden (tray): no context even open; shown: back on the active view. Closed and hidden/shown: still none
      await click(await activeVillager()); // open
      ov.hideOverlay('tray'); await sleep(300);
      const hiddenOpen = await P();
      ov.showOverlay('tray'); await sleep(300);
      const shownOpen = await P();
      await click(await activeVillager()); // close
      ov.hideOverlay('tray'); await sleep(200); ov.showOverlay('tray'); await sleep(300);
      const shownClosed = await P();
      // closed, hidden, then opened while hidden: no context until shown
      ov.hideOverlay('tray'); await sleep(200);
      await js('__t.panel(true)');
      const openedHidden = await P();
      ov.showOverlay('tray'); await sleep(300);
      const openedShown = await P();
      await js('__t.panel(false)'); await sleep(100);
      const glOk = (x) => (x.open ? x.gl === 1 && x.activeGl : x.gl === 0);
      check(seq.every(glOk) && hiddenOpen.open && hiddenOpen.gl === 0 && glOk(shownOpen) && shownOpen.open && !shownClosed.open && shownClosed.gl === 0
        && openedHidden.open && openedHidden.gl === 0 && openedShown.open && glOk(openedShown),
        'panel-gl', { seq: seq.map((x) => `${x.open ? 'open' : 'closed'}:${x.gl}`), hiddenOpen, shownOpen, shownClosed, openedHidden, openedShown });

      // a refit while closed measures with the DOM renderer (a panel size change); the next open refits with WebGL's
      // metrics, so the view is never left at a stale size (meaningful at 125 %: run this phase with ALDEA_DSF=1.25)
      const gp = await js('__t.geometry()');
      await setGeo({ ...gp, panel: { ...gp.panel, height: gp.panel.height - 37 } }); await setGeo(gp);
      await click(await activeVillager()); // open
      const fitOpen = await js('__t.fit()');
      check(!!fitOpen?.gl && fitOpen.cols === fitOpen.fit?.cols && fitOpen.rows === fitOpen.fit?.rows, 'panel-fit-webgl', { ...fitOpen, dpr: await js('devicePixelRatio') });
      await click(await activeVillager()); // closed again, as the next step expects

      // the title bar's spot passes the click through once closed (visibility: hidden is never under the pointer)
      const barAt = await rect('#titlebar');
      const closedHit = await js(`__t.decideAt(${barAt.x}, ${barAt.y})`);
      // (in `over` mode that spot is the island's: a click there is the village's, never the closed panel's)
      check(closedHit?.zone !== 'panel' && (closedHit?.on === false || (geo0.over && !!closedHit?.sceneHit)), 'panel-closed-click-through', { ...closedHit, over: geo0.over });
      await sceneShot('panel-closed');

      // a shell's output lands while the panel is closed: it's in the buffer when it opens again
      await js(`window.api.send('write', ${q(a)}, "echo ('aldea' + '-26a')\\r")`);
      const read = await waitFor(`/^aldea-26a\\s*$/m.test(__t.dump(${q(a)}) || '')`, 10000);
      const stillClosed = !(await P()).open;
      await click(await activeVillager()); // open
      check(read && stillClosed && /^aldea-26a\s*$/m.test(await dump(a)), 'panel-closed-keeps-reading', { read, stillClosed });

      // the keyboard is in xterm after a villager click (above: open), a mark click (a switch) and a menu cancel
      const afterVillager = await focusOk();
      const other = ids[ids.indexOf(a) - 1] ?? ids[ids.indexOf(a) + 1]; // its neighbor (the panel beside the island is wide: every mark shows)
      s0 = Date.now();
      await click(await rect(`.mark[data-id="${other}"]`));
      const afterMark = { focus: await focusOk(), active: await active() };
      const switched = panelCache();
      const m = await rightClick(await rect(`.mark[data-id="${other}"]`));
      const afterMenu = await focusOk();
      check(afterVillager && afterMark.focus && afterMark.active === other && m === `menu terminal ${other} null` && afterMenu,
        'panel-focus', { afterVillager, afterMark, menu: m, afterMenu });
      check(cached.every((c, i) => c.open === (i % 2 === 0) && c.active === a) && switched.open && switched.active === other
        && clips.length === 8 && clips.every((n, i) => n === (i % 2 === 0 ? 2 : 1)),
        'panel-state-cached', { cached, switched, clips });

      // ---- Task 26b: the × closes the panel straight (not the villager rule: no focus flag involved) ----
      await click(await rect('.tb-close'));
      const xClosed = { panel: await P(), cache: panelCache() };
      check(!xClosed.panel.open && xClosed.panel.gl === 0 && !xClosed.cache.open, 'panel-x-closes', xClosed);

      // the drawer (the smoothness spec §5.2), slowed 10x so it can be watched: a key typed in its first frame reaches the
      // PTY; sampled every frame, the moving edge steps in whole --px (device px), monotonic, eased (many distinct values,
      // not 4 steps), from the island's side; once it ends nothing is cut or moved. Then the close: the clicks go through
      // and main hands the keyboard back on its first frame, the panel still retracting
      const act = await active();
      await js('__t.slow(10)');
      s0 = Date.now();
      // opened (and the sampler started) before the key is sent: input events may overtake a script still in flight
      await js(`(() => { window.__unroll = new Promise((res) => {
        const p = document.getElementById('panel'), out = [], t0 = performance.now();
        const f = () => { const r = p.getBoundingClientRect(); out.push({ t: performance.now() - t0, x: r.x, y: r.y, right: r.right, bottom: r.bottom, wipe: p.className });
          if (performance.now() - t0 < 2300) requestAnimationFrame(f); else res(out); };
        __t.panel(true); requestAnimationFrame(f); }); })()`);
      await type('q');
      const sampled = js('window.__unroll');
      const typedDuring = await js(`document.getElementById('panel').classList.contains('wipe')`);
      await sleep(700); await sceneShot('panel-unroll');
      const samples = await sampled;
      const after = { wipe: await js(`document.getElementById('panel').className`), translate: await js(`getComputedStyle(document.getElementById('panel')).translate`), anims: await js('document.getAnimations().length') };
      const typed = await waitLog(new RegExp(`input ${act} "q"`), s0, 3000);
      press('Backspace'); await sleep(200);
      check(typedDuring && !!typed && (typed - s0) < 1000, 'type-during-unroll', { typedDuring, ms: typed ? typed - s0 : null });
      const px = await js(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px'))`);
      const side = (samples.find((x) => x.wipe)?.wipe ?? '').replace(/^wipe wipe-/, ''), k = { top: 'y', bottom: 'bottom', left: 'x', right: 'right' }[side];
      const rest = samples.at(-1)[k], edges = samples.map((x) => x[k] - rest);
      const distinct = [...new Set(edges.map((e) => Math.round(e * 100) / 100))];
      const whole = (n) => Math.abs(n / px - Math.round(n / px)) < 0.02;
      const mono = edges.every((e, i) => i === 0 || Math.abs(e) <= Math.abs(edges[i - 1]) + 0.01);
      check(!!k && edges[0] !== 0 && mono && edges.every(whole) && distinct.length >= 6 && edges.at(-1) === 0 && after.wipe === '' && after.translate === 'none',
        'panel-unroll-eased', { side, px, distinct: distinct.length, first: edges.slice(0, 4), last: edges.slice(-3), mono, frames: samples.length, after });
      // the close, still slowed: one frame in, its middle passes the click through and main took the keyboard back
      const mid = await js(`(() => { const r = document.getElementById('panel').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      const c0 = Date.now();
      const closing = await js(`new Promise((res) => { __t.panel(false); requestAnimationFrame(() => res({ hit: __t.decideAt(${mid.x}, ${mid.y}), wipe: document.getElementById('panel').className, open: document.body.classList.contains('open') })); })`);
      const focusAt = await waitLog(/ panelFocus 0$/, c0, 1000);
      await sleep(1600);
      const closed = await js('__t.panel()');
      check(closing.hit?.on === false && closing.hit?.zone === 'none' && /wipe/.test(closing.wipe) && closing.open && !closed.open && closed.gl === 0,
        'panel-close-click-through', { closing, closed });
      check(!!focusAt && focusAt - c0 < 100, 'panel-close-focus', { ms: focusAt ? focusAt - c0 : null });
      await js('__t.slow(1)');
      await js('__t.panel(true)'); await sleep(400);
      await js('__t.fakeFocus(null)');
      if (clear) await move(clear);
      await sleep(300);
      await sceneShot('panel-open');
    }

    // no trails (review 1): a villager walks away and its old spot shows the island's ground again on the canvas itself
    // (Task 48: villagers walk on the island, so the spot is ground, not alpha 0; only spots no sign or sprite covers)
    const vs0 = await js('__t.villagers()');
    let trail = null;
    for (const end = Date.now() + 30000; !trail && Date.now() < end; await sleep(250)) {
      trail = await js(`(() => { const vs0 = ${q(vs0)};
        for (const v of __t.villagers()) {
          const o = vs0.find((x) => x.id === v.id);
          if (!o || o.home || v.home || Math.hypot(v.x - o.x, v.y - o.y) < 30 || o.y - 10 > __t.scene().H - 30) continue;
          const a = __t.at(o.x, o.y - 10), b = __t.at(v.x, v.y - 10), h = __t.hitAt(a.x, a.y), g = __t.groundAt(o.x, o.y - 10);
          if (h?.kind !== 'island' || g.covered || !g.ground) continue;
          return { id: v.id, from: o, to: v, ground: g.canvas.join() === g.ground.join(), canvas: g.canvas, groundPx: g.ground, now: __t.alphaAt(b.x, b.y) };
        }
        return null; })()`);
    }
    const why = trail ? null : { none: 'no villager walked 30 px off a bare spot in 30 s', before: vs0, after: await js('__t.villagers()') };
    check(!!trail && trail.ground && trail.now > 0, 'scene-no-trails', trail ?? why);

    // ---- Task 26c: the isla mini. Ctrl+Shift+H: only the strip, framed, at the island's place (main's geometry.island
    // = placement.stripBox), the scene loop stopped; it shows with the panel closed; a mark click opens the panel beside
    // it; a double click on the strip (not a mark) goes back to the island ----
    {
      const click = async (pt, n = 1) => { ev({ type: 'mouseDown', x: pt.x, y: pt.y, button: 'left', clickCount: n }); ev({ type: 'mouseUp', x: pt.x, y: pt.y, button: 'left', clickCount: n }); await sleep(250); };
      const near = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1);
      await sleep(1500);
      const fA = await js('__t.frames()'); await sleep(1000); const fB = await js('__t.frames()');
      press('H', ['control', 'shift']); await sleep(700);
      const f0 = await js('__t.frames()'); await sleep(1000); const f1 = await js('__t.frames()');
      const g = await js('__t.geometry()'), mini = (await fromMain()).layout.collapsed;
      await js('__t.panel(false)'); await sleep(300);
      const strip = await js(`(() => { const r = document.getElementById('strip').getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width - 4, r.y + r.height / 2);
        return { x: r.x, y: r.y, width: r.width, height: r.height, shown: !!e?.closest('#strip') }; })()`);
      if (clear) await move(clear);
      await sceneShot('mini-closed');
      await click(await rect(`.mark[data-id="${await active()}"]`)); // closed -> open, flush on the strip
      const opened = await js('__t.panel()');
      await sleep(300); await sceneShot('mini-open');
      // the panel flush on the strip, one piece (placement.miniPanel): no overlap, no gap
      const beside = await js(`(() => { const p = document.getElementById('panel').getBoundingClientRect(), s = document.getElementById('strip').getBoundingClientRect();
        return { gap: Math.round(Math.max(s.top - p.bottom, p.top - s.bottom) * 10) / 10, panel: { top: p.top, bottom: p.bottom }, strip: { top: s.top, bottom: s.bottom } }; })()`);
      // a group name that's on screen (a narrow strip scrolls the first ones away), else the count
      const spot = await js(`(() => { const s = document.getElementById('strip').getBoundingClientRect();
        const e = [...document.querySelectorAll('#strip .gname')].find((g) => { const r = g.getBoundingClientRect(); return r.left >= s.left && r.right <= s.right; }) ?? document.querySelector('#strip .pend');
        const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      await click(spot, 1); await click(spot, 2); await sleep(500);
      const left = !(await fromMain()).layout.collapsed;
      // the loop is back: a frame within 4 s (it sleeps while nothing moves, so a fixed second can be empty)
      const fC = await js('__t.frames()'); await waitFor(`__t.frames() > ${fC}`, 4000); const fD = await js('__t.frames()');
      check(mini && fB - fA > 0 && f1 - f0 === 0 && g.island.height === 28 && near(strip, g.island) && strip.shown && opened.open && left && fD - fC > 0
        && Math.abs(beside.gap) <= 0.5,
        'mini-stops-loop', { expanded1s: fB - fA, mini1s: f1 - f0, back1s: fD - fC, island: g.island, strip, opened, beside, left });
    }

    // ---- Task 29: another app fullscreen, injected (AUTO never probes the real screen). 1: main's 300 ms watcher hides
    // the island within 500 ms, the renderer hears 'hidden' once, no scene frames for 1 s. 0: shown once, the loop moves
    // again, the window never took the focus ----
    {
      const t0 = Date.now(), v0 = await js('__t.vis()');
      await js('__t.fs(true)');
      const hideAt = await waitLog(/ hide fullscreen$/, t0, 2000); await sleep(200);
      const hid = { opacity: win.getOpacity(), vis: await js('__t.vis()') };
      const f0 = await js('__t.frames()'); await sleep(1000); const f1 = await js('__t.frames()');
      const t1 = Date.now();
      await js('__t.fs(false)');
      const showAt = await waitLog(/ show fullscreen$/, t1, 2000);
      const fC = await js('__t.frames()'); await waitFor(`__t.frames() > ${fC}`, 4000); const fD = await js('__t.frames()');
      const back = { opacity: win.getOpacity(), vis: await js('__t.vis()') };
      const focus = { focused: win.isFocused(), focusable: win.isFocusable() };
      check(!!hideAt && hideAt - t0 < 500 && hid.opacity === 0 && hid.vis.hidden === v0.hidden + 1 && f1 === f0
        && !!showAt && back.opacity === 1 && back.vis.shown === v0.shown + 1 && fD > fC && !focus.focused && !focus.focusable,
        'fullscreen-hides', { hideMs: hideAt ? hideAt - t0 : null, showMs: showAt ? showAt - t1 : null, hidden: hid, hidden1s: f1 - f0, back, back4s: fD - fC, focus });
    }

    // ---- Task 26c: Ctrl+wheel over the terminal: 3 notches change the font live, then ONE PTY resize (150 ms after the
    // last notch) and the patched ui.fontSize; the view ends at the fit for its new cells ----
    {
      if (!(await js('__t.panel()')).open) await js('__t.panel(true)');
      await sleep(300);
      const tb = await rect('#terms'), fs0 = (await fromMain()).ui.fontSize, s1 = Date.now();
      const notch = async (dy) => { for (let k = 0; k < 3; k++) { ev({ type: 'mouseWheel', x: tb.x, y: tb.y, deltaX: 0, deltaY: dy, canScroll: true, modifiers: ['control'] }); await sleep(40); } await sleep(900); };
      await notch(120);
      const fs1 = (await fromMain()).ui.fontSize, resizes = lines(s1).filter((l) => /^resizeAll /.test(l)).length, fit = await js('__t.fit()');
      await sceneShot('font-wheel');
      await notch(fs1 > fs0 ? -120 : 120); // back
      const fs2 = (await fromMain()).ui.fontSize;
      check(Math.abs(fs1 - fs0) === 3 && resizes === 1 && fit?.cols === fit?.fit?.cols && fit?.rows === fit?.fit?.rows && fs2 === fs0,
        'font-wheel-one-resize', { from: fs0, to: fs1, back: fs2, resizeAll: resizes, fit });
    }

    await cost();
    const t10 = (await fromMain()).terminals.find((t) => !ids.includes(t.id))?.id;
    if (t10) { await js(`window.api.invoke('close', ${q(t10)})`); await waitFor('__t.scene().villagers === 9', 5000); }

    // exit on a shell: the villager walks into its house, then sleeps by the door (spec §4.4)
    await goto(9, ids[8]);
    // its `home` is watched in the renderer every 25 ms from before the exit: a short walk to a near door can't be missed
    await js(`__t.watchHome(${q(ids[8])})`);
    t0 = Date.now();
    await type('exit'); press('Return');
    await waitLog(new RegExp(`state ${ids[8]} dormido`), t0, 10000);
    await sleep(250);
    await sceneShot('exit-walk');
    const home = await waitFor(`(() => { const v = __t.villagers().find((v) => v.id === ${q(ids[8])}); return v && v.st === 'dormido' && !v.home; })()`, 12000);
    const seen = await js(`__t.homeSeen(${q(ids[8])})`);
    const after = await js(`__t.villagers().find((v) => v.id === ${q(ids[8])})`);
    check((seen.includes('going') || seen.includes('inside')) && home && after?.st === 'dormido' && !after.home, 'scene-exit-home', { seen, after, ms: Date.now() - t0 });

    // a short island (1440 x 236 css px, what a 1440x883 window's village was): the town doesn't fit even cut, so the
    // ladder's last step: the floor scale, panning on the active terminal's neighborhood (its villager in view), the cut
    // island's need reported for main to grow the box
    await setGeo({ ...geo0, island: { ...geo0.island, width: 1440, height: 236 } });
    const short = await js('__t.scene()'), pShort = await ladderOf(1440, 236, short.dpr), act = await js('__t.active()');
    await sleep(1500);   // the active one walks to its spot
    const mine = await js(`__t.villagers().find((v) => v.id === ${q(act)})`), sc = (await js('__t.scene()')).scroll; // pan: villagers() is in layout space, the view scrolls over it (Task 68)
    const inView = !act || (!!mine && mine.x - sc.x >= 0 && mine.x - sc.x < short.W && mine.y - sc.y >= 0 && mine.y - sc.y < short.H);
    await sceneShot('short');
    check(!short.tiny && short.S === pShort.S && short.pan && short.W === pShort.w && short.H === pShort.h && inView, 'scene-short-window', { short, ladder: pShort, active: act, villager: mine });
    // under 64 logical px at the floor scale even panning: the strip alone, no frames
    await setGeo({ ...geo0, island: { ...geo0.island, height: 16 } });
    const tinyInfo = await js('__t.scene()');
    const tf0 = await js('__t.frames()'); await sleep(1000); const tf1 = await js('__t.frames()');
    await sceneShot('tiny-strip-only');
    await setGeo(geo0);
    check(tinyInfo.tiny && tf1 === tf0 && !(await js('__t.scene()')).tiny, 'scene-too-short', { tiny: tinyInfo, frames1s: tf1 - tf0 });

    // ---- the review shots: every state ----
    const rec = (id, state, tool = null) => ({ id, kind: 'shell', state, tool, error: state === 'error' ? 'el proceso salió con código 1' : null, since: Date.now(), alive: true });
    const setAll = async (rows, run = js) => { for (const [i, [s, tl]] of rows.entries()) await run(`__t.fakeState(${q(rec(ids[i], s, tl))})`); };
    const A = [['working', 'Bash'], ['working', 'Edit'], ['working', 'Read'], ['attn'], ['idle'], ['listo'], ['working', 'WebFetch'], ['error'], ['working', 'Agent']];
    const B = [['idle'], ['working', 'mcp__linear__get_issue'], ['idle'], ['idle'], ['idle'], ['idle'], ['idle'], ['dormido'], ['dormido']];
    const C = [['idle'], ['dormido'], ['dormido'], ['dormido'], ['dormido'], ['dormido'], ['dormido'], ['dormido'], ['dormido']];
    const series = async (tag, run, snap) => {
      await setAll(C, run); await sleep(5000); await snap(`${tag}-dormido`);
      await sleep(190); await snap(`${tag}-dormido-b`); // the z z z, a frame later
      await sleep(190); await snap(`${tag}-dormido-c`);
      await setAll(B, run); await sleep(6000); await snap(`${tag}-idle`);
      await sleep(3000); await snap(`${tag}-idle2`);
      await setAll(A, run); await sleep(40); await snap(`${tag}-states-pop`);
      await sleep(1500); await snap(`${tag}-states`);
      await sleep(500); await snap(`${tag}-states-flash`);
    };
    // the whole window on this screen: the panel and the island, transparent around it
    await goto(1, ids[0]); await series('island', js, sceneShot);
    if (DSF === 1) {
      // a window can't be taller than the screen: the 1440x2560 shots are the scene canvas drawn at the island that
      // display's default place gets (placement), same states, same renderer
      const [d1440] = fakeDisplays('1440x2560@1,bottom');
      const g1440 = geometry({ places: {} }, [d1440], d1440.id, needNow(), { figureH, size: vsize });
      const ib = g1440.island, p1440 = await ladderOf(ib.width, ib.height, 1);
      const atShot = async (name) => {
        const url = await js(`__t.sceneAt(${ib.width}, ${ib.height}, 1)`);
        if (url) fs.writeFileSync(path.join(SCREENS ?? logDir, `scene-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
        return url;
      };
      const probe = nativeImage.createFromDataURL((await atShot('1440-probe')) ?? 'data:,').getSize();
      check(probe.width === p1440.w * p1440.S && probe.height === p1440.h * p1440.S, 'scene-1440x2560', { island: ib, canvas: `${probe.width}x${probe.height}`, pickScale: p1440 });
      await series('1440', js, atShot);
    }
    // Task 67: the town drawn (scene canvas with alpha, same renderer, last states = every state): at 3x in a box its own
    // size like the mockups, then the default island of a landscape 1080p (Normal) and of the author's vertical 1080x1920 @125 %
    const villageShot = async (name, w, h, d) => {
      const url = await js(`__t.sceneAt(${w}, ${h}, ${d})`);
      if (url) fs.writeFileSync(path.join(SCREENS ?? logDir, `village-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
      return !!url;
    };
    const shots = [];
    const town = (await js('__t.scene()')).need;
    shots.push(await villageShot('town-3x', 3 * town.w, 3 * town.h, 1));
    for (const [name, spec] of [['landscape-normal', '1920x1080@1,bottom'], ['vertical-1080', '1080x1920@1.25,bottom']]) {
      const [d] = fakeDisplays(spec), g = geometry({ places: {} }, [d], d.id, needNow(), { figureH, size: vsize });
      shots.push(await villageShot(name, g.island.width, g.island.height, d.scaleFactor));
    }
    check(shots.every(Boolean), 'village-shots', shots);
    completed = true;
  }

  // ---- geometry phase (ALDEA_AUTO_PHASE=geo): the window rect comes from placement, on fake displays ----
  async function phaseGeo() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    const ds = fakeDisplays(process.env.ALDEA_FAKE_DISPLAY || GEO_DISPLAYS);
    // the first run opened the panel (and asked for the focus): closed, the mode switch below logs every setter again
    await js('__t.panel(false)'); await sleep(200);
    const figureH = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')).human.figureH;
    const wants = (t0) => since(t0).map((l) => / geometry want=(-?\d+),(-?\d+),(\d+)x(\d+) /.exec(l)).filter(Boolean)
      .map((m) => ({ x: +m[1], y: +m[2], width: +m[3], height: +m[4] }));
    const lastWant = async (t0) => (await waitLog(/ geometry want=/, t0, 5000)) ? wants(t0).at(-1) : null;
    // the stage window (the smoothness spec §3.3, on by default since 2026-11-28; ALDEA_STAGE=0 = the tight window)
    const STG = !!(await js('__t.geometry()'))?.stage;
    // placement's own chain on what main holds now: the island, the biggest panel, the window around them (the stage:
    // the work area, but for a full island, which is a window of its own)
    const expected = async (n) => {
      const s = await fromMain(), r = reconcile(s.layout, ds, ds[0].id);
      const island = islandBox(r.display, r.place, n, { figureH, size: s.ui.villagerSize });
      return STG && !island.full && !s.ui.windowMode ? stageRect(r.display) : windowRect(r.display, island, panelRect(r.display, island, MAX).rect).rect;
    };
    // the renderer's need: once its art is in (no line = it equals main's starting constant)
    await waitLog(/ need \d+x\d+$/, T0, 15000);
    const need0 = needSince(T0);
    await sleep(300);
    const w0 = wants(T0).at(-1), e0 = await expected(need0);
    const s0 = await fromMain();
    const g0 = forRenderer(geometry(s0.layout, ds, ds[0].id, need0, { figureH, size: s0.ui.villagerSize }, false, null, false, STG)), { island } = g0;
    const rend = await js('__t.geometry()');
    check(ds.length >= 2 && !!w0 && q(w0) === q(e0) && q(rend) === q(g0) && q(s0.geometry) === q(rend),
      'geometry-want', { displays: ds.length, need: need0, want: w0, expected: e0, renderer: rend });

    // a bigger minH: on the vertical the island eats the panel's room, then the panel goes over it (window = island)
    let t0 = Date.now();
    await js(`window.api.send('need', { minW: ${need0.minW}, minH: 800 })`);
    const w1 = await lastWant(t0), e1 = await expected({ minW: need0.minW, minH: 800 });
    t0 = Date.now();
    await js(`window.api.send('need', ${q(need0)})`);
    const w2 = await lastWant(t0);
    // (the stage: the window stays the work area; the island inside it changes)
    check(!!w1 && q(w1) === q(e1) && (STG || q(w1) !== q(w0)) && q(w2) === q(w0), 'geometry-need', { before: w0, bigger: w1, expected: e1, back: w2 });

    // setPlace: the whole place (default + the change) under the display's key, with its bounds; applied and returned
    t0 = Date.now();
    const r = await js(`window.api.invoke('setPlace', { preset: 'grande', panel: { h: 0.5 } })`);
    const w3 = await lastWant(t0), e3 = await expected(need0), s3 = await fromMain();
    await sleep(200); // the 'geometry' event reaches the renderer
    const placed = s3.layout.places[String(ds[0].id)], rend3 = await js('__t.geometry()');
    const want = { docked: true, x: null, y: null, preset: 'grande', panel: { w: 1, h: 0.5 }, panelFull: { w: 1, h: 1 }, bounds: ds[0].bounds };
    // on the vertical the window already spans the work area: Grande changes the island and the panel, not the window
    check(isDeepStrictEqual(placed, want) && s3.layout.display === String(ds[0].id) && !!w3 && q(w3) === q(e3) && r?.panel.height < g0.panel.height
      && q(r) === q(rend3) && q(r) === q(s3.geometry),
      'set-place', { placed, want: w3, expected: e3, returned: r, renderer: rend3 });

    // ---- Task 23b: modes ----
    t0 = Date.now();
    const fullG = await js(`window.api.invoke('setPlace', { preset: 'full' })`);
    await sleep(200);
    const lines = (from) => since(from).map((l) => l.split(' ').slice(1).join(' '));
    const toWindow = lines(t0);
    const t1 = Date.now();
    await js(`window.api.invoke('setPlace', { preset: 'normal' })`);
    await sleep(200);
    const toOverlay = lines(t1);
    // stream u: a full island is window mode THROUGH (transparent around the island, clicks pass there): no ignore 0 of its
    // own, the renderer decides at the pointer; the window kept WS_EX_TRANSPARENT (0x20) after the switch
    const four = ['alwaysOnTop 0 auto-skip', 'focusable 1 auto-skip', 'minimizable 1'];
    const safe = { focusable: win.isFocusable(), onTop: win.isAlwaysOnTop(), clickThrough: !!((win32.exStyle(win32.handle(win)) ?? 0) & 0x20) };
    const own = toWindow.slice(toWindow.indexOf('mode window through'), toWindow.indexOf('minimizable 1') + 1);
    check(fullG?.full === true && toWindow.includes('mode window through') && four.every((x) => toWindow.includes(x)) && !own.some((l) => /^ignore 0/.test(l))
      && toOverlay.includes('mode overlay') && toOverlay.includes('minimizable 0') && !safe.focusable && !safe.onTop && safe.clickThrough,
      'mode-log', { full: fullG?.full, toWindow: toWindow.filter((l) => /^(mode|alwaysOnTop|ignore|focusable|skipTaskbar|minimizable) /.test(l)), toOverlay: toOverlay.filter((l) => /^(mode|alwaysOnTop|ignore|focusable|skipTaskbar|minimizable) /.test(l)), real: safe });

    // ---- Task 23b: hidden while any reason is set; the renderer hears it once each way ----
    t0 = Date.now();
    const v0 = await js('__t.vis()');
    ov.hideOverlay('tray'); ov.hideOverlay('fullscreen'); await sleep(300);
    const hid = { opacity: win.getOpacity(), visible: win.isVisible(), vis: await js('__t.vis()') };
    ov.showOverlay('tray'); await sleep(300);
    const half = win.getOpacity();
    ov.showOverlay('fullscreen'); await sleep(500);
    const back = { opacity: win.getOpacity(), vis: await js('__t.vis()') };
    const hl = lines(t0);
    check(hid.opacity === 0 && hid.visible && hid.vis.hidden === v0.hidden + 1 && half === 0 && back.opacity === 1 && back.vis.shown === v0.shown + 1 && back.vis.hidden === v0.hidden + 1
      && hl.includes('rearm shown') && hl.includes('alwaysOnTop 1 again auto-skip') && !win.isAlwaysOnTop(),
      'hidden-shown', { hidden: hid, afterOneReason: half, shown: back, log: hl.filter((l) => /^(hide|show|rearm|alwaysOnTop)/.test(l)) });
    // the smoothness spec §5.9: a person's hide fades (>= 4 opacity steps after the mouse went), and so does the show; a
    // fullscreen app is one jump each way. Reduced motion: no ramp (then 1 step each way)
    {
      const ops = (from) => lines(from).filter((l) => /^opacity /.test(l)).map((l) => +l.split(' ')[1]);
      const r0 = Date.now(); ov.hideOverlay('tray'); await sleep(400);
      const r1 = Date.now(); ov.showOverlay('tray'); await sleep(400);
      const r2 = Date.now(); ov.hideOverlay('fullscreen'); await sleep(200);
      const r3 = Date.now(); ov.showOverlay('fullscreen'); await sleep(200);
      const hideOps = ops(r0).filter((_, i, a) => i < a.length), down = ops(r0).slice(0, ops(r0).length - ops(r1).length), up = ops(r1).slice(0, ops(r1).length - ops(r2).length);
      const fsOps = ops(r2);
      const still = await js(`document.body.classList.contains('still')`);
      const ramped = (a, to) => a.length >= 4 && a.at(-1) === to && a.every((v) => v >= 0 && v <= 1);
      check((still ? down.length === 1 && up.length === 1 : ramped(down, 0) && ramped(up, 1)) && q(fsOps) === q([0, 1]) && win.getOpacity() === 1,
        'hide-show-ramp', { down, up, fullscreen: fsOps, still, all: hideOps.length });
    }

    // ---- Task 25: the island drag. The press and the moves are real (sendInputEvent on the title bar); main's cursor is
    // the driver's (AUTO: no timer, setPosition only logged). Each drop stores the place on the display under the island
    // (that display's own size), exactly where it was dropped (no magnet, F2), then the full geometry with its clip ----
    await js('__t.panel(true)'); await sleep(200); // the drags start on the title bar
    const fmtR = (r) => `${r.x},${r.y},${r.width}x${r.height}`;
    // main's drag tick landed: its drag.at moved off `from` (every dragTo sets it, carried or in the stage). false = lost
    const ticked = async (from, ms = 2000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (q(drag.at()) !== q(from)) return true;
      return false;
    };
    const dragOnce = async (islandAt) => {
      // pressed on the title bar right over the island's left edge (not its middle): the cursor then lands where the
      // island does, so a drop on another monitor is always a carry, whatever the panel's width
      const g = await js('__t.geometry()'), s1 = Date.now(), s0 = await fromMain();
      const tb = await js(`(() => { const r = document.querySelector('#titlebar').getBoundingClientRect(); return { l: r.left, r: r.right, y: Math.round(r.y + r.height / 2) }; })()`);
      const bar = { x: Math.round(Math.min(tb.r - 24, Math.max(tb.l + 4, g.island.x + 10))), y: tb.y };
      // the carry's rect: the tight island + panel of the place it leaves (no stage), as the real screen holds it
      const tight = geometry(s0.layout, ds, ds[0].id, need0, { figureH, size: s0.ui.villagerSize, font: s0.ui.fontSize }, false, null, false, false).want;
      ev({ type: 'mouseDown', x: bar.x, y: bar.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseMove', x: bar.x + 10, y: bar.y, button: 'left' });
      await waitLog(/ drag start /, s1, 3000);
      const b0 = win.getBounds(), at = { x: islandAt.x - g.island.x + bar.x, y: islandAt.y - g.island.y + bar.y };
      drag.to(at); // the island's top-left at islandAt
      // the smoothness spec §5.1: main moves on the renderer's per-frame tick, so a real pointer move paces it
      ev({ type: 'mouseMove', x: bar.x + 12, y: bar.y, button: 'left', modifiers: ['leftButtonDown'] });
      await sleep(250);
      // the ticks never move the real window (AUTO: move() only logs). The stage: a cursor out of the monitor carries it,
      // a real re-rect once by design (main's carry(), through target(): where it lands depends on the real screen), so
      // still = no change over two more ticks (1 px out and back: the drop stays put), and none at all without a carry
      const b1 = win.getBounds();
      let ticks = 0;
      for (const [dx, mx] of [[1, 13], [0, 12]]) {
        const from = drag.at();
        drag.to({ x: at.x + dx, y: at.y }); ev({ type: 'mouseMove', x: bar.x + mx, y: bar.y, button: 'left', modifiers: ['leftButtonDown'] });
        if (await ticked(from)) ticks++;
      }
      const carried = STG && lines(s1).includes('drag carry'), real = drag.real(tight);
      const mid = { windowStill: ticks === 2 && q(win.getBounds()) === q(b1) && (carried || q(b1) === q(b0)), ticks, carried,
        // carried: the window became the tight rect (its size, 1 px apart the same as main's sameRect: 125 % rounds through
        // physical px; where it sits is the real screen's clamp)
        carriedRect: carried ? { got: fmtR(b1), want: `${real.width}x${real.height}`, ok: Math.abs(b1.width - real.width) <= 1 && Math.abs(b1.height - real.height) <= 1 } : null, main: drag.active() };
      ev({ type: 'mouseUp', x: bar.x + 10, y: bar.y, button: 'left', clickCount: 1 });
      await waitLog(/ drag end /, s1, 3000); await sleep(400);
      const sn = await fromMain(), gx = geometry(sn.layout, ds, ds[0].id, need0, { figureH, size: sn.ui.villagerSize }, false, null, false, STG);
      const ls = lines(s1).filter((l) => /^(drag|move|shape) /.test(l)), moves = ls.filter((l) => l.startsWith('move '));
      const snap = ls.slice(ls.findIndex((l) => l.startsWith('drag end'))).filter((l) => l.startsWith('move ')).map((l) => l.split(' ')[1].split(',').map(Number));
      return { snap,
        mid, display: sn.layout.display, place: sn.layout.places[sn.layout.display], want: wants(s1).at(-1), expected: gx.want,
        // no clip while it moves (the clip is in physical px), the island + panel again after the drop
        shapes: [ls.includes('shape none'), ls.at(-1) === `shape ${shapeOf(gx).map(fmtR).join(' ')}`],
        // (the stage: a drag inside one monitor moves no window, the page follows the pointer; only a carry moves it)
        moves: (STG || moves.length > 0) && moves.every((l) => l.endsWith(' auto-skip')), end: ls.find((l) => l.startsWith('drag end')),
      };
    };
    const D1 = ds[0].workArea, D2 = ds[1].workArea;
    const up = await dragOnce({ x: D2.x + 300, y: D2.y + 10 }); // 10 under 2's top edge: stays there (no magnet, F2)
    const loose = await dragOnce({ x: D2.x + 400, y: D2.y + 100 }); // the middle of 2 (Normal there is 85 % tall)
    const isl1 = (await js('__t.geometry()')).island;
    const down = await dragOnce({ x: 0, y: D1.y + D1.height - isl1.height + 5 }); // 5 past 1's bottom edge
    const ok = (r) => r.mid.windowStill && (!r.mid.carried || r.mid.carriedRect.ok) && r.mid.main && r.moves && r.shapes.every(Boolean) && q(r.want) === q(r.expected);
    check(ok(up) && ok(loose) && ok(down) && !(await js('!!document.querySelector("#magnet")'))
      && up.mid.carried === STG && !loose.mid.carried && up.display === '2' && up.place.docked === false && up.place.x === 300 && up.place.y === 10 && q(up.place.bounds) === q(ds[1].bounds) && up.end === 'drag end 2 300,10'
      && loose.display === '2' && loose.place.docked === false && loose.place.x === 400 && loose.place.y === 100
      && down.mid.carried === STG && down.display === '1' && down.place.docked === true && down.place.x === 0 && down.place.preset === 'normal' && down.place.panel.h === 0.5,
      'drag-moves-place', { up, loose, down });
    // no slide after any drop (F2: no magnet; the old docked drop's spring is gone): no move after its end
    check(!up.snap.length && !down.snap.length && !loose.snap.length, 'drag-snap', { up: up.snap.length, down: down.snap.length, loose: loose.snap.length });
    // feedback item 1 (stream w): the island stays where it is dropped. On 1 (vertical, docked at the bottom from `down`)
    // the title bar drags it 150 right and 400 up, a free spot away from the dock: what the town draws (its client rect on
    // the work area) moved by exactly that, the place is loose there; a preset change keeps its top-left
    {
      const townAt = async () => { const g = await js('__t.geometry()'), c = (await js('__t.scene()')).client.town; return c && { x: Math.round(c.x - g.area.x), y: Math.round(c.y - g.area.y) }; };
      await sleep(800); // the last drop's landing slide over
      const g0 = await js('__t.geometry()'), t0 = await townAt(), i0 = { x: D1.x + g0.island.x - g0.area.x, y: D1.y + g0.island.y - g0.area.y };
      const r = await dragOnce({ x: i0.x + 150, y: i0.y - 400 }); await sleep(400);
      const t1 = await townAt(), g1 = await js('__t.geometry()'), at1 = { x: g1.island.x - g1.area.x, y: g1.island.y - g1.area.y };
      await js(`window.api.invoke('setPlace', { preset: 'grande' })`); await sleep(700);
      const g2 = await js('__t.geometry()'), at2 = { x: g2.island.x - g2.area.x, y: g2.island.y - g2.area.y }, place2 = (await fromMain()).layout.places['1'];
      await js(`window.api.invoke('setPlace', { preset: 'normal' })`); await sleep(500);
      const moved = t0 && t1 && { x: t1.x - t0.x, y: t1.y - t0.y };
      check(!!moved && Math.abs(moved.x - 150) <= 1 && Math.abs(moved.y + 400) <= 1 && r.display === '1' && r.place.docked === false
        && q(at2) === q(at1) && place2.docked === false && place2.x === r.place.x && place2.y === r.place.y,
        'drag-stays', { before: t0, after: t1, moved, place: r.place, island: [g0.island, g1.island], preset: { at1, at2, place2 } });
    }
    // the pace (spec §5.1): a burst of 40 pointer moves 2 ms apart gives at most one tick per frame, each at its frame's
    // rAF time (never the old 16 ms timer: none logs a move without a tick)
    {
      const bar = await rect('#titlebar'), s1 = Date.now();
      ev({ type: 'mouseDown', x: bar.x, y: bar.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseMove', x: bar.x + 10, y: bar.y, button: 'left', modifiers: ['leftButtonDown'] });
      await waitLog(/ drag start /, s1, 3000);
      const frame = await js(`new Promise((r) => requestAnimationFrame((a) => requestAnimationFrame((b) => r(b - a))))`);
      const m0 = Date.now();
      for (let k = 0; k < 40; k++) { drag.to({ x: 500 + k * 3, y: 300 }); ev({ type: 'mouseMove', x: bar.x + 12 + (k % 2), y: bar.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(2); }
      const ms = Date.now() - m0;
      await sleep(100);
      ev({ type: 'mouseUp', x: bar.x + 12, y: bar.y, button: 'left', clickCount: 1 });
      await waitLog(/ drag end /, s1, 3000); await sleep(600);
      const ls = lines(s1), ticks = ls.filter((l) => /^dragtick /.test(l)).map((l) => +l.split(' ')[1]);
      const gaps = ticks.slice(1).map((t, i) => Math.round((t - ticks[i]) * 10) / 10), end = ls.findIndex((l) => l.startsWith('drag end'));
      const movesBefore = ls.slice(0, end).filter((l) => l.startsWith('move ')).length;
      check(ticks.length >= 2 && gaps.every((g) => g >= 0.8 * frame) && ticks.length <= Math.ceil((ms + 100) / frame) + 2 && movesBefore <= ticks.length,
        'drag-paced', { frame: Math.round(frame * 10) / 10, ticks: ticks.length, sentMs: ms, gaps, movesBefore });
    }

    // "Mover a" and "Volver al lugar por defecto" (the island menu; main does them): 2 with what it saved, then the default
    const viaMenu = async (choice) => {
      const s1 = Date.now();
      menuQueue.push(choice);
      const c = await js(`window.api.invoke('menu', { target: 'island', id: null })`);
      await sleep(300);
      const sn = await fromMain();
      return { c, display: sn.layout.display, place: sn.layout.places[sn.layout.display], want: wants(s1).at(-1), expected: (await expected(need0)) };
    };
    const to2 = await viaMenu({ action: 'moveTo', value: ds[1].id });
    const reset = await viaMenu({ action: 'resetPlace' });
    check(to2.c?.action === 'moveTo' && to2.display === '2' && to2.place.docked === false && to2.place.x === 400 && q(to2.want) === q(to2.expected)
      && reset.c?.action === 'resetPlace' && reset.display === '1' && isDeepStrictEqual(reset.place, { ...defaultPlace(), bounds: ds[0].bounds }) && q(reset.want) === q(reset.expected),
      'move-to-menu', { to2, reset });

    // ---- Task 26a: a full landscape place puts the panel over the island, anchored as its right column (spec §6); the
    // DOM follows main's rects (fed through the renderer's real path), the grip on the column's left edge ----
    {
      const g0 = await js('__t.geometry()'), sn = await fromMain();
      const gx = geometry({ ...sn.layout, display: '2', places: { 2: { preset: 'full' } } }, ds, ds[0].id, need0, { figureH, size: sn.ui.villagerSize });
      const { island: ii, panel: pp } = gx;
      await js('__t.panel(true)');
      await js(`__t.setGeometry(${q({ island: ii, panel: pp, panelMax: gx.panelMax, side: gx.side, over: gx.over, dock: gx.dock, full: gx.full, scaleFactor: gx.scaleFactor, vertical: gx.vertical })})`);
      await sleep(300);
      const dom = await js(`(() => { const f = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
        return { panel: f('#panel'), grip: f('#grip'), over: document.body.classList.contains('over'), side: document.body.dataset.side,
          px: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) }; })()`);
      const near = (a, b) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1);
      check(gx.full && gx.over && gx.side === 'right' && pp.x + pp.width === ii.x + ii.width && pp.y === ii.y && pp.height === ii.height
        && pp.width === Math.min(960, Math.round(ii.width / 2)) && near(dom.panel, pp) && dom.over && dom.side === 'right'
        // the grip sits inside the panel's one --px frame (Task 26b)
        // 3 sprite px wide (6 at 100 %, whole device pixels at 125 %: app.css's grip band)
        && Math.abs(dom.grip.x - pp.x - dom.px) < 1 && Math.abs(dom.grip.width - 3 * dom.px) < 0.5 && Math.abs(dom.grip.height - (pp.height - 2 * dom.px)) < 1,
        'over-island-anchor', { island: ii, panel: pp, side: gx.side, dom });
      await js(`__t.setGeometry(${q(g0)})`); await sleep(200);
    }

    // ---- Task 26c: the isla mini's window = the strip (placement.stripBox) + the biggest panel flush on it ----
    {
      const s1 = Date.now();
      press('H', ['control', 'shift']);
      const wm = await lastWant(s1), sn = await fromMain(), r = reconcile(sn.layout, ds, ds[0].id), strip = stripBox(r.display, r.place);
      const em = windowRect(r.display, strip, miniPanel(r.display, strip, MAX).rect).rect;
      await sleep(300);
      const s2 = Date.now();
      press('H', ['control', 'shift']);
      const wb = await lastWant(s2), eb = await expected(need0);
      check(sn.layout.collapsed && !!wm && q(wm) === q(em) && !!wb && q(wb) === q(eb), 'mini-geometry', { mini: wm, expected: em, back: wb, expectedBack: eb });
    }

    // ---- Task 26c, the review shots on display 2 (landscape 1080p, taskbar on top: its work area fits the real screen):
    // dock top with the panel below the island, the panel over a full island, the isla mini at the top edge ----
    {
      const viaMenu = async (choice) => { menuQueue.push(choice); await js(`window.api.invoke('menu', { target: 'island', id: null })`); await sleep(400); };
      await viaMenu({ action: 'moveTo', value: ds[1].id });
      // Chica: landscape Normal is a near-square box with no room above or below (the panel goes over it, Task 27a)
      await js(`window.api.invoke('setPlace', { docked: true, x: null, y: null, preset: 'chica' })`); await sleep(800);
      await shot('top-beside', 'geo');
      await js(`window.api.invoke('setPlace', { preset: 'full' })`); await sleep(800);
      await shot('over', 'geo');
      await js(`window.api.invoke('setPlace', { preset: 'normal' })`); await sleep(400);
      press('H', ['control', 'shift']); await sleep(800);
      await shot('top-mini', 'geo');
      press('H', ['control', 'shift']); await sleep(400);
      await viaMenu({ action: 'resetPlace' });
    }

    // ---- Task 27a: the size presets from the island menu, each monitor its own, full = window mode, one bake each ----
    {
      const pickSize = async (choice) => {
        const s1 = Date.now();
        menuQueue.push(choice);
        const c = await js(`window.api.invoke('menu', { target: 'island', id: null })`);
        await sleep(500);
        return { c, s1 };
      };
      const box4 = (r) => r && { x: r.x, y: r.y, width: r.width, height: r.height };
      const rows = [];
      for (const d of ds.slice(0, 2)) {
        await pickSize({ action: 'moveTo', value: d.id });
        for (const p of ['chica', 'normal', 'grande', 'full']) {
          const b0 = (await js('__t.scene()')).bakes, gb = await js('__t.geometry()');
          const { c, s1 } = await pickSize({ action: 'size', value: p });
          const sn = await fromMain(), r = reconcile(sn.layout, ds, ds[0].id), g = await js('__t.geometry()'), i = await js('__t.scene()');
          const want = wants(s1).at(-1), size = sn.ui.villagerSize;
          const box = box4(islandBox(r.display, r.place, need0, { figureH, size }));
          const abs = want && { x: want.x + g.island.x, y: want.y + g.island.y, width: g.island.width, height: g.island.height };
          // the scene's S = its fit ladder's over the town's two needs (stream w: a small town's box is the town itself), in
          // what the open panel leaves of the box (stream s: a full vertical's auto panel reaches down to the town's top)
          const sx = sceneBox(g, !!(await js('__t.panel()'))?.open);
          const sb = { boxW: sx.width, boxH: sx.height, scaleFactor: i.dpr, figureH, size };
          const ps = need0.fullW ? ladderFit(sb, { w: need0.fullW, h: need0.fullH }, () => ({ w: need0.minW, h: need0.minH })) : pickScale({ ...sb, need: need0 });
          // one bake per box size change; a town that is its own box in two presets keeps it (no change, no bake)
          const changed = gb.island.width !== g.island.width || gb.island.height !== g.island.height || p === 'full' || gb.full;
          rows.push({ d: d.id, p, chosen: c?.value, placed: r.place.preset, island: abs, box, S: i.S, pickS: ps.S, tiny: i.tiny, bakes: i.bakes - b0, wantBakes: changed ? 1 : 0, mode: ov.mode() });
        }
      }
      const okRow = (x) => x.chosen === x.p && x.placed === x.p && q(x.island) === q(x.box) && x.S === x.pickS && !x.tiny && x.bakes === x.wantBakes && x.mode === (x.p === 'full' ? 'window' : 'overlay');
      await sleep(1000); // no loop stays running after the last pop
      const f1 = await js('__t.frames()'); await sleep(1000);
      const f2 = await js('__t.frames()');
      check(rows.length === 8 && rows.every(okRow) && f2 === f1, 'size-presets', { bad: rows.filter((x) => !okRow(x)), rows: rows.length, framesAfter: [f1, f2] });
      check(rows.every((x) => x.bakes === x.wantBakes), 'resize-one-bake', rows.map((x) => `${x.d}:${x.p}=${x.bakes}/${x.wantBakes}`));

      // full from the menu is window mode, by the logged setters (AUTO never makes them); back to Normal is overlay
      const s1 = Date.now();
      await pickSize({ action: 'size', value: 'normal' });
      const toOverlay = lines(s1);
      await pickSize({ action: 'size', value: 'full' });
      const toWindow = lines(s1).slice(toOverlay.length);
      await pickSize({ action: 'size', value: 'normal' });
      // (ignore 0 only when the pointer had left it at 1: deduped)
      const four = ['alwaysOnTop 0 auto-skip', 'focusable 1 auto-skip', 'minimizable 1'];
      check(toOverlay.includes('mode overlay') && toWindow.includes('mode window through') && four.every((x) => toWindow.includes(x)) && ov.mode() === 'overlay' && !win.isFocusable() && !win.isAlwaysOnTop(),
        'full-is-window-mode', { toWindow: toWindow.filter((l) => /^(mode|alwaysOnTop|ignore|focusable|skipTaskbar|minimizable) /.test(l)) });

      // each monitor keeps its own size: Grande on 1, display 2 keeps what it had, back on 1 it is Grande again
      await pickSize({ action: 'moveTo', value: ds[0].id });
      await pickSize({ action: 'size', value: 'grande' });
      const onA = (await fromMain()).layout;
      const bHad = onA.places[String(ds[1].id)]?.preset;
      await pickSize({ action: 'moveTo', value: ds[1].id });
      const onB = (await fromMain()).layout;
      await pickSize({ action: 'moveTo', value: ds[0].id });
      const backA = (await fromMain()).layout;
      check(onA.places[String(ds[0].id)].preset === 'grande' && onB.display === String(ds[1].id) && onB.places[onB.display].preset === bHad && bHad === 'normal'
        && backA.display === String(ds[0].id) && backA.places[backA.display].preset === 'grande', 'size-per-monitor',
      { a: onA.places[String(ds[0].id)], b: onB.places[onB.display], backA: backA.places[backA.display] });

      // Ctrl+wheel over the island (display 2: its window fits the real screen): one step per 200 ms, both ways
      await pickSize({ action: 'moveTo', value: ds[1].id });
      // the island's left quarter: the open panel covers its right half (a column over it on landscape Normal)
      // (the island moves and resizes with each step: the point is taken again)
      const quarter = () => js(`(() => { const r = __t.idoc.getElementById('scene').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 4), y: Math.round(r.y + r.height / 2) }; })()`);
      const wheel = (p, dy) => ev({ type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY: dy, modifiers: ['control'], canScroll: true });
      const presetNow = async () => { const l = (await fromMain()).layout; return l.places[l.display].preset; };
      const w0 = await presetNow(), p0 = await quarter();
      wheel(p0, -120); wheel(p0, -120); await sleep(500); // two notches inside 200 ms: one step
      const w1 = await presetNow(), p1 = await quarter();
      wheel(p1, 120); await sleep(500);
      const w2 = await presetNow();
      check(w0 === 'normal' && w1 !== w0 && ['chica', 'grande'].includes(w1) && w2 === w0, 'size-wheel', { before: w0, afterTwoNotches: w1, back: w2, at: [p0, p1] });

      // the four presets on both orientations, for the visual gate (shown to the author); on each, the two longest tips as a
      // plate (tips.place's path): tip-fit-presets = clear of the town, inside the box, at most 2 lines (plateFit). Not on
      // Full: window mode, the scene paints the whole window
      const fitAt = {};
      for (const d of ds.slice(0, 2)) {
        await pickSize({ action: 'moveTo', value: d.id });
        for (const p of ['chica', 'normal', 'grande', 'full']) {
          const name = `${d.id === ds[0].id ? 'vertical' : 'landscape'}-${p}`;
          await pickSize({ action: 'size', value: p }); await sleep(300); await shot(`27a-${name}`, 'geo');
          for (const id of p === 'full' ? [] : ['first-hide', 'first-terminal']) { // full = window mode: the scene fills the window, a plate is a HUD over it
            await js(`__t.plate(__t.tipText(${q(id)}), 1000)`); await sleep(150);
            const f = await plateFit('#plate');
            fitAt[`${name} ${id}`] = { ok: fits(f, id === 'first-hide' ? 3 : 2), lines: f.lines, gap: f.gap, clear: f.clear, covered: f.covered, inBox: f.inBox, box: `${f.box.width}x${f.box.height}` };
          }
          if (p !== 'full') await sleep(1000); // the plate gone before the next shot
        }
        await pickSize({ action: 'size', value: 'normal' });
      }
      check(Object.values(fitAt).every((f) => f.ok), 'tip-fit-presets', fitAt);

      // feedback item 5 (stream w): no empty space between the open panel and the town. Each preset on both orientations,
      // the panel open at its own size: the gap between the panel's rect and what the town draws (its client rect), along
      // the axis that separates them, is the panel's GAP (8) at most, plus a px of rounding. gap-<orientation>-<preset>.png
      // A fake display at another scale than the real screen draws the town at the screen's (smaller or bigger than the box
      // main sized for it): there the gap is to the island's box. Full vertical: the auto panel comes down to the town's top but
      // never under a usable terminal (placement.panelRect: a tall town is cut there and pans): measured, not asserted
      const gaps = {}, sep = (pr, t) => t && Math.round(Math.max(pr.x - (t.x + t.width), t.x - (pr.x + pr.width), pr.y - (t.y + t.height), t.y - (pr.y + pr.height)));
      for (const d of ds.slice(0, 2)) {
        await pickSize({ action: 'moveTo', value: d.id });
        for (const p of ['chica', 'normal', 'grande', 'full']) {
          await pickSize({ action: 'size', value: p });
          await js('__t.panel(true)'); await sleep(900); // the panel's drawer, the town's refit and its slide
          const g = await js('__t.geometry()'), sc = await js('__t.scene()'), t = sc.client.town, pr = g.panel, same = Math.abs(sc.dpr - g.scaleFactor) < 0.01;
          const name = `${d.id === ds[0].id ? 'vertical' : 'landscape'}-${p}`;
          await shot(`gap-${name}`, 'geo');
          gaps[name] = { gap: sep(pr, same || g.full ? t : g.island), toTown: sep(pr, t), sameScale: same, side: g.side, over: g.over, panel: pr, town: t && Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v)])), island: g.island };
        }
        await pickSize({ action: 'size', value: 'normal' });
      }
      log(`auto gaps ${q(Object.fromEntries(Object.entries(gaps).map(([k, v]) => [k, v.toTown])))}`);
      check(Object.entries(gaps).every(([k, x]) => k === 'vertical-full' || (x.gap !== null && x.gap >= 0 && x.gap <= 9)), 'panel-tight', gaps);
      await pickSize({ action: 'resetPlace' });
    }

    // ---- Task 27b: the island's custom size, on display 2 (its work area fits the real screen; dock top: the free edges
    // are bottom, left and right). By menu: the frame, the window over the work area, a guide and a plate while
    // dragging, one bake on release, a release 8 px from Normal stores Normal, Esc leaves. Directly: the band waits ----
    {
      const viaMenu = async (choice) => { menuQueue.push(choice); await js(`window.api.invoke('menu', { target: 'island', id: null })`); await sleep(500); };
      await viaMenu({ action: 'moveTo', value: ds[1].id });
      await js(`window.api.invoke('setPlace', { docked: true, x: null, y: null, preset: 'normal' })`);
      await js('__t.panel(false)'); await sleep(500);
      const s1 = Date.now();
      menuQueue.push({ action: 'frame' }); await js(`__t.menu('island', null)`); await sleep(500); // a renderer action: the real path
      const fr0 = await js('__t.frame()'), wantF = wants(s1).at(-1);
      const shown = await js(`[...__t.idoc.querySelectorAll('.fgrip')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.dataset.edge)`);
      await shot('27b-frame', 'geo');
      const gripAt = (edge) => js(`(() => { const r = document.querySelector('.fgrip[data-edge=${edge}]').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      // The window spans the real primary's work area while framing and forwards the REAL mouse's moves (forward: true):
      // a person moving it over the screen steers a captured drag. So no pauses inside the drag, the plate is read right
      // after the moves, and the last move is sent again just before the release (the drag stores its last move)
      const dragGrip = async (edge, dx, dy, name) => {
        const p = await gripAt(edge), b0 = (await js('__t.scene()')).bakes;
        // screen coords too: the grip tells a real move from a still pointer by them (the window doesn't move while framing)
        const cb = win.getContentBounds(), at = (x, y) => ({ x, y, globalX: Math.round(cb.x + x), globalY: Math.round(cb.y + y) });
        const to = (k) => ev({ type: 'mouseMove', ...at(p.x + (dx * k) / 6, p.y + (dy * k) / 6), button: 'left', modifiers: ['leftButtonDown'] });
        ev({ type: 'mouseDown', ...at(p.x, p.y), button: 'left', clickCount: 1 });
        for (let k = 1; k <= 6; k++) to(k);
        const read = () => js(`({ guide: getComputedStyle(__t.idoc.getElementById('frame-guide')).display, plate: __t.idoc.getElementById('frame-plate').textContent })`);
        let during = await read(), was = null;
        for (let i = 0; i < 25 && (during.guide !== 'block' || q(during) !== q(was)); i++) { await sleep(20); was = during; during = await read(); } // the moves land
        if (name) await shot(name, 'geo');
        to(6);
        ev({ type: 'mouseUp', ...at(p.x + dx, p.y + dy), button: 'left', clickCount: 1 });
        await sleep(800);
        const sn = await fromMain();
        return { during, place: sn.layout.places[sn.layout.display], bakes: (await js('__t.scene()')).bakes - b0, frame: await js('__t.frame()') };
      };
      const a = await dragGrip('left', -40, 0, '27b-drag');
      check(fr0.menu && fr0.expanded && q(wantF) === q(ds[1].workArea) && q(shown) === q(['bottom', 'left', 'right']) && a.during.guide === 'block' && /^\d+ %$/.test(a.during.plate)
        && a.place.preset === null && Math.abs(a.place.w * ds[1].workArea.width - 904) <= 1 && a.place.x === null && a.bakes === 1 && a.frame.menu && a.frame.expanded,
      'frame-release-one-bake', { entered: fr0, want: wantF, shown, ...a });
      const b = await dragGrip('left', 32, 0); // 904 wide -> 872: 8 px from Normal's 864
      check(b.place.preset === 'normal' && b.during.plate === 'Normal' && b.bakes === 1, 'frame-snaps-to-preset', b);
      const st = await dragGrip('left', 0, 0); // a press and release on the grip that never moves: nothing stored
      check(st.bakes === 0 && q(st.place) === q(b.place) && st.during.guide !== 'block', 'frame-still-click', st);
      const s2 = Date.now();
      press('Escape'); await sleep(500);
      const out = await js('__t.frame()'), wantOut = wants(s2).at(-1), eOut = await expected(need0);
      check(!out.menu && !out.expanded && !!wantOut && q(wantOut) === q(eOut) && !(await js(`__t.idoc.body.classList.contains('framing')`))
        && !lines(s2).some((l) => l.startsWith('input ') && l.endsWith(' "\\u001b"')), 'frame-leave', { frame: out, want: wantOut, expected: eOut });

      // direct: resting on the left edge's 6 px band shows its grip only after 150 ms; before that the point isn't ours.
      // Stream w: the box is the town, so the band point is one where nothing is drawn (never the town's own edge)
      const g = await js('__t.geometry()');
      let band = { x: g.island.x + 2, y: g.island.y + Math.round(g.island.height / 2) };
      for (let y = g.island.y + 8; y < g.island.y + g.island.height - 8; y += 4) if (!(await js(`__t.hitAt(${band.x}, ${y})`))) { band = { x: band.x, y }; break; }
      const clear = await js('__t.clear()');
      if (clear) { ev({ type: 'mouseMove', x: clear.x, y: clear.y }); await sleep(300); }
      ev({ type: 'mouseMove', x: band.x, y: band.y }); await sleep(50);
      const early = { at: await js(`__t.decideAt(${band.x}, ${band.y})`), frame: await js('__t.frame()') };
      await sleep(300);
      const late = { at: await js(`__t.decideAt(${band.x}, ${band.y})`), frame: await js('__t.frame()') };
      const mid = { x: g.island.x + Math.round(g.island.width / 2), y: band.y }; // no band there
      ev({ type: 'mouseMove', x: mid.x, y: mid.y }); await sleep(300);
      const gone = await js('__t.frame()');
      check(early.at?.zone !== 'frame' && !early.frame.armed && late.at?.zone === 'frame' && late.at.on === true && late.frame.armed === 'left' && !gone.armed,
        'edge-band-waits', { band, early, late, after: gone });
      // a still click on the armed band (the real-mouse bug, 0.2.0): the window grows to the work area under the pointer, so
      // the same window-relative point is another screen point; the press's screen coords stay. Nothing may be stored
      {
        ev({ type: 'mouseMove', x: band.x, y: band.y }); await sleep(300);
        const armed = await js('__t.frame()'), p0 = (await fromMain()).layout, b0 = (await js('__t.scene()')).bakes;
        const cb = win.getContentBounds(), gx = Math.round(cb.x + band.x), gy = Math.round(cb.y + band.y);
        ev({ type: 'mouseDown', x: band.x, y: band.y, globalX: gx, globalY: gy, button: 'left', clickCount: 1 });
        await sleep(120); // the frame's geometry lands meanwhile: the window is the work area now
        ev({ type: 'mouseMove', x: band.x, y: band.y, globalX: gx, globalY: gy, button: 'left', modifiers: ['leftButtonDown'] });
        await sleep(50);
        ev({ type: 'mouseUp', x: band.x, y: band.y, globalX: gx, globalY: gy, button: 'left', clickCount: 1 });
        await sleep(800);
        const p1 = (await fromMain()).layout, bakes = (await js('__t.scene()')).bakes - b0;
        // the place only: the window grows and shrinks around the press (two bakes, the frame's own), nothing is stored
        check(armed.armed === 'left' && q(p1.places[p1.display]) === q(p0.places[p0.display]), 'frame-still-click-direct',
          { armed: armed.armed, before: p0.places[p0.display], after: p1.places[p1.display], bakes });
      }
      await viaMenu({ action: 'resetPlace' });
    }

    // ---- Task 28a: "traer Villagent". AUTO registers no hotkey: the driver calls its handler. Two shells, both attn
    // (main's own records, through its commit path): closed -> open on the oldest one; open without focus -> focus (and
    // that one again); open with focus (the driver's stand-in) -> close ----
    {
      const g1 = (await fromMain()).groups[0]?.id ?? null;
      const mk = async () => (await js(`__t.create(${q({ group: g1, cwd: SANDBOX, kind: 'shell' })})`))?.terminal?.id;
      const a = await mk(), b = await mk();
      await js('__t.panel(false)'); await js('__t.fakeFocus(false)'); await sleep(300);
      fakeState(a, 'attn'); await sleep(50); fakeState(b, 'attn'); await sleep(200); // a is the oldest
      const s1 = Date.now();
      const step = async () => { summon(); await sleep(700); return { panel: await js('__t.panel()'), active: await active(), focus: await focusOk(), cache: panelCache() }; };
      const c1 = await step();
      const c2 = await step();
      await js('__t.fakeFocus(true)'); await sleep(200);
      const c3 = await step();
      fakeState(a, 'idle'); fakeState(b, 'idle'); await sleep(200);
      const c4 = await step(); // nobody waits: focused, it closes
      await js('__t.fakeFocus(null)');
      const sl = lines(s1).filter((l) => l.startsWith('summon '));
      // r1: closed -> the oldest attn; open, another attn -> that one (unfocused and focused alike); none -> close
      check(c1.panel.open && c1.active === a && c2.panel.open && c2.active === b && c3.panel.open && c3.active === a && !c4.panel.open && !c4.cache.open
        && q(sl) === q([`summon hotkey open:${a}`, `summon hotkey open:${b}`, `summon hotkey open:${a}`, 'summon hotkey close']), 'summon-cycle', { a, b, c1, c2, c3, c4, log: sl });
      check(c1.focus && c2.focus, 'panel-focus-hotkey', { opened: c1.focus, refocused: c2.focus });
      fakeState(a, 'idle'); fakeState(b, 'idle');
      await sleep(400);

      // ---- Task 28b: the tray (AUTO makes none: tray = what it would show) follows the pending count; the attn
      // notification fires only while the island is hidden from the tray (AUTO counts it, never shows one) ----
      const seen = () => ({ face: tray.face, tooltip: tray.tooltip, first: tray.menu[0]?.key });
      const none0 = seen();
      fakeState(a, 'attn'); await sleep(600);
      const one = seen();
      fakeState(a, 'idle'); await sleep(600);
      const none = seen();
      check(none0.face === 'normal' && one.face === 'count' && one.tooltip === 'Villagent · 1 pendiente' && none.face === 'normal' && none.tooltip === 'Villagent',
        'tray-count', { before: none0, one, none });
      const n0 = notified();
      fakeState(b, 'attn'); await sleep(300);
      const visible = notified() - n0;
      fakeState(b, 'idle');
      setHidden('tray', true); await sleep(300);
      fakeState(a, 'attn'); await sleep(1300); // stream s: a burst waits 800 ms for one grouped toast
      const hidden = { count: notified() - n0, menu: seen().first, reasons: await js('__t.vis()') };
      setHidden('tray', false); await sleep(300);
      const shown = seen().first;
      check(visible === 0 && hidden.count === 1 && hidden.menu === 'tray.show' && shown === 'tray.hide' && lines(T0).some((l) => l === `notify ${a}`),
        'notify-only-when-hidden', { visible, hidden, shown });
      // the faces for the visual gate: tray-<face>-<px>.png in the log dir (normal, 2 and 10 pending, muted)
      for (const [n, muted, name] of [[0, false, 'normal'], [2, false, 'count2'], [10, false, 'count10'], [0, true, 'muted']]) {
        const f = await js(`__t.trayFace(${n}, ${muted})`);
        for (const [px, url] of Object.entries(f.images)) fs.writeFileSync(path.join(logDir, `tray-${name}-${px}.png`), nativeImage.createFromDataURL(url).toPNG());
      }
      fakeState(a, 'idle');
      for (const id of [a, b]) await js(`__t.close(${q(id)})`);
      await sleep(300);
    }

    // ---- Task 23b: confirm is async in main; the driver's canned answers ----
    const g1 = (await fromMain()).groups[0]?.id ?? null;
    const made = await js(`__t.create(${q({ group: g1, cwd: SANDBOX, kind: 'shell' })})`);
    const id = made?.terminal?.id;
    await js(`__t.fakeState(${q({ id, kind: 'shell', state: 'working', tool: 'Bash', error: null, since: Date.now(), alive: true })})`);
    t0 = Date.now();
    confirmQueue.push(false);
    await js(`__t.close(${q(id)})`); await sleep(300);
    const kept = (await fromMain()).terminals.some((x) => x.id === id);
    confirmQueue.push(true);
    await js(`__t.close(${q(id)})`); await sleep(500);
    const gone = !(await fromMain()).terminals.some((x) => x.id === id);
    const cl = lines(t0).filter((l) => l.startsWith('confirm '));
    check(!!id && kept && gone && q(cl) === q(['confirm confirm.close false', 'confirm confirm.close true']), 'confirm-async', { id, kept, gone, log: cl });
    completed = true;
  }

  // ---- shots phase (ALDEA_AUTO_PHASE=shots, Task 27a's visual gate): the author's town (sceneSeed) at each preset on the
  // vertical and the landscape fake display, the panel open; shots-<orientation>-<preset>.png in the log dir. Plus
  // shots-town-whole: at Normal the town is whole (no crop, no pan) and the panel beside it on both ----
  async function phaseShots() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ds = fakeDisplays(process.env.ALDEA_FAKE_DISPLAY || GEO_DISPLAYS);
    const pick = async (choice) => { menuQueue.push(choice); await js(`window.api.invoke('menu', { target: 'island', id: null })`); await sleep(600); };
    const whole = [];
    for (const d of ds.slice(0, 2)) {
      const o = d.workArea.height > d.workArea.width ? 'vertical' : 'landscape';
      await pick({ action: 'moveTo', value: d.id });
      for (const p of ['chica', 'normal', 'grande', 'full']) {
        await pick({ action: 'size', value: p });
        await js('__t.panel(true)');
        await sleep(1500); // the villagers walk to their new places
        // the panel leaves the town alone at Normal: it never meets the island and the scene's box is the island. (Since
        // stream v a vertical panel is anchored at the far edge, `over`, so its grip can grow it over the town; at its auto
        // height it still stays in the room above)
        if (p === 'normal') {
          const g = await js('__t.geometry()'), i = await js('__t.scene()'), a = g.island, b = g.panel;
          const meets = b.x < a.x + a.width && a.x < b.x + b.width && b.y < a.y + a.height && a.y < b.y + b.height;
          const box = i.box, at = { x: a.x - g.area.x, y: a.y - g.area.y, w: a.width, h: a.height }; // work-area coords: no page scroll
          const boxIsIsland = !!box && ['x', 'y', 'w', 'h'].every((k) => Math.abs(box[k] - at[k]) < 1);
          whole.push({ o, side: g.side, over: g.over, meets, boxIsIsland, S: i.S, crop: i.crop, pan: i.pan, tiny: i.tiny });
        }
        await shot(`${o}-${p}`, 'shots');
      }
    }
    check(whole.length === 2 && whole.every((x) => !x.meets && x.boxIsIsland && !x.crop && !x.pan && !x.tiny), 'shots-town-whole', whole);
    await pick({ action: 'resetPlace' });
    completed = true;
  }

  // ---- gate phase (ALDEA_AUTO_PHASE=gate, Task 69's visual gate): see the header. Shots only, no verdict but gate-done
  // (and village-debug-clean with ALDEA_VILLAGE_DEBUG=1, as in every phase) ----
  async function phaseGate() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ds = fakeDisplays(process.env.ALDEA_FAKE_DISPLAY || GEO_DISPLAYS), done = [];
    const orient = (d) => (d.workArea.height > d.workArea.width ? 'vertical' : 'landscape');
    const pick = async (choice) => { menuQueue.push(choice); await js(`window.api.invoke('menu', { target: 'island', id: null })`); await sleep(600); };
    const place = async (p) => { await js(`window.api.invoke('setPlace', ${q(p)})`); await sleep(1500); };
    const png = (name, url) => { if (url) { fs.writeFileSync(path.join(logDir, `gate-${name}.png`), Buffer.from(url.split(',')[1], 'base64')); done.push(name); } };
    const cap = async (name) => { await shot(name, 'gate'); done.push(name); };
    const info = async () => { const i = await js('__t.scene()'); return { S: i.S, W: i.W, H: i.H, crop: i.crop, pan: i.pan, need: i.need }; };
    const facts = {};
    const land = ds.find((d) => orient(d) === 'landscape'), vert = ds.find((d) => orient(d) === 'vertical');
    // Step 3, the landscape question: the author's 9 at Normal on the landscape display, then box shapes (fractions of the work
    // area): the corner on the other side, the box centered, a full-width band
    if (land) {
      await pick({ action: 'moveTo', value: land.id });
      const shapes = [['normal', { docked: true, x: null, preset: 'normal' }], ['corner-left', { docked: true, x: 0, preset: 'normal' }],
        ['centered', { docked: true, x: Math.round((land.workArea.width - Math.round(land.workArea.width * 0.45)) / 2), preset: 'normal' }],
        ['band', { docked: true, x: 0, preset: null, w: 1, h: 0.85 }]];
      for (const [name, p] of shapes) {
        await place(p);
        for (const open of [true, false]) { await js(`__t.panel(${open})`); await sleep(900); await cap(`landscape-${name}-${open ? 'open' : 'closed'}`); }
        facts[`landscape-${name}`] = { ...(await info()), geometry: (({ island, panel, side, over }) => ({ island, panel, side, over }))(await js('__t.geometry()')) };
      }
      await place({ docked: true, x: null, preset: 'normal' });
    }
    // stream m: full screen with the panel open, on each display: the town fits the rect the panel leaves (what it draws
    // never under the panel), the whole window again once it closes; a villager's pixel still switches the panel to it,
    // and the panel's own pixels never reach the scene. Shots gate-full-<orientation>-<closed|open>.png
    {
      const ids = (await fromMain()).terminals.map((t) => t.id); // seed order = Aldea order
      const meet = (a, b, e = 0) => !!a && !!b && a.x < b.x + b.width - e && b.x < a.x + a.width - e && a.y < b.y + b.height - e && b.y < a.y + a.height - e;
      // the renderer's boxes sit on whole device px (layout.js rect: up to half a device px off main's DIP): a DOM box
      // against main's geometry overlaps only past that half pixel
      const snapE = 0.5 / (await js('devicePixelRatio')) + 0.01;
      const clip = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y }; };
      const fitNow = async () => { const i = await js('__t.scene()'); return { S: i.S, W: i.W, H: i.H, crop: i.crop, pan: i.pan, town: i.client?.town ?? null, box: i.client?.box ?? null }; };
      const near = (a, b) => !!a && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1);
      // stream u (the owner's decision): full screen draws nothing outside the island and a click there is not ours. Panel
      // closed: a grid over the window, every point past what the town draws (client.town, the island and every sprite past
      // it) and inside the real viewport is alpha 0 on the canvas AND in the window's own capture (the page and the scene
      // paint no fill); one such point is not ours by the hit rule, main ignores the mouse there (after a move from island
      // ground: ignore 0, then ignore 1), the window has WS_EX_TRANSPARENT (Windows sends that click to what is behind),
      // and a press there switches nothing and opens nothing (the window's edge bands are the size frame's: not tested here)
      async function fullClear(o, closed) {
        const view = await js('({ w: innerWidth, h: innerHeight })'), t = closed.town, pts = [];
        const past = (x, y) => !t || !(x >= t.x - 1 && x < t.x + t.width + 1 && y >= t.y - 1 && y < t.y + t.height + 1);
        for (let gy = 0; gy < 12; gy++) for (let gx = 0; gx < 12; gx++) {
          const x = Math.round(4 + ((view.w - 9) * gx) / 11), y = Math.round(4 + ((view.h - 9) * gy) / 11);
          if (past(x, y)) pts.push({ x, y });
        }
        const canvas = await js(`[${pts.map((pt) => `__t.alphaAt(${pt.x}, ${pt.y})`)}]`);
        const img = await wc.capturePage(), bmp = img.toBitmap(), sz = img.getSize(), k = sz.width / win.getContentBounds().width;
        const capA = pts.map((pt) => { const px = Math.min(sz.width - 1, Math.round(pt.x * k)), py = Math.min(sz.height - 1, Math.round(pt.y * k)); return bmp[(py * sz.width + px) * 4 + 3]; });
        const badCanvas = pts.filter((_, i) => canvas[i] !== 0 && canvas[i] !== null), badCap = pts.filter((_, i) => capA[i] !== 0);
        // the press point keeps clear of the window's 6 px edge bands (a size grip shows there after 150 ms of rest: resize.js)
        const inner = (pt) => pt.x >= 24 && pt.y >= 24 && pt.x <= view.w - 24 && pt.y <= view.h - 24;
        const clearPt = pts.find((pt, i) => canvas[i] === 0 && inner(pt)) ?? null, isl = await js('__t.island()');
        const ignores = (from) => since(from).map((l) => l.split(' ').slice(1).join(' ')).filter((l) => /^ignore /.test(l));
        let decide = null, ign = [], ex = 0, after = null;
        const before = { active: await js('__t.active()'), open: (await js('__t.panel()')).open };
        if (clearPt && isl) {
          decide = await js(`__t.decideAt(${clearPt.x}, ${clearPt.y})`);
          ev({ type: 'mouseMove', x: isl.x, y: isl.y }); await sleep(150);
          const t0 = Date.now();
          ev({ type: 'mouseMove', x: isl.x + 1, y: isl.y }); await sleep(100); // a known start: ours
          ev({ type: 'mouseMove', x: clearPt.x, y: clearPt.y }); await sleep(250);
          ign = ignores(t0); ex = win32.exStyle(win32.handle(win)) ?? 0;
          ev({ type: 'mouseDown', x: clearPt.x, y: clearPt.y, button: 'left', clickCount: 1 });
          ev({ type: 'mouseUp', x: clearPt.x, y: clearPt.y, button: 'left', clickCount: 1 }); await sleep(300);
          after = { active: await js('__t.active()'), open: (await js('__t.panel()')).open };
        }
        const r = { mode: ov.mode(), points: pts.length, badCanvas, badCap, capture: `${sz.width}x${sz.height}`, clearPt, decide, ignore: ign, exStyle: `0x${(ex >>> 0).toString(16)}`, before, after, town: t, view };
        check(ov.mode() === 'window' && pts.length >= 8 && !badCanvas.length && !badCap.length && !!clearPt && decide?.on === false && decide.sceneHit === null
          && ign.at(-1) === 'ignore 1' && !!(ex & 0x20) && isDeepStrictEqual(before, after), `full-clear-${o}`, r);
        return r;
      }
      for (const d of [land, vert].filter(Boolean)) {
        const o = orient(d);
        await pick({ action: 'moveTo', value: d.id });
        await pick({ action: 'size', value: 'full' });
        await js('__t.panel(false)'); await sleep(900);
        const closed = await fitNow(), island = (await js('__t.geometry()'))?.island;
        await cap(`full-${o}-closed`);
        facts[`full-clear-${o}`] = await fullClear(o, closed);
        await js('__t.panel(true)'); await sleep(900);
        const p = (await js('__t.panel()')).rect, open = await fitNow(), gOpen = await js('__t.geometry()');
        await cap(`full-${o}-open`);
        // stream r (Facu, 2026-11-27): vertical, the panel lowers so the town fits whole below it (no pan), never under
        // the smallest usable panel; landscape keeps its column as it was (the biggest one, h 1)
        const pmin = termMin((await fromMain()).ui.fontSize, gOpen.scaleFactor), inBox = open.town && open.box && near(clip(open.town, open.box), open.town);
        if (o === 'vertical') check(!open.pan && inBox && gOpen.panel.height >= pmin && gOpen.panel.height < gOpen.panelMax.height, 'full-fit-vertical', { panel: gOpen.panel, panelMax: gOpen.panelMax, pmin, open });
        else check(near(gOpen.panel, gOpen.panelMax), 'full-fit-landscape-same', { panel: gOpen.panel, panelMax: gOpen.panelMax });
        const seen = open.town && open.box && clip(open.town, open.box), bx = open.box;
        // stream u: nothing drawn around the island: a box corner past what the town draws is alpha 0 on the canvas
        const corners = bx ? await js(`[${[[bx.x + 4, bx.y + 4], [bx.x + bx.width - 5, bx.y + 4], [bx.x + 4, bx.y + bx.height - 5], [bx.x + bx.width - 5, bx.y + bx.height - 5]].map(([x, y]) => `__t.alphaAt(${Math.round(x)}, ${Math.round(y)})`)}]`) : [];
        // a villager that isn't the active one, on a pixel where the window's own hit test finds it (the panel is on top:
        // under it, the zone is the panel's; villagers wander: until one stands clear). The fake display's window is cut to
        // the real screen (main.js target(): a 1488 DIP vertical on a 912 DIP notebook at 150 %): a point past the real
        // viewport has no element under it, so only points inside it count, and the cut is reported
        let target = null, offView = 0, inView = 0;
        const view = await js('({ w: innerWidth, h: innerHeight })'), cutWin = view.h < Math.round(gOpen.island?.height ?? 0) || view.w < Math.round(gOpen.island?.width ?? 0);
        for (let k = 0; k < 50 && !target; k++) {
          const act = await js('__t.active()');
          offView = 0; inView = 0;
          for (const [i, id] of ids.entries()) {
            const pt = id !== act && (await js(`__t.villager(${i})`));
            if (pt && (pt.x < 0 || pt.y < 0 || pt.x >= view.w || pt.y >= view.h)) { offView++; continue; }
            if (pt) inView++;
            if (pt && (await js(`__t.decideAt(${pt.x}, ${pt.y})`))?.sceneHit?.id === id) { target = { id, pt }; break; }
          }
          if (!target) await sleep(100);
        }
        let clicked = false;
        if (target) {
          ev({ type: 'mouseDown', x: target.pt.x, y: target.pt.y, button: 'left', clickCount: 1 });
          ev({ type: 'mouseUp', x: target.pt.x, y: target.pt.y, button: 'left', clickCount: 1 });
          clicked = await waitFor(`__t.active() === ${q(target.id)} && __t.panel().open`, 3000);
        }
        const mid = { x: Math.round(p.x + p.width / 2), y: Math.round(p.y + p.height / 2) };
        const onPanel = await js(`__t.decideAt(${mid.x}, ${mid.y})`), sceneThere = await js(`__t.hitAt(${mid.x}, ${mid.y})`);
        await js('__t.panel(false)'); await sleep(900);
        const back = await fitNow();
        facts[`full-${o}`] = { closed, open, back, panel: p, island };
        const cornerPts = bx ? [[bx.x + 4, bx.y + 4], [bx.x + bx.width - 5, bx.y + 4], [bx.x + 4, bx.y + bx.height - 5], [bx.x + bx.width - 5, bx.y + bx.height - 5]] : [];
        const pastTown = cornerPts.map(([x, y]) => !!open.town && !(x >= open.town.x && x < open.town.x + open.town.width && y >= open.town.y && y < open.town.y + open.town.height));
        check(!!seen && seen.width > 0 && seen.height > 0 && !meet(seen, p, snapE) && !meet(open.box, p, snapE) && corners.length === 4 && pastTown.some(Boolean) && corners.every((x, i) => !pastTown[i] || x === 0),
          `full-panel-free-${o}`, { town: open.town, box: open.box, panel: p, S: open.S, crop: open.crop, pan: open.pan, corners, pastTown });
        check(near(closed.box, island) && near(back.box, island) && back.S === closed.S && back.W === closed.W && back.H === closed.H && near(back.town, closed.town),
          `full-panel-back-${o}`, { island, closed, back });
        // KNOWN only when the real window is shorter (or narrower) than the fake display's and every villager stood past it:
        // nothing on this screen to click (on a screen that holds the fake display whole the check always runs)
        const unreachable = !target && cutWin && offView > 0 && !inView;
        check(unreachable ? 'KNOWN' : clicked && onPanel?.zone === 'panel' && sceneThere === null, `full-panel-click-${o}`,
          { target, clicked, onPanel, sceneThere, ...(unreachable && { why: 'the fake display is cut to this screen: every villager stands past the real window', view, island: gOpen.island, town: open.town, offView }) });
      }
      // stream r: the panel's size per preset kind (vertical): a resize in Normal leaves full's town fit alone, a resize in
      // full leaves Normal's size alone; both back to the biggest (h 1) after
      if (vert) {
        const ph = async () => (await js('__t.geometry()')).panel.height, size = (h) => js(`window.api.invoke('setPlace', { panel: { h: ${h} } })`);
        await pick({ action: 'moveTo', value: vert.id });
        await place({ preset: 'full' }); await js('__t.panel(true)'); await sleep(600);
        const fullAuto = await ph();
        await place({ preset: 'normal' }); const normal0 = await ph();
        await size(0.5); await sleep(600); const normalHalf = await ph();
        await place({ preset: 'full' }); const fullAfter = await ph();
        await size(0.5); await sleep(600); const fullHalf = await ph();
        await place({ preset: 'normal' }); const normalAfter = await ph();
        await size(1); await place({ preset: 'full' }); await size(1); await sleep(600); const fullBack = await ph();
        const r = { fullAuto, normal0, normalHalf, fullAfter, fullHalf, normalAfter, fullBack };
        check(normalHalf < normal0 && fullAfter === fullAuto && fullHalf !== fullAuto && normalAfter === normalHalf && fullBack === fullAuto, 'panel-per-kind', r);
        await js('__t.panel(false)'); await sleep(600);
      }
      await place({ docked: true, x: null, preset: 'normal' });
    }
    // item c: the bubbles on the real overlay (Normal, the panel closed): "!" over a roof, over grass and by a hall, a ✓, a ✗
    {
      const ids = (await fromMain()).terminals.map((t) => t.id);
      const rec = (id, state) => ({ id, kind: 'shell', state, tool: null, error: state === 'error' ? 'el proceso salió con código 1' : null, since: Date.now(), alive: true });
      for (const [i, st] of [[0, 'attn'], [3, 'attn'], [5, 'attn'], [6, 'listo'], [8, 'error']]) await js(`__t.fakeState(${q(rec(ids[i], st))})`);
      await js('__t.panel(false)'); await sleep(3000);
      await cap('markers');
      for (const i of [0, 3, 5, 6, 8]) await js(`__t.fakeState(${q(rec(ids[i], 'dormido'))})`);
      await sleep(1500);
    }
    // item a: the author's 9 at 3x, whole (the pan option crops it to a box)
    const need9 = (await js('__t.scene()')).need;
    png('facu-3x', await js(`__t.sceneAt(${3 * need9.w}, ${3 * need9.h}, 1)`));
    png('facu-2x', await js(`__t.sceneAt(${2 * need9.w}, ${2 * need9.h}, 1)`));
    // 8 groups x 3: four more groups, then terminals until each has 3 (motion off: each change stands at once)
    await js('__t.ui({ motion: false })');
    for (let i = 0; i < 4; i++) { await newGroupMenu(); await sleep(100); }
    let snap = await fromMain();
    for (const g of snap.groups) for (let n = snap.terminals.filter((t) => t.group === g.id).length; n < 3; n++) { await js(`__t.create({ group: ${q(g.id)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`); await sleep(250); }
    snap = await fromMain();
    for (const g of snap.groups) for (const t of snap.terminals.filter((x) => x.group === g.id).slice(3)) { await js(`__t.close(${q(t.id)})`); await sleep(150); } // Personal has 5
    await waitFor('__t.scene().villagers === 24', 15000);
    snap = await fromMain();
    const per = Object.fromEntries(snap.groups.map((g) => [g.name, snap.terminals.filter((t) => t.group === g.id).length]));
    await sleep(1500);
    for (const d of [vert, land].filter(Boolean)) {
      await pick({ action: 'moveTo', value: d.id });
      for (const p of ['chica', 'normal', 'grande']) {
        await pick({ action: 'size', value: p });
        await js('__t.panel(true)'); await sleep(1500);
        await cap(`8x3-${orient(d)}-${p}`);
        facts[`8x3-${orient(d)}-${p}`] = await info();
      }
    }
    // stream r: 8x3 in vertical full with the panel open (the panel lowers to the town's height; wider than the screen at
    // the floor scale, it pans sideways either way), then a need too tall for even the smallest panel (main's need faked:
    // the next change, the small town below, sends the real one again): the panel at its minimum, >= 12 rows, the town pans
    if (vert) {
      await pick({ action: 'moveTo', value: vert.id });
      await pick({ action: 'size', value: 'full' });
      await js('__t.panel(true)'); await sleep(1500);
      await cap('8x3-vertical-full-open');
      const g = await js('__t.geometry()'), pmin = termMin((await fromMain()).ui.fontSize, g.scaleFactor), f = await info();
      facts['8x3-vertical-full'] = { ...f, panel: g.panel, panelMax: g.panelMax, pmin };
      check(g.panel.height >= pmin && g.panel.height <= g.panelMax.height, 'full-fit-8x3', facts['8x3-vertical-full']);
      await js(`window.api.send('need', { minW: ${f.need?.w ?? 600}, minH: 2000 })`); await sleep(1500);
      const gt = await js('__t.geometry()'), ft = await info(), rows = (await js('__t.fit()'))?.rows ?? 0;
      await cap('tall-vertical-full-open');
      // the minimum holds 12 whole rows at fonts 12 and 18 too (the real xterm on this screen's scale), then back to 14
      const font0 = (await fromMain()).ui.fontSize, byFont = {};
      for (const font of [12, 18, font0]) {
        await js(`__t.setUi({ fontSize: ${font} })`); await sleep(1200);
        const h = (await js('__t.geometry()')).panel.height;
        byFont[font] = { h, min: termMin(font, gt.scaleFactor), rows: (await js('__t.fit()'))?.rows ?? 0 };
      }
      const dpr = await js('devicePixelRatio');
      // the town pans exactly when its own fit can't hold it in the box below the smallest panel (the faked need is main's
      // alone: the renderer's town is still the 8x3 one). At dpr 1.25 its 599 px at the floor scale overflow the 864 DIP
      // box sideways (1080 px), so it pans; at dpr 1.5 (1296 px) it fits whole and must not
      const fits = !!ft.need && ft.need.w <= ft.W && ft.need.h <= ft.H;
      check(gt.panel.height === pmin && rows >= 12 && ft.pan === !fits && Object.values(byFont).every((x) => x.h === x.min && x.rows >= 12),
        'full-fit-tall-min', { panel: gt.panel, pmin, rows, pan: ft.pan, fits, box: `${ft.W}x${ft.H}`, S: ft.S, need: ft.need, byFont, dpr, sf: gt.scaleFactor });
    }
    const need24 = (await js('__t.scene()')).need;
    png('8x3-town', await js(`__t.sceneAt(${2 * need24.w}, ${2 * need24.h}, 1)`));
    // stream p: Personal grows to 12 houses, its street crossed by a lane every 3-4 houses (gate-12-town.png), then back to 3
    for (let n = 3; n < 12; n++) { await js(`__t.create({ group: ${q(snap.groups[0].id)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`); await sleep(250); }
    const grew = await waitFor('__t.scene().villagers === 33', 15000);
    await sleep(1500);
    const at12 = await js('__t.scene()');
    png('12-town', await js(`__t.sceneAt(${2 * at12.need.w}, ${2 * at12.need.h}, 1)`));
    facts['12-town'] = { need: at12.need, lanes: at12.lanes };
    check(grew && at12.lanes >= 2, 'gate-lanes', { villagers: at12.villagers, lanes: at12.lanes });
    for (const t of (await fromMain()).terminals.filter((x) => !snap.terminals.some((s) => s.id === x.id))) { await js(`__t.close(${q(t.id)})`); await sleep(150); }
    await waitFor('__t.scene().villagers === 24', 15000);
    // item a: a small town (Personal's first 2 houses) in the big boxes, the panel closed
    const keep = snap.terminals.filter((t) => t.group === snap.groups[0].id).slice(0, 2).map((t) => t.id);
    for (const t of snap.terminals) if (!keep.includes(t.id)) { await js(`__t.close(${q(t.id)})`); await sleep(150); }
    await waitFor(`__t.scene().villagers === 2`, 15000);
    await sleep(1500);
    for (const d of [land, vert].filter(Boolean)) {
      await pick({ action: 'moveTo', value: d.id });
      for (const p of ['normal', 'grande', 'full']) {
        await pick({ action: 'size', value: p });
        await js('__t.panel(false)'); await sleep(1500);
        await cap(`small-${orient(d)}-${p}`);
        facts[`small-${orient(d)}-${p}`] = await info();
      }
    }
    const need2 = (await js('__t.scene()')).need;
    png('small-3x', await js(`__t.sceneAt(${3 * need2.w}, ${3 * need2.h}, 1)`));
    // the 5 growth stages of the mock (tools/village-golden.mjs grow-1..5), from that small town up: whole at 2x, and on the
    // vertical display at Normal
    if (vert) { await pick({ action: 'moveTo', value: vert.id }); await pick({ action: 'size', value: 'normal' }); }
    const groupsBy = [...snap.groups].sort((a, b) => a.order - b.order);
    for (const [k, want] of [[2], [3, 1], [5, 1, 2, 1], [6, 2, 3, 2, 1, 1], [6, 3, 3, 2, 2, 2, 1, 1]].entries()) {
      const now = await fromMain();
      for (const [i, n] of want.entries()) for (let c = now.terminals.filter((t) => t.group === groupsBy[i].id).length; c < n; c++) { await js(`__t.create({ group: ${q(groupsBy[i].id)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`); await sleep(250); }
      const total = want.reduce((a, b) => a + b);
      await waitFor(`__t.scene().villagers === ${total}`, 15000);
      await js('__t.panel(false)'); await sleep(1500);
      const nk = (await js('__t.scene()')).need;
      png(`stage-${k + 1}`, await js(`__t.sceneAt(${2 * nk.w}, ${2 * nk.h}, 1)`));
      await sleep(600);
      await cap(`stage-${k + 1}-vertical`);
      facts[`stage-${k + 1}`] = { want, ...(await info()) };
    }
    await js('__t.ui({ motion: true })');
    await pick({ action: 'resetPlace' });
    fs.writeFileSync(path.join(logDir, 'gate.json'), JSON.stringify({ per, need9, need24, need2, facts }, null, 1));
    check(done.length > 20 && Object.values(per).length === 8 && Object.values(per).every((n) => n === 3), 'gate-done', { shots: done.length, per });
    completed = true;
  }

  // ---- pan phase (ALDEA_AUTO_PHASE=pan, stream v): see the header ----
  async function phasePan() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ds = fakeDisplays(process.env.ALDEA_FAKE_DISPLAY || PAN_DISPLAYS);
    const orient = (d) => (d.workArea.height > d.workArea.width ? 'vertical' : 'landscape');
    const vert = ds.find((d) => orient(d) === 'vertical'), land = ds.find((d) => orient(d) === 'landscape');
    const pick = async (choice) => { menuQueue.push(choice); await js(`window.api.invoke('menu', { target: 'island', id: null })`); await sleep(600); };
    const place = async (p) => { await js(`window.api.invoke('setPlace', ${q(p)})`); await sleep(1500); };
    const near = (a, b) => !!a && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1);
    const meet = (a, b, e = 0) => !!a && !!b && a.x < b.x + b.width - e && b.x < a.x + a.width - e && a.y < b.y + b.height - e && b.y < a.y + a.height - e;
    // the renderer's boxes sit on whole device px (layout.js rect: up to half a device px off main's DIP): a DOM box
    // against main's geometry overlaps only past that half pixel
    const snapE = 0.5 / (await js('devicePixelRatio')) + 0.01;
    const view = () => js('({ w: innerWidth, h: innerHeight })');
    const sc = async () => {
      const i = await js('__t.scene()');
      return { S: i.S, W: i.W, H: i.H, dpr: i.dpr, pan: i.pan, crop: i.crop, cut: i.cut, scroll: i.scroll, scrollW: i.scrollW, scrollH: i.scrollH,
        manual: i.manual, held: i.held, panning: i.panning, town: i.client?.town ?? null, box: i.client?.box ?? null };
    };
    const placeNow = async () => { const sn = await fromMain(); return sn.layout.places[sn.layout.display]; };
    const cap = (name) => shot(name, 'pan');
    // the fake vertical's window is cut to this screen (1488 DIP in 912): focusing xterm (low in the panel, past the cut)
    // scrolls the document to it. A real window is never cut, so the driver puts the page back at 0 (returns how far it was)
    const unscroll = async () => { await sleep(150); return js('(() => { const e = document.scrollingElement, was = e.scrollTop; e.scrollTop = 0; e.scrollLeft = 0; return was; })()'); };
    const tail = (t0) => since(t0).map((l) => l.split(' ').slice(1).join(' '));
    // a drag with real input: press, `n` moves (the button held), the last move again, a rest, release (the geo phase's
    // dragGrip). The rest: a careful drag that stops before letting go never glides (the smoothness spec §5.6); fling =
    // released at speed (it glides on)
    const drag = async (from, to, n = 8, { fling = false, every = 16 } = {}) => {
      ev({ type: 'mouseMove', x: from.x, y: from.y }); await sleep(120);
      ev({ type: 'mouseDown', x: from.x, y: from.y, button: 'left', clickCount: 1 });
      const at = (k) => ({ x: Math.round(from.x + ((to.x - from.x) * k) / n), y: Math.round(from.y + ((to.y - from.y) * k) / n) });
      for (let k = 1; k <= n; k++) { const p = at(k); ev({ type: 'mouseMove', x: p.x, y: p.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(every); }
      ev({ type: 'mouseMove', x: to.x, y: to.y, button: 'left', modifiers: ['leftButtonDown'] });
      if (!fling) await sleep(150);
      ev({ type: 'mouseUp', x: to.x, y: to.y, button: 'left', clickCount: 1 });
      await sleep(400);
    };
    const wheel = async (pt, dy, shift = false, n = 1) => {
      for (let k = 0; k < n; k++) {
        ev({ type: 'mouseWheel', x: pt.x, y: pt.y, deltaX: 0, deltaY: dy, wheelTicksX: 0, wheelTicksY: Math.sign(dy), canScroll: true, ...(shift && { modifiers: ['shift'] }) });
        await sleep(30);
      }
      await sleep(600); // the camera's spring lands (~330 ms for 200 art px)
    };
    // the grip's middle, and a drag of it to client (x, y)
    const gripTo = async (x, y) => { const g = await rect('#grip'); await drag(g, { x: Math.round(x), y: Math.round(y) }, 6); await sleep(1200); };
    // a point of the cut town's bare ground inside the box and the real viewport, nearest the box's middle (villagers
    // wander: decided now, used at once)
    const groundPt = async () => {
      const s = await sc(), v = await view(), b = s.box;
      if (!b) return null;
      const pts = [];
      for (let gy = 1; gy < 12; gy++) for (let gx = 1; gx < 12; gx++) {
        const x = Math.round(b.x + (b.width * gx) / 12), y = Math.round(b.y + (b.height * gy) / 12);
        if (x > 30 && y > 30 && x < v.w - 30 && y < v.h - 30) pts.push({ x, y });
      }
      const mid = { x: b.x + b.width / 2, y: Math.min(b.y + b.height / 2, v.h / 2) };
      pts.sort((p, r) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(r.x - mid.x, r.y - mid.y));
      for (const p of pts) { const d = await js(`__t.decideAt(${p.x}, ${p.y})`); if (d?.zone === 'canvas' && d.sceneHit?.kind === 'island') return p; }
      return null;
    };
    // a villager that isn't the active one, on a pixel where the window's own hit test finds it, inside the real viewport
    const villagerPt = async () => {
      const ids = (await fromMain()).terminals.map((t) => t.id), v = await view();
      for (let k = 0; k < 40; k++) {
        const act = await js('__t.active()');
        for (const [i, id] of ids.entries()) {
          const pt = id !== act && (await js(`__t.villager(${i})`));
          if (!pt || pt.x < 8 || pt.y < 8 || pt.x >= v.w - 8 || pt.y >= v.h - 8) continue;
          if ((await js(`__t.decideAt(${pt.x}, ${pt.y})`))?.sceneHit?.id === id) return { id, pt };
        }
        await sleep(100);
      }
      return null;
    };
    // a drag on the cut town's ground: toward the room the view has (the scroll falls when the pointer goes down/right)
    async function panDrag(o) {
      if (o === 'vertical') await unscroll();
      const s0 = await sc(), p = await groundPt(), v = await view();
      if (!p) { check(false, `pan-drag-${o}`, { error: 'no ground point', s0 }); return { o }; }
      const room = { x: s0.scrollW > s0.W, y: s0.scrollH > s0.H }, far = { x: s0.scrollW - s0.W, y: s0.scrollH - s0.H };
      const dir = (k, n) => (s0.scroll[k] > far[k] / 2 ? 1 : -1) * n; // toward the bigger room: + pulls the scroll back toward 0
      const to = { x: room.x ? Math.max(10, Math.min(v.w - 10, p.x + dir('x', 48))) : p.x, y: room.y ? Math.max(10, Math.min(v.h - 10, p.y + dir('y', 40))) : p.y };
      const act0 = await js('__t.active()'), open0 = (await js('__t.panel()')).open, f0 = await focusOk(), t0 = Date.now(), win0 = win.getBounds();
      await drag(p, to);
      const s1 = await sc(), k = s1.dpr / s1.S;
      const clampA = (val, n, tot) => (tot - n <= 0 ? Math.round((tot - n) / 2) : Math.max(0, Math.min(tot - n, Math.round(val))));
      const want = { x: clampA(s0.scroll.x - Math.round((to.x - p.x) * k), s1.W, s1.scrollW), y: clampA(s0.scroll.y - Math.round((to.y - p.y) * k), s1.H, s1.scrollH) };
      const log0 = tail(t0), act1 = await js('__t.active()'), open1 = (await js('__t.panel()')).open, f1 = await focusOk();
      const r = { o, from: p, to, room, before: s0.scroll, after: s1.scroll, want, manual: s1.manual, panning: s1.panning, active: [act0, act1], open: [open0, open1], focus: [f0, f1],
        moves: log0.filter((l) => /^(drag |move )/.test(l)), focusLog: log0.filter((l) => /^(focusable 1|focus auto-skip|restore)/.test(l)), win: [win0, win.getBounds()] };
      const moved = s1.scroll.x !== s0.scroll.x || s1.scroll.y !== s0.scroll.y;
      check(moved && isDeepStrictEqual(s1.scroll, want) && Number.isInteger(s1.scroll.x) && Number.isInteger(s1.scroll.y) && s1.held && s1.manual === act0 && !s1.panning
        && act1 === act0 && open1 === open0 && f1 === f0 && !r.moves.length && !r.focusLog.length && isDeepStrictEqual(r.win[0], r.win[1]), `pan-drag-${o}`, r);
      return { ...r, p };
    }
    // the wheel: many notches each way (and Shift), the view stops at the town's edges
    async function panWheel(o, p) {
      const s0 = await sc(), ends = {};
      for (const [name, dy, shift] of [['yA', -120, false], ['yB', 120, false], ['xA', -120, true], ['xB', 120, true]]) {
        await wheel(p, dy, shift, 40);
        ends[name] = (await sc()).scroll;
      }
      const maxX = s0.scrollW - s0.W, maxY = s0.scrollH - s0.H, ys = [ends.yA.y, ends.yB.y].sort((a, b) => a - b), xs = [ends.xA.x, ends.xB.x].sort((a, b) => a - b);
      const r = { o, start: s0.scroll, ends, max: { x: maxX, y: maxY } };
      // with room on both axes: the plain wheel reaches 0 and the far edge up and down (x untouched), Shift sideways; an axis
      // without room hands its notches to the other one (shared/pan.js wheelPan)
      const okY = maxY > 0 ? ys[0] === 0 && ys[1] === maxY && (maxX <= 0 || ends.yA.x === s0.scroll.x) : true;
      const okX = maxX > 0 ? xs[0] === 0 && xs[1] === maxX : true;
      check((maxX > 0 || maxY > 0) && okY && okX, `pan-wheel-${o}`, r);
      return r;
    }
    // ---- the motion of a cut town (the smoothness spec §5.6): the scroll sampled every frame ----
    const sampleScroll = (ms) => js(`new Promise((res) => { const out = [], t0 = performance.now();
      const f = (t) => { const s = __t.scene().scroll; out.push({ t: Math.round(t - t0), x: s.x, y: s.y }); if (t - t0 < ${ms}) requestAnimationFrame(f); else res(out); };
      requestAnimationFrame(f); })`);
    async function panMotion() {
      await unscroll();
      const p = await groundPt(); // fresh: the page may have scrolled under the last one (xterm's focus)
      if (!p) { check(false, 'pan-wheel-ease', { error: 'no ground point' }); return; }
      const s0 = await sc(), axis = s0.scrollH > s0.H ? 'y' : 'x', max = axis === 'y' ? s0.scrollH - s0.H : s0.scrollW - s0.W;
      // one notch: 24 art px in all, over several frames, every value whole; five fast ones: 120 (or the edge), one way
      // sendInputEvent's wheel delta reaches the DOM inverted (pan-wheel's data: deltaY -120 scrolls toward the far edge)
      const dir = s0.scroll[axis] > max / 2 ? -1 : 1, dy = -dir * 120, shift = false;
      const start = (await sc()).scroll[axis];
      let sp = sampleScroll(800); await sleep(60);
      ev({ type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY: dy, wheelTicksX: 0, wheelTicksY: Math.sign(dy), canScroll: true, ...(shift && { modifiers: ['shift'] }) });
      const one = (await sp).map((x) => x[axis]);
      const oneDistinct = new Set(one).size, moved1 = one.at(-1) - start;
      const start5 = one.at(-1);
      sp = sampleScroll(1200); await sleep(60);
      for (let k = 0; k < 5; k++) { ev({ type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY: dy, wheelTicksX: 0, wheelTicksY: Math.sign(dy), canScroll: true }); await sleep(30); }
      const five = (await sp).map((x) => x[axis]), moved5 = five.at(-1) - start5, room5 = dir > 0 ? max - start5 : start5;
      const oneWay = five.every((v, i) => i === 0 || Math.sign(v - five[i - 1]) * dir >= 0);
      check(Math.abs(moved1) === Math.min(24, dir > 0 ? max - start : start) && oneDistinct >= 3 && one.every(Number.isInteger)
        && Math.abs(moved5) === Math.min(120, room5) && oneWay && five.every(Number.isInteger), 'pan-wheel-ease',
        { axis, dir, one: { moved: moved1, distinct: oneDistinct, path: [...new Set(one)] }, five: { moved: moved5, room: room5, oneWay, distinct: new Set(five).size } });
      // a flick glides on past the release and stops within 1.5 s; a careful drag (a rest, then let go) stops where it is
      const flingOnce = async (fling) => {
        const g = await groundPt(), v = await view(), b = await sc();
        if (!g) return null;
        const d = (b.scroll[axis] > max / 2 ? 1 : -1) * 60, to = axis === 'y' ? { x: g.x, y: Math.max(10, Math.min(v.h - 10, g.y + d)) } : { x: Math.max(10, Math.min(v.w - 10, g.x + d)), y: g.y };
        const k = b.dpr / b.S, want = Math.max(0, Math.min(max, b.scroll[axis] - Math.round(((axis === 'y' ? to.y - g.y : to.x - g.x)) * k)));
        const t0 = Date.now();
        const spF = sampleScroll(1800);
        await drag(g, to, 4, { fling, every: 8 });
        const path = (await spF).map((x) => x[axis]), end = path.at(-1), stopAt = path.findIndex((x, i) => path.slice(i).every((y) => y === end));
        return { from: b.scroll[axis], release: want, end, stopMs: Math.round((stopAt / path.length) * 1800), ms: Date.now() - t0, distinct: new Set(path).size, room: max };
      };
      const fast = await flingOnce(true), slow = await flingOnce(false);
      const further = (r) => r && (r.release === 0 || r.release === max ? r.end === r.release : Math.sign(r.end - r.release) === Math.sign(r.release - r.from) && r.end !== r.release);
      check(!!fast && !!slow && further(fast) && fast.stopMs <= 1500 && slow.end === slow.release, 'pan-fling', { fast, slow });
    }
    // the camera to another neighborhood (an active terminal in another group): on rAF, every frame a whole art px, many
    // values (eased, not 6 steps), no frame held while it travels (the timer's pattern)
    async function followSmooth() {
      const sn = await fromMain(), ids = sn.terminals.map((t) => t.id), act = await js('__t.active()');
      const g0 = sn.terminals.find((t) => t.id === act)?.group;
      for (const t of sn.terminals.filter((x) => x.group !== g0)) {
        const n = ids.indexOf(t.id) + 1, from = (await sc()).scroll;
        const sp = sampleScroll(900); await sleep(60);
        await goto(n, t.id);
        const path = (await sp).map((x) => ({ t: x.t, x: x.x, y: x.y }));
        const dist = Math.hypot(path.at(-1).x - from.x, path.at(-1).y - from.y);
        if (dist < 20) continue; // its neighborhood was already in view: the next one
        const at = path.map((p) => Math.hypot(p.x - from.x, p.y - from.y)), first = at.findIndex((d) => d > 0), till = at.findIndex((d) => d >= 0.9 * dist);
        const travel = path.slice(first, till + 1), held = travel.filter((p, i) => i > 0 && p.x === travel[i - 1].x && p.y === travel[i - 1].y).length;
        const distinct = new Set(path.map((p) => `${p.x},${p.y}`)).size;
        check(path.every((p) => Number.isInteger(p.x) && Number.isInteger(p.y)) && distinct >= 8 && held <= 1, 'pan-follow-smooth',
          { to: t.id, dist: Math.round(dist), distinct, frames90: travel.length, held, start: path.slice(first, first + 4).map((p) => [p.x, p.y]) });
        return;
      }
      check('KNOWN', 'pan-follow-smooth', 'every other neighborhood was already in view');
    }
    async function clickAfter(o) {
      if (o === 'vertical') await unscroll();
      const t = await villagerPt();
      let clicked = false;
      if (t) {
        ev({ type: 'mouseDown', x: t.pt.x, y: t.pt.y, button: 'left', clickCount: 1 });
        ev({ type: 'mouseUp', x: t.pt.x, y: t.pt.y, button: 'left', clickCount: 1 });
        clicked = await waitFor(`__t.active() === ${q(t.id)} && __t.panel().open`, 3000);
      }
      await sleep(600);
      const s = await sc();
      check(clicked && !s.held, `pan-click-${o}`, { target: t, clicked, held: s.held, scroll: s.scroll });
      return { target: t, clicked };
    }
    const facts = {};

    // ---- vertical Normal (top dock): the grip to its maximum, over the island; the town cut there ----
    if (vert) {
      await pick({ action: 'moveTo', value: vert.id });
      await place({ docked: true, x: null, preset: 'normal' });
      const first = (await fromMain()).terminals[0].id;
      await goto(1, first); // an active terminal: the pan by hand holds for it (Ctrl+1 opens the panel on it)
      await js('__t.panel(true)'); await sleep(1200);
      facts.unscrolled = [await unscroll()];
      const g0 = await js('__t.geometry()'), s0 = await sc();
      await cap('vertical-normal-default');
      // the grip's client y for a panel h tall: the grip is on its bottom edge (beside below, or over from the top) or its top
      const toH = (g, h) => ((g.side === 'down') !== g.over ? g.panel.y + h : g.panel.y + g.panel.height - h);
      // to the 70 % (F4: the max is all but the strip's row now, where F5 would hide the town): over the island, the town cut
      const max = g0.panelMax, h70 = Math.round(g0.area.height * 0.7), far = toH(g0, h70);
      await gripTo(g0.panel.x + g0.panel.width / 2, far);
      facts.unscrolled.push(await unscroll());
      const g1 = await js('__t.geometry()'), s1 = await sc(), pl = await placeNow();
      await cap('vertical-normal-max');
      const r = { before: { panel: g0.panel, panelMax: g0.panelMax, auto: g0.panelAuto, side: g0.side, over: g0.over, pan: s0.pan, cut: s0.cut, box: s0.box, town: s0.town },
        after: { panel: g1.panel, auto: g1.panelAuto, place: pl?.panel, pan: s1.pan, cut: s1.cut, box: s1.box, town: s1.town, W: s1.W, H: s1.H, scrollW: s1.scrollW, scrollH: s1.scrollH } };
      facts.vertical = r;
      check(g0.panelAuto && g0.panel.height < max.height && !meet(g0.panel, g0.island) && !s0.pan && !s0.cut
        && Math.abs(g1.panel.height - h70) <= 2 && pl?.panel?.h < 1 && pl.panel.fit === false && !g1.panelAuto && meet(g1.panel, g1.island)
        && s1.pan && s1.cut && !!s1.box && !meet(s1.box, g1.panel, snapE) && (s1.town.width > s1.box.width + 1 || s1.town.height > s1.box.height + 1),
      'grow-max-vertical-normal', r);
      // F4 + F5: past the maximum (the whole work area but the strip's row) the panel covers the town: it hides by itself
      // (layout.collapsed, main's autoCollapsed); back to the 70 %, it shows again
      {
        await gripTo(g1.panel.x + g1.panel.width / 2, g0.side === 'up' ? max.y + max.height + 30 : max.y - 30);
        const gA = await js('__t.geometry()'), lA = (await fromMain()).layout, hid = await js(`document.body.classList.contains('collapsed')`);
        await gripTo(gA.panel.x + gA.panel.width / 2, toH(gA, h70));
        const gB = await js('__t.geometry()'), lB = (await fromMain()).layout, shown = !(await js(`document.body.classList.contains('collapsed')`));
        const f = { max: max.height, hidden: { collapsed: lA.collapsed, auto: lA.autoCollapsed, hid, panel: gA.panel }, back: { collapsed: lB.collapsed, auto: lB.autoCollapsed, shown, panel: gB.panel } };
        facts.autoHide = f;
        check(max.height >= g0.area.height - 30 && lA.collapsed && lA.autoCollapsed && hid && !lB.collapsed && !lB.autoCollapsed && shown && meet(gB.panel, gB.island), 'auto-hide-town', f);
      }
      const d = await panDrag('vertical');
      await cap('vertical-normal-max-panned');
      facts.dragVertical = d;
      if (d.p) {
        facts.wheelVertical = await panWheel('vertical', d.p);
        // at an edge, a drag further past it stops there: the wheel left the view at one end of an axis with room
        const s2 = await sc(), axis = s2.scrollH > s2.H ? 'y' : 'x', atZero = s2.scroll[axis] === 0, p = await groundPt(), v = await view();
        if (p) {
          const push = atZero ? 60 : -60, to = axis === 'y' ? { x: p.x, y: Math.max(10, Math.min(v.h - 10, p.y + push)) } : { x: Math.max(10, Math.min(v.w - 10, p.x + push)), y: p.y };
          await drag(p, to);
          const s3 = await sc(), edge = atZero ? 0 : axis === 'y' ? s2.scrollH - s2.H : s2.scrollW - s2.W;
          check(s3.scroll[axis] === edge && s2.scroll[axis] === edge, 'pan-drag-clamp', { axis, before: s2.scroll, after: s3.scroll, edge, from: p, to });
        } else check(false, 'pan-drag-clamp', { error: 'no ground point' });
        // held: a model change (another terminal's state) leaves the view where the hand put it
        await wheel(d.p, 120, false, 2);
        const held0 = (await sc()).scroll, ids = (await fromMain()).terminals.map((t) => t.id), act = await js('__t.active()');
        const other = ids.find((id) => id !== act), rec = (state) => ({ id: other, kind: 'shell', state, tool: null, error: null, since: Date.now(), alive: true });
        await js(`__t.fakeState(${q(rec('attn'))})`); await sleep(900);
        const held1 = await sc();
        await js(`__t.fakeState(${q(rec('dormido'))})`); await sleep(400);
        check(isDeepStrictEqual(held0, held1.scroll) && held1.held && held1.manual === act, 'pan-held', { before: held0, after: held1.scroll, manual: held1.manual, active: act });
        await panMotion();
        await followSmooth();
        await unscroll();
      }
      facts.clickVertical = await clickAfter('vertical');
      facts.unscrolled.push(await unscroll());
      // the title bar always moves the window, the cut town or not: the view stays
      {
        const s4 = await sc(), bar = await rect('#titlebar'), t0 = Date.now();
        const there = await js(`(() => { const e = document.elementFromPoint(${bar.x}, ${bar.y}); return { el: e ? e.id || e.className : null, inBar: !!e?.closest('#titlebar'), at: __t.decideAt(${bar.x}, ${bar.y}), dragging: __t.dragging(), panning: __t.panning() }; })()`);
        await drag(bar, { x: bar.x + 14, y: bar.y });
        const s5 = await sc(), l = tail(t0);
        check(l.some((x) => x.startsWith('drag start')) && l.some((x) => x.startsWith('drag end')) && isDeepStrictEqual(s4.scroll, s5.scroll) && s4.cut,
          'bar-moves-when-cut', { bar, there, log: l.filter((x) => /^(drag|ignore) /.test(x)), before: s4.scroll, after: s5.scroll, cut: s4.cut });
      }
      // the panel closed: the town whole in the island again, and a drag on its ground moves the window as before
      {
        await js('__t.panel(false)'); await sleep(1200);
        const s6 = await sc(), p = await js('__t.island()'), t0 = Date.now();
        if (p) await drag(p, { x: p.x + 14, y: p.y });
        const l = tail(t0), s7 = await sc();
        check(!!p && !s6.cut && l.some((x) => x.startsWith('drag start')) && !s7.panning && isDeepStrictEqual(s6.scroll, s7.scroll), 'drag-whole-moves-window',
          { at: p, cut: s6.cut, pan: s6.pan, log: l.filter((x) => /^drag /.test(x)), before: s6.scroll, after: s7.scroll });
      }
      await place({ docked: true, x: null, preset: 'normal', panel: { w: 1, h: 1, fit: true } });
    }

    // ---- landscape full screen: the default already is the maximum; shrunk by the grip, then grown back past it ----
    // the 9 houses fit the column's 683 x 720 at 150 % (the floor scale draws them 561 DIP wide): 8 groups of 3 (the gate's
    // 8x3, 599 x 624 logical) are cut there at any scale
    if (land) {
      await js('__t.ui({ motion: false })');
      for (let i = 0; i < 4; i++) { await newGroupMenu(); await sleep(100); }
      let snap = await fromMain();
      for (const g of snap.groups) for (let n = snap.terminals.filter((t) => t.group === g.id).length; n < 3; n++) { await js(`__t.create({ group: ${q(g.id)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`); await sleep(250); }
      snap = await fromMain();
      for (const g of snap.groups) for (const t of snap.terminals.filter((x) => x.group === g.id).slice(3)) { await js(`__t.close(${q(t.id)})`); await sleep(150); }
      await waitFor('__t.scene().villagers === 24', 15000);
      await js('__t.ui({ motion: true })'); await sleep(800);
      await pick({ action: 'moveTo', value: land.id });
      await pick({ action: 'size', value: 'full' });
      await js('__t.panel(true)'); await sleep(1500);
      const g0 = await js('__t.geometry()');
      await gripTo(g0.panel.x + 200, g0.panel.y + g0.panel.height / 2);
      const g1 = await js('__t.geometry()');
      await gripTo(g0.panelMax.x - 40, g0.panel.y + g0.panel.height / 2);
      const g2 = await js('__t.geometry()'), s2 = await sc(), pl = await placeNow();
      await cap('landscape-full-max');
      const r = { panel0: g0.panel, panelMax: g0.panelMax, shrunk: g1.panel, grown: g2.panel, place: pl?.panelFull, pan: s2.pan, cut: s2.cut, box: s2.box, town: s2.town };
      facts.landscape = r;
      check(near(g0.panel, g0.panelMax) && g1.panel.width < g0.panelMax.width - 100 && near(g2.panel, g2.panelMax) && pl?.panelFull?.w === 1
        && s2.pan && s2.cut && !!s2.box && !meet(s2.box, g2.panel, snapE), 'grow-max-landscape-full', r);
      const d = await panDrag('landscape');
      await cap('landscape-full-max-panned');
      facts.dragLandscape = d;
      if (d.p) facts.wheelLandscape = await panWheel('landscape', d.p);
      facts.clickLandscape = await clickAfter('landscape');
      await js('__t.panel(false)'); await sleep(600);
    }
    await pick({ action: 'resetPlace' });
    fs.writeFileSync(path.join(logDir, 'pan.json'), JSON.stringify(facts, null, 1));
    completed = true;
  }


  // ---- grow phase (ALDEA_AUTO_PHASE=grow, Task 68): the town grows on screen as terminals open and close ----
  async function phaseGrow() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    const info = () => js('__t.scene()');
    const png = (name, url) => { try { fs.writeFileSync(path.join(logDir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); } catch (e) { log(`auto shot-error ${name} ${e.message}`); } };
    // town coordinates: a house's layout point minus where the town's origin is
    const town = (i) => Object.fromEntries(i.houses.map((h) => [h.id, `${h.x - i.offset.x},${h.y - i.offset.y}`]));
    // on screen (DIP on the work area): the box may grow first, the town keeps its pixels; 1 DIP of rounding allowed
    // (a box that moved an odd number of DIP at 2x moves the town half a logical px)
    const win = (i) => Object.fromEntries(i.houses.map((h) => [h.id, h.screen]));
    const kept = (a, b) => Object.entries(a).filter(([id, p]) => b[id] !== p).map(([id, p]) => `${id} ${p} -> ${b[id] ?? 'gone'}`);
    const stays = (a, b) => Object.entries(a).filter(([id, p]) => !b[id] || Math.abs(b[id].x - p.x) > 1 || Math.abs(b[id].y - p.y) > 1).map(([id, p]) => `${id} ${p.x},${p.y} -> ${b[id] ? `${b[id].x},${b[id].y}` : 'gone'}`);
    // one change: from the call until it stands, sampling every house on screen while it animates. The build starts at
    // growing.at 0: a slide before it (a box pinned on the side the town grows) moves every house once, on purpose; from
    // the build's start nothing moves, and the island is never cut at the box's edge (cut: the samples where it was)
    async function change(fn, rec) {
      const i0 = await info();
      if (rec) await js('__t.growFrames(true)');
      const r = await fn();
      let ran = null, start = null, moved = [], cut = [], waited = false, grew = false, slide = null;
      for (const end = Date.now() + 15000; Date.now() < end; await sleep(40)) {
        const i = await info();
        if (i.deferred) waited = true;
        if (i.growing) {
          ran ??= i.growing;
          if (i.W !== i0.W || i.H !== i0.H) grew = true;
          if (i.growing.at >= 0) {
            if (!start) { start = i; const lb = i.lastBox?.n !== i0.lastBox?.n && i.lastBox; slide = lb && (lb.slide.x || lb.slide.y || lb.refit) ? (lb.refit ? 'refit' : lb.slide) : null; if (!slide) moved.push(...stays(win(i0), win(i))); }
            moved.push(...stays(win(start), win(i)));
            if (!i.inView) cut.push(i.growing.at);
          }
        }
        if (ran && !i.growing && !i.deferred) break;
      }
      await sleep(1500); // its villager walks out of its door
      const i1 = await info(), frames = rec ? await js('__t.growFrames(false)') : null;
      return { r, i0, i1, ran, waited, grew, slide, cut, moved: [...new Set(moved)], frames };
    }
    const open = (group) => change(async () => (await js(`__t.create({ group: ${q(group)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`))?.terminal?.id);
    // groups design 3.B: every group's hall stands from the start, empty; its first terminal moves in (no house is built,
    // nothing moves) and its villager comes out by the hall's door
    // (stream w: the first layout waits for the box sized to the town, so the halls show a moment after boot)
    await waitFor(`(__t.scene().houses ?? []).length >= 4 && !__t.scene().pop`, 8000);
    const halls0 = town(await info());
    check(Object.keys(halls0).length === 4 && (await Promise.all(['g1', 'g2', 'g3', 'g4'].map((g) => js(`!!__t.house(${q(g)})`)))).every(Boolean),
      'growth-halls-stand', { houses: halls0 });
    const order = ['g1', 'g2', 'g3', 'g4', 'g1', 'g3', 'g1', 'g1', 'g1'], stages = new Set([1, 2, 4, 6, 9]), ids = [];
    const report = [];
    for (let n = 1; n <= order.length; n++) {
      if (n <= 4) {
        const before = town(await info()), id = (await js(`__t.create({ group: ${q(order[n - 1])}, cwd: ${q(SANDBOX)}, kind: 'shell' })`))?.terminal?.id;
        await sleep(1500);
        const after = town(await info()), v = (await js('__t.villagers()')).find((x) => x.id === id);
        ids.push(id);
        report.push({ n, id, born: [], hall: true, villager: v && { home: v.home, x: v.x, y: v.y } });
        check(!!id && !kept(before, after).length && Object.keys(after).length === Object.keys(before).length && v && v.home !== 'inside', 'growth-hall-first', { n, group: order[n - 1], kept: kept(before, after), villager: v });
        if (stages.has(n)) png(`grow-stage-${[...stages].indexOf(n) + 1}`, await js('__t.shot()'));
        continue;
      }
      const rec = n === 6 ? 'horno-2' : n === 5 ? 'personal-2' : null;
      const c = rec ? await change(async () => (await js(`__t.create({ group: ${q(order[n - 1])}, cwd: ${q(SANDBOX)}, kind: 'shell' })`))?.terminal?.id, true) : await open(order[n - 1]);
      ids.push(c.r);
      const before = town(c.i0), after = town(c.i1), born = Object.keys(after).filter((id) => !(id in before));
      const v = (await js('__t.villagers()')).find((x) => x.id === c.r);
      report.push({ n, id: c.r, ms: c.ran?.ms, boxFirst: c.grew, born, moved: c.moved, refit: c.i0.S !== c.i1.S || c.i0.offset?.x !== c.i1.offset?.x || c.i0.offset?.y !== c.i1.offset?.y, villager: v && { home: v.home, x: v.x, y: v.y } });
      check(!!c.r && !!c.ran && !c.moved.length && !c.cut.length && !kept(before, after).length && born.length === 1 && v && v.home !== 'inside', 'growth-houses-stay',
        { n, group: order[n - 1], ran: c.ran, boxFirst: c.grew, slide: c.slide, cut: c.cut, box: [`${c.i0.W}x${c.i0.H}`, `${c.i1.W}x${c.i1.H}`], moved: c.moved, kept: kept(before, after), born, villager: v });
      if (c.frames) c.frames.forEach((f, k) => png(`grow-build-${rec}-${String(k).padStart(2, '0')}-${f.t}ms`, f.url));
      if (stages.has(n)) png(`grow-stage-${[...stages].indexOf(n) + 1}`, await js('__t.shot()'));
    }
    // the author's town (4 groups, 9 terminals) on village seeds 1, 7 and 42 (grow-seed-<n>.png), then back to 7
    for (const sd of [1, 42, 7]) { await js(`__t.seed(${sd})`); await sleep(2500); png(`grow-seed-${sd}`, await js('__t.shot()')); }
    // Step 4: a group (its hall rises at once, groups design 3.B) and 2 more terminals -> no earlier house moved
    const base = town(await info());
    const adds = [await change(async () => (await newGroupMenu())?.id, true)];
    const ng = (await fromMain()).groups.find((g) => !['g1', 'g2', 'g3', 'g4'].includes(g.id));
    for (const g of ['g2', 'g4']) adds.push(await change(async () => (await js(`__t.create({ group: ${q(g)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`))?.terminal?.id, true));
    const ngT = (await js(`__t.create({ group: ${q(ng?.id)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`))?.terminal?.id; // into its hall: nothing built
    await sleep(1500);
    const now = town(await info());
    check(!!ng && !!ngT && adds.length === 3 && adds.every((c) => c.ran && !c.moved.length && !c.cut.length) && !kept(base, now).length && Object.keys(now).length === Object.keys(base).length + 3, 'growth-add',
      { group: ng?.id, moved: adds.flatMap((c) => c.moved), kept: kept(base, now), houses: Object.keys(now).length, boxFirst: adds.map((c) => c.grew), slides: adds.map((c) => c.slide), cut: adds.flatMap((c) => c.cut) });
    adds.forEach((c, i) => c.frames?.forEach((f, k) => png(`grow-build-add${i + 1}-${String(k).padStart(2, '0')}-${f.t}ms`, f.url)));
    // the box grew first for a change that needed it: the town kept its screen pixels in the bigger box (KNOWN: this
    // screen's box already had room for every change)
    const first = [...report.filter((x) => x.boxFirst), ...adds.filter((c) => c.grew).map((c) => ({ box: [`${c.i0.W}x${c.i0.H}`, `${c.i1.W}x${c.i1.H}`], moved: c.moved }))];
    check(first.length ? first.every((x) => !x.moved.length) : 'KNOWN', 'growth-box-first', first.length ? first : 'no change needed a bigger box here');
    // close one (Personal's last): its villager walks in first, then only its house goes
    const last = ids[ids.length - 1], before = town(await info());
    const cl = await change(() => js(`__t.close(${q(last)})`));
    const after = town(cl.i1), lost = Object.keys(before).filter((id) => !(id in after));
    check(cl.waited && cl.ran && cl.ran.gone.length === 1 && lost.length === 1 && !kept(Object.fromEntries(Object.entries(before).filter(([id]) => id !== lost[0])), after).length && !cl.moved.filter((m) => !m.startsWith(`${lost[0]} `)).length,
      'growth-close-one', { waited: cl.waited, ran: cl.ran, lost, kept: kept(before, after), moved: cl.moved });
    // reopen: the next terminal of that group takes the plot that freed (the lowest free one): the same house, same place
    const re = await open('g1'), back = town(re.i1);
    check(!!re.ran && lost.length === 1 && back[lost[0]] === before[lost[0]] && !kept(before, back).length, 'growth-reopen', { lost: lost[0], was: before[lost[0]], now: back[lost[0]] });
    png('grow-final', await js('__t.shot()'));
    // the box grows toward the side the town grows: the new group (east of the plaza) closed and opened again, first with
    // the box in the left corner (it can grow right: no slide, every pixel kept, nothing cut), then pinned in the right
    // corner (it grows left: the town slides once before the build, then nothing moves and nothing is cut). KNOWN when
    // the box had room already (it didn't grow)
    // (groups design 3.B: the town grows when a group is made, so the new group goes and comes back: its terminal closed, the
    // empty group deleted, its hall gone; then made again, its hall rising on the same site)
    let gid = ng?.id;
    if (ngT) await js(`__t.close(${q(ngT)})`);
    await sleep(800);
    const sides = {};
    for (const [x, name] of [[0, 'toward'], [99999, 'pinned']]) {
      if (!gid) break;
      menuQueue.push({ action: 'deleteGroup' });
      await change(() => js(`__t.menu('group', ${q(gid)})`));
      await js(`window.api.invoke('setPlace', { docked: true, x: ${x} })`); await sleep(1500);
      const c = await change(async () => (await newGroupMenu())?.id, true);
      gid = c.r;
      // the room the town had round it in its box before the change, per side, in logical px (client rects: DIP)
      const t0 = c.i0.client?.town, b0 = c.i0.client?.box, k = c.i0.dpr / c.i0.S, r1 = (v) => Math.round(Math.max(0, v * k) * 10) / 10;
      const room = t0 && b0 ? { left: r1(t0.x - b0.x), right: r1(b0.x + b0.width - t0.x - t0.width), top: r1(t0.y - b0.y), bottom: r1(b0.y + b0.height - t0.y - t0.height) } : null;
      sides[name] = { ran: !!c.ran, grew: c.grew, box: [c.i0.box, c.i1.box], slide: c.slide, room, cut: c.cut, moved: c.moved };
      c.frames?.forEach((f, k) => png(`grow-build-${name}-${String(k).padStart(2, '0')}-${f.t}ms`, f.url));
    }
    // toward: the box kept its left edge (it grew right, toward the town); the town keeps its pixels, but for the margin it
    // had on its far side (that much it slides, never the whole growth): a few px in a box sized to it (16 at most), else
    // on each axis no more than the room it had on the side it slides into (a box held wider than the town by its preset:
    // at 150 % Normal's floor, 45 % of a 1707 DIP screen, leaves a 443 px town 67 px each side). Pinned: the box kept its
    // right edge (it grew left) and the town slid the whole way. Neither is ever cut from the build's start
    const T = sides.toward, P = sides.pinned, len = (d) => (d ? Math.abs(d.x) + Math.abs(d.y) : 0);
    const within = (d, r) => !d || (!!r && Math.abs(d.x) <= Math.ceil(d.x < 0 ? r.left : r.right) + 1 && Math.abs(d.y) <= Math.ceil(d.y < 0 ? r.top : r.bottom) + 1);
    check(!T ? false : !T.grew ? 'KNOWN' : T.ran && T.box[1].x === T.box[0].x && T.box[1].w > T.box[0].w && (len(T.slide) <= 16 || within(T.slide, T.room)) && !T.cut.length && !T.moved.length, 'growth-box-toward', T ?? 'no new group');
    check(!P ? false : !P.grew ? 'KNOWN' : P.ran && P.box[1].x + P.box[1].w === P.box[0].x + P.box[0].w && len(P.slide) > len(T?.slide) && !P.cut.length && !P.moved.length, 'growth-box-pinned', P ?? 'no new group');
    await js(`window.api.invoke('setPlace', { docked: true, x: null })`);
    fs.writeFileSync(path.join(logDir, 'grow.json'), JSON.stringify(report, null, 1));
    completed = true;
  }

  // ---- life phase (ALDEA_AUTO_PHASE=life, Tasks 50-53): the review renders of village life ----
  async function phaseLife() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ids = (await fromMain()).terminals.map((t) => t.id);
    const rec = (id, state, tool = null) => ({ id, kind: 'shell', state, tool, error: state === 'error' ? 'el proceso salió con código 1' : null, since: Date.now(), alive: true });
    const A = [['working', 'Bash'], ['working', 'Edit'], ['working', 'Read'], ['attn'], ['idle'], ['listo'], ['working', 'WebFetch'], ['error'], ['dormido']];
    for (const [i, [st, tl]] of A.entries()) await js(`__t.fakeState(${q(rec(ids[i], st, tl))})`);
    await sleep(2500);   // the ones that stopped walk to their spots
    const png = (name, url) => { if (url) fs.writeFileSync(path.join(SCREENS ?? logDir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); return !!url; };
    const need = (await js('__t.scene()')).need;
    png('life-town', await js(`__t.sceneAt(${3 * need.w}, ${3 * need.h}, 1)`));
    // Task 50: the "!" over a roof and over grass, and the ✓, cropped from the live canvas at 400 % (one logical px = 4 px)
    {
      const B = [['idle'], ['idle'], ['idle'], ['attn'], ['idle'], ['listo'], ['idle'], ['idle'], ['attn']];
      for (const [i, [st, tl]] of B.entries()) await js(`__t.fakeState(${q(rec(ids[i], st, tl))})`);
      await sleep(3000);
      const vs = await js('__t.villagers()'), at = (i) => vs.find((v) => v.id === ids[i]);
      const crops = [3, 8, 5].map((i) => at(i)).filter(Boolean).map((v) => [v.x - 20, v.y - 52, 40, 56]);
      png('life-markers', await js(`(() => { const src = __t.idoc.querySelector('#scene canvas'), i = __t.scene(), k = 4, crops = ${q(crops)};
        const c = document.createElement('canvas'); c.width = crops.length * 44 * k; c.height = 56 * k;
        const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#5a6988'; g.fillRect(0, 0, c.width, c.height);
        crops.forEach(([x, y, w, h], n) => g.drawImage(src, (x - i.scroll.x) * i.S, (y - i.scroll.y) * i.S, w * i.S, h * i.S, n * 44 * k, 0, w * k, h * k));
        return c.toDataURL('image/png'); })()`));
      png('life-markers-town', await js('__t.shot()'));
    }
    // Task 51: ambient life. Smoke and fire only while their group works; frames of the live canvas (idle animals,
    // smoke, a gust through the trees, the bird) and 400 % crops of the chimney, the forge and a pen, 4 frames each
    {
      const W = [['working', 'Bash'], ['idle'], ['idle'], ['idle'], ['idle'], ['idle'], ['working', 'Edit'], ['idle'], ['idle']];
      for (const [i, [st, tl]] of W.entries()) await js(`__t.fakeState(${q(rec(ids[i], st, tl))})`);
      await sleep(1500);
      // on exactly for the working groups' (Task 69: every hall has a chimney now, idle groups' too)
      const groupOf = (i) => fromMain().then((s) => s.terminals[i].group), busy = new Set([await groupOf(0), await groupOf(6)]), on = (a) => a.on === busy.has(a.group);
      const amb1 = await js('__t.ambient()');
      for (const i of [0, 6]) await js(`__t.fakeState(${q(rec(ids[i], 'idle'))})`);
      await sleep(400);
      const amb0 = await js('__t.ambient()');
      for (const [i, [st, tl]] of W.entries()) await js(`__t.fakeState(${q(rec(ids[i], st, tl))})`);
      await sleep(400);
      const lit = (a, kind) => a.actors.filter((x) => x.kind === kind);
      check(lit(amb1, 'smoke').some((x) => x.on) && lit(amb1, 'smoke').every(on) && lit(amb1, 'fire').every(on) && lit(amb0, 'smoke').every((x) => !x.on) && lit(amb0, 'fire').every((x) => !x.on),
        'ambient-working', { working: { smoke: lit(amb1, 'smoke'), fire: lit(amb1, 'fire') }, idle: { smoke: lit(amb0, 'smoke'), fire: lit(amb0, 'fire') }, group0: await groupOf(0) });
      const strip = async (name, boxes, n = 4, gap = 250) => {
        const frames = [];
        for (let k = 0; k < n; k++) { frames.push(await js(`(() => { const i = __t.scene(); return { S: i.S, sx: i.scroll.x, sy: i.scroll.y }; })()`)); png(`${name}-${k}`, await js('__t.shot()')); if (k < n - 1) await sleep(gap); }
        return frames;
      };
      const crops = (amb) => {
        const pick = (kind) => amb.actors.find((a) => a.kind === kind);
        return [pick('smoke') && [pick('smoke').x - 20, pick('smoke').y - 34, 40, 56], pick('fire') && [pick('fire').x - 20, pick('fire').y - 36, 40, 44], pick('animal') && [pick('animal').x - 28, pick('animal').y - 36, 56, 48]].filter(Boolean);
      };
      // the crops, one row per frame (each frame drawn now, 250 ms apart)
      const cs = crops(await js('__t.ambient()')), rows = [];
      for (let k = 0; k < 4; k++) {
        await js('__t.shot()');
        rows.push(await js(`(() => { const src = __t.idoc.querySelector('#scene canvas'), i = __t.scene(), k = 4, cs = ${q(cs)};
          const W = cs.reduce((n, c) => n + c[2] + 4, 0), H = Math.max(...cs.map((c) => c[3])), c = document.createElement('canvas'); c.width = W * k; c.height = H * k;
          const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#5a6988'; g.fillRect(0, 0, c.width, c.height);
          let x = 0; for (const [cx, cy, w, h] of cs) { g.drawImage(src, (cx - i.scroll.x) * i.S, (cy - i.scroll.y) * i.S, w * i.S, h * i.S, x * k, 0, w * k, h * k); x += w + 4; }
          return c.toDataURL('image/png'); })()`));
        await sleep(250);
      }
      rows.forEach((u, k) => png(`life-anim-crop-${k}`, u));
      await strip('life-anim', null);
      // a gust and the bird: wait for each (the first gust 30-60 s, the first bird 20-60 s after the layout)
      const until = async (key, secs) => { const a = await js('__t.ambient()'); if (a[key] > 0 && a[key] < secs) await sleep(a[key] * 1000 + 300); };
      await until('gust', 70);
      await strip('life-gust', null, 6, 330);
      await until('bird', 70);
      await sleep(400);
      const b = (await js('__t.ambient()')).actors.find((a) => a.kind === 'bird');
      png('life-bird', await js('__t.shot()'));
      check(true, 'ambient-bird', b);
    }
    // Task 52: every moment of every season (the hemisphere is the system's: the season is what the clock gives here)
    {
      const A2 = [['working', 'Bash'], ['idle'], ['idle'], ['attn'], ['idle'], ['listo'], ['working', 'Edit'], ['idle'], ['dormido']];
      for (const [i, [st, tl]] of A2.entries()) await js(`__t.fakeState(${q(rec(ids[i], st, tl))})`);
      await sleep(2500);
      const hours = { morning: '07:30', day: '12:00', dusk: '19:00', night: '22:30' }, shots = {};
      const shoot = async (iso) => { const l = await js(`__t.clock(${q(iso)})`); await sleep(300); const n = (await js('__t.scene()')).need; const url = await js(`__t.sceneAt(${3 * n.w}, ${3 * n.h}, 1)`); return { l, url, info: await js('__t.shotInfo()') }; };
      for (const month of ['01', '04', '07', '10']) for (const [m, hm] of Object.entries(hours)) {
        const r = await shoot(`2026-${month}-15T${hm}:00`);
        png(`life-ambience-${r.l.season}-${m}`, r.url);
        shots[`${r.l.season}-${m}`] = r;
      }
      // the bubbles: the ✓ box and the "!" box (inside their rims) are the same pixels at noon and at night
      const bmp = (u) => { const im = nativeImage.createFromDataURL(u); return { b: im.toBitmap(), w: im.getSize().width }; };
      const region = (r, x, y, w, h) => { const { b, w: W } = bmp(r.url), S = r.info.S, out = []; for (let j = 0; j < h * S; j++) for (let i = 0; i < w * S; i++) { const k = (((y - r.info.scroll.y) * S + j) * W + (x - r.info.scroll.x) * S + i) * 4; out.push(b[k], b[k + 1], b[k + 2], b[k + 3]); } return out; };
      const season = Object.keys(shots)[0].split('-')[0], day = shots[`${season}-day`], night = shots[`${season}-night`];
      const vAt = (r, i) => r.info.villagers.find((v) => v.id === ids[i]);
      const boxes = (r) => { const a = vAt(r, 3), l = vAt(r, 5); return [[a.x - 9 + 3, a.y - 21 - 24 + 3 + 3, 12, 16], [l.x - 9 + 3, l.y - 21 - 17 + 3, 12, 11]]; };
      const same = boxes(day).map((b, k) => { const n = boxes(night)[k]; return q(region(day, ...b)) === q(region(night, ...n)); });
      check(same.every(Boolean) && q(region(day, ...boxes(day)[0])) !== q(region(day, ...boxes(day)[1])), 'ambience-markers', { season, same });
      // two houses of the same recipe and group in different rows: the same pixels at night (whichever layer drew them)
      const hs = night.info.houses.filter((h) => !night.info.villagers.some((v) => v.x > h.rect.x - 12 && v.x < h.rect.x + h.rect.w + 12 && v.y > h.rect.y - 30 && v.y < h.rect.y + 30));
      const pairs = hs.flatMap((a) => hs.filter((b) => b.name === a.name && b.group === a.group && b.id > a.id && b.rect.y !== a.rect.y).map((b) => [a, b])).sort((p, r) => Math.abs(r[1].rect.y - r[0].rect.y) - Math.abs(p[1].rect.y - p[0].rect.y));
      const roof = (h) => region(night, h.rect.x + 2, h.rect.y + 8, h.rect.w - 4, 16);   // under the ridge, where the bird never sits
      const match = pairs.find(([a, b]) => q(roof(a)) === q(roof(b)));
      check(pairs.length ? (match ? true : false) : 'KNOWN', 'ambience-houses', { pairs: pairs.map(([a, b]) => `${a.id}@${a.rect.y} ${b.id}@${b.rect.y}`), match: match?.map((h) => h.id) });
      // off: day and summer whatever the clock
      await js(`__t.ui({ ambience: false })`); await sleep(300);
      const off = await js(`__t.clock('2026-07-15T22:30:00')`);
      await js(`__t.ui({ ambience: true })`);
      check(off.moment === 'day' && off.season === 'summer', 'ambience-off', off);
      await js('__t.clock(null)');
    }
    if (VDEBUG) {
      const shots = [png('village-debug-town', await js(`__t.sceneAt(${3 * need.w}, ${3 * need.h}, 1)`))];
      for (const [name, w, h] of [['short', 1440, 236], ['1080', 864, 884], ['tall', 1080, 1880], ['wide', 1920, 540]]) shots.push(png(`village-debug-${name}`, await js(`__t.sceneAt(${w}, ${h}, 1)`)));
      check(shots.every(Boolean), 'village-debug-shots', shots);
    }
    completed = true;
  }

  // ---- themes phase (ALDEA_AUTO_PHASE=themes, stream x; main boots on sceneSeed()): see the header ----
  async function phaseThemes() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ids = (await fromMain()).terminals.map((t) => t.id);
    const rec = (id, state, tool = null) => ({ id, kind: 'shell', state, tool, error: state === 'error' ? 'el proceso salió con código 1' : null, since: Date.now(), alive: true });
    const A = [['working', 'Bash'], ['idle'], ['idle'], ['attn'], ['idle'], ['listo'], ['working', 'Edit'], ['idle'], ['dormido']];
    for (const [i, [st, tl]] of A.entries()) await js(`__t.fakeState(${q(rec(ids[i], st, tl))})`);
    await sleep(2500);
    const png = (name, url, info) => {
      if (url) fs.writeFileSync(path.join(SCREENS ?? logDir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
      if (url && info) fs.writeFileSync(path.join(SCREENS ?? logDir, `${name}.json`), JSON.stringify({ attn: ids[3], ...info }));   // where the "!" is
      return !!url;
    };
    const hours = { morning: '07:30', day: '12:00', dusk: '19:00', night: '22:30' };
    const shoot = async (iso) => { const l = await js(`__t.clock(${q(iso)})`); await sleep(400); const n = (await js('__t.scene()')).need; const url = await js(`__t.sceneAt(${3 * n.w}, ${3 * n.h}, 1)`); return { l, url, info: await js('__t.shotInfo()') }; };
    const bmp = (u) => { const im = nativeImage.createFromDataURL(u); return { b: im.toBitmap(), w: im.getSize().width, h: im.getSize().height }; };
    const region = (r, x, y, w, h) => { const { b, w: W } = bmp(r.url), S = r.info.S, out = []; for (let j = 0; j < h * S; j++) for (let i = 0; i < w * S; i++) { const k = (((y - r.info.scroll.y) * S + j) * W + (x - r.info.scroll.x) * S + i) * 4; out.push(b[k], b[k + 1], b[k + 2], b[k + 3]); } return out; };
    // pixels of #rrggbb inside the houses' rects (the bitmap is BGRA)
    const inHouses = (r, hex) => {
      const { b, w: W } = bmp(r.url), S = r.info.S, [R, G, B] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      let n = 0;
      for (const h of r.info.houses) for (let y = (h.rect.y - r.info.scroll.y) * S; y < (h.rect.y + h.rect.h - r.info.scroll.y) * S; y++) for (let x = (h.rect.x - r.info.scroll.x) * S; x < (h.rect.x + h.rect.w - r.info.scroll.x) * S; x++) {
        const k = (y * W + x) * 4;
        if (b[k] === B && b[k + 1] === G && b[k + 2] === R) n++;
      }
      return n;
    };
    const bangBox = (r) => { const a = r.info.villagers.find((v) => v.id === ids[3]); return a && [a.x - 9 + 3, a.y - 21 - 24 + 3 + 3, 12, 16]; };
    const housesNow = async () => q((await js('__t.scene()')).houses.map((h) => [h.id, h.x, h.y]));
    const spotsNow = async () => q((await js('__t.themeInfo()')).spots);   // every spot, sleep spot and home of the layout
    // 1. classic: the baseline (its 4 moments in January)
    const c0 = await js('__t.themeInfo()'), px0 = await js('__t.themePixels()'), houses0 = await housesNow(), spots0 = await spotsNow();
    const classic = {};
    await shoot('2026-01-15T07:30:00');   // a first shot settles everyone on their places
    for (const [m, hm] of Object.entries(hours)) { classic[m] = await shoot(`2026-01-15T${hm}:00`); png(`themes-classic-${m}`, classic[m].url, classic[m].info); }
    await js(`__t.clock('2026-01-15T12:00:00')`); await sleep(300);
    // 2. dark fantasy, live: a dissolve in place (none under reduced motion), nothing moves
    const still = await js(`matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('still')`);
    await js(`__t.setUi({ theme: 'dark-fantasy' })`);
    const d0 = await js('__t.themeInfo()');
    await sleep(800);
    const d1 = await js('__t.themeInfo()'), px1 = await js('__t.themePixels()');
    check(c0.theme === 'classic' && d1.theme === 'dark-fantasy' && d1.art === 'dark-fantasy' && (await fromMain()).ui.theme === 'dark-fantasy', 'themes-switch', { from: c0.theme, to: d1.theme, art: d1.art });
    check(still ? (d0.dissolve ? false : 'KNOWN') : d0.dissolve, 'themes-dissolve', { dissolve: d0.dissolve, still });
    check(['bang', 'check', 'zee'].every((k) => !!px0[k] && px1[k] === px0[k]) && !!px0.char && px1.char !== px0.char, 'themes-pixels',
      { bang: px1.bang === px0.bang, check: px1.check === px0.check, zee: px1.zee === px0.zee, charGraded: px1.char !== px0.char });
    check(houses0 === await housesNow() && spots0 === await spotsNow(), 'themes-nothing-moves', { houses: houses0 === await housesNow(), spots: spots0 === await spotsNow() });
    const want = ['tree.dead', 'prop.df.lantern', 'part.df.spire', 'flat.df.mush'], names = Object.keys(d1.pieces);
    const own = (d1.faults ?? []).filter((f) => /^D[12] /.test(f));
    check(want.every((w) => names.some((n) => n.startsWith(w))) && d1.faults && !own.length && d1.faults.length <= (c0.faults?.length ?? 0), 'themes-props',
      { pieces: Object.fromEntries(names.map((n) => [n, d1.pieces[n].length])), faults: d1.faults?.slice(0, 5), classicFaults: c0.faults?.length });
    check(d1.vars['--bg'] !== c0.vars['--bg'] && d1.vars['--text'] !== c0.vars['--text'] && ['--attn', '--attn-hi', '--attn-lo'].every((k) => d1.vars[k] === c0.vars[k] && !!d1.vars[k]), 'themes-ui', { classic: c0.vars, dark: d1.vars });
    // 3. its moments in two seasons (January and July: summer and winter in the south)
    const dark = {};
    for (const month of ['01', '07']) for (const [m, hm] of Object.entries(hours)) {
      const r = await shoot(`2026-${month}-15T${hm}:00`);
      png(`themes-dark-${r.l.season}-${m}`, r.url, r.info);
      if (month === '01') dark[m] = r;
    }
    const sameBang = Object.keys(hours).map((m) => { const a = bangBox(classic[m]), b = bangBox(dark[m]); return !!a && !!b && q(region(classic[m], ...a)) === q(region(dark[m], ...b)); });
    check(sameBang.every(Boolean), 'themes-bang-onscreen', { moments: Object.keys(hours), same: sameBang });
    const lit = themeOf('dark-fantasy').lit['#feae34'];
    const ember = { day: inHouses(dark.day, lit), night: inHouses(dark.night, lit), classicDay: inHouses(classic.day, lit) };
    check(ember.day > 0 && ember.night > 0 && ember.classicDay === 0, 'themes-windows', ember);
    // a close-up of the props at 400 %: crops [name prefix (@house: the first house), w, h, up, left] around the first piece
    // of each name in r (layout px); each crop at 1 art px = 4 device px, nearest neighbor (never a smoothed resize)
    const closeup = (r, pieces, list, file) => {
      const S = r.info.S, at = (n) => (n === '@house' ? r.info.houses[0] && { x: r.info.houses[0].rect.x, y: r.info.houses[0].rect.y } : Object.entries(pieces).find(([k]) => k.startsWith(n))?.[1][0]);
      const cs = list.map(([n, w, h, up, left]) => { const p = at(n); return p && [p.x - left, p.y - up, w, h]; }).filter(Boolean);
      const src = nativeImage.createFromDataURL(r.url), k = 4, tiles = []; // the shot is at 3x: x2 more
      if (!cs.length) cs.push([0, 0, 8, 8]);
      for (const [x, y, w, h] of cs) { const t = src.crop({ x: (x - r.info.scroll.x) * S, y: (y - r.info.scroll.y) * S, width: w * S, height: h * S }), z = t.getSize(); if (z.width && z.height) tiles.push({ b: t.toBitmap(), w: z.width, h: z.height, f: k >> 1 }); }
      const W = tiles.reduce((n, t) => n + t.w * t.f + 8, 8), H = Math.max(...tiles.map((t) => t.h * t.f)) + 16;
      const out = Buffer.alloc(W * H * 4);
      for (let i = 0; i < out.length; i += 4) { out[i] = 0x88; out[i + 1] = 0x69; out[i + 2] = 0x5a; out[i + 3] = 255; }   // #5a6988, BGRA
      let x0 = 8;
      for (const t of tiles) {
        for (let y = 0; y < t.h * t.f; y++) for (let x = 0; x < t.w * t.f; x++) { const s0 = ((Math.floor(y / t.f) * t.w) + Math.floor(x / t.f)) * 4, d = ((y + 8) * W + x0 + x) * 4; if (t.b[s0 + 3]) t.b.copy(out, d, s0, s0 + 4); }
        x0 += t.w * t.f + 8;
      }
      fs.writeFileSync(path.join(SCREENS ?? logDir, `${file}.png`), nativeImage.createFromBitmap(out, { width: W, height: H }).toPNG());
      return tiles.length;
    };
    const dfTiles = closeup(dark.day, d1.pieces, [['prop.df.grave', 60, 44, 26, 14], ['prop.df.lantern', 28, 28, 26, 14], ['part.df.spire', 40, 72, 64, 20], ['tree.dead1', 34, 36, 34, 17],
      ['tree.dead2', 26, 42, 40, 13], ['prop.df.crystal', 24, 20, 16, 12], ['flat.df.mush', 24, 18, 12, 12]], 'themes-props-closeup');
    check(dfTiles >= 4, 'themes-closeup', { tiles: dfTiles });
    // 3b. stream b-themes: Invierno nevado, live from dark fantasy: the same checks (the exempt pixels, nothing
    // moves, their props on screen and clean, the UI roles, the "!" box the same as classic's at every moment, the lit
    // windows), their 4 moments and a close-up of their props by day and at night
    const NEW = {
      winter: { want: ['tree.wi.', 'prop.wi.lamp', 'prop.wi.snowman', 'flat.wi.'],
        cs: [['@house', 40, 44, 2, 2], ['prop.wi.snowman', 34, 26, 22, 12], ['prop.wi.lamp', 22, 26, 24, 11], ['tree.wi.pine', 28, 32, 30, 14], ['tree.wi.fir', 32, 44, 42, 16],
          ['tree.wi.birch', 26, 32, 30, 13], ['flat.wi.pond', 52, 16, 12, 16], ['prop.wi.drift', 22, 18, 13, 11]] },
    };
    for (const [id, T] of Object.entries(NEW)) {
      await js(`__t.setUi({ theme: ${q(id)} })`); await sleep(1500);
      const t1 = await js('__t.themeInfo()'), px = await js('__t.themePixels()'), names = Object.keys(t1.pieces);
      check(t1.theme === id && t1.art === id && (await fromMain()).ui.theme === id, `themes-${id}-switch`, { theme: t1.theme, art: t1.art });
      check(['bang', 'check', 'zee'].every((k) => px[k] === px0[k]) && !!px.char && px.char !== px0.char, `themes-${id}-pixels`,
        { bang: px.bang === px0.bang, check: px.check === px0.check, zee: px.zee === px0.zee, charGraded: px.char !== px0.char });
      check(houses0 === await housesNow() && spots0 === await spotsNow(), `themes-${id}-nothing-moves`, { houses: houses0 === await housesNow(), spots: spots0 === await spotsNow() });
      const own = (t1.faults ?? []).filter((f) => /^D[12] /.test(f));
      check(T.want.every((w) => names.some((n) => n.startsWith(w))) && t1.faults && !own.length && t1.faults.length <= (c0.faults?.length ?? 0), `themes-${id}-props`,
        { pieces: Object.fromEntries(names.map((n) => [n, t1.pieces[n].length])), faults: t1.faults?.slice(0, 5), classicFaults: c0.faults?.length });
      check(t1.vars['--bg'] !== c0.vars['--bg'] && ['--attn', '--attn-hi', '--attn-lo'].every((k) => t1.vars[k] === c0.vars[k] && !!t1.vars[k]), `themes-${id}-ui`, { vars: t1.vars });
      const shots = {};
      for (const [m, hm] of Object.entries(hours)) { shots[m] = await shoot(`2026-01-15T${hm}:00`); png(`themes-${id}-${m}`, shots[m].url, shots[m].info); }
      const same = Object.keys(hours).map((m) => { const a = bangBox(classic[m]), b = bangBox(shots[m]); return !!a && !!b && q(region(classic[m], ...a)) === q(region(shots[m], ...b)); });
      check(same.every(Boolean), `themes-${id}-bang-onscreen`, { moments: Object.keys(hours), same });
      // windows: lit day and night, or (v2 litAt: dusk and night) dark by day, lit at night
      const lamp = themeOf(id).lit['#feae34'], win = { day: inHouses(shots.day, lamp), night: inHouses(shots.night, lamp), litAt: themeOf(id).litAt ?? null };
      check((win.litAt ? win.day === 0 : win.day > 0) && win.night > 0, `themes-${id}-windows`, win);
      // v2: the falling snow inside the CPU budget (the renderer < 5% of a core over 15 s at night, the scene's own limit),
      // drawing flakes; with motion off none
      if (themeOf(id).snowfall) {
        await js(`__t.clock('2026-01-15T22:30:00')`); await sleep(500);
        const pid = wc.getOSProcessId(), cpu = async () => {
          app.getAppMetrics(); const f0 = await js('__t.frames()'); await sleep(15000);
          const r = app.getAppMetrics().find((m) => m.pid === pid)?.cpu.percentCPUUsage, f1 = await js('__t.frames()');
          return { rendererPct: r === undefined ? null : +r.toFixed(2), drawsPerSec: +((f1 - f0) / 15).toFixed(1), flakes: (await js('__t.scene()')).snow };
        };
        const on = await cpu();
        await js(`__t.setUi({ motion: false })`); await sleep(500);
        const off = await cpu();
        await js(`__t.setUi({ motion: true })`); await sleep(300);
        check(on.rendererPct !== null && on.rendererPct < 5 && on.flakes > 0 && off.flakes === 0, `themes-${id}-snow-cpu`, { on, off });
      }
      const tiles = closeup(shots.day, t1.pieces, T.cs, `themes-${id}-props-closeup-day`) + closeup(shots.night, t1.pieces, T.cs, `themes-${id}-props-closeup-night`);
      check(tiles >= 8, `themes-${id}-closeup`, { tiles });
    }
    // 3c. the aging feature under the graded themes: an aged villager (85 %: grey hair, hunched, a cane) is recolored by its
    // age first, then takes the theme's character grade like anyone (classic: as it is); crops of it by day and at night
    {
      const id = ids[1], aged = [];
      await js(`__t.fakeState(${q({ ...rec(id, 'idle'), ctx: 85 })})`); await sleep(800);
      for (const th of ['classic', 'dark-fantasy', 'winter']) {
        await js(`__t.setUi({ theme: ${q(th)} })`); await sleep(1200);
        for (const m of ['day', 'night']) {
          const r = await shoot(`2026-01-15T${hours[m]}:00`), v = r.info.villagers.find((x) => x.id === id), S = r.info.S;
          const im = nativeImage.createFromDataURL(r.url).crop({ x: (v.x - 20 - r.info.scroll.x) * S, y: (v.y - 40 - r.info.scroll.y) * S, width: 40 * S, height: 48 * S });
          fs.writeFileSync(path.join(SCREENS ?? logDir, `themes-aged-${th}-${m}.png`), im.toPNG());
          aged.push({ th, m, age: (await js('__t.villagers()')).find((x) => x.id === id)?.age, png: im.toPNG().length });
        }
      }
      await js(`__t.fakeState(${q(rec(id, 'idle'))})`); await sleep(400);
      check(aged.every((a) => a.age === 4 && a.png > 0), 'themes-aged', { aged });
    }
    // 4. back to classic, live
    await js(`__t.setUi({ theme: 'classic' })`); await sleep(800);
    const c1 = await js('__t.themeInfo()');
    check(c1.theme === 'classic' && !Object.keys(c1.pieces).length && c1.vars['--bg'] === c0.vars['--bg'] && houses0 === await housesNow() && q(await js('__t.themePixels()')) === q(px0), 'themes-back', { theme: c1.theme, pieces: Object.keys(c1.pieces).length, bg: c1.vars['--bg'] });
    // 5. every hall type: the 8 groups, one terminal more each, every graded theme at day and at night
    for (let i = 0; i < 4; i++) { await newGroupMenu(); await sleep(150); }
    let snap = await fromMain();
    for (const g of snap.groups) if (!snap.terminals.some((t) => t.group === g.id)) { await js(`__t.create({ group: ${q(g.id)}, cwd: ${q(SANDBOX)}, kind: 'shell' })`); await sleep(250); }
    snap = await fromMain();
    await waitFor(`__t.scene().villagers === ${snap.terminals.length}`, 15000);
    const halls = {};
    for (const id of ['dark-fantasy', 'winter']) {
      await js(`__t.setUi({ theme: ${q(id)} })`); await sleep(1500);
      for (const m of ['day', 'night']) { const r = await shoot(`2026-01-15T${hours[m]}:00`); png(`themes-${id === 'dark-fantasy' ? 'dark' : id}-8halls-${m}`, r.url); }
      const e = await js('__t.themeInfo()');
      halls[id] = { faults: e.faults?.slice(0, 5), own: e.faults?.filter((f) => /^D[12] /.test(f)).length ?? null, pieces: Object.keys(e.pieces).length };
    }
    check(snap.groups.length === 8 && Object.values(halls).every((h) => h.own === 0), 'themes-8halls', { groups: snap.groups.length, halls });
    await js(`__t.setUi({ theme: 'classic' })`);
    await js('__t.clock(null)');
    completed = true;
  }

  // ---- the aging feature (ALDEA_AUTO_PHASE=aging): see the header ----
  async function phaseAging() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const ids = (await fromMain()).terminals.map((t) => t.id), A = ids[5], Y = ids[6], dir = path.join(logDir, 'aging');
    fs.mkdirSync(dir, { recursive: true });
    const rec = (id, state, o = {}) => ({ id, kind: 'shell', state, tool: state === 'working' ? 'Bash' : null, error: null, since: Date.now(), alive: true, ...o });
    const fake = (r) => js(`__t.fakeState(${q(r)})`);
    const vil = async (id) => (await js('__t.villagers()')).find((v) => v.id === id);
    await js(`__t.clock('2026-01-15T12:00:00')`); await sleep(400);
    const shoot = async () => { const n = (await js('__t.scene()')).need; const url = await js(`__t.sceneAt(${3 * n.w}, ${3 * n.h}, 1)`); return { url, info: await js('__t.shotInfo()') }; };
    // a crop of a shot in layout px (each = S device px), saved as aging/<name>.png
    const crop = (r, name, x, y, w, h) => {
      const S = r.info.S, im = nativeImage.createFromDataURL(r.url).crop({ x: (x - r.info.scroll.x) * S, y: (y - r.info.scroll.y) * S, width: w * S, height: h * S });
      fs.writeFileSync(path.join(dir, `${name}.png`), im.toPNG());
      return im;
    };
    const posIn = (r, id) => r.info.villagers.find((v) => v.id === id);
    const region = (r, x, y, w, h) => { const im = nativeImage.createFromDataURL(r.url), b = im.toBitmap(), W = im.getSize().width, S = r.info.S, out = []; for (let j = 0; j < h * S; j++) for (let i = 0; i < w * S; i++) { const k = (((y - r.info.scroll.y) * S + j) * W + (x - r.info.scroll.x) * S + i) * 4; out.push(b[k], b[k + 1], b[k + 2], b[k + 3]); } return out; };
    // #fee761 pixels inside a house's rect (the bitmap is BGRA): its glass lit
    const litIn = (r, house) => {
      const h = r.info.houses.find((x) => x.id === house);
      if (!h) return -1;
      const im = nativeImage.createFromDataURL(r.url), b = im.toBitmap(), W = im.getSize().width, S = r.info.S;
      let n = 0;
      for (let y = (h.rect.y - r.info.scroll.y) * S; y < (h.rect.y + h.rect.h - r.info.scroll.y) * S; y++) for (let x = (h.rect.x - r.info.scroll.x) * S; x < (h.rect.x + h.rect.w - r.info.scroll.x) * S; x++) {
        const k = (y * W + x) * 4;
        if (b[k] === 0x61 && b[k + 1] === 0xe7 && b[k + 2] === 0xfe) n++;
      }
      return n;
    };
    // 1. the stages, on the same villager
    const stages = [];
    for (const pct of [0, 25, 50, 75, 85, 95]) {
      await fake(rec(A, 'idle', { ctx: pct })); await sleep(700);
      const v = await vil(A), r = await shoot(), p = posIn(r, A);
      crop(r, `stage-${pct}`, p.x - 20, p.y - 40, 40, 48);
      stages.push([pct, v.age, v.slow]);
    }
    check(q(stages.map((x) => x[1])) === q([0, 1, 2, 3, 4, 4]) && q(stages.map((x) => x[2])) === q([1, 1, 0.9, 0.8, 0.6, 0.6]), 'aging-stages', { stages });
    // 2. the veteran's marks
    const marks = [];
    for (const n of [1, 2, 3, 7]) {
      await fake(rec(A, 'idle', { ctx: 20, compactions: n })); await sleep(600);
      const v = await vil(A), r = await shoot(), p = posIn(r, A);
      if (n <= 3) crop(r, `veteran-${n}`, p.x - 20, p.y - 40, 40, 48);
      marks.push(v.marks);
    }
    check(q(marks) === q([1, 2, 3, 7]), 'aging-marks', { marks });
    // 3. the "!" over an old veteran: the same box as over a young one, and it wins over a compaction
    await fake(rec(Y, 'attn')); await fake(rec(A, 'attn', { ctx: 95, compactions: 2, compacting: true })); await sleep(1500);
    {
      const r = await shoot(), a = posIn(r, A), y = posIn(r, Y), box = (p) => [p.x - 9 + 3, p.y - 21 - 24 + 3 + 3, 12, 16];
      crop(r, 'bang-old', a.x - 20, a.y - 52, 40, 60); crop(r, 'bang-young', y.x - 20, y.y - 52, 40, 60);
      check(q(region(r, ...box(a))) === q(region(r, ...box(y))), 'aging-bang-same', { old: a, young: y });
      const v = await vil(A);
      check(v.home !== 'inside' && !v.compact && v.age === 4, 'aging-bang-wins', v);
    }
    await fake(rec(Y, 'idle'));
    // 4. a compaction cycle (an idle one: nobody of its group works, so the smoke is the hearth's), frames for the GIF
    await fake(rec(A, 'idle', { ctx: 93, compactions: 0 })); await sleep(1500);
    const house = (await vil(A)).house;
    const base = await shoot(), hRect = base.info.houses.find((h) => h.id === house)?.rect, a0 = posIn(base, A);
    if (!hRect) throw new Error(`no house for ${A}: ${q(await vil(A))}`);
    const lit0 = litIn(base, house);
    // the frame: the villager where it stands and its house, padded, the same rect every frame
    const fx = Math.min(a0.x - 24, hRect.x - 8), fy = Math.min(a0.y - 44, hRect.y - 40), fw = Math.max(a0.x + 24, hRect.x + hRect.w + 8) - fx, fh = Math.max(a0.y + 12, hRect.y + hRect.h + 12) - fy;
    let k = 0;
    const frame = async () => { const r = await shoot(); crop(r, `cycle-${String(k++).padStart(3, '0')}`, fx, fy, fw, fh); return r; };
    await frame(); await frame();
    await fake(rec(A, 'idle', { ctx: 93, compactions: 0, compacting: true }));
    let inAt = 0, rIn = null;
    for (const end = Date.now() + 25000; Date.now() < end;) {
      const r = await frame(), v = await vil(A);
      if (v.home === 'inside' && !inAt) inAt = Date.now();
      if (inAt && Date.now() - inAt > 2500) { rIn = r; break; }
      await sleep(250);
    }
    const amb = await js('__t.ambient()'), smokes = amb.actors.filter((x) => x.kind === 'smoke' && x.building === house);
    const vIn = await vil(A);
    check(!!rIn && vIn.home === 'inside' && amb.memories.includes(house) && litIn(rIn, house) > 0 && lit0 === 0 && (smokes.length ? smokes.every((x) => x.on) : 'KNOWN'),
      'aging-compact-home', { inside: vIn.home, memories: amb.memories, house, lit0, lit: rIn && litIn(rIn, house), smokes });
    await fake(rec(A, 'idle', { ctx: null, compactions: 1, compacting: false }));
    let outAt = 0, rOut = null;
    for (const end = Date.now() + 10000; Date.now() < end;) {
      const r = await frame(), v = await vil(A);
      if (v.home !== 'inside' && !outAt) outAt = Date.now();
      if (outAt && Date.now() - outAt > 2000) { rOut = r; break; }
      await sleep(250);
    }
    const vOut = await vil(A), amb2 = await js('__t.ambient()');
    check(!!rOut && vOut.home !== 'inside' && vOut.age === 0 && vOut.marks === 1 && !amb2.memories.length && litIn(rOut, house) === 0 && amb2.actors.filter((x) => x.kind === 'smoke' && x.building === house).every((x) => !x.on),
      'aging-compact-out', { v: vOut, memories: amb2.memories, lit: rOut && litIn(rOut, house), frames: k });
    // 5. a compaction that ends with the context still high: out, still old
    await fake(rec(A, 'idle', { ctx: 97, compactions: 1, compacting: true }));
    await waitFor(`__t.villagers().find((v) => v.id === ${q(A)}).home === 'inside'`, 25000);
    {
      // its house answers for it while it's in: hovering the house shows its tooltip, "compactando"
      const r = await shoot(), h = r.info.houses.find((x) => x.id === house).rect, c = await js(`__t.at(${h.x + (h.w >> 1)}, ${h.y + (h.h >> 1)})`);
      ev({ type: 'mouseMove', x: c.x, y: c.y }); await sleep(300);
      const t = await js(`(() => { const t = __t.idoc.getElementById('scene-tip'); return t.hidden ? null : t.textContent; })()`);
      check(/(compactando|compacting)/.test(t ?? ''), 'aging-house-tip', { tip: t, at: c });
      ev({ type: 'mouseMove', x: 2, y: 2 }); await sleep(150);
    }
    await fake(rec(A, 'idle', { ctx: 97, compactions: 1, compacting: false }));
    await waitFor(`__t.villagers().find((v) => v.id === ${q(A)}).home !== 'inside'`, 10000); await sleep(1200);
    { const r = await shoot(), p = posIn(r, A); crop(r, 'failed-out', p.x - 20, p.y - 40, 40, 48); }
    const vf = await vil(A);
    check(vf.home !== 'inside' && vf.age === 4 && vf.marks === 1, 'aging-compact-failed', vf);
    // 5b. the hearth: a villager whose house has a chimney (Colmena's has none): compacting, its chimney smokes though
    // nobody of its group works
    {
      const all = await js('__t.villagers()'), chim = new Set((await js('__t.ambient()')).actors.filter((x) => x.kind === 'smoke').map((x) => x.building));
      const H = all.find((v) => v.house && chim.has(v.house) && v.id !== A);
      if (!H) check('KNOWN', 'aging-hearth', { why: 'no villager lives in a house with a chimney', houses: all.map((v) => v.house) });
      else {
        const snap = await fromMain(), gid = snap.terminals.find((x) => x.id === H.id).group, mates = snap.terminals.filter((t) => t.group === gid).map((t) => t.id);
        for (const id of mates) await fake(rec(id, 'idle'));
        await sleep(600);
        const before = (await js('__t.ambient()')).actors.filter((x) => x.kind === 'smoke' && x.building === H.house).map((x) => x.on);
        await fake(rec(H.id, 'idle', { ctx: 90, compacting: true }));
        await waitFor(`__t.villagers().find((v) => v.id === ${q(H.id)}).home === 'inside'`, 25000); await sleep(1200);
        const r = await shoot(), during = (await js('__t.ambient()')).actors.filter((x) => x.kind === 'smoke' && x.building === H.house).map((x) => x.on);
        const h = r.info.houses.find((x) => x.id === H.house).rect;
        crop(r, 'hearth', h.x - 12, h.y - 40, h.w + 24, h.h + 52);
        await fake(rec(H.id, 'idle', { ctx: null, compactions: 1 }));
        await waitFor(`__t.villagers().find((v) => v.id === ${q(H.id)}).home !== 'inside'`, 10000); await sleep(600);
        const after = (await js('__t.ambient()')).actors.filter((x) => x.kind === 'smoke' && x.building === H.house).map((x) => x.on);
        check(before.every((x) => !x) && during.length && during.every(Boolean) && after.every((x) => !x) && litIn(r, H.house) > 0, 'aging-hearth', { id: H.id, house: H.house, before, during, after, lit: litIn(r, H.house) });
      }
    }
    // 6. the tooltip, by a real hover
    const tipOf = async () => {
      for (let n = 0; n < 20; n++) {
        const p = await js('__t.villager(5)');
        // its own tooltip (Colmena's): one that strolled under the well's "+" (in front of everyone) answers with the well's
        if (p) { ev({ type: 'mouseMove', x: p.x, y: p.y }); await sleep(150); const t = await js(`(() => { const t = __t.idoc.getElementById('scene-tip'); return t.hidden ? null : t.textContent; })()`); if (/colmena/i.test(t ?? '')) return t; }
        ev({ type: 'mouseMove', x: 2, y: 2 }); await sleep(400);
      }
      return null;
    };
    const tip = await tipOf();
    check(/(contexto 97 %|context 97%)/.test(tip ?? '') && /(compactada 1 vez|compacted once)/.test(tip ?? ''), 'aging-tooltip', { tip });
    // 7. Opciones off: everyone young, the tooltip says nothing about it; on again
    await js(`__t.setUi({ aging: false })`); await sleep(800);   // the Opciones row's path (setUi: the patch, then changed())
    const off = (await js('__t.villagers()')).map((v) => [v.age, v.marks]), tipOff = await tipOf();
    await js(`__t.setUi({ aging: true })`); await sleep(800);
    const on = (await vil(A)).age;
    check(off.every(([a, m]) => a === 0 && m === 0) && tipOff !== null && !/contexto|context/.test(tipOff) && on === 4 && (await fromMain()).ui.aging === true, 'aging-off', { off, tipOff, on });
    // 8. a loose one (the plaza, no house of its own) never vanishes: it stays put writing its memories, hovered as ever
    {
      const cr = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`), L0 = cr?.terminal?.id;
      if (!L0) throw new Error(`create loose: ${q(cr)}`);
      await waitFor('__t.scene().villagers === 10', 15000); await sleep(6000);   // the plaza's new plot grows, it walks out
      await fake(rec(L0, 'idle', { ctx: 88, compactions: 1, compacting: true })); await sleep(2500);
      const a = await vil(L0), r = await shoot(), p = posIn(r, L0);
      crop(r, 'plaza-compacting', p.x - 40, p.y - 44, 80, 56);
      await sleep(1500);
      const b = await vil(L0), c = await js(`__t.at(${a.x}, ${a.y - 8})`);
      ev({ type: 'mouseMove', x: c.x, y: c.y }); await sleep(300);
      const tip = await js(`(() => { const t = __t.idoc.getElementById('scene-tip'); return t.hidden ? null : t.textContent; })()`), hit = await js(`__t.hitAt(${c.x}, ${c.y})`);
      ev({ type: 'mouseMove', x: 2, y: 2 }); await sleep(150);
      await fake(rec(L0, 'idle', { ctx: null, compactions: 2 })); await sleep(800);
      const d = await vil(L0);
      check(!a.house && a.compact && a.writing && a.home === null && a.x === b.x && a.y === b.y && /(compactando|compacting)/.test(tip ?? '') && hit?.kind === 'terminal' && hit?.id === L0
        && !d.writing && !d.compact && d.marks === 2, 'aging-plaza-writes', { during: a, still: a.x === b.x && a.y === b.y, tip, hit, after: d });
    }
    ev({ type: 'mouseMove', x: 2, y: 2 });
    await js('__t.clock(null)');
    completed = true;
  }

  // ---- the aging feature with a REAL Claude Code (ALDEA_AUTO_PHASE=aging-real, opt-in: it spends a few tokens): see the header ----
  async function phaseAgingReal() {
    // the % must not depend on the developer's own Claude settings (an autoCompactWindow there): main reads an empty folder
    process.env.ALDEA_CLAUDE_SETTINGS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aldea-cfg-'));
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    const cr = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'claude' })`), id = cr?.terminal?.id;
    if (!id) throw new Error(`create claude: ${q(cr)}`);
    if (!(await claudeReady(id))) throw new Error(`${id} never showed the prompt`);
    await goto(1, id);
    const rec = async () => stateIn(await fromMain(), id);
    const vil = async () => (await js('__t.villagers()')).find((v) => v.id === id);
    const line = (re, t0) => since(t0).find((l) => re.test(l)) ?? null;
    // 1. one tiny prompt: the % main read against the transcript's last reply, counted here on its own
    let t0 = Date.now();
    await type('di hola en una palabra'); press('Enter');
    await waitLog(new RegExp(`hook ${id} Stop`), t0, 120000);
    await waitLog(new RegExp(`context ${id} \\d+`), t0, 15000);
    const sid = (await fromMain()).terminals.find((t) => t.id === id)?.sessionId;
    const root = path.join(os.homedir(), '.claude', 'projects');
    const tfile = sid && fs.existsSync(root) ? fs.readdirSync(root).map((d) => path.join(root, d, `${sid}.jsonl`)).find((f) => fs.existsSync(f)) : null;
    const lastReply = tfile ? fs.readFileSync(tfile, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((o) => o?.type === 'assistant' && o.message?.usage && o.message.model !== '<synthetic>' && !o.isSidechain).at(-1) : null;
    const u = lastReply?.message?.usage, tokens = u ? u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens : null;
    const cl = line(new RegExp(`context ${id} \\d+`), t0), [pct, frac] = cl ? cl.split(' ').slice(-2) : [];
    const r1 = await rec();
    check(!!cl && Number(frac?.split('/')[0]) === tokens && r1.ctx === Number(pct), 'aging-real-pct', { line: cl, transcriptTokens: tokens, model: lastReply?.message?.model, ctx: r1.ctx, file: tfile });
    // 2. /compact: the hooks in order, the villager goes in and comes out young with one feather
    // the reply left it listo (AUTO's window is never focused, so nobody "saw" it): its bubble keeps it outside. A person
    // typing /compact has it focused (idle): main's record set to idle, as that focus would
    fakeState(id, 'idle'); await sleep(300);
    t0 = Date.now();
    await js(`__t.watchHome(${q(id)})`);
    await type('/compact'); press('Enter');
    const pre = await waitLog(new RegExp(`hook ${id} PreCompact`), t0, 30000);
    // a loose one (no house of its own, as this first-run terminal) writes its memories where it stands; one with a house goes in
    let inOrWriting = null;
    for (const end = Date.now() + 6000; Date.now() < end && !inOrWriting; await sleep(150)) { const v = await vil(); if (v.writing) inOrWriting = 'writing'; else if (v.home === 'inside') inOrWriting = 'inside'; }
    const ss = await waitLog(new RegExp(`hook ${id} SessionStart\\s+compact`), t0, 180000);
    const post = await waitLog(new RegExp(`hook ${id} PostCompact`), t0, 30000);
    await waitFor(`__t.villagers().find((v) => v.id === ${q(id)}).home === null`, 20000); await sleep(2500);
    const seen = await js(`__t.homeSeen(${q(id)})`), r2 = await rec(), v2 = await vil(), saved = (await fromMain()).terminals.find((t) => t.id === id)?.compactions;
    check(!!pre && !!ss && !!post && pre <= ss && (inOrWriting === 'writing' || seen.includes('inside')) && v2.home === null && !v2.writing && r2.compactions === 1 && saved === 1 && v2.marks === 1 && v2.age === 0 && !r2.compacting,
      'aging-real-compact', { saved, inOrWriting, pre: pre && pre - t0, sessionStartCompact: ss && ss - t0, post: post && post - t0, seen, compactions: r2.compactions, ctx: r2.ctx, villager: v2, context: since(t0).filter((l) => l.includes(`context ${id}`)) });
    // 3. /compact, then Esc at once: cancelled, it ends at once; a prompt after it leaves it out and uncounted
    fakeState(id, 'idle'); await sleep(300);
    t0 = Date.now();
    await js(`__t.watchHome(${q(id)})`);
    await type('/compact'); press('Enter');
    const pre2 = await waitLog(new RegExp(`hook ${id} PreCompact`), t0, 30000);
    await sleep(1200);   // long enough to set off home
    const during = (await rec()).compacting, going = (await vil()).home;
    press('Escape'); await sleep(1500);
    const afterEsc = await rec();
    const t1 = Date.now();
    await type('di ok'); press('Enter');
    await waitLog(new RegExp(`hook ${id} Stop`), t1, 120000); await sleep(1500);
    const r3 = await rec(), v3 = await vil(), raced = !!line(new RegExp(`hook ${id} (PostCompact|SessionStart\\s+compact)`), t0);
    check(!!pre2 && during === true && afterEsc.compacting === false && !r3.compacting && v3.home !== 'inside' && (raced ? 'KNOWN' : r3.compactions === 1),
      'aging-real-cancel', { pre2: !!pre2, during, going, afterEsc: afterEsc.compacting, compacting: r3.compacting, compactions: r3.compactions, home: v3.home, seen: await js(`__t.homeSeen(${q(id)})`), raced });
    completed = true;
  }

  // ---- the first run for someone who isn't the author (ALDEA_AUTO_PHASE=first, Task 34): see the header ----
  async function phaseFirst() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    const w = () => js('__t.welcome()');
    const settled = async () => { await waitFor(`__t.welcome().claude !== null`, 10000); await sleep(150); return w(); };
    const text = (sel) => js(`[...document.querySelectorAll(${q(sel)})].map((e) => e.textContent)`);
    // a point past the real window (the fake vertical display is taller than this notebook's 912 DIP screen) can get no
    // real input: there the element's own click(), logged (the first-run town is shorter since groups design 1.A: its
    // tips sit lower on the island)
    const click = async (sel) => {
      const p = await rect(sel);
      if (p.y >= (await js('innerHeight')) || p.x >= (await js('innerWidth'))) { log(`auto click-offview ${sel} ${p.x},${p.y}`); await js(`document.querySelector(${q(sel)}).click()`); await sleep(300); return; }
      ev({ type: 'mouseMove', x: p.x, y: p.y });
      ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(300);
    };
    // cut from the whole page in device pixels: capturePage(rect) at 125 % resamples a CSS rect, blurring the pixel grid
    const shotOf = async (name, sel) => {
      const r = await js(`(() => { const r = document.querySelector(${q(sel)}).getBoundingClientRect(), d = devicePixelRatio, x = Math.round(r.x * d), y = Math.round(r.y * d);
        return { x, y, width: Math.round(r.right * d) - x, height: Math.round(r.bottom * d) - y }; })()`);
      try { await cutShot(path.join(SCREENS ?? logDir, `aldea-34-${name}.png`), r); }
      catch (e) { log(`auto shot-error ${name} ${e.message}`); }
    };
    // the card's words and buttons now
    const card = async () => ({ status: (await w()).claude?.status, line: (await text('.wc-status span'))[0], btns: await text('#welcome .wc-btn'), steps: (await text('.wc-h')).length });
    const both = async (name) => {
      await shotOf(`welcome-${name}-es`, '#panel');
      await js(`__t.setUi({ language: 'en' })`); await sleep(300);
      await shotOf(`welcome-${name}-en`, '#panel');
      await js(`__t.setUi({ language: 'es' })`); await sleep(300);
    };
    // the fake flipped (null = the real check), then a real click on "Reintentar": how many checks main ran
    const retry = async (fake) => {
      fakeClaude(fake);
      const t0 = Date.now();
      await click('#welcome [data-k="retry"]');
      await settled();
      return since(t0).filter((l) => / claude /.test(l)).length;
    };

    await firstRun();
    await shotOf('titlebar-empty', '#titlebar');
    const want = process.env.ALDEA_FAKE_CLAUDE || 'ok';
    const b = await settled();
    check(b.claude?.status === want && (await card()).steps === 3, 'welcome-boot', { want, ...(await card()) });

    // tips: none in AUTO until the driver asks (a drop that would show first-drag)
    wc.send('magnet', { edge: null, drop: true }); await sleep(600);
    check((await js('__t.tip()')) === null && !(await fromMain()).ui.tipsSeen.length, 'tips-off-in-auto', { tip: await js('__t.tip()') });

    // a real install found at boot has no "Reintentar": read again as missing first
    if (want === 'ok') { fakeClaude('missing'); await js('__t.welcomeRead()'); await settled(); }
    const n1 = await retry('missing'), c1 = await card();
    const t0 = Date.now();
    await click('#welcome [data-k="guide"]');
    const guide = since(t0).some((l) => l.endsWith('open guide auto-skip'));
    check(c1.status === 'missing' && n1 === 1 && q(c1.btns) === q(['Guía de instalación', 'Reintentar', 'Abrir una shell']) && c1.line === 'Falta Claude Code' && guide,
      'welcome-missing', { reads: n1, ...c1, guide });
    await both('missing');
    const n2 = await retry('cmd'), c2 = await card();
    check(c2.status === 'cmd' && n2 === 1 && q(c2.btns) === q(['Ejecutar «claude install»', 'Guía de instalación', 'Reintentar', 'Abrir una shell']) && /npm/.test(c2.line ?? ''), 'welcome-cmd', { reads: n2, ...c2 });
    await both('cmd');
    // installed meanwhile: the same button turns it green, no restart
    const n3 = await retry(null), c3 = await card(), v = (await w()).claude;
    check(c3.status === 'ok' && n3 === 1 && !v.old && /^\d+\.\d+\.\d+$/.test(v.version ?? '') && c3.line === `Claude Code ${v.version} encontrado` && !c3.btns.length && (await w()).picker,
      'welcome-retry', { reads: n3, ...c3, version: v.version, path: v.path });
    await both('ok');

    // the mini map: two displays, a click on 2 moves the island there (Task 25's "Mover a")
    const screensNow = () => js(`[...document.querySelectorAll('.wc-screen')].map((e) => ({ n: e.textContent, on: e.classList.contains('on') }))`);
    const m0 = await screensNow();
    await shotOf('map', '.wc-step');
    const d0 = (await fromMain()).layout.display;
    await click('.wc-screen:not(.on)'); await sleep(500);
    const m1 = await screensNow(), d1 = (await fromMain()).layout.display, note = (await text('.wc-mapwrap .wc-note'))[0];
    check(m0.length === 2 && m0[0].on && !m0[1].on && m1[1]?.on && !m1[0].on && !!d1 && d1 !== d0 && /^Ahora en: 2 · 1920x1080$/.test(note ?? ''),
      'welcome-map', { before: m0, after: m1, display: [d0, d1], note });
    await shotOf('map-moved', '.wc-step');
    await click('.wc-screen:not(.on)'); await sleep(500); // back on 1 for the rest
    // the language, live
    await js(`__t.setUi({ language: 'en' })`); await sleep(300);
    const en = await card();
    await js(`__t.setUi({ language: 'es' })`); await sleep(300);
    const enPh = await js(`document.querySelector('#welcome .pk-input')?.placeholder ?? null`);
    await js(`__t.setUi({ language: 'en' })`); await sleep(300);
    const enPh2 = await js(`document.querySelector('#welcome .pk-input')?.placeholder ?? null`);
    await js(`__t.setUi({ language: 'es' })`); await sleep(300);
    check(!!en.line?.endsWith(' found') && !en.btns.length && enPh === 'Buscar proyecto o pegar una ruta' && enPh2 === 'Search a project or paste a path', 'welcome-lang', { ...en, placeholder: [enPh, enPh2] });

    // without Claude the card offers a shell: clicked, the first terminal exists and the card is gone
    await js('__t.tips(true)');
    fakeClaude('missing'); await js('__t.welcomeRead()'); await settled(); // ok has no "Reintentar"
    await click('#welcome [data-k="shell"]');
    await waitFor('__t.active() !== null', 10000);
    await hintGone();
    await shotOf('titlebar', '#titlebar');
    await shotOf('strip', '#strip');

    // the tips: first-terminal names the hotkey and Opciones; a click on the plate ends it
    await waitFor('__t.tip() !== null', 3000);
    const tip1 = await js('__t.tip()');
    await waitFor('!__t.scene().growing', 5000); // the first house risen: tip-anchor below
    await shotOf('tip-first-terminal', '#tip');
    await shotOf('tip-first-terminal-island', '#scene'); // the plate in its place on the island
    // tip-anchor: the plate clear of everything the scene draws (over the town's top, or beside it where the box has no
    // room over it), inside the island's box (the window's shape), at most 2 lines, and its center is the 'tip' zone
    // (click-through keeps the mouse there). Once the first house has risen: the plate follows the town as it grows
    const an = await plateFit('#tip');
    const offView = an.tip.bottom > (await js('innerHeight')); // past the real window: elementFromPoint answers nothing there
    check(fits(an) && an.zone.zone === 'tip' && an.zone.on ? true : fits(an) && offView ? 'KNOWN' : false, 'tip-anchor', { ...an, where: an.gap >= 0 ? 'over' : 'beside', offView });
    await click('#tip');
    const seen1 = (await fromMain()).ui.tipsSeen;
    check(tip1?.id === 'first-terminal' && /Ctrl\+Shift\+Space/.test(tip1.text) && (await js('__t.tip()')) === null && q(seen1) === '["first-terminal"]',
      'tip-terminal', { tip: tip1, seen: seen1 });
    const id = await active();
    fakeState(id, 'attn');
    await waitFor('__t.tip() !== null', 3000);
    const tip2 = await js('__t.tip()'), fit2 = await plateFit('#tip');
    await shotOf('tip-first-attn', '#tip');
    await shotOf('tip-first-attn-island', '#scene');
    await click('#tip');
    fakeState(id, 'idle');
    check(tip2?.id === 'first-attn' && /Claude espera/.test(tip2.text), 'tip-attn', tip2);
    wc.send('magnet', { edge: null, drop: true });
    await waitFor('__t.tip() !== null', 3000);
    const tip3 = await js('__t.tip()'), fit3 = await plateFit('#tip');
    await shotOf('tip-first-drag', '#tip');
    await shotOf('tip-first-drag-island', '#scene');
    await click('#tip');
    check(tip3?.id === 'first-drag' && /Clic derecho en la isla/.test(tip3.text), 'tip-drag', tip3);
    // Ocultar from the island menu: the plate first, the island hides once it ends (5 s), then back
    const h0 = (await js('__t.vis()')).hidden;
    menuQueue.push({ action: 'hide' });
    js(`__t.menu('island', null)`); // not awaited: it resolves after the plate
    await waitFor('__t.tip() !== null', 3000);
    const tip4 = await js('__t.tip()'), early = (await js('__t.vis()')).hidden, fit4 = await plateFit('#tip');
    await shotOf('tip-first-hide', '#tip');
    await shotOf('tip-first-hide-island', '#scene');
    const hid = await waitFor(`__t.vis().hidden > ${h0}`, 8000);
    setHidden('tray', false); await sleep(400);
    const seen4 = (await fromMain()).ui.tipsSeen;
    check(tip4?.id === 'first-hide' && /bandeja/.test(tip4.text) && early === h0 && hid && seen4.length === 4, 'tip-hide', { tip: tip4, hiddenEarly: early !== h0, hid, seen: seen4 });
    // "Volver a mostrarlos" (Acerca de): the list empties and a tip shows again
    press(',', ['control', 'shift']); await sleep(300);
    await js(`document.querySelector('.st-tab[data-tab="about"]').click()`); await sleep(300);
    await click('[data-row="tips"] button');
    const seen5 = (await fromMain()).ui.tipsSeen;
    press('Escape'); await sleep(200);
    wc.send('magnet', { edge: null, drop: true });
    const again = await waitFor(`__t.tip()?.id === 'first-drag'`, 3000);
    check(q(seen5) === '[]' && again, 'tips-again', { seen: seen5, again });
    // a plate on the island (layout.plate: the hotkey another program holds), in the tips' plate look
    await click('#tip');
    await js(`__t.plate('El atajo Ctrl+Shift+Space está en uso por otro programa', 2500)`); await sleep(100);
    const fit5 = await plateFit('#plate');
    await shotOf('plate', '#plate');
    await shotOf('plate-island', '#scene');
    // tips-fit: every plate (the four tips and layout.plate) clear of the town, inside the box, at most 2 lines
    const all = { 'first-terminal': an, 'first-attn': fit2, 'first-drag': fit3, 'first-hide': fit4, plate: fit5 };
    const bad = Object.entries(all).filter(([k, f]) => !fits(f, k === 'first-hide' ? 3 : 2)).map(([k]) => k);
    check(!bad.length, 'tips-fit', { bad, ...Object.fromEntries(Object.entries(all).map(([k, f]) => [k, { lines: f.lines, gap: f.gap, clear: f.clear, covered: f.covered, inBox: f.inBox, text: f.text }])) });
    // review shots: the rename box over the title bar, and the isla mini's strip squeezed to 300 px (a long name)
    await sleep(2600); // the plate gone
    const tid = await active();
    menuQueue.push({ action: 'rename' });
    js(`__t.menu('terminal', ${q(tid)})`); // not awaited: it resolves when the box ends
    await waitFor(`!!document.querySelector('.rename')`, 3000);
    await shotOf('rename', '#titlebar');
    press('Escape'); await sleep(300);
    const own = await newGroupMenu('Personal'); // groups design 1.B: none at first; made here for the strip's long name
    await js(`__t.move(${q(tid)}, ${q(own?.id ?? null)})`);
    const renameGroup = async (name) => {
      menuQueue.push({ action: 'renameGroup' });
      js(`__t.menu('group', ${q(own?.id ?? null)})`);
      await waitFor(`!!document.querySelector('.rename')`, 3000);
      await type(name); press('Enter'); await sleep(400);
    };
    await renameGroup('PersonalLargo');
    press('H', ['control', 'shift']); await sleep(600);
    await js(`(() => { const g = __t.geometry(); __t.setGeometry({ ...g, island: { ...g.island, width: 300 } }); })()`); await sleep(300);
    await shotOf('strip-mini', '#strip');
    press('H', ['control', 'shift']); await sleep(600);
    await renameGroup('Personal');
    completed = true;
  }

  // ---- "no perder trabajo" (ALDEA_AUTO_PHASE=life2, stream l; main boots on a corrupt aldea.json): see the header ----
  async function phaseLife2() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(600);
    const USERDATA = app.getPath('userData');
    const stored = () => { try { return JSON.parse(fs.readFileSync(path.join(USERDATA, 'aldea.json'), 'utf8')); } catch { return { terminals: [], closed: [] }; } }; // nothing saved yet: empty
    const click = async (sel) => {
      const p = await rect(sel);
      ev({ type: 'mouseMove', x: p.x, y: p.y });
      ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(300);
    };
    // cut from the whole page in device pixels (as phaseFirst's shotOf): life2-<name>.png
    const cut = async (name, sel) => {
      const r = await js(`(() => { const r = document.querySelector(${q(sel)}).getBoundingClientRect(), d = devicePixelRatio, x = Math.round(r.x * d), y = Math.round(r.y * d);
        return { x, y, width: Math.round(r.right * d) - x, height: Math.round(r.bottom * d) - y }; })()`);
      try { await cutShot(path.join(SCREENS ?? logDir, `life2-${name}.png`), r); }
      catch (e) { log(`auto shot-error ${name} ${e.message}`); }
    };
    const plateNow = () => js(`(() => { const p = __t.idoc.getElementById('plate'), b = p.querySelector('.line-btn'), r = b?.getBoundingClientRect();
      return { shown: !p.hidden, text: p.firstChild?.textContent ?? '', btn: b?.textContent ?? null, act: p.classList.contains('act'), zone: r ? __t.decideAt(r.x + r.width / 2, r.y + r.height / 2) : null }; })()`);
    const mainState = async (id) => stateIn(await fromMain(), id) ?? {};
    const terms = async () => (await fromMain()).terminals;

    // config-bad-placa (d7): the corrupt file became a copy, said once on the island with "Abrir carpeta" (its click opens
    // the data folder: logged, never opened in AUTO); the plate takes the mouse only for its button (the 'tip' zone)
    await waitFor(`!__t.idoc.getElementById('plate').hidden`, 5000);
    const pl = await plateNow();
    await cut('placa-config', '#plate');
    await cut('placa-config-island', '#scene');
    const badLine = since(0).find((l) => / config-bad /.test(l)), badCopy = badLine?.split(' config-bad ')[1]; // logged at boot, before T0
    let t0 = Date.now();
    await click('#plate .line-btn');
    const opened = since(t0).some((l) => l.endsWith('open data auto-skip'));
    check(pl.shown && pl.text === 'No se pudo leer la configuración: se guardó una copia' && pl.btn === 'Abrir carpeta' && pl.act && pl.zone?.zone === 'tip' && pl.zone.on
      && opened && !!badCopy && fs.existsSync(badCopy), 'config-bad-placa', { ...pl, opened, badCopy });

    // hooks-placa (d5): main's "no hooks" notice (its 15 s timer stood in for by the driver): the plate and "ver ayuda"
    await sleep(400);
    wc.send('notice', 'hooks'); await sleep(500);
    const hp = await plateNow();
    await cut('placa-hooks', '#plate');
    await cut('placa-hooks-island', '#scene');
    t0 = Date.now();
    await click('#plate .line-btn');
    check(hp.text === 'Villagent no recibe los estados de Claude (versión, hooks desactivados):' && hp.btn === 'ver ayuda' && hp.zone?.zone === 'tip' && since(t0).some((l) => l.endsWith('open help auto-skip')),
      'hooks-placa', hp);

    // welcome-no-claude-hint (d4): without Claude the card's foot doesn't offer Ctrl+Shift+O; found, it does (the embedded
    // picker's own foot, groups design 2.4)
    const settled = async () => { await waitFor(`__t.welcome().claude !== null`, 10000); await sleep(150); };
    const foot = () => js(`document.querySelector('#welcome .wc-foot, #welcome .pk-keys')?.textContent ?? null`);
    fakeClaude('missing'); await js('__t.welcomeRead()'); await settled();
    const footMissing = await foot();
    fakeClaude(null); await js('__t.welcomeRead()'); await settled();
    const footOk = await foot();
    check(footMissing === null && /Ctrl\+Shift\+O/.test(footOk ?? ''), 'welcome-no-claude-hint', { footMissing, footOk });

    // spawn-missing (d4): a claude with Claude missing, a shell in a folder that doesn't exist: an error line, nothing made
    fakeClaude('missing');
    t0 = Date.now();
    const r1 = await js(`__t.create(${q({ group: null, cwd: SANDBOX, kind: 'claude' })})`);
    const m1 = await msgText();
    await cut('spawn-missing', '#panel');
    fakeClaude(null);
    const r2 = await js(`__t.create(${q({ group: null, cwd: path.join(SANDBOX, 'no-such-folder'), kind: 'shell' })})`);
    const made = (await terms()).length, spawns = since(t0).filter((l) => / spawn /.test(l)).length, saved = stored().terminals.length;
    check(r1?.error === 'claude.exe no está en el PATH' && m1 === r1.error && /carpeta no existe/.test(r2?.error ?? '') && !made && !spawns && !saved,
      'spawn-missing', { r1, msg: m1, r2, made, spawns, saved });

    // the terminals, in a group G (none on a first run, groups design 1.B: made here): c1 a claude (its sessionId from
    // SessionStart, no model call), s1 a shell
    const G = (await newGroupMenu('Personal'))?.id;
    if (!G) throw new Error('the group was never made');
    const mk = async (kind, cwd = SANDBOX) => {
      const r = await js(`__t.create(${q({ group: G, cwd, kind })})`);
      if (!r?.terminal) throw new Error(`create ${kind}: ${q(r)}`);
      return r.terminal.id;
    };
    const c1 = await mk('claude');
    if (!(await claudeReady(c1))) throw new Error(`${c1} never showed the prompt`);
    for (const end = Date.now() + 20000; !(await sessionOf(c1)) && Date.now() < end;) await sleep(300);
    // a session with no message can't be resumed (claude --resume exits 1): one short prompt makes it a conversation
    await goto(1, c1);
    let tp = Date.now();
    await type('say hi in one word'); press('Enter');
    if (!(await waitLog(new RegExp(`hook ${c1} Stop`), tp, 90000))) throw new Error(`${c1} never answered`);
    const sid = await sessionOf(c1);
    if (!sid) throw new Error(`${c1} never got its sessionId`);
    const s1 = await mk('shell');
    if (!(await waitFor(`/PS /.test(__t.dump(${q(s1)}) || '')`))) throw new Error(`${s1} never showed the prompt`);
    const pos = async (id) => ordered((await fromMain()).groups, (await fromMain()).terminals).findIndex((t) => t.id === id) + 1;

    // cwd-real (f2): a shell's cd is read from its prompt (OSC 9;9): cwdOf, Ctrl+Shift+N and the hall menu's "Nueva claude
    // en <carpeta>" (the active terminal's folder; "Nueva shell" went to the picker's Ctrl+Enter) open there
    const sub = path.join(SANDBOX, 'l2-sub');
    fs.mkdirSync(sub, { recursive: true });
    await goto(await pos(s1), s1);
    await type('cd l2-sub'); press('Enter');
    await waitFor(`window.api.invoke('cwdOf', ${q(s1)}).then((c) => c === ${q(sub)})`, 8000);
    const cwd = await js(`window.api.invoke('cwdOf', ${q(s1)})`);
    menuQueue.push({ action: 'newClaude' });
    await js(`__t.menu('group', ${q(G)})`); await sleep(800);
    const ns = (await terms()).find((t) => t.id !== s1 && t.id !== c1);
    if (ns) await js(`__t.close(${q(ns.id)})`);
    await goto(await pos(s1), s1);
    press('N', ['control', 'shift']); await sleep(1500);
    const nc = (await terms()).find((t) => t.id !== c1 && t.kind === 'claude');
    if (nc) await js(`__t.close(${q(nc.id)})`);
    await sleep(500);
    check(cwd === sub && ns?.cwd === sub && nc?.cwd === sub, 'cwd-real', { cwd, hallNew: ns?.cwd ?? null, newSame: nc?.cwd ?? null });

    // close-confirm-shell (d1): a command running in the shell (no prompt since its Enter) asks before Ctrl+Shift+W
    await goto(await pos(s1), s1);
    await type('ping -n 6 127.0.0.1'); press('Enter'); await sleep(1200);
    const busy = await js(`window.api.invoke('shellBusy', ${q(s1)})`);
    t0 = Date.now();
    confirmQueue.push(false);
    press('W', ['control', 'shift']); await sleep(800);
    const keptShell = (await terms()).some((t) => t.id === s1);
    await waitFor(`window.api.invoke('shellBusy', ${q(s1)}).then((b) => !b)`, 10000);
    check(busy && keptShell && since(t0).some((l) => / confirm confirm\.closeShell false$/.test(l)), 'close-confirm-shell', { busy, kept: keptShell, confirms: since(t0).filter((l) => / confirm /.test(l)).map((l) => l.split(' ').slice(1).join(' ')) });

    // close-confirm-attn (d1): Claude waiting on you asks too; no keeps it, yes closes it and it's on the closed list
    await goto(await pos(c1), c1);
    fakeState(c1, 'attn');
    await waitFor(`/s-attn/.test(document.querySelector('.mark[data-id=${q(c1)}]')?.className ?? '')`, 3000);
    t0 = Date.now();
    confirmQueue.push(false);
    press('W', ['control', 'shift']); await sleep(800);
    const keptAttn = (await terms()).some((t) => t.id === c1);
    confirmQueue.push(true);
    press('W', ['control', 'shift']); await sleep(1000);
    const goneAttn = !(await terms()).some((t) => t.id === c1);
    const cl = since(t0).filter((l) => / confirm /.test(l)).map((l) => l.split(' ').slice(1).join(' '));
    const closed = stored().closed ?? [];
    check(keptAttn && goneAttn && q(cl) === q(['confirm confirm.closeAttn false', 'confirm confirm.closeAttn true']) && closed[0]?.sessionId === sid && closed[0]?.cwd === SANDBOX && closed[0]?.kind === 'claude',
      'close-confirm-attn', { kept: keptAttn, gone: goneAttn, confirms: cl, closed: closed.slice(0, 2) });

    // reopen-resume (d1): Ctrl+Shift+T makes it again in its group and resumes its conversation (--resume: the SessionStart
    // says resume), through the wake path; the panel opens on it and the list drops it
    const before = (stored().closed ?? []).length;
    t0 = Date.now();
    press('T', ['control', 'shift']);
    await waitFor(`window.api.invoke('snapshot').then((s) => s.terminals.some((t) => t.kind === 'claude' && t.sessionId === ${q(sid)}))`, 8000);
    const c2 = (await terms()).find((t) => t.kind === 'claude' && t.sessionId === sid)?.id ?? null;
    const resumed = c2 ? await sessionStart(c2, 'resume', t0, 30000) : null;
    const spawnLine = since(t0).find((l) => c2 && l.includes(` spawn ${c2} claude `)) ?? '';
    const pan = await js('__t.panel()');
    await sleep(600);
    await cut('reopen', '#panel');
    const c2rec = (await terms()).find((t) => t.id === c2);
    check(!!c2 && c2rec?.group === G && c2rec?.cwd === SANDBOX && / \d+x\d+ resume /.test(spawnLine) && since(t0).some((l) => l.endsWith(`reopen ${c2} resume`)) && !!resumed
      && (await active()) === c2 && pan.open && (stored().closed ?? []).length === before - 1 && /say hi/.test(await dump(c2)), 'reopen-resume', { c2, spawn: spawnLine.split(' ').slice(1).join(' '), sessionStart: resumed, active: await active(), panel: pan.open, closed: `${before} -> ${(stored().closed ?? []).length}`, conversation: /say hi/.test(await dump(c2)) });
    if (!(await claudeReady(c2))) throw new Error(`${c2} never showed the prompt after the reopen`);

    // dead-line-enter (d2): a shell that exits: the line says so and how to go on; Enter wakes it (a new spawn), the line goes
    await goto(await pos(s1), s1);
    { const te = Date.now(); await type('exit'); press('Enter'); await waitLog(new RegExp(`state ${s1} dormido`), te, 10000); } await sleep(400);
    const dl = await msgLine();
    await cut('dead-ended', '#panel');
    await cut('dead-ended-line', '#msg span');
    t0 = Date.now();
    press('Enter');
    const woke = await waitLog(new RegExp(` spawn ${s1} shell `), t0, 8000);
    await waitLog(new RegExp(` prompt ${s1}$`), t0, 10000); // its first prompt (the old screen's PS lines are still in the view)
    await waitFor(`document.getElementById('msg').hidden`, 3000);
    const after = await msgText(), ms1 = await mainState(s1);
    check(dl?.text === 'La sesión terminó · Enter la retoma · Ctrl+Shift+W cierra' && !dl.btns.length && !!woke && ms1.alive && after === null && (await focusOk()),
      'dead-line-enter', { line: dl, woke: !!woke, alive: ms1.alive, after, focus: await focusOk() });

    // dead-click-wakes (d2): exited again, a click on its strip mark (the panel open on it, focused) wakes it, never closes
    { const te = Date.now(); await type('exit'); press('Enter'); await waitLog(new RegExp(`state ${s1} dormido`), te, 10000); } await sleep(400);
    await js('__t.fakeFocus(true)');
    t0 = Date.now();
    await click(`.mark[data-id="${s1}"]`);
    const woke2 = await waitLog(new RegExp(` spawn ${s1} shell `), t0, 8000);
    const pan2 = await js('__t.panel()');
    await js('__t.fakeFocus(null)');
    check(!!woke2 && pan2.open && (await active()) === s1, 'dead-click-wakes', { woke: !!woke2, panel: pan2.open, active: await active() });
    await waitLog(new RegExp(` prompt ${s1}$`), t0, 10000);

    // error-buttons (d3): an error line in words with its three buttons; Tab reaches them, the arrows walk them, Esc goes
    // back; Reintentar wakes it. (The error record is the renderer's: a shell never errors; a crashed claude reads the same)
    { const te = Date.now(); await type('exit'); press('Enter'); await waitLog(new RegExp(`state ${s1} dormido`), te, 10000); } await sleep(300);
    const fakeErr = (error) => js(`__t.fakeState(${q({ id: s1, kind: 'shell', state: 'error', tool: null, error, since: Date.now(), alive: false })})`);
    await fakeErr('exit 1'); await sleep(300);
    const e1 = await msgLine();
    await cut('error-code', '#panel');
    await cut('error-code-line', '#msg span');
    await fakeErr('exit 3221225786'); await sleep(300);
    const e2 = await msgLine();
    await cut('error-ctrlc-line', '#msg span');
    press('Tab'); await sleep(200);
    const f1 = await js(`document.activeElement?.dataset?.k ?? null`);
    press('Right'); await sleep(150);
    const f2 = await js(`document.activeElement?.dataset?.k ?? null`);
    await cut('error-focus-line', '#msg span');
    press('Escape'); await sleep(200);
    const backIn = await focusOk();
    t0 = Date.now();
    await click('#msg .line-btn[data-k="retry"]');
    const woke3 = await waitLog(new RegExp(` spawn ${s1} shell `), t0, 8000);
    await waitFor(`document.getElementById('msg').hidden`, 5000);
    check(e1?.text === 'claude se cerró con un error (código 1)' && e1.error && q(e1.btns) === q(['Reintentar', 'Empezar de cero', 'Cerrar']) && e2?.text === 'claude se cerró con Ctrl+C'
      && f1 === 'retry' && f2 === 'fresh' && backIn && !!woke3 && (await msgText()) === null, 'error-buttons', { e1, e2, focus: [f1, f2], backIn, woke: !!woke3 });

    // sleep-wake (e1): Dormir on a working claude asks first; then it sleeps (no process, the record and its sessionId kept,
    // the line says how to wake it); Ctrl+n wakes it with --resume; Dormir el grupo sleeps every live one in the group
    await goto(await pos(c2), c2);
    fakeState(c2, 'working');
    await waitFor(`/s-working/.test(document.querySelector('.mark[data-id=${q(c2)}]')?.className ?? '')`, 3000);
    t0 = Date.now();
    confirmQueue.push(false);
    menuQueue.push({ action: 'sleep' });
    await js(`__t.menu('terminal', ${q(c2)})`); await sleep(500);
    const stillAlive = (await mainState(c2)).alive, askedSleep = since(t0).some((l) => / confirm confirm\.sleep false$/.test(l));
    fakeState(c2, 'idle'); await sleep(200);
    t0 = Date.now();
    menuQueue.push({ action: 'sleep' });
    await js(`__t.menu('terminal', ${q(c2)})`); await sleep(800);
    const slept = await mainState(c2), keptRec = (await terms()).find((t) => t.id === c2), sl = await msgLine();
    await cut('asleep', '#panel');
    await cut('asleep-line', '#msg span');
    t0 = Date.now();
    const n2 = await pos(c2);
    press(String(n2), ['control']);
    const resumed2 = await sessionStart(c2, 'resume', t0, 30000);
    const sp2 = since(t0).find((l) => l.includes(` spawn ${c2} claude `)) ?? '';
    if (!(await claudeReady(c2))) throw new Error(`${c2} never showed the prompt after the wake`);
    t0 = Date.now();
    menuQueue.push({ action: 'sleepGroup' });
    await js(`__t.menu('group', ${q(G)})`); await sleep(1000);
    const st = await fromMain(), asleep = st.terminals.map((t) => stateIn(st, t.id)).filter((x) => x && !x.alive && x.state === 'dormido').length;
    check(stillAlive && askedSleep && !slept.alive && slept.state === 'dormido' && keptRec?.sessionId === sid && sl?.text === 'Dormida · Enter la despierta · Ctrl+Shift+W cierra'
      && / \d+x\d+ resume /.test(sp2) && !!resumed2 && asleep === st.terminals.length && st.terminals.length === 2,
      'sleep-wake', { askedFirst: askedSleep, stillAlive, slept: `${slept.state}${slept.alive ? '+' : ''}`, sessionId: keptRec?.sessionId, line: sl?.text, wake: sp2.split(' ').slice(1).join(' '), resumed: !!resumed2, groupAsleep: `${asleep}/${st.terminals.length}` });

    // close-shows-next (d6): closing the active one with nothing else awake shows the next in order as it is (asleep, not
    // woken), never an empty panel
    t0 = Date.now();
    await goto(await pos(s1), s1); // wakes s1
    await waitLog(new RegExp(` prompt ${s1}$`), t0, 10000);
    t0 = Date.now();
    await js(`__t.close(${q(s1)})`); await sleep(800);
    const nx = await mainState(c2), nl = await msgLine(), pan3 = await js('__t.panel()');
    check((await active()) === c2 && !nx.alive && pan3.open && nl?.text === 'Dormida · Enter la despierta · Ctrl+Shift+W cierra' && !since(t0).some((l) => l.includes(` spawn ${c2} `)),
      'close-shows-next', { active: await active(), alive: nx.alive, panel: pan3.open, line: nl?.text });

    // empty-state (d6): once a tip was seen, closing the last terminal leaves one line (Nueva, Recientes), not the welcome;
    // Recientes opens the picker (groups design 2.A)
    await js(`__t.setUi({ tipsSeen: ['first-terminal'] })`);
    await js(`__t.close(${q(c2)})`); await sleep(800);
    const el = await msgLine(), wcard = await js('__t.welcome()'), pan4 = await js('__t.panel()');
    await cut('empty', '#panel');
    await cut('empty-line', '#msg span');
    await click('#msg .line-btn[data-k="recent"]'); await sleep(300);
    const pk = await js('__t.picker()');
    press('Escape'); await sleep(300);
    check(el?.text === 'Sin terminales' && q(el.btns) === q(['Nueva (Ctrl+Shift+O)', 'Recientes']) && !wcard.shown && pan4.open && pk.open && pk.panel && pk.focusIn,
      'empty-state', { line: el, welcome: wcard.shown, panel: pan4.open, picker: { open: pk.open, panel: pk.panel, focusIn: pk.focusIn } });

    // the auto-sleep row (e2): Opciones > General, nunca by default
    press(',', ['control', 'shift']); await sleep(400);
    const row = await js(`(() => { const r = document.querySelector('[data-row="autoSleep"]'); return r ? { text: r.textContent, on: r.querySelector('[aria-checked="true"]')?.textContent ?? null } : null; })()`);
    await cut('settings-general', '#panel');
    press('Escape'); await sleep(200);
    check(!!row && /Dormir las terminales sin uso/.test(row.text) && row.on === 'Nunca', 'auto-sleep-row', row);
    completed = true;
  }

  // ---- groups phase (ALDEA_AUTO_PHASE=groups, the groups design 2026-11-28; a fresh first run on the geo displays, the
  // fake ~/.claude/projects of projectsFixture). groups-first-run (no group; the card's picker lists the fixture's projects,
  // the gone and the session-less ones never), well-hit / well-hover (the "+" over the well, lit with its tooltip),
  // well-click-picker (a click on it opens the picker in the panel, the keyboard in its search box), picker-search,
  // picker-path, picker-ctrl-enter (a shell, sin grupo), loose-plaza (its villager by the well, the strip's "sin grupo"
  // segment, the title), picker-enter-claude + picker-no-leak (Ctrl+Shift+O, Enter = claude; nothing typed reached the PTY),
  // group-menu-key (Ctrl+Shift+G on a loose one: the plaza's menu), loose-apart (2 loose villagers' figures apart),
  // group-loose-rename (the plaza's "Agrupar las N sueltas": its name box prefilled with the folder and selected),
  // folder-remembers (the well's picker sends that folder to its group), picker-tab-group (Tab opens the list, Enter picks
  // "sin grupo"), empty-hall (a new group's hall stands with its sign), hall-stays (closing the hall's terminal leaves it),
  // delete-loose, delete-close (the two choices), delete-close-reopen (stream l's Ctrl+Shift+T brings a closed one back,
  // sin grupo), cap-8 (the 9th refused: menu greyed out, main's err.townFull, the picker's note), newkey-* (the new-terminal hotkey: beside the active one, held = one, the picker, the welcome card),
  // settings-newkey (its Opciones row, taken and set). Shots groups-*.png in the log dir
  async function phaseGroups() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(800);
    const P = () => js('__t.picker()');
    const W = () => js('__t.well()');
    const click = async (p, button = 'left') => {
      ev({ type: 'mouseMove', x: p.x, y: p.y });
      ev({ type: 'mouseDown', x: p.x, y: p.y, button, clickCount: 1 });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button, clickCount: 1 });
      await sleep(400);
    };
    const leaks = (t0, id) => since(t0).filter((l) => l.includes(`input ${id} `) && !/"\\u001b\[[IO]"$/.test(l));
    const around = (p, w = 170, h = 130) => ({ x: p.x - w / 2, y: p.y - h / 3, width: w, height: h });
    const terms = async () => (await fromMain()).terminals;
    const newest = async (n0) => { for (let k = 0; k < 40; k++) { const t = await terms(); if (t.length > n0) return t.at(-1); await sleep(150); } return null; };

    // ---- the first run: no group, the card's picker with Claude Code's projects ----
    await firstRun();
    await waitFor(`(__t.picker().embedded?.rows ?? []).filter((r) => r.kind === 'project').length >= 4`, 10000);
    const emb = (await P()).embedded;
    const names = emb.rows.filter((r) => r.kind === 'project').map((r) => r.name);
    check(q(names) === q(FIXTURE_NAMES) && emb.rows.at(-1).kind === 'folder' && !names.includes('gone-folder'), 'groups-first-run', { rows: emb.rows.map((r) => `${r.kind}:${r.name ?? ''}`) });
    await shotEl('groups-first-run', '#panel');

    // ---- the well: its "+" always there, lit on hover with its tooltip; a click opens the picker ----
    const w0 = await W();
    const hitW = w0.point && (await js(`__t.hitAt(${w0.point.x}, ${w0.point.y})`));
    await shotEl('groups-well-idle', around(w0.point));
    check(!!w0.point && hitW?.kind === 'well' && !w0.hover, 'well-hit', { well: w0, hit: hitW });
    ev({ type: 'mouseMove', x: w0.point.x, y: w0.point.y }); await sleep(400);
    const w1 = await W();
    await shotEl('groups-well-hover', around(w0.point, 260));
    check(w1.hover && w1.tip === 'Nueva terminal · clic · Ctrl+Shift+O', 'well-hover', w1);
    await click((await W()).point);
    const p0 = await P();
    await shotEl('groups-picker-empty', '#panel');
    check(p0.open && p0.panel && p0.focusIn && p0.rows.filter((r) => r.kind === 'project').length === 4 && p0.group === null, 'well-click-picker', p0);
    await type('camp'); await sleep(300);
    const p1 = await P();
    await shotEl('groups-picker-search', '#panel');
    check(p1.rows[0]?.name === 'campanas' && q(p1.rows[0].hits) === '[0,1,2,3]' && p1.rows.filter((r) => r.kind === 'project').length === 1, 'picker-search', p1.rows);
    for (let k = 0; k < 4; k++) press('Backspace');
    await type(path.join(SANDBOX, 'faro')); await sleep(500);
    const p2 = await P();
    check(p2.rows[0]?.kind === 'path' && p2.rows[0].cwd === path.join(SANDBOX, 'faro'), 'picker-path', p2.rows.slice(0, 2));
    press('Escape'); await sleep(300);
    check(!(await P()).open && (await js('__t.panel()')).open, 'picker-esc', await P());

    // ---- Ctrl+Enter: a shell, sin grupo; its villager waits on the plaza ----
    await click((await W()).point);
    await type('horno'); await sleep(200);
    const n0 = (await terms()).length;
    press('Enter', ['control']);
    const sh = await newest(n0);
    if (!sh || !(await waitFor(`/PS /.test(__t.dump(${q(sh.id)}) || '')`, 20000))) throw new Error(`the picker's shell never showed the prompt (${q(sh)})`);
    check(sh.kind === 'shell' && sh.cwd === path.join(SANDBOX, 'horno') && sh.group === null && !(await P()).open && (await focusOk()), 'picker-ctrl-enter', sh);
    await sleep(1500);
    const vs = await js('__t.villagers()'), v = vs.find((x) => x.id === sh.id), wr = (await W()).rect;
    const strip = await js(`[...document.querySelectorAll('#strip .grp.loose .mark')].map((m) => m.dataset.id)`), seg = await js(`document.querySelector('#strip .grp.loose .gname')?.textContent ?? null`);
    const title = await js(`document.querySelector('#titlebar .tb-group')?.textContent ?? null`);
    const near = !!v && !!wr && Math.abs(v.x - (wr.x + 6)) <= 40 && v.y >= wr.y - 60 && v.y <= wr.y + 160;
    check(near && v.home !== 'inside' && q(strip) === q([sh.id]) && seg === 'sin grupo' && title === 'sin grupo', 'loose-plaza', { villager: v, well: wr, strip, seg, title });

    // ---- Ctrl+Shift+O: the picker over the active one; Enter = claude; nothing typed reaches the PTY ----
    let t0 = Date.now();
    press('O', ['control', 'shift']); await sleep(400);
    const p3 = await P();
    await type('colm'); await sleep(200);
    const n1 = (await terms()).length;
    press('Enter');
    const cl = await newest(n1);
    check(p3.open && p3.focusIn && cl?.kind === 'claude' && cl.cwd === path.join(SANDBOX, 'colmena') && cl.group === null, 'picker-enter-claude', { picker: p3.open, claude: cl });
    check(!leaks(t0, sh.id).length, 'picker-no-leak', leaks(t0, sh.id));
    if (cl) { await js(`__t.close(${q(cl.id)})`); await sleep(500); }
    // Ctrl+Shift+G on a loose one: the plaza's menu at the title bar
    await goto(1, sh.id);
    t0 = Date.now();
    menuQueue.push(null);
    press('G', ['control', 'shift']);
    check(!!(await waitLog(/ menu plaza null null$/, t0, 3000)), 'group-menu-key', since(t0).filter((l) => / menu /.test(l)));

    // ---- a second loose one: the two stand apart; shot of the plaza ----
    await click((await W()).point); await type('campanas'); await sleep(200);
    const n2 = (await terms()).length;
    press('Enter', ['control']);
    const sh2 = await newest(n2);
    await sleep(2500);
    const two = (await js('__t.villagers()')).filter((x) => [sh.id, sh2?.id].includes(x.id));
    const fig = (p) => ({ x: p.x + FIGURE.dx, y: p.y + FIGURE.dy, w: FIGURE.w, h: FIGURE.h });
    ev({ type: 'mouseMove', x: 5, y: 5 }); await sleep(300); // the "+" at rest for the shot
    await shotEl('groups-loose-plaza', around((await W()).point, 420, 330));
    check(two.length === 2 && !hit(fig(two[0]), fig(two[1])), 'loose-apart', two);

    // ---- "Agrupar las 2 sueltas": a group named at once, prefilled with the first one's folder ----
    t0 = Date.now();
    menuQueue.push({ action: 'groupLoose' });
    const wp = (await W()).point; // the town re-lays out as it changes: the well's point read again
    ev({ type: 'mouseDown', x: wp.x, y: wp.y, button: 'right', clickCount: 1 });
    ev({ type: 'mouseUp', x: wp.x, y: wp.y, button: 'right', clickCount: 1 });
    const boxed = await waitFor(`!!document.querySelector('.rename')`, 4000);
    const pre = await js(`(() => { const b = document.querySelector('.rename'); return b && { value: b.value, all: b.selectionStart === 0 && b.selectionEnd === b.value.length }; })()`);
    await type('Horno'); press('Enter'); await sleep(800);
    let snap = await fromMain();
    const gH = snap.groups.find((g) => g.name === 'Horno');
    check(!!(await waitLog(/ menu plaza null groupLoose$/, t0, 1000)) && boxed && pre?.value === 'horno' && pre.all && !!gH && snap.terminals.filter((t) => t.group === gH.id).length === 2 && (await js(`!!__t.house(${q(gH?.id)})`)),
      'group-loose-rename', { prefilled: pre, group: gH, terminals: snap.terminals.map((t) => `${t.id}:${t.group}`) });

    // ---- the folder remembers its group: the well's picker (sin grupo by default) sends horno to Horno; Tab changes it ----
    await click((await W()).point); await type('horno'); await sleep(300);
    const p4 = await P();
    press('Tab'); await sleep(200);
    const p5 = await P();
    press('Up'); press('Enter'); await sleep(200);
    const p6 = await P();
    check(!!p5.drop && p5.drop.items[0].id === null && p5.drop.items.some((x) => x.id === gH?.id) && p6.group === null && !p6.drop, 'picker-tab-group', { footer: p4.group, drop: p5.drop, after: p6.group });
    press('Tab'); await sleep(150); press('Down'); press('Enter'); await sleep(150); // back to Horno
    const n3 = (await terms()).length;
    press('Enter', ['control']);
    const sh3 = await newest(n3);
    check(p4.open && p4.query === 'horno' && p4.group === gH?.id && sh3?.group === gH?.id, 'folder-remembers', { open: p4.open, query: p4.query, footer: p4.group, made: sh3 });

    // ---- a new group shows its hall at once, empty, with its sign; closing the hall's terminal leaves it standing ----
    const g2 = await newGroupMenu();
    await sleep(1500);
    const hp = await js(`__t.house(${q(g2?.id)})`);
    if (hp) await shotEl('groups-empty-hall', { x: hp.x - 200, y: hp.y - 170, width: 400, height: 280 });
    const label = (await js('__t.scene()')).houses?.some((x) => x.group === g2?.id);
    check(g2?.name === 'Grupo 2' && !!hp && label, 'empty-hall', { group: g2, house: hp });
    snap = await fromMain();
    const hallT = snap.terminals.find((t) => t.group === gH.id && t.plot === 0), siteH = gH.site;
    const before = (await js('__t.scene()')).houses.map((x) => x.id);
    await js(`__t.close(${q(hallT.id)})`); await sleep(2500);
    const after = (await js('__t.scene()')).houses.map((x) => x.id);
    check(before.includes(`${siteH}.0`) && after.includes(`${siteH}.0`), 'hall-stays', { closed: hallT.id, before, after });

    // ---- delete with terminals: the default keeps them open, sin grupo; the other closes them ----
    const keepIds = (await fromMain()).terminals.filter((t) => t.group === gH.id).map((t) => t.id);
    confirmQueue.push('loose');
    menuQueue.push({ action: 'deleteGroup' });
    await js(`__t.menu('group', ${q(gH.id)})`); await sleep(600);
    snap = await fromMain();
    check(!snap.groups.some((g) => g.id === gH.id) && keepIds.length > 0 && keepIds.every((id) => snap.terminals.find((t) => t.id === id)?.group === null), 'delete-loose', { kept: keepIds, terminals: snap.terminals.map((t) => `${t.id}:${t.group}`) });
    const mover = keepIds[0];
    await js(`__t.move(${q(mover)}, ${q(g2.id)})`); await sleep(300);
    confirmQueue.push('close');
    menuQueue.push({ action: 'deleteGroup' });
    await js(`__t.menu('group', ${q(g2.id)})`); await sleep(1200);
    snap = await fromMain();
    check(!snap.groups.some((g) => g.id === g2.id) && !snap.terminals.some((t) => t.id === mover), 'delete-close', { closed: mover, terminals: snap.terminals.map((t) => `${t.id}:${t.group}`) });
    // stream l: it closed through the normal close path, so it's on the reopen list; Ctrl+Shift+T brings it back sin grupo
    // (its group is gone)
    const cl0 = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'aldea.json'), 'utf8')).closed?.[0];
    t0 = Date.now();
    press('T', ['control', 'shift']);
    const back = await newest(snap.terminals.length);
    await sleep(500);
    check(cl0?.group === g2.id && !!back && back.cwd === cl0.cwd && back.kind === cl0.kind && back.group === null && since(t0).some((l) => l.endsWith(`reopen ${back.id}`)), 'delete-close-reopen',
      { closed: cl0, reopened: back });

    // ---- the cap of 8 (groups design 3.E) ----
    for (let k = (await fromMain()).groups.length; k < 8; k++) await newGroupMenu();
    t0 = Date.now();
    menuQueue.push({ action: 'newGroup' });
    await js(`__t.menu('island', null)`); await sleep(300);
    const refused = await js(`window.api.invoke('createGroup', 'Nueve')`);
    snap = await fromMain();
    await click((await W()).point); await type('horno'); await sleep(200);
    press('Tab'); await sleep(300);
    const p7 = await P();
    log(`auto cap-picker ${q({ open: p7.open, query: p7.query, active: p7.active })}`);
    await shotEl('groups-picker-cap', '#panel');
    press('Escape'); press('Escape'); await sleep(300);
    check(!!p7.drop && snap.groups.length === 8 && !!(await waitLog(/ menu island null null$/, t0, 1000)) && /8 barrios/.test(refused?.error ?? '') && p7.drop?.items.at(-1).off && p7.note, 'cap-8',
      { groups: snap.groups.length, refused, drop: p7.drop, note: p7.note });

    // ---- the new-terminal hotkey (groups design 4.1; AUTO registers nothing: the driver presses it) ----
    const k0 = keys();
    check(k0.hotkeyNew.accel === 'Super+Shift+N' && k0.hotkeyNew.ok && !!(await waitLog(/ hotkeynew Super\+Shift\+N ok$/, 0, 100)), 'newkey-registered', k0);
    const made = await js(`__t.create({ group: null, cwd: ${q(path.join(SANDBOX, 'faro'))}, kind: 'shell' })`);
    const act = made?.terminal;
    await sleep(800);
    const order = await js(`[...document.querySelectorAll('#strip .mark')].map((m) => m.dataset.id)`);
    await goto(order.indexOf(act.id) + 1, act.id);
    await sleep(300); // main hears 'focus': ui.active is this one
    setHidden('tray', true); await sleep(400);
    const n4 = (await terms()).length, h0 = (await js('__t.vis()')).shown;
    newKey(); newKey(); // held: the second one inside the 600 ms guard
    const nk = await newest(n4);
    await sleep(800);
    const n5 = (await terms()).length;
    check(!!nk && nk.kind === 'claude' && nk.cwd === act.cwd && nk.group === act.group && n5 === n4 + 1 && (await js('__t.vis()')).shown > h0 && (await js('__t.panel()')).open, 'newkey-beside',
      { from: act, made: nk, count: [n4, n5] });
    if (nk) { await js(`__t.close(${q(nk.id)})`); await sleep(500); }
    await js(`window.api.invoke('patch', { ui: { active: null } })`); await sleep(700);
    newKey(); await sleep(500);
    const p8 = await P();
    check(p8.open && p8.focusIn, 'newkey-picker', p8);
    press('Escape'); await sleep(300);
    for (const t of await terms()) await js(`__t.close(${q(t.id)})`);
    await sleep(1500);
    await js(`__t.panel(false)`); await sleep(400);
    await sleep(700);
    newKey(); await sleep(600);
    const wcard = await js('__t.welcome()');
    check(!(await terms()).length && wcard.shown && (await js('__t.panel()')).open, 'newkey-welcome', { welcome: wcard });

    // ---- its Opciones row: Win+Shift+N, taken, then set ----
    press(',', ['control', 'shift']); await sleep(400);
    const row = (await js('__t.settings()')).rows.find((r) => r.id === 'hotkeyNew');
    hotkeyTaken.add('Alt+Shift+K');
    const taken = await js(`window.api.invoke('settings', 'newSet', 'Alt+Shift+K')`);
    const ok = await js(`window.api.invoke('settings', 'newSet', 'Alt+Shift+J')`);
    const same = await js(`window.api.invoke('settings', 'newSet', 'Ctrl+Shift+Space')`); // the summon one: never both
    const ui = (await fromMain()).ui;
    await shotEl('groups-settings-newkey', '#panel');
    press('Escape'); await sleep(200);
    check(row?.value === 'Win+Shift+N' && taken?.result === 'taken' && ok?.result === 'ok' && same?.result === 'taken' && ui.hotkeyNew === 'Alt+Shift+J' && ui.hotkey === 'Ctrl+Shift+Space', 'settings-newkey',
      { row: row && { value: row.value, note: row.note }, taken: taken?.result, ok: ok?.result, same: same?.result, hotkeyNew: ui.hotkeyNew });
    completed = true;
  }

  const watchdog = setTimeout(() => { check(false, 'watchdog', `still running after ${WATCHDOG_MS / 1000} s`); finish(); }, WATCHDOG_MS);
  let finished = false;
  // ---- motion phase (ALDEA_AUTO_PHASE=motion, the smoothness spec 2026-11-28; main boots on sceneSeed()). The frame
  // timing of the transitions (rAF intervals: p50, p95, dropped = over 1.5x the idle frame), how many distinct states a
  // transition shows, the review frame sequences (ALDEA_MOTION_SHOTS/<name>-<ALDEA_MOTION_TAG>/NNN.png: WAAPI and CSS
  // animations scrubbed frame by frame, the scene's springs slowed), and with ALDEA_AUTO_REAL=1 a real mouse drag (the
  // window's moves against the display's frames). Its measuring half runs on older builds too (the "before" numbers); the
  // checks only where the build has the motion module (__t.slow):
  //   switch-cues (a switch: the strip line's slide is the only animation, done in 200 ms; a key typed in the same task
  //   reaches the PTY), hud-motion (Opciones in and out, a plate's pop in and out: each within its duration + 50 ms, none
  //   left after), motion-reduced (ui.motion false and the emulated prefers-reduced-motion: body.still, no Animation made,
  //   every transition at its end in the same task), motion-budget (long tasks during transitions while a shell floods),
  //   motion-idle-zero (no animation and no camera left once they end). motion.json in the log dir has every number
  async function phaseMotion() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    if (!(await waitFor('__t.scene().villagers === 9', 15000))) throw new Error(`the scene never showed 9 villagers: ${q(await js('__t.scene()'))}`);
    const TAG = process.env.ALDEA_MOTION_TAG || 'after', DIR = process.env.ALDEA_MOTION_SHOTS || path.join(logDir, 'motion');
    const fresh = await js(`typeof __t.slow === 'function'`); // this build has the motion module
    const ids = (await fromMain()).terminals.map((t) => t.id);
    const out = { tag: TAG, real: REAL, host: os.hostname(), fresh, dsf: DSF };
    const r1 = (n) => Math.round(n * 10) / 10;
    // rAF times (epoch ms) for ms, `start` run in the task of the first request; probe = an expression read every frame
    const sample = (ms, start = '', probe = 'null') => js(`new Promise((res) => { const out = [], t0 = performance.now();
      const f = (t) => { out.push({ t: performance.timeOrigin + t, v: ${probe} }); if (t - t0 < ${ms}) requestAnimationFrame(f); else res(out); };
      requestAnimationFrame(f); ${start} })`);
    const idle = await sample(1500), iv0 = idle.slice(1).map((x, i) => x.t - idle[i].t).sort((a, b) => a - b), nominal = iv0[iv0.length >> 1];
    out.frameMs = r1(nominal);
    const stats = (runs) => {
      const iv = runs.flatMap((s) => s.slice(1).map((x, i) => x.t - s[i].t)).sort((a, b) => a - b);
      return { frames: iv.length, p50: r1(iv[iv.length >> 1]), p95: r1(iv[Math.floor(iv.length * 0.95)]), max: r1(iv.at(-1)), dropped: iv.filter((x) => x > 1.5 * nominal).length };
    };
    const states = (runs) => Math.max(...runs.map((s) => new Set(s.map((x) => JSON.stringify(x.v))).size));
    // the panel's visible edge: its box (the drawer moves it) and its clip (the old unroll cut it)
    const panelEdge = `(() => { const p = document.getElementById('panel'), r = p.getBoundingClientRect(); return document.body.classList.contains('open') ? [r.x, r.y, r.right, r.bottom].map(Math.round).concat(getComputedStyle(p).clipPath) : null; })()`;
    const anims = `document.getAnimations().filter((a) => a.animationName !== 'blink').length`;

    // ---- the review frames: every animation running now scrubbed to n points over its length (paused, captured, then
    // let go), or (scene motion) captured every `every` ms while it plays slowed ----
    const shotsOf = async (name) => { const d = path.join(DIR, `${name}-${TAG}`); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); return d; };
    const cap = async (d, k, rect) => fs.writeFileSync(path.join(d, `${String(k).padStart(3, '0')}.png`), (await wc.capturePage(rect)).toPNG());
    const region = async () => {
      const g = await js('__t.geometry()'), u = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }; };
      const r = u(g.island, g.panelMax ?? g.panel), b = win.getContentBounds();
      const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y));
      return { x, y, width: Math.min(b.width - x, Math.ceil(r.width)), height: Math.min(b.height - y, Math.ceil(r.height)) };
    };
    const scrub = async (name, trigger, n = 14) => {
      const d = await shotsOf(name), rect = await region();
      await cap(d, 0, rect);
      const len = await js(`(() => { ${trigger}; const a = document.getAnimations().filter((x) => x.animationName !== 'blink');
        a.forEach((x) => x.pause()); return Math.max(0, ...a.map((x) => { const t = x.effect.getComputedTiming(); return t.endTime; })); })()`);
      for (let k = 0; k <= n; k++) {
        await js(`new Promise((r) => { document.getAnimations().filter((x) => x.animationName !== 'blink').forEach((x) => { x.currentTime = ${(len * k) / n}; }); requestAnimationFrame(() => requestAnimationFrame(r)); })`);
        await cap(d, k + 1, rect);
      }
      await js(`document.getAnimations().forEach((x) => x.play())`);
      await sleep(500);
      await cap(d, n + 2, rect);
      return { name, ms: Math.round(len), frames: n + 3 };
    };
    const film = async (name, trigger, ms, every = 33, whole = false) => {
      const d = await shotsOf(name), rect = whole ? undefined : await region(), t0 = Date.now();
      let k = 0;
      await cap(d, k++, rect);
      await trigger();
      while (Date.now() - t0 < ms) { await cap(d, k++, rect); await sleep(every); }
      return { name, ms, frames: k };
    };
    out.shots = [];
    const slow = async (k) => { if (fresh) await js(`__t.slow(${k})`); };

    // ---- the panel: open and close, 5 each (closed first) ----
    await js('__t.panel(false)'); await sleep(700);
    const opens = [], closes = [];
    for (let k = 0; k < 5; k++) {
      opens.push(await sample(450, '__t.panel(true)', panelEdge)); await sleep(300);
      closes.push(await sample(450, '__t.panel(false)', panelEdge)); await sleep(300);
    }
    out.panelOpen = { ...stats(opens), states: states(opens) };
    out.panelClose = { ...stats(closes), states: states(closes) };
    out.shots.push(await scrub('panel-open', `${fresh ? '' : "document.body.style.setProperty('--unroll-ms', '120ms');"} __t.panel(true)`));
    out.shots.push(await scrub('panel-close', '__t.panel(false)'));
    await js('__t.panel(true)'); await sleep(500);

    // ---- a switch, 6 times (Ctrl+1 / Ctrl+2): the content is instant, the strip's line slides ----
    const sw = [];
    for (let k = 0; k < 6; k++) {
      const n = (k % 2) + 1;
      const s = sample(350, '', `(() => { const i = document.querySelector('#strip .ind'); const r = i && getComputedStyle(i).display !== 'none' ? i.getBoundingClientRect() : document.querySelector('.mark.on')?.getBoundingClientRect(); return r ? [Math.round(r.x), Math.round(r.width)] : null; })()`);
      await sleep(30); press(String(n), ['control']);
      sw.push(await s); await sleep(250);
    }
    out.switch = { ...stats(sw), states: states(sw) };
    out.shots.push(await scrub('switch', `document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', code: 'Digit3', ctrlKey: true, bubbles: true }))`, 10));
    press('1', ['control']); await sleep(400);

    // ---- a preset change (Normal -> Grande -> Normal -> Chica -> Normal): today a jump, the re-bake and its pop ----
    const pre = [];
    for (const p of ['grande', 'normal', 'chica', 'normal']) { pre.push(await sample(700, `window.api.invoke('setPlace', { preset: '${p}' })`)); await sleep(400); }
    out.preset = stats(pre);
    await js('__t.panel(false)'); await sleep(400);
    out.shots.push(await scrub('preset', `window.api.invoke('setPlace', { preset: 'grande' }); void document.body.offsetWidth`, 10));
    await sleep(800);
    await js(`window.api.invoke('setPlace', { preset: 'normal' })`); await sleep(800);
    if (fresh) { // a new scale dissolving in (the scene's own clock, slowed 8x), between two presets whose scale differs here
      const Sof = {};
      for (const p of ['chica', 'normal', 'grande']) { await js(`window.api.invoke('setPlace', { preset: '${p}' })`); await sleep(700); Sof[p] = (await js('__t.scene()')).S; }
      const pairs = [['grande', 'chica'], ['normal', 'chica'], ['grande', 'normal']], pick = pairs.find(([a, b]) => Sof[a] !== Sof[b]);
      if (pick) {
        await js(`window.api.invoke('setPlace', { preset: '${pick[0]}' })`); await sleep(800);
        await slow(8);
        out.shots.push({ ...(await film('preset-dissolve', () => js(`window.api.invoke('setPlace', { preset: '${pick[1]}' })`), 2600, 30, true)), from: pick[0], to: pick[1], S: Sof });
      } else { // one scale for every preset on this screen: the villager size (Opciones) changes it instead
        await js(`window.api.invoke('setPlace', { preset: 'normal' })`); await sleep(500);
        await js(`__t.setUi({ villagerSize: 'grande' })`); await sleep(900);
        const big = (await js('__t.scene()')).S;
        await slow(8);
        await slow(1); await js(`__t.setUi({ villagerSize: 'normal' })`); await sleep(900);
        if (big === Sof.normal) { // still one scale: a tall box through the renderer's own geometry path (S 3), then the real one
          const g = await js('__t.geometry()'), b = win.getContentBounds(), tall = { ...g, island: { x: 0, y: b.height - 1400, width: b.width, height: 1400 } };
          await js(`__t.setGeometry(${q(tall)})`); await sleep(1200);
          const S3 = (await js('__t.scene()')).S;
          await slow(8);
          out.shots.push({ ...(await film('preset-dissolve', () => js(`__t.setGeometry(${q(g)})`), 2600, 30, true)), from: `tall box S${S3}`, to: `island S${Sof.normal}`, S: Sof });
        }
      }
      await slow(1); await sleep(300);
      await js(`window.api.invoke('setPlace', { preset: 'normal' })`); await sleep(800);
    }

    // ---- the isla mini: fold into the strip and unfold (filmed slowed 6x; the base build swaps at once) ----
    await js('__t.panel(false)'); await sleep(500);
    await slow(6);
    out.shots.push(await film('mini-fold', async () => press('H', ['control', 'shift']), fresh ? 2400 : 700, fresh ? 40 : 30, true));
    await sleep(fresh ? 600 : 300);
    out.shots.push(await film('mini-unfold', async () => press('H', ['control', 'shift']), fresh ? 2800 : 700, fresh ? 40 : 30, true));
    await slow(1); await sleep(800);

    // ---- a cut town (a short fake island through the renderer's real path): the camera to another neighborhood, a flick ----
    {
      const g = await js('__t.geometry()'), short = { ...g, island: { ...g.island, y: g.island.y + g.island.height - 240, height: 240 } };
      await js(`__t.setGeometry(${q(short)})`); await sleep(900);
      const info = await js('__t.scene()');
      out.cut = { pan: info.pan, cut: info.cut, W: info.W, H: info.H, scrollW: info.scrollW, scrollH: info.scrollH };
      if (info.cut) {
        const sn = await fromMain(), act = await active(), g0 = sn.terminals.find((t) => t.id === act)?.group;
        let path0 = null; // the first other neighborhood the camera has to travel to
        for (const far of sn.terminals.filter((t) => t.group !== g0).reverse()) {
          const fol = sample(800, '', '__t.scene().scroll');
          await sleep(30); press(String(ids.indexOf(far.id) + 1), ['control']);
          path0 = await fol;
          if (new Set(path0.map((x) => `${x.v.x},${x.v.y}`)).size > 2) break;
        }
        out.follow = { ...stats([path0]), states: states([path0]), path: [...new Set(path0.map((x) => `${x.v.x},${x.v.y}`))] };
        await slow(6);
        out.shots.push(await film('pan-follow', async () => press(String(ids.indexOf(act) + 1), ['control']), fresh ? 2200 : 600, fresh ? 40 : 15));
        await slow(1); await sleep(400);
        if (fresh) { // the flick: inertia, slowed
          const p = await js('__t.island()');
          if (p) {
            await slow(4);
            out.shots.push(await film('pan-fling', async () => {
              ev({ type: 'mouseMove', x: p.x, y: p.y }); await sleep(60);
              ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
              // along the axis with room, toward the far edge
              const c = await js('__t.scene()'), vy = c.scrollH > c.H, d = (vy ? c.scroll.y > (c.scrollH - c.H) / 2 : c.scroll.x > (c.scrollW - c.W) / 2) ? 14 : -14;
              const at = (k) => (vy ? { x: p.x, y: p.y + k * d } : { x: p.x + k * d, y: p.y });
              for (let k = 1; k <= 5; k++) { ev({ type: 'mouseMove', ...at(k), button: 'left', modifiers: ['leftButtonDown'] }); await sleep(8); }
              ev({ type: 'mouseUp', ...at(5), button: 'left', clickCount: 1 });
            }, 2400, 40));
            await slow(1);
          }
        }
      }
      await js(`__t.setGeometry(${q(g)})`); await sleep(900);
    }

    // ---- checks (the motion module only) ----
    if (fresh) {
      // switch-cues: Ctrl+2 then a key in the same breath: the content instant, the key in the PTY, only the strip's line
      // animating, gone within 200 ms
      await js('__t.panel(true)'); await sleep(400);
      press('1', ['control']); await sleep(400);
      const s0 = Date.now(), target = ids[1];
      press('2', ['control']); await type('z');
      const during = await js(`document.getAnimations().filter((a) => a.animationName !== 'blink').map((a) => a.effect.target.className || a.effect.target.id)`);
      await sleep(220);
      const left = await js(anims), typed = await waitLog(new RegExp(`input ${target} "z"`), s0, 2000);
      press('Backspace'); await sleep(200);
      check((await active()) === target && !!typed && during.length <= 1 && during.every((c) => c === 'ind') && left === 0, 'switch-cues',
        { during, left, typedMs: typed ? typed - s0 : null });

      // hud-motion: Opciones (Ctrl+Shift+,) in and out, a plate's pop in and out
      const timed = async (fn, ms) => { await fn(); const a = await js(anims); await sleep(ms + 50); return { started: a, left: await js(anims) }; };
      const setIn = await timed(() => press(',', ['control', 'shift']), 140);
      const setOut = await timed(() => press('Escape'), 100);
      const setGone = await js(`document.getElementById('settings').hidden`);
      const plateIn = await timed(() => js(`__t.plate('Villagent', 700)`), 375);
      await sleep(400);
      const plateOut = await timed(async () => {}, 125);
      const plateGone = await js(`__t.idoc.getElementById('plate').hidden`);
      check(setIn.started > 0 && !setIn.left && setOut.started > 0 && !setOut.left && setGone && plateIn.started > 0 && !plateIn.left && !plateOut.left && plateGone,
        'hud-motion', { setIn, setOut, setGone, plateIn, plateOut, plateGone });

      // motion-reduced: ui.motion false, then the emulated system setting: body.still, no Animation made, ends at once
      const reducedRun = async () => {
        const r = {};
        r.still = await js(`document.body.classList.contains('still')`);
        r.close = await js(`(() => { __t.panel(false); return ${anims}; })()`); await sleep(50);
        r.open = await js(`(() => { __t.panel(true); const p = document.getElementById('panel'); return { anims: ${anims}, translate: getComputedStyle(p).translate }; })()`);
        await sleep(100);
        press('1', ['control']); await sleep(50); r.switch = await js(anims);
        r.plate = await js(`(() => { __t.plate('x', 300); return ${anims}; })()`);
        await sleep(400);
        return r;
      };
      await js(`__t.setUi({ motion: false })`); await sleep(300); // the Opciones row's path
      const viaSetting = await reducedRun();
      await js(`__t.setUi({ motion: true })`); await sleep(300);
      let viaSystem = null;
      try {
        wc.debugger.attach('1.3');
        await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        await sleep(300);
        viaSystem = await reducedRun();
        await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
        wc.debugger.detach();
      } catch (e) { viaSystem = { error: e.message }; }
      await sleep(300);
      const quiet = (r) => r && r.still && r.close === 0 && r.open.anims === 0 && r.open.translate === 'none' && r.switch === 0 && r.plate === 0;
      check(quiet(viaSetting) && quiet(viaSystem) && !(await js(`document.body.classList.contains('still')`)), 'motion-reduced', { viaSetting, viaSystem });

      // motion-budget: long tasks while a shell floods its output and the drawer and the switches run
      await js(`window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) __long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: false })`);
      const shell = await active();
      await js(`window.api.send('write', ${q(shell)}, "1..200000 | % { $_ }\\r")`);
      await sleep(800);
      const floodBase = await js(`__long.splice(0)`);
      await sleep(1500);
      const quietBase = await js(`__long.splice(0)`);
      const fl = [];
      for (let k = 0; k < 4; k++) { fl.push(await sample(400, '__t.panel(false)')); fl.push(await sample(400, '__t.panel(true)')); }
      const longs = await js(`__long.splice(0)`);
      press('C', ['control']); await sleep(1500);
      out.flood = { ...stats(fl), longDuring: longs, longBefore: floodBase.concat(quietBase) };
      check(!longs.length ? true : 'KNOWN', 'motion-budget', out.flood);

      await sleep(800);
      const idleNow = { anims: await js(anims), camera: (await js('__t.scene()')).moving ?? null };
      check(idleNow.anims === 0 && !idleNow.camera, 'motion-idle-zero', idleNow);
    }

    // ---- the stage window (ALDEA_STAGE=1, the smoothness spec §3.3's gate): the same window to Windows (styles: never in
    // alt-tab, the taskbar or the focus order), the work area as its rect, a preset change with no setBounds and the clip
    // the union of before and after until it lands, then today's clip; a hung renderer leaves no dead zone past the clip
    if ((await js('__t.geometry()'))?.stage) {
      const ex = win32.exStyle(win32.handle(win)) ?? 0, a = (await js('__t.geometry()')).area;
      // (Electron keeps a skipTaskbar window off the taskbar through ITaskbarList, not WS_EX_TOOLWINDOW: the same flags as
      // without the stage; NOACTIVATE keeps it out of alt-tab and the focus order)
      const flags = { appWindow: !!(ex & 0x40000), noActivate: !!(ex & 0x08000000), clickThrough: !!(ex & 0x20), focusable: win.isFocusable(), ex: `0x${(ex >>> 0).toString(16)}` };
      const area = { x: -a.x, y: -a.y, width: a.width, height: a.height }, b0 = win.getBounds();
      // (REAL lifts AUTO's protections: the window may have been made focusable like a person's click would)
      check(REAL ? 'KNOWN' : !flags.appWindow && flags.noActivate && flags.clickThrough && !flags.focusable && ['x', 'y', 'width', 'height'].every((k) => Math.abs(b0[k] - area[k]) <= 1), 'stage-window', { flags, bounds: b0, area });
      const shapes = (from) => since(from).map((l) => l.split(' ').slice(1).join(' ')).filter((l) => /^shape /.test(l));
      const rows = [];
      for (const p of ['grande', 'chica', 'normal']) {
        const t0 = Date.now(), wb = win.getBounds();
        await js(`window.api.invoke('setPlace', { preset: '${p}' })`);
        await sleep(80); const mid = shapes(t0);
        await sleep(700); const all = shapes(t0);
        rows.push({ p, setBounds: q(win.getBounds()) !== q(wb), shapes: all.length, union: mid[0]?.split(' ').length - 1, final: all.at(-1)?.split(' ').length - 1 });
      }
      // (stream w: a town that is its own box in two presets keeps it: no clip change at all there)
      check(rows.every((r) => !r.setBounds && r.shapes <= 2 && (r.shapes === 0 || r.union >= r.final)) && rows.some((r) => r.shapes > 0), 'stage-glide', rows);
      // the in-stage drag (spec §5.1 P2): the window never moves, the page follows the pointer 1:1 in whole device px, a
      // docked drop lands from where it shows; then a drag out of the monitor carries the window (behind the veil) and its
      // drop re-stages (veil, staged)
      if (!REAL) { // (the driver's cursor: REAL reads the real one, the probe's drag below)
        await js('__t.panel(true)'); await sleep(400);
        const bar = await rect('#titlebar .tb-fill'), wb = win.getBounds(), s1 = Date.now(), cur = (x, y) => ({ x: wb.x + x, y: wb.y + y });
        ev({ type: 'mouseMove', x: bar.x, y: bar.y }); await sleep(100);
        ev({ type: 'mouseDown', x: bar.x, y: bar.y, button: 'left', clickCount: 1 });
        drag.to(cur(bar.x + 10, bar.y)); ev({ type: 'mouseMove', x: bar.x + 10, y: bar.y, button: 'left', modifiers: ['leftButtonDown'] });
        await waitLog(/ drag start /, s1, 3000);
        const path = [];
        for (let k = 1; k <= 8; k++) {
          const x = bar.x + 10 - k * 15, y = bar.y + k * 9;
          drag.to(cur(x, y)); ev({ type: 'mouseMove', x, y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(40);
          path.push({ want: [x - bar.x, y - bar.y], got: (await js(`getComputedStyle(document.body).translate`)).split(' ').map(parseFloat) });
        }
        const g0 = await js('__t.geometry()'), dpr = await js('devicePixelRatio');
        ev({ type: 'mouseUp', x: bar.x - 110, y: bar.y + 72, button: 'left', clickCount: 1 });
        await waitLog(/ drag end /, s1, 3000); await sleep(700);
        const ls = since(s1).map((l) => l.split(' ').slice(1).join(' '));
        const inStage = { moves: ls.filter((l) => /^move /.test(l)).length, carry: ls.includes('drag carry'), bounds: q(win.getBounds()) === q(wb),
          path, after: await js(`getComputedStyle(document.body).translate`), lastShape: ls.filter((l) => /^shape /.test(l)).at(-1) };
        const whole = (v) => Math.abs(v * dpr - Math.round(v * dpr)) < 0.01;
        const follows = path.every((p) => Math.abs(p.got[0] - p.want[0]) <= 1 && Math.abs((p.got[1] ?? 0) - p.want[1]) <= 1 && p.got.every(whole));
        // out of the monitor: carried
        const s2 = Date.now(), bar2 = await rect('#titlebar .tb-fill');
        ev({ type: 'mouseDown', x: bar2.x, y: bar2.y, button: 'left', clickCount: 1 });
        drag.to(cur(bar2.x + 10, bar2.y)); ev({ type: 'mouseMove', x: bar2.x + 10, y: bar2.y, button: 'left', modifiers: ['leftButtonDown'] });
        await waitLog(/ drag start /, s2, 3000);
        drag.to({ x: wb.x - 300, y: wb.y + 300 }); ev({ type: 'mouseMove', x: bar2.x + 14, y: bar2.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(300);
        const carried = { translate: await js(`getComputedStyle(document.body).translate`), stage: (await js('__t.geometry()')).stage };
        drag.to({ x: wb.x + 400, y: wb.y + 300 }); ev({ type: 'mouseMove', x: bar2.x + 18, y: bar2.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(100);
        ev({ type: 'mouseUp', x: bar2.x + 18, y: bar2.y, button: 'left', clickCount: 1 });
        await waitLog(/ drag end /, s2, 3000); await sleep(900);
        const l2 = since(s2).map((l) => l.split(' ').slice(1).join(' ')), seq = l2.filter((l) => /^(drag carry|staged|opacity|drag end|move )/.test(l)).map((l) => l.split(' ').slice(0, 2).join(' '));
        const restaged = (await js('__t.geometry()')).stage && q(win.getBounds()) === q(wb);
        const order = (a, b) => seq.indexOf(a) >= 0 && seq.indexOf(a) < seq.lastIndexOf(b);
        check(follows && !inStage.moves && !inStage.carry && inStage.bounds && inStage.after === 'none' && l2.includes('drag carry') && carried.translate === 'none' && !carried.stage
          && order('drag carry', 'staged') && restaged && win.getOpacity() === 1, 'stage-drag', { inStage, follows, carried, seq: seq.slice(0, 14), restaged, island: g0.island });
        await js(`window.api.invoke('setPlace', ${q({ docked: true, x: null, preset: 'normal' })})`); await sleep(600);
      }
      // the isla mini folds (spec §5.8): no setBounds, the clip union then final (2 shape lines a toggle), the town sinking
      // and the strip sliding while it runs, nothing left 450 ms after; expanding tucks the strip, then the town rises
      {
        await js('__t.panel(false)'); await sleep(400);
        const toggle = async () => {
          const t0 = Date.now(), wb = win.getBounds();
          press('H', ['control', 'shift']);
          await sleep(60); const during = await js(`document.getAnimations().filter((a) => a.animationName !== 'blink').map((a) => a.effect.target.id || a.effect.target.tagName)`);
          await sleep(390); const left = await js(anims);
          await sleep(300);
          return { during, left, setBounds: q(win.getBounds()) !== q(wb), shapes: since(t0).filter((l) => / shape /.test(l)).length, mini: (await fromMain()).layout.collapsed };
        };
        const down = await toggle(), up = await toggle();
        check(down.mini && !up.mini && [down, up].every((x) => x.during.length > 0 && x.left === 0 && !x.setBounds && x.shapes <= 2)
          && down.during.includes('CANVAS') && down.during.includes('strip'), 'mini-glide', { down, up });
      }
      // a menu move to another monitor (spec §5.10): fade out, the re-rect behind the veil, staged, fade in
      const others2 = screen.getAllDisplays().filter((d) => d.id !== screen.getDisplayMatching(win.getBounds()).id);
      if (others2.length && !REAL) {
        const t0 = Date.now(), home = screen.getDisplayMatching(win.getBounds()).id;
        await js(`window.api.invoke('moveTo', ${others2[0].id})`); await sleep(900);
        const ls = since(t0).map((l) => l.split(' ').slice(1).join(' ')).filter((l) => /^(opacity|geometry want|staged)/.test(l));
        const ops = ls.filter((l) => l.startsWith('opacity')).map((l) => +l.split(' ')[1]);
        const iGeo = ls.findIndex((l) => l.startsWith('geometry want')), iStaged = ls.findIndex((l) => l === 'staged'), zero = ops.indexOf(0);
        const firstUp = ls.findIndex((l, i) => i > iGeo && l.startsWith('opacity') && +l.split(' ')[1] > 0);
        check(zero >= 0 && ops.slice(0, zero).length >= 3 && iGeo > ls.indexOf('opacity 0') && iStaged > iGeo && firstUp > iStaged && ops.at(-1) === 1 && ops.filter((v) => v > 0 && v < 1).length >= 6,
          'restage-handshake', { log: ls });
        await js(`window.api.invoke('moveTo', ${home})`); await sleep(900);
      }
      // the renderer hangs 20 s (Chromium calls it unresponsive after ~15 s of unanswered input): main's unresponsive path
      // rearms (the whole window passes clicks again); meanwhile the dead zone is the clip, never the work area, and never
      // more than today's window (the island and the biggest panel's bounding box)
      const gg = await js('__t.geometry()'), bb = (a, b) => (Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x)) * (Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y));
      const today = bb(gg.island, gg.panelMax);
      const t0 = Date.now(), last = shapes(T0).at(-1);
      const rects = (last ?? '').split(' ').slice(1).map((r) => /(-?\d+),(-?\d+),(\d+)x(\d+)/.exec(r)).filter(Boolean).map((m) => +m[3] * +m[4]);
      const dead = rects.reduce((n, x) => n + x, 0), stage = b0.width * b0.height;
      wc.executeJavaScript('{ const e = Date.now() + 20000; while (Date.now() < e); }');
      for (let k = 0; k < 50; k++) { await sleep(400); ev({ type: 'mouseMove', x: 10 + k, y: 10 }); }
      const rearm = await waitLog(/ rearm unresponsive$/, t0, 30000);
      await sleep(3000);
      check(!!rearm && dead > 0 && dead < stage && dead <= today, 'stage-failsafe', { rearmMs: rearm ? rearm - t0 : null, deadZone: dead, todayWindow: today, clip: last, stageArea: stage, ratio: Math.round((dead / stage) * 100) / 100 });
    }

    // ---- a real drag (REAL only): the probe moves the real cursor at 1 kHz; main's moves against the display's frames ----
    if (REAL) {
      await js('__t.panel(true)'); await sleep(500);
      const bar = await rect('#titlebar .tb-fill'), b = win.getContentBounds();
      const scr = (p) => screen.dipToScreenPoint({ x: b.x + p.x, y: b.y + p.y });
      const a = scr(bar), z = scr({ x: bar.x - 260, y: bar.y - 160 });
      const t0 = Date.now(), frames = sample(2600, '', 'getComputedStyle(document.body).translate'); // the stage: the page moves
      const probe = await new Promise((res) => {
        const c = spawn(process.execPath, [fileURLToPath(new URL('../../tools/drag-probe.mjs', import.meta.url)), process.pid, a.x, a.y, z.x, z.y, 1200, 150].map(String), { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
        let o = ''; c.stdout.on('data', (d) => { o += d; }); c.on('close', () => { try { const r = JSON.parse(o); res(r.refused ? null : r); log(`auto probe ${o.trim()}`); } catch { res(null); } });
      });
      const fr = await frames, ft = fr.map((x) => x.t);
      await sleep(800);
      const mv = since(t0).filter((l) => / move -?\d+,-?\d+$/.test(l)).map((l) => { const [t, , xy] = l.split(' '); const [x, y] = xy.split(',').map(Number); return { t: +t, x, y }; });
      const from = probe ? probe.t0 + 100 : ft[0], to = probe ? probe.t0 + probe.ms - 100 : ft.at(-1);
      const inside = mv.filter((m) => m.t >= from && m.t <= to), slots = ft.filter((t) => t >= from && t <= to);
      const per = slots.slice(1).map((t, i) => inside.filter((m) => m.t > slots[i] && m.t <= t).length);
      const hist = per.reduce((h, n) => ({ ...h, [n > 2 ? '3+' : n]: (h[n > 2 ? '3+' : n] ?? 0) + 1 }), {});
      const gaps = inside.slice(1).map((m, i) => m.t - inside[i].t).sort((x, y) => x - y);
      const steps = inside.slice(1).map((m, i) => Math.hypot(m.x - inside[i].x, m.y - inside[i].y));
      const mean = steps.reduce((s, x) => s + x, 0) / (steps.length || 1), sd = Math.sqrt(steps.reduce((s, x) => s + (x - mean) ** 2, 0) / (steps.length || 1));
      // the stage moves the page, not the window: one translate change per frame is the same smoothness
      const pg = fr.filter((x) => x.t >= from && x.t <= to), pageMoves = pg.slice(1).filter((x, i) => x.v !== pg[i].v).length;
      out.drag = { probe, page: { frames: pg.length - 1, moves: pageMoves, held: pg.length - 1 - pageMoves }, moves: inside.length, frames: per.length, perFrame: hist, judder: per.filter((n) => n !== 1).length, gapP50: gaps[gaps.length >> 1] ?? null, gapP95: gaps[Math.floor(gaps.length * 0.95)] ?? null,
        stepMean: r1(mean), stepCv: r1(sd / (mean || 1)), path: inside.map((m) => [m.t - from, m.x, m.y]) };
      fs.writeFileSync(path.join(DIR, `drag-${TAG}.json`), JSON.stringify(out.drag));
      // the stage across real monitors (mixed DPI): a drag from this monitor onto the next carries the window (veiled
      // re-rect), and the drop re-stages on that monitor: the window is its work area, shown, the island on it
      const others = screen.getAllDisplays().filter((d) => d.id !== screen.getDisplayMatching(win.getBounds()).id);
      if ((await js('__t.geometry()'))?.stage && others.length) {
        await sleep(800);
        const d2 = others[0], bar2 = await rect('#titlebar .tb-fill'), b2 = win.getContentBounds(), t2 = Date.now();
        const from = screen.dipToScreenPoint({ x: b2.x + bar2.x, y: b2.y + bar2.y }), toP = screen.dipToScreenPoint({ x: d2.workArea.x + 200, y: d2.workArea.y + 300 });
        const pr = await new Promise((res) => {
          const c = spawn(process.execPath, [fileURLToPath(new URL('../../tools/drag-probe.mjs', import.meta.url)), process.pid, from.x, from.y, toP.x, toP.y, 900, 200].map(String), { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
          let o = ''; c.stdout.on('data', (x) => { o += x; }); c.on('close', () => res(o.trim()));
        });
        await sleep(1500);
        const l3 = since(t2).map((l) => l.split(' ').slice(1).join(' ')), sn = await fromMain(), wb = win.getBounds();
        const onIt = sn.layout.display, staged = (await js('__t.geometry()'))?.stage, area = d2.workArea;
        const r = { probe: pr, carry: l3.includes('drag carry'), end: l3.find((l) => l.startsWith('drag end')), staged, window: wb, area, opacity: win.getOpacity(), seq: l3.filter((l) => /^(drag|staged|opacity 0|opacity 1)/.test(l)).slice(0, 12) };
        check(r.carry && !!r.end && staged && Math.abs(wb.x - area.x) <= 1 && Math.abs(wb.width - area.width) <= 1 && r.opacity === 1 ? true : 'KNOWN', 'stage-cross-monitor', { ...r, display: onIt });
        await js(`window.api.invoke('moveTo', ${screen.getPrimaryDisplay().id})`); await sleep(800);
      }
      check('KNOWN', 'drag-real', { page: out.drag.page, moves: out.drag.moves, perFrame: hist, judder: out.drag.judder, frames: out.drag.frames, gapP50: out.drag.gapP50 });
    }
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(logDir, 'motion.json'), JSON.stringify(out, null, 1));
    fs.writeFileSync(path.join(DIR, `motion-${TAG}${REAL ? '-real' : ''}.json`), JSON.stringify(out, null, 1));
    completed = true;
  }

  // ---- the navigation batch (ALDEA_AUTO_PHASE=nav, stream n; main boots on navSeed(): 8 groups, 34 shells, all asleep, no
  // active one, as after a restart). Real keys and real drags through sendInputEvent. Checks: cycle-dormant (Ctrl+Tab /
  // Ctrl+Shift+Tab land on and wake sleeping ones), ctrl9-last, switcher-open (Ctrl+Shift+P: the box has the keyboard, the
  // waiting ones on top, the active one last), switcher-search (label hits; a group and a state word match),
  // switcher-enter (Enter wakes and goes there, nothing leaked to a PTY), switcher-esc, next-skip-count (Ctrl+Shift+A
  // after the active one, attn before listo, the title's "N más esperan", the note when none is left), summon-rule (r1:
  // an attn wins over the last one, never a listo; 'last' never; focused with another attn = go there), keys-page
  // (Opciones > Atajos: every shortcut, Up/Down walk it), island-menu-key (Ctrl+Shift+I), dblclick-rename,
  // strip-short-names, strip-overflow-cue (the scrollbar and the arrows with 34 terminals, whole --px, a wheel moves
  // them), strip-drag-reorder / -move / -loose / -group (real drags), ctrl9-after-drag. Shots in the log dir:
  // nav-switcher[-search], nav-strip-overflow[-scrolled], nav-drag, nav-keys ----
  async function phaseNav() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(800);
    const S = () => js('__t.strip()');
    const W = () => js('__t.switcher()');
    const snap0 = await fromMain();
    const L = ordered(snap0.groups, snap0.terminals).map((t) => t.id);
    const awake = (id) => `(async () => (await window.api.invoke('snapshot')).states.find((r) => r.id === ${q(id)})?.alive)()`;
    const alive = async (id) => !!stateIn(await fromMain(), id)?.alive;
    const leaks = (t0, id) => since(t0).filter((l) => l.includes(`input ${id} `) && !/"\\u001b\[[IO]"$/.test(l));
    const awake0 = snap0.states.filter((r) => r.alive).length;

    // ---- a2: Ctrl+Tab after a restart: everything asleep, nothing active; it still moves, waking where it lands ----
    press('Tab', ['control']);
    await waitFor(`__t.active() === ${q(L[0])}`, 5000);
    const c1 = await active();
    press('Tab', ['control']);
    await waitFor(`__t.active() === ${q(L[1])}`, 5000);
    const c2 = await active();
    const woke = await waitFor(awake(L[1]), 15000);
    press('Tab', ['control', 'shift']);
    await waitFor(`__t.active() === ${q(L[0])}`, 5000);
    const c3 = await active();
    check(awake0 === 0 && c1 === L[0] && c2 === L[1] && c3 === L[0] && woke && (await alive(L[0])) && (await focusOk()), 'cycle-dormant',
      { awakeAtBoot: awake0, path: [c1, c2, c3], want: [L[0], L[1], L[0]], woke, focus: await focusOk() });

    // ---- Ctrl+9 = the last one (as in browsers), and its mark says 9 ----
    press('9', ['control']);
    await waitFor(`__t.active() === ${q(L.at(-1))}`, 5000);
    const s9 = await S();
    check((await active()) === L.at(-1) && s9.numbers[L.at(-1)] === '9' && s9.numbers[L[8]] === '', 'ctrl9-last', { active: await active(), last: L.at(-1), n: s9.numbers[L.at(-1)], ninth: s9.numbers[L[8]] });
    await waitFor(awake(L.at(-1)), 15000);

    // ---- a1: the quick switcher ----
    fakeState(L[1], 'listo'); await sleep(50); fakeState(L.at(-1), 'attn'); await sleep(300);
    await goto(1, L[0]);
    const from = await active();
    press('P', ['control', 'shift']); await sleep(400);
    const w0 = await W();
    await shotEl('nav-switcher', '#panel');
    check(w0.open && w0.panel && w0.focusIn && w0.rows.length === L.length && w0.rows[0].id === L.at(-1) && w0.rows[1].id === L[1] && w0.rows.at(-1).id === from,
      'switcher-open', { open: w0.open, focusIn: w0.focusIn, n: w0.rows.length, top: w0.rows.slice(0, 2).map((r) => `${r.label}:${r.state}`), last: w0.rows.at(-1)?.id, from });
    let t0 = Date.now();
    const clear = (n) => { for (let k = 0; k < n; k++) press('Backspace'); };
    await type('nota'); await sleep(300);
    const w1 = await W();
    clear(4); await type('backend'); await sleep(300);
    const w2 = await W();
    clear(7); await type('dormido'); await sleep(300);
    const w3 = await W(), sleeping = (await fromMain()).states.filter((r) => !r.alive).length;
    clear(7); await type('nota'); await sleep(300);
    await shotEl('nav-switcher-search', '#panel');
    const backend = snap0.terminals.filter((t) => t.group === snap0.groups[0].id).length;
    check(w1.rows[0]?.label === 'notas' && q(w1.rows[0].hits) === '[0,1,2,3]' && w2.rows.length === backend && w3.rows.length === sleeping,
      'switcher-search', { nota: w1.rows.slice(0, 2), backend: [w2.rows.length, backend], dormido: [w3.rows.length, sleeping] });
    press('Return'); await sleep(600);
    const notas = w1.rows[0]?.id;
    const w4 = await W();
    const wokeN = await waitFor(awake(notas), 15000);
    const leaked = [...leaks(t0, from), ...leaks(t0, notas)];
    check(!w4.open && (await active()) === notas && notas === L[2] && wokeN && !leaked.length && (await focusOk()), 'switcher-enter',
      { open: w4.open, active: await active(), want: L[2], woke: wokeN, leaked, focus: await focusOk() });
    press('P', ['control', 'shift']); await sleep(300);
    const w5 = await W();
    press('Escape'); await sleep(300);
    const w6 = await W();
    check(w5.open && !w6.open && (await js('__t.panel().open')) && (await active()) === notas && (await focusOk()), 'switcher-esc',
      { opened: w5.open, after: w6.open, active: await active(), focus: await focusOk() });

    // ---- a5: Ctrl+Shift+A from the active one: the next attn after it (cyclic), a listo only when no attn is left; the
    // title counts the others; none left = a short note ----
    fakeState(L[1], 'attn'); await sleep(50); fakeState(L[2], 'listo'); await sleep(50); fakeState(L.at(-1), 'attn'); await sleep(50); fakeState(L[0], 'idle'); await sleep(200);
    await goto(1, L[0]);
    const wait = () => js(`(() => { const b = document.querySelector('#titlebar .tb-wait'); return b.hidden ? null : b.textContent; })()`);
    const tNote = () => js(`(() => { const n = document.querySelector('#titlebar .tb-note'); return n.hidden ? null : n.textContent; })()`);
    const title0 = await wait();
    const nextA = async () => { press('A', ['control', 'shift']); await sleep(500); return active(); };
    const a1 = await nextA(), title1 = await wait();
    const a2 = await nextA();
    const a3 = await nextA();
    fakeState(L[1], 'idle'); await sleep(50); fakeState(L.at(-1), 'idle'); await sleep(200);
    const a4 = await nextA();
    const a5 = await nextA(), note = await tNote();
    check(title0 === '3 más esperan · Ctrl+Shift+A' && a1 === L[1] && title1 === '2 más esperan · Ctrl+Shift+A' && a2 === L.at(-1) && a3 === L[1] && a4 === L[2] && a5 === L[2] && note === 'Ninguna otra espera',
      'next-skip-count', { title0, path: [a1, a2, a3, a4, a5], want: [L[1], L.at(-1), L[1], L[2], L[2]], title1, note });
    fakeState(L[2], 'idle'); await sleep(200);

    // ---- r1: the summon hotkey goes back where you were. AUTO registers no hotkey: the driver calls its handler ----
    {
      const step = async () => { summon(); await sleep(600); return { open: (await js('__t.panel()')).open, active: await active() }; };
      await goto(2, L[1]);
      await js('__t.panel(false)'); await js('__t.fakeFocus(false)'); await sleep(300);
      const s0 = await step(); // nobody waits: back to the last one
      await js('__t.panel(false)'); await sleep(200);
      fakeState(L[0], 'listo'); await sleep(200);
      const s1 = await step(); // a listo never wins
      await js('__t.panel(false)'); await sleep(200);
      fakeState(L[2], 'attn'); await sleep(200);
      const s2 = await step(); // an attn does (the default)
      await js('__t.fakeFocus(true)'); await sleep(200);
      fakeState(L[1], 'attn'); await sleep(200);
      const s3 = await step(); // focused on L[2], another attn (L[1]): there, never closed
      await js(`__t.ui({ summonTo: 'last' })`); await sleep(200);
      const s4 = await step(); // 'last': focused = close, even with L[2] waiting
      const s5 = await step(); // closed: back to the last one (L[1]), never the attn
      const saved = (await fromMain()).ui.summonTo;
      await js(`__t.ui({ summonTo: 'attn' })`); await js('__t.fakeFocus(null)');
      for (const id of [L[0], L[1], L[2]]) fakeState(id, 'idle');
      await sleep(300);
      check(s0.open && s0.active === L[1] && s1.active === L[1] && s2.active === L[2] && s3.open && s3.active === L[1] && !s4.open && s5.open && s5.active === L[1] && saved === 'last',
        'summon-rule', { s0, s1, s2, s3, s4, s5, want: { last: L[1], attn: L[2] }, saved });
    }

    // ---- b1: Opciones > Atajos, every shortcut of the one table; Up/Down walk it ----
    press(',', ['control', 'shift']); await sleep(400);
    await js(`document.querySelector('.st-tab[data-tab="keys"]').click()`); await sleep(300);
    const keys = (await js('__t.settings()')).rows;
    press('Down'); await sleep(150); press('Down'); await sleep(150);
    const at = await js(`document.activeElement?.closest('[data-row]')?.dataset.row ?? null`);
    await shotEl('nav-keys', '#panel');
    const tabName = await js(`document.querySelector('.st-tab[data-tab="keys"]')?.textContent ?? null`);
    await js(`document.querySelector('.st-tab[data-tab="general"]').click()`); await sleep(300);
    const summonRow = (await js('__t.settings()')).rows.find((r) => r.id === 'summonTo');
    await shotEl('nav-general', '#panel');
    press('Escape'); await sleep(300);
    check(tabName === 'Atajos' && keys.length >= 20 && keys.every((r) => r.kind === 'key') && keys[0].value === 'Ctrl+Shift+P' && keys.some((r) => r.value === 'Ctrl+Shift+I') && keys.at(-2).value === 'Ctrl+Shift+Space'
      && at === keys[1].id && summonRow?.value === 'attn', 'keys-page', { tab: tabName, n: keys.length, first: keys[0], focus: at, summonRow: summonRow?.value });

    // ---- b5: Ctrl+Shift+I = the island menu (AUTO answers from the queue: a cancel); a double click on the label renames ----
    t0 = Date.now();
    menuQueue.push({ action: 'none' });
    press('I', ['control', 'shift']); await sleep(500);
    const isl = since(t0).some((l) => / menu island null null$/.test(l));
    check(isl && (await focusOk()), 'island-menu-key', { logged: isl, focus: await focusOk() });
    const lab = await rect('#titlebar .tb-label');
    ev({ type: 'mouseMove', x: lab.x, y: lab.y });
    for (const n of [1, 2]) { ev({ type: 'mouseDown', x: lab.x, y: lab.y, button: 'left', clickCount: n }); ev({ type: 'mouseUp', x: lab.x, y: lab.y, button: 'left', clickCount: n }); }
    const renaming = await waitFor(`!!document.querySelector('.rename')`, 2000);
    press('Escape'); await sleep(300);
    check(renaming && !(await js(`!!document.querySelector('.rename')`)) && (await focusOk()), 'dblclick-rename', { opened: renaming, focus: await focusOk() });

    // ---- a3 + feedback item 9: the strip with 34 terminals: short names, the scrollbar and the arrows ----
    await js(`document.querySelector('#strip .groups').scrollLeft = 0`); await sleep(400);
    const st0 = await S(), u = await js(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px'))`);
    const shortOk = st0.groups.filter((g) => /^Grupo \d+$/.test(g.name)).every((g) => g.shown === `G${g.name.split(' ')[1]}`) && st0.groups.find((g) => g.name === 'Mi Proyecto Web')?.shown === 'MPW';
    check(shortOk && st0.groups.at(-1).shown === 'sin grupo', 'strip-short-names', st0.groups.map((g) => `${g.name} -> ${g.shown}`));
    await shotEl('nav-strip-overflow', '#strip');
    const whole = (v) => Math.abs(v / u - Math.round(v / u)) < 0.01;
    const okBefore = st0.cut && !st0.edgeL && !!st0.edgeR && !!st0.bar && !!st0.thumb && st0.thumb.width < st0.bar.width && st0.thumb.x === st0.bar.x && whole(st0.thumb.width) && whole(st0.bar.width);
    const rw = st0.row;
    ev({ type: 'mouseMove', x: Math.round(rw.x + rw.width / 2), y: Math.round(rw.y + 6) });
    ev({ type: 'mouseWheel', x: Math.round(rw.x + rw.width / 2), y: Math.round(rw.y + 6), deltaX: 0, deltaY: -240, wheelTicksY: -2 });
    await sleep(900);
    const st1 = await S();
    await shotEl('nav-strip-overflow-scrolled', '#strip');
    check(okBefore && st1.scroll.left > 0 && !!st1.edgeL && st1.thumb.x > st0.thumb.x && whole(st1.thumb.x - st1.bar.x), 'strip-overflow-cue',
      { px: u, before: { scroll: st0.scroll, edgeL: !!st0.edgeL, edgeR: !!st0.edgeR, bar: st0.bar, thumb: st0.thumb }, after: { scroll: st1.scroll.left, edgeL: !!st1.edgeL, thumb: st1.thumb } });

    // ---- a4 + groups design 3.D: real drags in the strip ----
    await js(`document.querySelector('#strip .groups').scrollLeft = 0`); await sleep(400);
    const center = (sel) => js(`(() => { const r = document.querySelector(${q(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), l: Math.round(r.left), r: Math.round(r.right) }; })()`);
    const markSel = (id) => `.mark[data-id="${id}"]`, nameSel = (gid) => `.grp[data-id="${gid}"] .gname`;
    const drag = async (a, b, mid) => {
      ev({ type: 'mouseMove', x: a.x, y: a.y }); await sleep(60);
      ev({ type: 'mouseDown', x: a.x, y: a.y, button: 'left', clickCount: 1 });
      for (let k = 1; k <= 8; k++) { ev({ type: 'mouseMove', x: Math.round(a.x + ((b.x - a.x) * k) / 8), y: a.y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(40); }
      const during = await S();
      await mid?.();
      ev({ type: 'mouseUp', x: b.x, y: a.y, button: 'left', clickCount: 1 });
      await sleep(600);
      return during;
    };
    const G = snap0.groups.map((g) => g.id), termsNow = async () => (await fromMain()).terminals;
    const ordOf = async (gid) => (await termsNow()).filter((t) => t.group === gid).sort((x, y) => x.order - y.order).map((t) => t.id);
    const act0 = await active();
    // L[1] before L[0] (inside Backend)
    const m0 = await center(markSel(L[0])), m1 = await center(markSel(L[1]));
    const d1 = await drag(m1, { x: m0.l + 2, y: m0.y }, () => shotEl('nav-drag', '#strip'));
    const o1 = await ordOf(G[0]);
    check(d1.drag?.kind === 'mark' && d1.drag.at?.group === G[0] && d1.drag.at.index === 0 && !!d1.drag.line && o1[0] === L[1] && o1[1] === L[0] && (await active()) === act0,
      'strip-drag-reorder', { during: d1.drag, order: o1, active: await active(), was: act0 });
    // a Backend mark onto Frontend's name: first there
    const mv = o1[3], fr = await center(nameSel(G[1]));
    await drag(await center(markSel(mv)), fr);
    const t2 = (await termsNow()).find((t) => t.id === mv), o2 = await ordOf(G[1]);
    check(t2.group === G[1] && o2[0] === mv && (await ordOf(G[0])).length === o1.length - 1, 'strip-drag-move', { id: mv, group: t2.group, frontend: o2 });
    // the last group's first mark onto "sin grupo" (the row's end: scrolled there first)
    await js(`document.querySelector('#strip .groups').scrollLeft = 1e6`); await sleep(500);
    const lastG = G.at(-1), lm = (await ordOf(lastG))[0], loose0 = (await termsNow()).filter((t) => t.group === null).length;
    await drag(await center(markSel(lm)), await center(nameSel('~plaza')));
    const t3 = (await termsNow()).find((t) => t.id === lm);
    check(t3.group === null && t3.order === 0 && (await termsNow()).filter((t) => t.group === null).length === loose0 + 1, 'strip-drag-loose', { id: lm, group: t3.group, order: t3.order });
    // Frontend's name before Backend's: the groups swap
    await js(`document.querySelector('#strip .groups').scrollLeft = 0`); await sleep(500);
    const n0 = await center(nameSel(G[0])), n1 = await center(nameSel(G[1]));
    await drag(n1, { x: n0.l + 1, y: n0.y });
    const gs = (await fromMain()).groups.sort((x, y) => x.order - y.order).map((g) => g.id);
    const stripIds = (await S()).groups.map((g) => g.id);
    check(gs[0] === G[1] && gs[1] === G[0] && stripIds[0] === G[1] && stripIds.at(-1) === '~plaza' && (await active()) === act0, 'strip-drag-group', { groups: gs, strip: stripIds.slice(0, 3), active: await active() });
    // Ctrl+9 = the last one in the new order
    const Ln = ordered((await fromMain()).groups, await termsNow()).map((t) => t.id);
    press('9', ['control']);
    await waitFor(`__t.active() === ${q(Ln.at(-1))}`, 5000);
    check((await active()) === Ln.at(-1), 'ctrl9-after-drag', { active: await active(), last: Ln.at(-1) });
    completed = true;
  }

  // ---- terminal basics (ALDEA_AUTO_PHASE=terminal; a fresh first run, one shell): Ctrl+click links, the in-panel
  // confirm, right click, drop, the multi-line paste confirm, search, unicode 11. Every open is logged, never made ----
  async function phaseTerminal() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    const dir = path.join(SANDBOX, 'links');
    fs.mkdirSync(path.join(dir, 'sub dir'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    const png = path.join(dir, 'shot.png'), exe = path.join(dir, 'tool.exe'), spaced = path.join(dir, 'sub dir', 'a b.txt'), md = path.join(dir, 'docs', 'a.md');
    for (const f of [png, exe, spaced, md]) fs.writeFileSync(f, 'x'); // tool.exe is empty: nothing could run it anyway
    const r = await js(`__t.create({ group: null, cwd: ${q(dir)}, kind: 'shell' })`);
    const id = r?.terminal?.id;
    if (!id || !(await waitFor(`/PS /.test(__t.dump(${q(id)}) || '')`))) throw new Error('the shell never showed the prompt');
    const run = async (cmd, until) => {
      await js(`window.api.send('write', ${q(id)}, ${q(cmd + '\r')})`);
      if (!(await waitFor(until, 15000))) throw new Error(`no output for ${cmd.slice(0, 40)}`);
      await sleep(400);
    };
    const linesOf = async () => (await dump(id)).split('\n');
    // the last row that starts with `text` (an output line, not the typed command) -> a client point `dx` cells into it
    const at = async (text, dx = 2) => {
      const ls = await linesOf(), i = ls.findLastIndex((l) => l.startsWith(text)), vy = await js(`__t.viewportY(${q(id)})`);
      if (i < 0) throw new Error(`no row starts with ${text}`);
      return js(`__t.cell(${q(id)}, ${dx}, ${i - vy})`);
    };
    const opens = (t0) => since(t0).map((l) => l.split(' ').slice(1).join(' ')).filter((l) => l.startsWith('open '));
    const inputs = (t0) => since(t0).filter((l) => l.includes(`input ${id} `)).map((l) => l.split(' ').slice(3).join(' '));
    const askNow = () => js('__t.ask()');
    // a hover first, as a hand would (a path's link comes from main: xterm activates only the link it already shows)
    const click = async (p, modifiers = [], button = 'left') => {
      ev({ type: 'mouseMove', x: p.x, y: p.y, modifiers });
      await sleep(400);
      ev({ type: 'mouseDown', x: p.x, y: p.y, button, clickCount: 1, modifiers });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button, clickCount: 1, modifiers });
    };
    const ctrlClick = async (p) => { await click(p, ['control']); return waitFor('__t.ask().open', 3000); };
    const shotT = async (name) => {
      await sleep(400); // capturePage returns the last composited frame: let the box's pop-in land first
      const rc = await js(`(() => { const r = document.getElementById('panel').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }; })()`);
      try { fs.writeFileSync(path.join(logDir, `t2-${name}.png`), (await wc.capturePage(rc)).toPNG()); } catch (e) { log(`auto shot-error ${name} ${e.message}`); }
    };
    const OSC = '$([char]27)]8;;https://example.com/osc8$([char]27)\\osc8 link$([char]27)]8;;$([char]27)\\';
    await run(`'https://example.com/aldea-auto'; '${png}.'; '${exe}'; 'docs/a.md:12'; '"${spaced}"'; "${OSC}"`, `/^osc8 link/m.test(__t.dump(${q(id)}) || '')`);

    check((await js(`__t.unicode(${q(id)})`)) === '11', 'unicode11', { version: await js(`__t.unicode(${q(id)})`) });

    // hover: the plate and xterm's pointer, then a plain click does nothing
    const pPng = await at(png);
    ev({ type: 'mouseMove', x: pPng.x, y: pPng.y }); await sleep(800);
    const hov = await js(`(() => { const t = document.getElementById('link-tip'); return { tip: t.hidden ? null : t.textContent, pointer: !!document.querySelector('.term:not([style*="none"]) .xterm-cursor-pointer') }; })()`);
    check(hov.tip === 'Ctrl+clic para abrir' && hov.pointer, 'link-hover', hov);
    await shotT('hover');
    let t0 = Date.now();
    await click(pPng); await sleep(600);
    check(!(await askNow()).open && !opens(t0).length, 'link-plain-click', { ask: (await askNow()).open, opens: opens(t0) });

    // Ctrl+click: the confirm, every time; Enter = Abrir (logged, never made); the keyboard back in xterm
    const ok1 = await ctrlClick(pPng), a1 = await askNow();
    check(ok1 && a1.lines[0] === 'shot.png' && a1.lines[1] === dir && a1.lines[2] === 'Abrir con el programa predeterminado' && q(a1.buttons.map((b) => b.id)) === '["open","reveal","cancel"]' && a1.focus === 'open',
      'link-confirm', a1);
    await shotT('confirm');
    t0 = Date.now(); press('Enter');
    const opened = await waitLog(new RegExp(`open path ${png.replace(/[\\.]/g, '\\$&')} auto-skip`), t0, 3000);
    await sleep(300);
    check(!!opened && !(await askNow()).open && (await focusOk()), 'link-open', { opens: opens(t0), focus: await focusOk() });
    // Mostrar en la carpeta, by a real click on its button
    await ctrlClick(pPng);
    t0 = Date.now(); await click((await askNow()).buttons.find((b) => b.id === 'reveal').at); await sleep(600);
    check(q(opens(t0)) === q([`open reveal ${png} auto-skip`]) && (await focusOk()), 'link-reveal', { opens: opens(t0), focus: await focusOk() });
    // Esc and a press beside the box: nothing opens
    await ctrlClick(pPng);
    t0 = Date.now(); press('Escape'); await sleep(400);
    const esc = { open: (await askNow()).open, focus: await focusOk() };
    // the pointer never moved: the link under it works again after the box
    const still = await ctrlClick(pPng), before = await askNow();
    const box = await js(`(() => { const r = document.querySelector('.ask-box')?.getBoundingClientRect(); if (!r) return null; const x = Math.round(r.x + r.width / 2), y = Math.round(r.y - 24), e = document.elementFromPoint(x, y); return { x, y, under: e ? e.tagName + '.' + e.className : null }; })()`);
    if (box) { await click(box); await sleep(400); }
    check(!esc.open && esc.focus && still && !(await askNow()).open && !opens(t0).length && (await focusOk()), 'link-cancel', { esc, still, box, before: [before.asked, before.presses], after: await askNow(), opens: opens(t0) });
    if ((await askNow()).open) { press('Escape'); await sleep(300); }

    // a program: only its folder; main refuses to open it even when asked straight
    const okX = await ctrlClick(await at(exe)), ax = await askNow();
    check(okX && q(ax.buttons.map((b) => b.id)) === '["reveal","cancel"]' && ax.lines[2] === 'Es un programa o un script: Villagent no lo abre directamente', 'link-exec', ax);
    await shotT('confirm-exe');
    press('Escape'); await sleep(300);
    t0 = Date.now();
    const direct = await js(`window.api.invoke('linkOpen', ${q(id)}, { text: ${q(exe)}, how: 'open' })`);
    const evil = await js(`window.api.invoke('linkOpen', ${q(id)}, { text: ${q(exe + '.')}, how: 'open' })`);
    check(!!direct?.error && !!evil?.error && !opens(t0).length, 'link-exec-main', { direct, evil, opens: opens(t0) });

    // relative (the terminal's folder) with :12, and a quoted path with spaces
    await ctrlClick(await at('docs/a.md'));
    const ar = await askNow(); press('Escape'); await sleep(300);
    check(ar.open && ar.lines[0] === 'a.md' && ar.lines[1] === path.join(dir, 'docs'), 'link-relative', ar);
    await ctrlClick(await at(`"${spaced}"`, spaced.length - 3));
    const as = await askNow(); press('Escape'); await sleep(300);
    check(as.open && as.lines[0] === 'a b.txt' && as.lines[1] === path.join(dir, 'sub dir'), 'link-quoted-spaces', as);

    // URLs: Ctrl+click opens (logged), a plain click doesn't, OSC 8 too (never xterm's confirm()); other schemes refused
    const pUrl = await at('https://example.com/aldea-auto');
    t0 = Date.now(); await click(pUrl); await sleep(500);
    const plainUrl = opens(t0);
    t0 = Date.now(); await click(pUrl, ['control']); await sleep(600);
    check(!plainUrl.length && q(opens(t0)) === q(['open url https://example.com/aldea-auto auto-skip']) && !(await askNow()).open, 'link-url', { plain: plainUrl, ctrl: opens(t0) });
    t0 = Date.now(); await click(await at('osc8 link'), ['control']); await sleep(600);
    check(q(opens(t0)) === q(['open url https://example.com/osc8 auto-skip']), 'link-osc8', { opens: opens(t0) });
    t0 = Date.now();
    const bad = await js(`Promise.all(['file:///C:/Windows/notepad.exe', 'javascript:alert(1)', 'ms-settings:'].map((url) => window.api.invoke('linkOpen', null, { url })))`);
    check(bad.every((x) => x?.error) && !opens(t0).length, 'link-url-scheme', { bad, opens: opens(t0) });

    // right click: pastes with no selection, copies with one; Ctrl+Shift+C copies and never sends ^C
    const mid = await js(`__t.cell(${q(id)}, 10, 2)`);
    await js(`window.api.send('clipWrite', 'echo rc-paste')`); await sleep(100);
    t0 = Date.now(); await click(mid, [], 'right'); await sleep(700);
    check(inputs(t0).includes('"echo rc-paste"'), 'right-click-paste', { inputs: inputs(t0) });
    press('Escape'); await sleep(200); // PSReadLine: the line typed by the paste goes
    const urow = (await linesOf()).findLastIndex((l) => l.startsWith('https://example.com/aldea-auto')), vy = await js(`__t.viewportY(${q(id)})`);
    await js(`__t.select(${q(id)}, 0, ${urow}, 19)`); await sleep(100);
    t0 = Date.now(); await click(mid, [], 'right'); await sleep(500);
    const rc = await js(`window.api.invoke('clipRead')`);
    check(rc === 'https://example.com' && !inputs(t0).length, 'right-click-copy', { clip: rc, inputs: inputs(t0), row: urow - vy });
    await js(`window.api.send('clipWrite', '')`);
    await js(`__t.select(${q(id)}, 0, ${urow}, 5)`); await sleep(100);
    t0 = Date.now(); press('C', ['control', 'shift']); await sleep(400);
    const cc = await js(`window.api.invoke('clipRead')`);
    check(cc === 'https' && !inputs(t0).length, 'ctrl-shift-c', { clip: cc, inputs: inputs(t0) });

    // drop: the paths through the paste (quoted when spaced), and a real drop event never navigates
    t0 = Date.now();
    await js(`__t.dropPaths(${q([png, spaced])})`); await sleep(500);
    const dropped = inputs(t0);
    const evd = await js(`(() => { const e = new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true }); document.querySelector('.term:not([style*="none"])').dispatchEvent(e); return { prevented: e.defaultPrevented, href: location.href.split('/').pop() }; })()`);
    check(dropped.includes(q(`${png} "${spaced}"`)) && evd.prevented && evd.href === 'index.html', 'drop-paths', { dropped, event: evd });
    press('Escape'); await sleep(200);

    // a multi-line paste in a shell asks first; Esc = nothing written; "No volver a preguntar" + Pegar writes it and stops asking
    await js(`window.api.send('clipWrite', 'echo one\\r\\necho two\\r\\n')`); await sleep(100);
    t0 = Date.now(); press('V', ['control']);
    await waitFor('__t.ask().open', 3000);
    const ap = await askNow();
    check(ap.open && ap.lines[0] === 'Pegar 2 líneas en la shell' && ap.lines.includes('echo one') && ap.lines.includes('echo two') && ap.check === 'false' && ap.focus === 'paste', 'paste-confirm', ap);
    await shotT('paste-confirm');
    press('Escape'); await sleep(400);
    const none = inputs(t0);
    t0 = Date.now(); press('V', ['control']);
    await waitFor('__t.ask().open', 3000);
    await js(`document.querySelector('.ask-check').click()`); await sleep(100);
    press('Enter'); await sleep(800);
    const wrote = inputs(t0), warn = (await fromMain()).ui.pasteWarn;
    press('Escape'); await sleep(200); // the last pasted line waits at the prompt: gone
    t0 = Date.now(); press('V', ['control']); await sleep(800);
    const again = { ask: (await askNow()).open, inputs: inputs(t0) };
    press('Escape'); await sleep(200);
    check(!none.length && wrote.includes(q('echo one\r\necho two')) && warn === false && !again.ask && again.inputs.includes(q('echo one\r\necho two')) && (await focusOk()),
      'paste-never-again', { none, wrote, warn, again });
    await js(`__t.setUi({ pasteWarn: true })`);

    // search: Ctrl+Shift+F, "n de m", Enter / Shift+Enter, Esc gives the keyboard back
    await run(`1..40 | % { "row-$_" }; 'needle-a'; 'needle-b'`, `/^needle-b/m.test(__t.dump(${q(id)}) || '')`);
    press('F', ['control', 'shift']); await sleep(300);
    const f0 = await js('__t.find()');
    await type('needle'); await sleep(500);
    const f1 = await js('__t.find()');
    const n = (await dump(id)).split('needle').length - 1;
    press('Enter'); await sleep(300);
    const f2 = await js('__t.find()');
    press('Enter', ['shift']); await sleep(300);
    const f3 = await js('__t.find()');
    await shotT('search');
    press('Escape'); await sleep(300);
    const f4 = await js('__t.find()');
    const m = (s) => /^(\d+) de (\d+)$/.exec(s.count) ?? [];
    check(f0.open && f0.focused && +m(f1)[2] === n && n >= 2 && m(f2)[1] !== m(f1)[1] && m(f3)[1] === m(f1)[1] && !f4.open && (await focusOk()), 'search', { f0, f1, f2, f3, f4, n });
    completed = true;
  }

  // ---- the notices, options and install batch (ALDEA_AUTO_PHASE=notify, stream s; a fresh first run on the real screen,
  // the fake vertical display only for its last check). welcome-login-hidden / welcome-login (stubbed: main's fakeLogin,
  // never the registry), welcome-install (claude.cmd faked: "Ejecutar «claude install»" opens a PowerShell in the home
  // folder and types it, as a comment under AUTO; that shell exits: the card comes back and reads Claude Code again),
  // hide-text, terminal-tab (a new font refits, scrollback, cursor, blink, copy on select, the shells found),
  // claude-args-box (metacharacters refused on screen and by main, a valid line kept), claude-args-argv (the spawn's argv),
  // link-real-cwd, sound-decisions (logged, never played), sound-group-muted (the strip's speaker), toast-grouped,
  // toast-click, toast-fullscreen, update-toast (fake updater events, a "!" pending), update-one-click, retry-hidden,
  // quit-confirm-attn, full-vertical-panel. Shots notify-*.png in the log dir
  async function phaseNotify() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(500);
    const w = () => js('__t.welcome()');
    const lines = (t0) => since(t0).map((l) => l.split(' ').slice(1).join(' '));
    const settled = async () => { await waitFor('__t.welcome().claude !== null', 10000); await sleep(250); return w(); };
    // a point past the real window gets no real input: there the element's own click(), logged (as phaseFirst)
    const click = async (sel) => {
      const p = await rect(sel);
      if (p.y >= (await js('innerHeight')) || p.x >= (await js('innerWidth'))) { log(`auto click-offview ${sel} ${p.x},${p.y}`); await js(`document.querySelector(${q(sel)}).click()`); await sleep(300); return; }
      ev({ type: 'mouseMove', x: p.x, y: p.y });
      ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(300);
    };
    const shotP = async (name, sel = '#panel') => {
      await sleep(250);
      const r = await js(`(() => { const r = document.querySelector(${q(sel)}).getBoundingClientRect(), d = devicePixelRatio, x = Math.max(0, Math.round(r.x * d)), y = Math.max(0, Math.round(r.y * d));
        return { x, y, width: Math.round(r.right * d) - x, height: Math.round(r.bottom * d) - y }; })()`);
      try { await cutShot(path.join(logDir, `notify-${name}.png`), r); }
      catch (e) { log(`auto shot-error ${name} ${e.message}`); }
    };
    // ALDEA_NOTIFY_ONLY=vertical: only the last check (its own debugging)
    if (process.env.ALDEA_NOTIFY_ONLY === 'vertical') {
      const ids = [];
      for (let n = 0; n < 3; n++) ids.push((await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`)).terminal.id);
      const g0 = await newGroupMenu('api'); await js(`__t.move(${q(ids[1])}, ${q(g0.id)})`); await sleep(1500);
      await fullVertical(); completed = true; return;
    }
    const loginBox = () => js(`(() => { const b = document.querySelector('#welcome [data-k="login"]'); return b ? b.getAttribute('aria-checked') : null; })()`);

    // ---- the welcome card: "Iniciar con Windows" only where it exists (the installed build), then on, through main ----
    await settled();
    const hiddenRow = await loginBox();
    fakeLogin(false);
    await js('__t.welcomeRead()'); await settled();
    const l0 = await loginBox();
    let t0 = Date.now();
    await click('#welcome [data-k="login"]'); await sleep(400);
    const l1 = await loginBox(), info = (await js(`window.api.invoke('settings', 'info')`)).login;
    await shotP('welcome-login');
    check(hiddenRow === null, 'welcome-login-hidden', { row: hiddenRow });
    check(l0 === 'false' && l1 === 'true' && lines(t0).includes('login 1') && info.on === true, 'welcome-login', { before: l0, after: l1, info });

    // ---- "Ejecutar «claude install»": a shell in the home folder, the command typed; it exits: the card reads again ----
    fakeClaude('cmd');
    await js('__t.welcomeRead()'); await settled();
    const btn = await js(`document.querySelector('#welcome [data-k="run"]')?.textContent ?? null`);
    await shotP('welcome-install');
    t0 = Date.now();
    await click('#welcome [data-k="run"]');
    const made = await waitFor('__t.welcome().installId !== null', 8000);
    const sid = await js('__t.welcome().installId');
    const typed = !!sid && (await waitFor(`/# claude install/.test(__t.dump(${q(sid)}) || '')`, 15000));
    const term0 = (await fromMain()).terminals.find((t) => t.id === sid), gone = !(await w()).shown;
    fakeClaude(null);
    const reads = () => since(t0).filter((l) => / claude (ok|cmd|missing) /.test(l)).length, r0 = reads();
    if (sid) await js(`window.api.send('write', ${q(sid)}, ${q('exit\r')})`);
    const back = await waitFor('__t.welcome().shown && !__t.welcome().installId', 15000);
    await settled();
    const left = (await fromMain()).terminals.length;
    check(btn === 'Ejecutar «claude install»' && made && typed && term0?.cwd === os.homedir() && term0?.kind === 'shell' && gone && back && reads() > r0 && left === 0,
      'welcome-install', { btn, made, typed, cwd: term0?.cwd, gone, back, reads: [r0, reads()], left, input: lines(t0).filter((l) => l.startsWith(`input ${sid} `)) });

    // ---- three shells for the rest ----
    const mk = async () => {
      const r = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`), id = r?.terminal?.id;
      if (!id || !(await waitFor(`/PS /.test(__t.dump(${q(id)}) || '')`))) throw new Error(`a shell never showed the prompt: ${q(r)}`);
      return id;
    };
    const a = await mk(), b = await mk(), c = await mk();
    log(`auto terminals ${a} ${b} ${c}`);

    // ---- "Ocultar" says how to come back ----
    const hotkey = (await fromMain()).ui.hotkey, ht = await js(`__t.tipText('first-hide')`);
    check(ht === `Oculta · ${hotkey}, el ícono de la bandeja (^) o abrir Villagent de nuevo`, 'hide-text', { text: ht });

    // ---- Opciones > Terminal: live rows ----
    press(',', ['control', 'shift']); await sleep(400);
    await js(`document.querySelector('.st-tab[data-tab="terminal"]').click()`); await sleep(400);
    const rowsT = (await js('__t.settings()')).rows;
    await shotP('terminal-tab');
    const pickOpt = (row, text) => js(`(() => { const b = [...document.querySelectorAll('[data-row="${row}"] .st-opt')].find((x) => x.textContent === ${q(text)}); b?.click(); return !!b; })()`);
    t0 = Date.now();
    const fonts = rowsT.find((r) => r.id === 'termFont').options.map((o) => o.value);
    const font = fonts.includes('Consolas') ? 'Consolas' : fonts.at(-1);
    await pickOpt('termFont', font); await sleep(500);
    await pickOpt('scrollback', '50000'); await sleep(300);
    await pickOpt('cursorStyle', 'Barra'); await sleep(300);
    await js(`document.querySelector('[data-row="cursorBlink"] button').click()`); await sleep(300);
    await js(`document.querySelector('[data-row="copyOnSelect"] button').click()`); await sleep(300);
    // the claude arguments: refused on screen while typed (and never stored), a valid line kept
    const argsSet = (s) => js(`(() => { const f = document.querySelector('[data-row="claudeArgs"] input'); f.value = ${q(s)}; f.dispatchEvent(new Event('input')); const n = document.querySelector('[data-row="claudeArgs"] .st-note'); return { text: n.textContent, warn: n.classList.contains('warn') }; })()`);
    const bad = await argsSet('--model opus; calc'); await sleep(700);
    const badUi = (await fromMain()).ui.claudeArgs;
    await shotP('terminal-tab-args-refused');
    const good = await argsSet('--verbose'); await sleep(700);
    const goodUi = (await fromMain()).ui.claudeArgs;
    await js(`window.api.invoke('patch', { ui: { claudeArgs: '--model x & calc' } })`); // the renderer is never trusted
    const straight = (await fromMain()).ui.claudeArgs;
    await shotP('terminal-tab-after');
    const ui1 = (await fromMain()).ui;
    press('Escape'); await sleep(800);
    const oa = await js(`__t.termOpts(${q(a)})`), oc = await js(`__t.termOpts(${q(c)})`), fit = await js('__t.fit()');
    // copy on select: a selection in the terminal lands in the (fake) clipboard once it rests
    await js(`window.api.send('clipWrite', 'before')`); await sleep(100);
    const row0 = (await dump(c)).split('\n').findIndex((l) => /PS /.test(l));
    await js(`__t.select(${q(c)}, 0, ${Math.max(0, row0)}, 2)`); await sleep(500);
    const clip = await js(`window.api.invoke('clipRead')`);
    const shells = rowsT.find((r) => r.id === 'shell').options.map((o) => o.value);
    check(oa?.fontFamily === xtermOptions({ termFont: font }).fontFamily && oc?.fontFamily === oa?.fontFamily && oa.scrollback === 50000 && oc.scrollback === 50000
      && oa.cursorStyle === 'bar' && oa.cursorBlink === true && fit?.fit?.cols === fit?.cols && fit?.fit?.rows === fit?.rows && clip === 'PS'
      && ui1.termFont === font && ui1.copyOnSelect === true && shells.includes('auto') && shells.includes('powershell') && shells.includes('cmd'),
    'terminal-tab', { fonts, font, a: oa, c: oc, fit, clip, shells, resizes: lines(t0).filter((l) => /^resizeAll /.test(l)), ui: { termFont: ui1.termFont, scrollback: ui1.scrollback, cursorStyle: ui1.cursorStyle, cursorBlink: ui1.cursorBlink, copyOnSelect: ui1.copyOnSelect } });
    check(bad.warn && bad.text === 'Carácter no permitido: ;' && badUi === '' && !good.warn && goodUi === '--verbose' && straight === '--verbose', 'claude-args-box', { bad, badUi, good, goodUi, straight });

    // ---- the arguments reach claude's argv (never a shell) ----
    t0 = Date.now();
    const cr = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'claude' })`), cid = cr?.terminal?.id;
    if (cid) await waitLog(new RegExp(`spawn ${cid} claude `), t0, 10000);
    const spawnLine = cid ? lines(t0).find((l) => l.startsWith(`spawn ${cid} claude `)) : null;
    check(!!spawnLine && spawnLine.endsWith(' claude.exe argv ["--verbose"]'), 'claude-args-argv', { spawn: spawnLine ?? cr });
    if (cid) { await js(`__t.close(${q(cid)})`); await sleep(600); }
    await js(`__t.setUi({ claudeArgs: '' })`);

    // ---- Ctrl+click: a relative path resolves against the shell's real folder (its prompt's OSC 9;9) ----
    fs.mkdirSync(path.join(SANDBOX, 'notify-sub'), { recursive: true });
    fs.writeFileSync(path.join(SANDBOX, 'notify-sub', 'n.txt'), 'x');
    const p0 = Date.now();
    await js(`window.api.send('write', ${q(a)}, ${q('cd notify-sub\r')})`);
    await waitLog(new RegExp(`prompt ${a}$`), p0, 10000); await sleep(300);
    const [li] = await js(`window.api.invoke('linkCheck', ${q(a)}, ['n.txt'])`);
    check(li?.abs === path.join(SANDBOX, 'notify-sub', 'n.txt'), 'link-real-cwd', { link: li });

    // ---- sound: "solo cuando espera" by default, a burst is one sound, "también cuando termina" ----
    await goto(3, c); await sleep(3200); // a sound the claude above may have raised: its 3 s window over
    const snd = () => js('__t.sounds()'), log0 = (await snd()).log.length;
    const st = async (id, s, ms = 150) => { fakeState(id, s); await sleep(ms); };
    await st(a, 'working'); await st(a, 'listo');
    await st(b, 'working'); await st(b, 'attn');
    await st(a, 'working'); await st(a, 'attn');
    await sleep(3200);
    await js(`__t.setUi({ soundOn: 'both' })`);
    await st(a, 'working'); await st(a, 'listo');
    const s1 = await snd(), L1 = s1.log.slice(log0).map((x) => `${x.id}:${x.state}:${x.sound}`);
    check(q(L1) === q([`${a}:listo:null`, `${b}:attn:bell`, `${a}:attn:null`, `${a}:listo:soft`]) && s1.played === 0, 'sound-decisions', { log: L1, played: s1.played, decided: s1.decided });
    press(',', ['control', 'shift']); await sleep(400);
    await js(`document.querySelector('.st-tab[data-tab="sound"]').click()`); await sleep(300);
    await shotP('sound-tab');
    press('Escape'); await sleep(300);

    // ---- "Silenciar el grupo" (a hall) and "Silenciar las sueltas" (the plaza): no sound, the strip says so ----
    const g = await newGroupMenu('api');
    if (!g) throw new Error('no group made');
    await js(`__t.move(${q(b)}, ${q(g.id)})`); await sleep(400);
    menuQueue.push({ action: 'muteGroup' }); await js(`__t.menu('group', ${q(g.id)})`); await sleep(400);
    menuQueue.push({ action: 'muteGroup' }); await js(`__t.menu('plaza', null)`); await sleep(400);
    const muted = (await fromMain()).ui.mutedGroups;
    const marks = await js(`[...document.querySelectorAll('#strip .grp')].map((e) => [e.dataset.id, !!e.querySelector('.gmute')])`);
    await shotP('strip-muted', '#strip');
    await sleep(3200);
    const log1 = (await snd()).log.length;
    await st(b, 'working'); await st(b, 'attn'); // muted group
    await st(c, 'working'); await st(c, 'attn'); // the plaza, muted too
    menuQueue.push({ action: 'muteGroup' }); await js(`__t.menu('plaza', null)`); await sleep(300); // the plaza back on
    await st(a, 'working'); await st(a, 'attn');
    const L2 = (await snd()).log.slice(log1).map((x) => `${x.id}:${x.sound}`);
    check(q(muted) === q([g.id, 'plaza']) && marks.some(([id, m]) => id === g.id && m) && marks.some(([id, m]) => id === '~plaza' && m)
      && q(L2) === q([`${b}:null`, `${c}:null`, `${a}:bell`]), 'sound-group-muted', { muted, marks, log: L2 });

    // ---- the attn toast: one for a burst, "3 esperan", its click; also over a fullscreen app unless muted there ----
    for (const id of [a, b, c]) fakeState(id, 'idle');
    await sleep(300);
    setHidden('tray', true); await sleep(300);
    t0 = Date.now(); const n0 = notified();
    await st(a, 'attn', 100); await st(b, 'attn', 100); await st(c, 'attn', 100);
    await sleep(1400);
    const at = lines(t0).filter((l) => l.startsWith('toast attn '));
    check(at.length === 1 && /^toast attn 3 esperan \| [^,]+, [^,]+, [^,]+$/.test(at[0]) && notified() - n0 === 1 && lines(t0).includes(`notify ${a},${b},${c}`), 'toast-grouped', { toasts: at, notified: notified() - n0 });
    fakeState(a, 'idle'); await sleep(200); // the first one answered meanwhile: the click goes to the next one waiting
    toastClick(); await sleep(900);
    const tc = { active: await active(), panel: (await js('__t.panel()')).open, tray: tray.menu.find((i) => i.action === 'toggle')?.key };
    check(tc.active === b && tc.panel && tc.tray === 'tray.hide', 'toast-click', tc);
    for (const id of [a, b, c]) fakeState(id, 'idle');
    await sleep(300);
    await js('__t.fs(true)');
    const fsOn = await waitLog(/ fullscreen 1$/, t0, 3000);
    t0 = Date.now(); await st(c, 'attn'); await sleep(1300);
    const fsToast = lines(t0).filter((l) => l.startsWith('toast attn ')).length;
    fakeState(c, 'idle'); await js(`__t.setUi({ muteFullscreen: true })`); await sleep(300);
    t0 = Date.now(); await st(c, 'attn'); await sleep(1300);
    const fsMuted = lines(t0).filter((l) => l.startsWith('toast attn ')).length;
    await js(`__t.setUi({ muteFullscreen: false })`); fakeState(c, 'idle');
    await js('__t.fs(false)'); await sleep(800);
    check(!!fsOn && fsToast === 1 && fsMuted === 0, 'toast-fullscreen', { fullscreen: !!fsOn, toast: fsToast, mutedThere: fsMuted });

    // ---- the update: a toast, the tray's tooltip and the strip's dot, with a "!" pending; one click, then restart ----
    fakeState(a, 'attn'); await sleep(300);
    t0 = Date.now();
    fakeUpdater('0.9.0'); await sleep(600);
    const ut = lines(t0).filter((l) => l.startsWith('toast update ')), tip1 = tray.tooltip;
    const dot = await js(`(() => { const u = document.querySelector('#strip .upd'); return !!u && !u.hidden; })()`);
    await shotP('strip-update', '#strip');
    check(q(ut) === q(['toast update Villagent 0.9.0 está lista | Clic para descargarla e instalarla · o más tarde desde la bandeja']) && tip1 === 'Villagent · 1 pendiente · v0.9.0 disponible'
      && tray.face !== 'update' && dot, 'update-toast', { toasts: ut, tooltip: tip1, face: tray.face, dot });
    t0 = Date.now();
    toastClick(); await sleep(900); // "está lista": download
    const dl = lines(t0).filter((l) => l.startsWith('toast update ')), tip2 = tray.tooltip;
    fakeState(c, 'working'); confirmQueue.push(false);
    toastClick(); await sleep(400); // "descargada": restart, behind the busy check (kept: no)
    fakeState(c, 'idle'); await sleep(200);
    toastClick(); await sleep(400); // nothing working: it would install
    const inst = lines(t0).filter((l) => l.startsWith('updates install '));
    check(dl.length === 1 && /^toast update Villagent 0\.9\.0 descargada \| /.test(dl[0]) && tip2 === 'Villagent · 1 pendiente · v0.9.0 lista: reiniciar para instalar'
      && q(inst) === q(['updates install 0.9.0 cancelled', 'updates install 0.9.0 auto-skip']), 'update-one-click', { toasts: dl, tooltip: tip2, install: inst });
    fakeState(a, 'idle');

    // ---- the error line: no Reintentar after a failed resume (the same resume fails again) ----
    const act = await active(), rec = (await fromMain()).states.find((s) => s.id === act);
    await js(`__t.fakeState(${q({ ...rec, state: 'error', error: RESUME_FAILED, alive: false })})`); await sleep(300);
    const m1 = await msgLine();
    await shotP('msg-resume-failed', '#msg');
    await js(`__t.fakeState(${q({ ...rec, state: 'error', error: 'exit 1', alive: false })})`); await sleep(300);
    const m2 = await msgLine();
    await js(`__t.fakeState(${q(rec)})`); await sleep(200);
    check(!!m1 && q(m1.btns) === q(['Empezar de cero', 'Cerrar']) && !!m2 && q(m2.btns) === q(['Reintentar', 'Empezar de cero', 'Cerrar']), 'retry-hidden', { resumeFailed: m1, other: m2 });

    // ---- Salir asks when a terminal waits on you (attn), not only when one works ----
    fakeState(a, 'attn'); await sleep(300);
    t0 = Date.now(); confirmQueue.push(false);
    trayChoose('quit'); await sleep(600);
    const qc = lines(t0).filter((l) => l.startsWith('confirm '));
    check(q(qc) === q(['confirm close.busyAttn false']) && !win.isDestroyed(), 'quit-confirm-attn', { confirms: qc });
    fakeState(a, 'idle'); await sleep(200);

    // ---- full screen on a vertical display: the automatic panel passes the 70 % and reaches the town ----
    async function fullVertical() {
      // a vertical 1080x1920 at the real screen's scale: main's DIP math and the renderer's drawing agree, so the town's top
      // can be measured against the panel's edge
      setFakeDisplays(`1080x1920@${screen.getPrimaryDisplay().scaleFactor},bottom`); await sleep(800);
      await js(`window.api.invoke('settings', 'preset', 'full')`); await sleep(1500);
      await js('__t.panel(true)'); await sleep(800);
      const gv = await js('__t.geometry()'), top = await js('__t.townTop()'), bottom = gv.panel.y + gv.panel.height, cap = Math.round(gv.area.height * 0.7);
      // the town's height main leaves under the panel (its need at the floor scale, as overlay.geometry computes it); the
      // drawn town's top right under the panel only where the renderer's real scale is the fake display's (this notebook
      // draws at 150 %: there the drawn town is smaller than main's DIP math, and only the math is checked)
      const figureH = JSON.parse(fs.readFileSync(new URL('../../assets/manifest.json', import.meta.url), 'utf8')).human.figureH, nd = needSince(T0);
      const townH = Math.ceil(nd.minH * floorScale(gv.scaleFactor, figureH, 'normal') / gv.scaleFactor), same = Math.abs((await js('devicePixelRatio')) - gv.scaleFactor) < 0.01;
      const gap = top === null ? null : top - bottom;
      await shot('full-vertical', 'notify');
      check(gv.vertical && gv.full && gv.panelAuto && gv.panel.height > cap && gv.island.height - gv.panel.height === townH && (!same || (gap !== null && gap >= -1 && gap <= 40)), 'full-vertical-panel',
        { panel: gv.panel, area: gv.area, cap, townH, need: nd, sameScale: same, townTop: top, gap, auto: gv.panelAuto, island: gv.island, scene: await js('(({ W, H, S, need, minH, crop, pan }) => ({ W, H, S, need, minH, crop, pan }))(__t.scene())') });
      await js(`window.api.invoke('settings', 'preset', 'normal')`); await sleep(600);
      setFakeDisplays(null); await sleep(600);
    }
    await fullVertical();
    completed = true;
  }

  // ---- the reply card (main/card.js): the phase is described in the header ----
  async function phaseCard() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    const dir = path.join(logDir, 'card'), shots = process.env.ALDEA_CARD_SHOTS || dir;
    fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(shots, { recursive: true });
    for (const end = Date.now() + 20000; Date.now() < end && !stateIn(await fromMain(), 't1')?.alive;) await sleep(300);
    if (!hookOf('t1')) throw new Error('t1 never spawned');
    const T0c = Date.now();
    const waitUntil = async (fn, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await fn()) return true; return false; };
    const W = (id) => cards.win(id), cjs = (id, s) => W(id).webContents.executeJavaScript(s), cev = (id, o) => W(id).webContents.sendInputEvent(o);
    const cclick = async (id, sel, mods = []) => {
      const p = await cjs(id, `(() => { const e = document.querySelector(${q(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      if (!p) throw new Error(`card ${id}: no ${sel}`);
      cev(id, { type: 'mouseMove', x: p.x, y: p.y, modifiers: mods });
      cev(id, { type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1, modifiers: mods });
      cev(id, { type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1, modifiers: mods });
      await sleep(250);
    };
    const ckey = async (id, keyCode, modifiers = []) => { cev(id, { type: 'keyDown', keyCode, modifiers }); cev(id, { type: 'keyUp', keyCode, modifiers }); await sleep(150); };
    const view = (id) => cjs(id, `(() => { const c = document.getElementById('content'), f = document.getElementById('foot'); return { text: c.innerText, top: c.scrollTop, max: c.scrollHeight - c.clientHeight,
      chip: !document.getElementById('chip').hidden, foot: f.hidden ? null : f.innerText.trim(), title: document.title,
      read: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--read')) || null, pin: document.querySelector('.b-pin')?.title ?? null }; })()`);
    const opened = (id) => waitUntil(async () => !!W(id) && W(id).isVisible() && !W(id).webContents.isLoading() && (await cjs(id, `document.getElementById('content').childElementCount`)) > 0, 15000);
    const logged = (re, t0 = T0c) => since(t0).filter((l) => l.split(' ')[1] !== 'auto' && re.test(l)); // main's lines, never the driver's own
    const clip = () => js(`window.api.invoke('clipRead')`);
    const shotCard = async (id, name) => { await sleep(350); try { fs.writeFileSync(path.join(shots, `${name}.png`), (await W(id).webContents.capturePage()).toPNG()); } catch (e) { log(`auto shot-error ${name} ${e.message}`); } };
    // the card next to a browser-sized empty area (the user's setup): a light page with a toolbar band, the card at its right
    const shotBeside = async (id, name) => {
      await sleep(350);
      try {
        const card = await W(id).webContents.capturePage(), cs = card.getSize(), cb = card.toBitmap(), d = cs.width / W(id).getContentBounds().width;
        const bw = Math.round(1280 * d), bh = Math.max(Math.round(800 * d), cs.height), gap = Math.round(16 * d), w = bw + gap * 3 + cs.width, h = bh + gap * 2, buf = Buffer.alloc(w * h * 4);
        const fill = (x0, y0, ww, hh, [r, g, b]) => { for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + ww; x++) { const k = (y * w + x) * 4; buf[k] = b; buf[k + 1] = g; buf[k + 2] = r; buf[k + 3] = 255; } };
        fill(0, 0, w, h, [0x3a, 0x44, 0x66]); fill(gap, gap, bw, bh, [0xf2, 0xf2, 0xf2]); fill(gap, gap, bw, Math.round(40 * d), [0xd8, 0xd8, 0xd8]);
        const x0 = gap * 2 + bw;
        for (let y = 0; y < cs.height; y++) cb.copy(buf, ((gap + y) * w + x0) * 4, y * cs.width * 4, (y + 1) * cs.width * 4);
        fs.writeFileSync(path.join(shots, `${name}.png`), nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG());
      } catch (e) { log(`auto shot-error ${name} ${e.message}`); }
    };
    // ---- the fake transcript: Claude Code's line shapes (one line per content block, tool results as user lines)
    const tfile = path.join(dir, 'transcript.jsonl');
    let n = 0;
    const L = (o) => JSON.stringify({ sessionId: 'card-session', timestamp: new Date().toISOString(), ...o, uuid: o.uuid ?? `u${++n}` });
    const prompt = (uuid, text) => L({ type: 'user', uuid, message: { role: 'user', content: text } });
    const say = (text, o = {}) => L({ type: 'assistant', message: { id: `m${n}`, model: 'claude-opus-4-7', role: 'assistant', content: [{ type: 'text', text }], usage: { input_tokens: 10, cache_read_input_tokens: 20000 } }, ...o });
    const add = (...ls) => fs.appendFileSync(tfile, ls.join('\n') + '\n');
    const post = (id, ev, body = {}) => new Promise((res) => {
      const h = hookOf(id), data = JSON.stringify({ session_id: 'card-session', transcript_path: tfile, hook_event_name: ev, ...body });
      const req = http.request({ host: '127.0.0.1', port: h.port, path: `/h/${id}/${ev}?g=${h.nonce}`, method: 'POST', headers: { 'Content-Type': 'application/json' } }, (r) => { r.resume(); r.on('end', res); });
      req.on('error', res); req.end(data);
    });
    const extra = Array.from({ length: 9 }, (_, i) => `Detalle ${i + 1}: revisar que el contacto de prueba reciba el mensaje y que el historial del workflow muestre la ejecución completa, sin errores en ningún paso.`).join('\n\n');
    const REPLY1 = ['## Crear el workflow en GoHighLevel', '', 'Estos son los pasos, en orden:', '',
      '1. Abrir **Automation** y luego *Workflows*.', '2. Clic en `+ Create Workflow` y elegir **Start from scratch**.', '   - Nombre: `Bienvenida WhatsApp`', '   - Carpeta: *Clientes*',
      '3. Agregar el trigger **Contact Created**.', '4. Pegar este filtro en la condición:', '', '```', 'contact.tags contains "lead-web"', '```', '',
      '| Campo | Valor |', '|---|---|', '| Delay | 5 minutos |', '| Canal | SMS |', '', '> Importante: publicar el workflow al final.', '',
      'Documentación: [la guía](https://example.com/guia) y https://help.gohighlevel.com/workflows', '',
      '<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>', '', extra].join('\n');
    fs.writeFileSync(tfile, '');
    add(prompt('p0', 'hola'), say('Hola, ¿en qué ayudo?'),
      prompt('p1', '¿Cómo creo el workflow en GHL?'),
      L({ type: 'assistant', message: { model: 'claude-opus-4-7', content: [{ type: 'thinking', thinking: 'THINKING-SECRET' }] } }),
      say('Voy a revisar la documentación primero.'),
      L({ type: 'assistant', message: { model: 'claude-opus-4-7', content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'echo TOOL-INPUT' } }] } }),
      L({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'TOOL-RESULT' }] } }),
      say('SIDECHAIN-TEXT', { isSidechain: true }),
      L({ type: 'assistant', message: { model: '<synthetic>', content: [{ type: 'text', text: 'SYNTHETIC-TEXT' }] } }),
      say(REPLY1));
    await post('t1', 'Stop'); await sleep(1800); // main read the context once (no card yet: no reply read)

    // ---- open: explicit (main's open, as the menu's; the renderer's invoke is a claude's only: t1 is a shell)
    const refused = await js(`window.api.invoke('card', 't1')`);
    check(refused?.error === 'La tarjeta muestra respuestas de Claude: esta terminal es una shell' && !cards.has('t1'), 'card-claude-only', refused);
    const tOpen = Date.now();
    openCard('t1');
    const ok1 = (await opened('t1')) && (await waitUntil(async () => /Crear el workflow/.test((await view('t1')).text), 8000));
    const w1 = W('t1'), v1 = ok1 ? await view('t1') : null, b1 = w1?.getBounds(), pa = screen.getPrimaryDisplay().workArea;
    check(ok1 && w1.isVisible() && !w1.isAlwaysOnTop() && q(w1.getMinimumSize()) === '[220,140]' && v1.title === 'wordpress' && logged(/card-focus t1 auto-skip/, tOpen).length === 1 && logged(/card-top t1 1 auto-skip/, tOpen).length === 1
      && b1.x + b1.width <= pa.x + pa.width && b1.y >= pa.y && Math.abs(b1.width - 380) <= 4,
      'card-open', { bounds: b1, area: pa, min: w1?.getMinimumSize(), title: v1?.title, top: w1?.isAlwaysOnTop(), logs: logged(/card-/, tOpen).slice(0, 6) });
    // ---- content
    {
      const v = await view('t1'), xss = await cjs('t1', `[window.__xss ?? null, document.querySelectorAll('#content img, #content script').length]`);
      const tags = await cjs('t1', `(() => { const c = document.getElementById('content'); return { h2: c.querySelectorAll('h2').length, ol: c.querySelectorAll('ol > li').length, nested: c.querySelectorAll('ol li ul li').length, code: c.querySelectorAll('.code').length, ic: c.querySelectorAll('.ic').length, table: c.querySelectorAll('table td').length, lnk: [...c.querySelectorAll('.lnk')].map((l) => l.dataset.href), quote: c.querySelectorAll('blockquote').length, a: c.querySelectorAll('a').length }; })()`);
      const leaked = ['THINKING-SECRET', 'TOOL-INPUT', 'TOOL-RESULT', 'SIDECHAIN-TEXT', 'SYNTHETIC-TEXT', 'Hola, ¿en qué'].filter((x) => v.text.includes(x));
      const fontFam = await cjs('t1', `getComputedStyle(document.getElementById('content')).fontFamily + ' | ' + document.fonts.check('16px "Atkinson Hyperlegible Next"')`);
      check(v.text.startsWith('Voy a revisar la documentación') && !leaked.length && tags.h2 === 1 && tags.ol === 4 && tags.nested === 2 && tags.code === 1 && tags.table === 4 && tags.quote === 1 && tags.a === 0
        && q(tags.lnk) === q(['https://example.com/guia', 'https://help.gohighlevel.com/workflows']) && xss[0] === null && xss[1] === 0 && v.text.includes('<img src=x') && /Atkinson/.test(fontFam),
        'card-content', { leaked, tags, xss, font: fontFam, head: v.text.slice(0, 80) });
      await shotCard('t1', 'card-es-default');
    }
    // ---- the same turn grows: in place, the scroll kept
    {
      await cjs('t1', `document.getElementById('content').scrollTop = 60`); await sleep(200);
      add(say('Nota: si el trigger no aparece, recargar la página.')); await post('t1', 'PostToolUse');
      const got = await waitUntil(async () => (await view('t1')).text.includes('recargar la página'), 6000), v = await view('t1');
      check(got && Math.abs(v.top - 60) <= 1 && !v.chip, 'card-live', { got, top: v.top, chip: v.chip });
    }
    // ---- a new reply, not scrolled: from its top
    {
      await cjs('t1', `document.getElementById('content').scrollTop = 0`); await sleep(200);
      add(prompt('p2', '¿Y el paso 5?'), say(`## Paso 5\n\nConfigurar el **SMS** con el texto de bienvenida.\n\n${extra}`)); await post('t1', 'Stop');
      const got = await waitUntil(async () => (await view('t1')).text.startsWith('Paso 5'), 6000), v = await view('t1');
      check(got && v.top === 0 && !v.chip, 'card-new-top', { got, top: v.top, chip: v.chip, head: v.text.slice(0, 40) });
    }
    // ---- a new reply while scrolled (a real wheel): the chip, its click shows it from the top
    {
      const c = await cjs('t1', `(() => { const r = document.getElementById('content').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      for (const dy of [-240, 240]) { cev('t1', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: dy, canScroll: true }); await sleep(300); if ((await view('t1')).top > 2) break; }
      const scrolled = (await view('t1')).top;
      add(prompt('p3', '¿Y el 6?'), say(`## Paso 6\n\nActivar el workflow con **Publish**.\n\n${extra}`)); await post('t1', 'Stop');
      const chip = await waitUntil(async () => (await view('t1')).chip, 6000), v = await view('t1');
      await shotCard('t1', 'card-es-chip');
      await cclick('t1', '#chip');
      const v2 = await view('t1');
      check(scrolled > 2 && chip && v.text.startsWith('Paso 5') && Math.abs(v.top - scrolled) <= 1 && v2.text.startsWith('Paso 6') && v2.top === 0 && !v2.chip, 'card-chip', { scrolled, chip, keptOld: v.text.slice(0, 12), top: v.top, after: v2.text.slice(0, 12), afterTop: v2.top });
    }
    // ---- the villager's state line
    {
      fakeState('t1', 'working'); await sleep(300);
      const a = await view('t1');
      fakeState('t1', 'idle'); await sleep(300);
      const b = await view('t1');
      check(a.foot === 'escribiendo…' && b.foot === null, 'card-state', { working: a.foot, idle: b.foot });
    }
    // ---- copy: a code block's button, inline code, Ctrl+C on a selection (main's stand-in clipboard)
    {
      add(prompt('p4', '¿Comandos?'), say('Copiar el filtro:\n\n```\ncontact.tags contains "vip"\n```\n\nY el tag `cliente-vip` en el contacto.')); await post('t1', 'Stop');
      await waitUntil(async () => (await view('t1')).text.startsWith('Copiar el filtro'), 6000);
      await cclick('t1', '#content .copy');
      const a = await clip(), word = await cjs('t1', `document.querySelector('#content .copy').textContent`);
      await shotCard('t1', 'card-es-code-copied');
      await cclick('t1', '#content .ic');
      const b = await clip();
      await cjs('t1', `getSelection().selectAllChildren(document.querySelector('#content p'))`);
      await ckey('t1', 'C', ['control']); await sleep(200);
      const c = await clip();
      // a reply while text is selected: held (the selection stays), then shown once it collapses
      add(prompt('p4b', 'otra'), say('Respuesta nueva.')); await post('t1', 'Stop'); await sleep(2600);
      const held = { text: (await view('t1')).text, sel: await cjs('t1', 'getSelection().toString()') };
      await cjs('t1', 'getSelection().removeAllRanges()');
      const shownAfter = await waitUntil(async () => (await view('t1')).text.startsWith('Respuesta nueva'), 3000);
      check(held.text.startsWith('Copiar el filtro') && held.sel === 'Copiar el filtro:' && shownAfter, 'card-selection-held', { held, shownAfter });
      check(a === 'contact.tags contains "vip"' && word === 'Copiado' && b === 'cliente-vip' && c === 'Copiar el filtro:', 'card-copy', { a, word, b, c });
    }
    // ---- links: a plain click opens nothing; Ctrl+click asks (yes from the queue), then main's link path
    {
      add(prompt('p5', 'link'), say('La guía: [abrir](https://example.com/guia)')); await post('t1', 'Stop');
      await waitUntil(async () => (await view('t1')).text.startsWith('La guía'), 6000);
      const t0 = Date.now();
      await cclick('t1', '#content .lnk'); await sleep(300);
      const plain = logged(/card-link|open url/, t0).length;
      await cclick('t1', '#content .lnk', ['control']); await sleep(600);
      const ls = logged(/card-link|open url/, t0);
      check(plain === 0 && ls.some((l) => / card-link t1 true$/.test(l)) && ls.some((l) => l.includes('open url https://example.com/guia auto-skip')), 'card-link', { plain, logs: ls });
    }
    // ---- the reading size: keys, Ctrl+wheel, the buttons; main stores it
    {
      add(prompt('p6', 'largo'), say(`${REPLY1}

${extra}

${extra}`)); await post('t1', 'Stop');
      await waitUntil(async () => (await view('t1')).text.startsWith('Crear el workflow'), 6000);
      const f = async () => (await view('t1')).read, seq = [await f()];
      await ckey('t1', '=', ['control']); seq.push(await f());
      await ckey('t1', '-', ['control']); seq.push(await f());
      await ckey('t1', '=', ['control']); await ckey('t1', '=', ['control']); seq.push(await f());
      await ckey('t1', '0', ['control']); seq.push(await f());
      const c = await cjs('t1', `(() => { const r = document.getElementById('content').getBoundingClientRect(); return { x: Math.round(r.x + 40), y: Math.round(r.y + 40) }; })()`);
      cev('t1', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: 120, modifiers: ['control'], canScroll: true }); await sleep(250); seq.push(await f());
      await ckey('t1', '0', ['control']);
      await cclick('t1', '.b-bigger'); seq.push(await f());
      await cclick('t1', '.b-smaller'); await cclick('t1', '.b-smaller'); seq.push(await f());
      await sleep(500);
      const stored = (await fromMain()).ui.cardFont;
      check(q(seq.slice(0, 5)) === q([16, 17, 16, 18, 16]) && Math.abs(seq[5] - 16) === 1 && seq[6] === 17 && seq[7] === 15 && stored === 15, 'card-font', { seq, stored });
      for (const [size, name] of [[11, 'card-es-font-small'], [26, 'card-es-font-large']]) { await cjs('t1', `document.documentElement.style.setProperty('--read', '${size}px')`); await shotCard('t1', name); }
      await cjs('t1', `document.documentElement.style.setProperty('--read', '15px')`);
    }
    // ---- the resize sweep: 64 scripted steps (Windows' own drag can't be scripted; this is the page's side of it), traced
    {
      const w = W('t1'), wc2 = w.webContents, b0 = w.getBounds(), wa = screen.getDisplayMatching(b0).workArea;
      await cjs('t1', `document.getElementById('content').scrollTop = 420`); await sleep(300);
      const anchor = await cjs('t1', `(() => {
        const c = document.getElementById('content'), top = () => c.getBoundingClientRect().top;
        let a = [...c.children].find((e) => e.getBoundingClientRect().bottom > top() + 1);
        while (a && a.children.length && !/^(P|LI|H\\d|PRE|TD)$/.test(a.tagName)) a = [...a.children].find((e) => e.getBoundingClientRect().bottom > top() + 1) ?? a.children[0];
        window.__anchor = { el: a, y0: a.getBoundingClientRect().top - top(), drift: 0, frames: [], long: 0, stop: false, clamped: 0 };
        new PerformanceObserver((l) => { window.__anchor.long += l.getEntries().length; }).observe({ type: 'longtask' });
        // the drift counts only while the text can still scroll there (at the very end of the text the box's bottom wins)
        const f = (t) => { const A = window.__anchor; A.frames.push(t); if (c.scrollTop >= c.scrollHeight - c.clientHeight - 1) A.clamped++; else A.drift = Math.max(A.drift, Math.abs(A.el.getBoundingClientRect().top - top() - A.y0)); if (!A.stop) requestAnimationFrame(f); };
        requestAnimationFrame(f);
        return a.tagName + ' ' + a.textContent.slice(0, 30);
      })()`);
      const dbg = wc2.debugger, evs = [];
      dbg.attach('1.3');
      const onMsg = (_e, m, p) => { if (m === 'Tracing.dataCollected') evs.push(...p.value); };
      dbg.on('message', onMsg);
      await dbg.sendCommand('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'blink'] }, transferMode: 'ReportEvents' });
      await sleep(200);
      const steps = 64, t0 = Date.now(), small = { width: 240, height: 180 }, big = { width: Math.min(720, wa.width - 40), height: Math.min(900, wa.height - 40) };
      const x = Math.min(b0.x, wa.x + wa.width - big.width), y = Math.min(b0.y, wa.y + wa.height - big.height);
      for (let i = 0; i < steps; i++) {
        const k = i < steps / 2 ? i / (steps / 2 - 1) : (steps - 1 - i) / (steps / 2 - 1), e = 0.5 - Math.cos(Math.PI * k) / 2;
        w.setBounds({ x, y, width: Math.round(small.width + (big.width - small.width) * e), height: Math.round(small.height + (big.height - small.height) * e) });
        await sleep(16);
      }
      const sweepMs = Date.now() - t0;
      await sleep(300);
      const done = new Promise((r) => { const f = (_e, m) => { if (m === 'Tracing.tracingComplete') { dbg.removeListener('message', f); r(); } }; dbg.on('message', f); });
      await dbg.sendCommand('Tracing.end'); await done;
      dbg.removeListener('message', onMsg); dbg.detach();
      const page = await cjs('t1', `(() => { const A = window.__anchor; A.stop = true; const d = A.frames.slice(1).map((t, i) => t - A.frames[i]); return { drift: A.drift, long: A.long, frames: A.frames.length, clamped: A.clamped, gaps: d }; })()`);
      w.setBounds(b0); await sleep(300);
      // the card renderer's main thread: its tasks, layouts and style recalcs (µs -> ms)
      const pid = wc2.getOSProcessId(), main = evs.find((e) => e.ph === 'M' && e.name === 'thread_name' && e.pid === pid && e.args?.name === 'CrRendererMain');
      const on = (names) => evs.filter((e) => e.ph === 'X' && main && e.pid === pid && e.tid === main.tid && names.includes(e.name)).map((e) => e.dur / 1000);
      const tasks = on(['ThreadControllerImpl::RunTask', 'RunTask']), layouts = on(['Layout']), styles = on(['UpdateLayoutTree']), paints = on(['Paint', 'PrePaint']);
      const pct = (a, p) => { const s2 = [...a].sort((u, v) => u - v); return s2.length ? +s2[Math.min(s2.length - 1, Math.floor(p * s2.length))].toFixed(2) : null; };
      const max = (a) => (a.length ? +Math.max(...a).toFixed(2) : null), sum = (a) => +a.reduce((u, v) => u + v, 0).toFixed(1);
      const r = { steps, sweepMs, anchor, traced: evs.length, rendererMain: !!main,
        tasks: { n: tasks.length, p50: pct(tasks, 0.5), p95: pct(tasks, 0.95), max: max(tasks), over16: tasks.filter((v) => v > 16).length },
        layout: { n: layouts.length, p95: pct(layouts, 0.95), max: max(layouts), total: sum(layouts) }, style: { n: styles.length, max: max(styles) }, paint: { n: paints.length, max: max(paints) },
        frames: { n: page.frames, p50: pct(page.gaps, 0.5), p95: pct(page.gaps, 0.95), max: max(page.gaps), over33: page.gaps.filter((v) => v > 33.4).length },
        longtasks50: page.long, anchorDrift: +page.drift.toFixed(2), clampedFrames: page.clamped };
      fs.writeFileSync(path.join(dir, 'resize.json'), JSON.stringify(r, null, 1));
      check(!!main && tasks.length > 0 && r.tasks.over16 === 0 && page.long === 0 && page.drift <= 2, 'card-resize', r);
    }
    // ---- shots beside a browser-sized area, small and large
    {
      const w = W('t1'), b0 = w.getBounds(), wa = screen.getDisplayMatching(b0).workArea, hh = Math.min(780, wa.height);
      await cjs('t1', `document.getElementById('content').scrollTop = 0`);
      w.setBounds({ ...b0, width: 260, height: 340 }); await shotBeside('t1', 'card-es-beside-small');
      w.setBounds({ x: Math.min(b0.x, wa.x + wa.width - 520), y: Math.min(b0.y, wa.y + wa.height - hh), width: 520, height: hh }); await shotBeside('t1', 'card-es-beside-large');
      w.setBounds(b0); await sleep(300);
    }
    // ---- the pin: off, on (AUTO never really tops it: logged)
    {
      const t0 = Date.now();
      await cclick('t1', '.b-pin'); await sleep(300);
      const off = { ui: (await fromMain()).ui.cardPin, title: (await view('t1')).pin, top: W('t1').isAlwaysOnTop() };
      await cclick('t1', '.b-pin'); await sleep(300);
      const on = { ui: (await fromMain()).ui.cardPin, title: (await view('t1')).pin };
      const ls = logged(/card-(pin|top)/, t0).map((l) => l.split(' ').slice(1).join(' '));
      check(off.ui === false && off.title === 'Mantener encima de todo' && !off.top && on.ui === true && on.title === 'Dejar de mantener encima' && q(ls) === q(['card-pin 0', 'card-top t1 0 auto-skip', 'card-pin 1', 'card-top t1 1 auto-skip']), 'card-pin', { off, on, ls });
    }
    // ---- a fullscreen app on the card's monitor: its topmost goes and comes back, never shown or focused for it
    {
      const t0 = Date.now(), w = W('t1');
      await js('__t.fs(true)');
      const on = await waitUntil(() => logged(/card-cover t1 1/, t0).length > 0, 3000);
      await js('__t.fs(false)');
      const off = await waitUntil(() => logged(/card-cover t1 0/, t0).length > 0, 3000);
      await sleep(400);
      const ls = logged(/card-(cover|top|focus) t1/, t0).map((l) => l.split(' ').slice(1).join(' '));
      check(on && off && w.isVisible() && q(ls) === q(['card-cover t1 1', 'card-top t1 0 auto-skip', 'card-cover t1 0', 'card-top t1 1 auto-skip']), 'card-fullscreen', { ls });
      const t1 = Date.now();
      onResume(); await sleep(200);
      check(q(logged(/card-(top|focus) t1/, t1).map((l) => l.split(' ').slice(1).join(' '))) === q(['card-top t1 1 auto-skip']) && w.isVisible(), 'card-resume', logged(/card-/, t1));
      // the displays changed with the card off every screen: back inside the primary's work area, as it was (no show)
      const b0 = w.getBounds(), pa2 = screen.getPrimaryDisplay().workArea;
      w.setBounds({ ...b0, x: pa2.x + pa2.width + 4000, y: pa2.y + 50 }); await sleep(200);
      const t2 = Date.now();
      onScreen(); await sleep(700);
      const b1 = w.getBounds();
      check(b1.x >= pa2.x && b1.x + b1.width <= pa2.x + pa2.width + 2 && Math.abs(b1.width - b0.width) <= 2 && logged(/card-refit t1/, t2).length === 1 && !logged(/card-focus/, t2).length, 'card-refit', { before: b0, after: b1, area: pa2 });
      w.setBounds(b0); await sleep(300);
    }
    // ---- a second open: the same window, focused again (logged)
    {
      const t0 = Date.now(), w = W('t1');
      openCard('t1'); await sleep(400);
      check(W('t1') === w && cards.ids().length === 1 && logged(/card-open t1 again/, t0).length === 1 && logged(/card-focus t1 auto-skip/, t0).length === 1, 'card-again', { ids: cards.ids() });
    }
    // ---- open in the panel
    {
      await js('__t.panel(false)'); await sleep(400);
      const t0 = Date.now();
      await cclick('t1', '.b-panel'); await sleep(900);
      const p = await js('__t.panel()'), a = await active();
      check(p.open && a === 't1' && logged(/card-panel t1/, t0).length === 1, 'card-panel', { open: p.open, active: a });
    }
    // ---- persistence: Esc closes; reopened at the same rect, the same size of letter
    {
      const w = W('t1'), wa = screen.getDisplayMatching(w.getBounds()).workArea, R = { x: wa.x + 120, y: wa.y + 90, width: 333, height: 444 };
      w.setBounds(R); await sleep(300);
      const got = w.getBounds();
      await ckey('t1', 'Escape');
      const gone = await waitUntil(() => !cards.has('t1'), 4000);
      await sleep(400);
      const saved = (await fromMain()).ui.cardBounds?.t1;
      const t0 = Date.now();
      openCard('t1'); openCard('t1'); // two quick opens: one window
      await opened('t1');
      check(cards.ids().length === 1 && logged(/card-open t1 \d/, t0).length === 1 && logged(/card-open t1 again/, t0).length === 1, 'card-double-open', logged(/card-open/, t0));
      await sleep(300);
      const again = W('t1')?.getBounds(), v = await view('t1'), near = (a, b) => !!a && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= 2);
      check(gone && near(saved, got) && near(again, got) && v.read === 15 && v.text.startsWith('Crear el workflow'), 'card-persist', { set: R, got, saved, again, read: v.read });
    }
    // ---- English, live (the language setting); its shots
    {
      await js(`__t.ui({ language: 'en' })`); await sleep(800);
      const v = await view('t1'), chipWord = await cjs('t1', `document.getElementById('chip').innerText.trim()`);
      check(v.pin === 'Stop keeping on top' && chipWord === 'New reply' && (await cjs('t1', `document.querySelector('.b-close').title`)) === 'Close (Esc)', 'card-lang', { pin: v.pin, chip: chipWord });
      await shotCard('t1', 'card-en-default');
      await cjs('t1', `document.getElementById('content').scrollTop = 200`); await sleep(200);
      add(prompt('p7', 'en'), say('## Step 7\n\nClick **Save**, then:\n\n```\nworkflow.publish()\n```')); await post('t1', 'Stop');
      await waitUntil(async () => (await view('t1')).chip, 6000);
      await shotCard('t1', 'card-en-chip');
      await cclick('t1', '#chip');
      await shotBeside('t1', 'card-en-beside');
      await js(`__t.ui({ language: 'es' })`); await sleep(800);
    }
    // ---- a new session (/clear: another transcript file): the old reply goes, the empty line shows
    {
      const t2file = path.join(dir, 'transcript-clear.jsonl');
      fs.writeFileSync(t2file, prompt('q0', '/clear') + '\n');
      await post('t1', 'SessionStart', { transcript_path: t2file, source: 'clear' });
      const empty = await waitUntil(async () => (await view('t1')).text === 'Todavía no hay una respuesta de Claude en esta terminal.', 6000);
      check(empty, 'card-reset', { text: (await view('t1')).text.slice(0, 60) });
    }
    // ---- the card goes with its terminal (the panel open: t2, a dormant claude, is shown as it is, never woken)
    {
      await js('__t.panel(true)'); await sleep(400);
      await js(`window.api.invoke('close', 't1')`);
      const gone = await waitUntil(() => !cards.has('t1'), 4000);
      await sleep(600);
      const ui = (await fromMain()).ui;
      check(gone && !ui.cardBounds?.t1, 'card-close-with-terminal', { gone, bounds: ui.cardBounds });
    }
    // ---- the title bar's pop-out (a claude only), Ctrl+Shift+R, the villager menu
    {
      const a = await active(), btn = await js(`(() => { const b = document.querySelector('#titlebar .tb-popout'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
      if (btn) { ev({ type: 'mouseMove', x: btn.x, y: btn.y }); ev({ type: 'mouseDown', x: btn.x, y: btn.y, button: 'left', clickCount: 1 }); ev({ type: 'mouseUp', x: btn.x, y: btn.y, button: 'left', clickCount: 1 }); }
      const ok = !!btn && (await opened('t2')), v = ok ? await view('t2') : null;
      check(a === 't2' && ok && v.text === 'Todavía no hay una respuesta de Claude en esta terminal.' && v.title === 'ghl' && !stateIn(await fromMain(), 't2')?.alive, 'card-button', { active: a, btn, text: v?.text, title: v?.title });
      if (ok) {
        await shotCard('t2', 'card-es-empty');
        await ckey('t2', 'Escape');
        await waitUntil(() => !cards.has('t2'), 4000);
      }
      await js('__t.panel(true)'); await sleep(300);
      press('R', ['control', 'shift']);
      const key = await opened('t2');
      check(key && cards.ids().length === 1, 'card-key', { ids: cards.ids() });
      const t0 = Date.now(), w = W('t2');
      menuQueue.push({ action: 'card' });
      await js(`__t.menu('terminal', 't2')`); await sleep(500);
      check(!!w && W('t2') === w && cards.ids().length === 1 && logged(/menu terminal t2 card/, t0).length === 1 && logged(/card-open t2 again/, t0).length === 1, 'card-menu', { ids: cards.ids(), logs: logged(/menu|card-open/, t0) });
    }
    // ---- focus: only the explicit opens asked for it (each logged), never an update
    {
      const focus = logged(/card-focus/), opens = logged(/card-open/);
      check(focus.length === opens.length, 'card-no-focus', { focus: focus.length, opens: opens.length });
    }
    completed = true;
  }

  // ---- the terminal's own window (ALDEA_AUTO_PHASE=termwin, spec 2026-12-07-terminal-window; a fresh first run): two
  // windows, one page. termwin-two (the page's window shown with the welcome, the island its window.open child, neither
  // focusable in AUTO, the island out of the taskbar), termwin-island-clip (the island's clip is the island alone: no
  // panel in it), termwin-type (a shell typed into in the terminal's window), termwin-x-hides (the title bar's X hides it,
  // the shell lives on), termwin-villager-shows (a click on its villager in the island's window shows it again),
  // termwin-max (□ maximizes and restores, the button's title follows), termwin-min-summon (_ minimizes; the summon
  // brings it back), termwin-bounds-saved (a moved and resized window is saved in ui.termWindow), termwin-close-hides
  // (Alt+F4's close hides it, never destroys it nor quits), termwin-blur-default (ui.closeOnBlur 'never'). Shots:
  // termwin-term.png, termwin-island.png ----
  async function phaseTermwin() {
    await waitFor('!!window.__t', 20000);
    await js('__t.ready');
    await sleep(800);
    const I = isle();
    const tb = term.getBounds(), wa = screen.getDisplayMatching(tb).workArea;
    check(term.isVisible() && !!I && I.isVisible() && !term.isFocusable() && !I.isFocusable() && tb.width >= 480 && tb.height >= 320
      && tb.x >= wa.x && tb.y >= wa.y && tb.x + tb.width <= wa.x + wa.width && tb.y + tb.height <= wa.y + wa.height && !!(await js('__t.welcome()')),
    'termwin-two', { term: tb, wa, island: I?.getBounds(), visible: [term.isVisible(), I?.isVisible()], focusable: [term.isFocusable(), I?.isFocusable()] });
    // the last clip main made: one rect (the island and its tooltips' margin), plus a plate at most
    const shapes = since(T0).filter((l) => / shape /.test(l)), lastShape = shapes.at(-1)?.split(' shape ')[1] ?? '';
    check(!!lastShape && lastShape.split(' ').length <= 3, 'termwin-island-clip', { last: lastShape, n: shapes.length });

    const r = await js(`__t.create({ group: null, cwd: ${q(SANDBOX)}, kind: 'shell' })`);
    const id = r?.terminal?.id;
    if (!id || !(await waitFor(`/PS /.test(__t.dump(${q(id)}) || '')`))) throw new Error('the shell never showed the prompt');
    await sleep(300);
    await type('echo termwin-ok\r');
    check(await waitFor(`/^termwin-ok/m.test(__t.dump(${q(id)}) || '')`, 8000), 'termwin-type', { tail: (await dump(id)).split('\n').filter(Boolean).slice(-3) });

    const tclick = async (sel) => { const p = await rect(sel); ev({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 }); ev({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 }); await sleep(400); };
    let t0 = Date.now();
    await tclick('#titlebar .tb-close');
    check(!term.isVisible() && !term.isDestroyed() && (await js(`__t.alive ? __t.alive(${q(id)}) : true`)) !== false && since(t0).some((l) => / term hide$/.test(l)),
      'termwin-x-hides', { visible: term.isVisible(), panel: await js('__t.panel()') });

    // the villager is in the island's window: its client point there, the click into its webContents
    t0 = Date.now();
    const v = await js('__t.villager(0)');
    if (v) { iev({ type: 'mouseMove', x: v.x, y: v.y }); await sleep(150); iev({ type: 'mouseDown', x: v.x, y: v.y, button: 'left', clickCount: 1 }); iev({ type: 'mouseUp', x: v.x, y: v.y, button: 'left', clickCount: 1 }); }
    await sleep(600);
    check(!!v && term.isVisible() && (await active()) === id && since(t0).some((l) => / term show$/.test(l)), 'termwin-villager-shows', { villager: v, visible: term.isVisible(), active: await active() });
    await sleep(300);
    const capT = await term.webContents.capturePage(), capI = await I.webContents.capturePage();
    try { fs.writeFileSync(path.join(logDir, 'termwin-term.png'), capT.toPNG()); fs.writeFileSync(path.join(logDir, 'termwin-island.png'), capI.toPNG()); } catch (e) { log(`auto shot-error termwin ${e.message}`); }

    await tclick('#titlebar .tb-max');
    const maxed = term.isMaximized(), titleMax = await js(`document.querySelector('#titlebar .tb-max').title`);
    await tclick('#titlebar .tb-max');
    check(maxed && !term.isMaximized() && titleMax === tr('tb.restore') && (await js(`document.querySelector('#titlebar .tb-max').title`)) === tr('tb.max'), 'termwin-max', { maxed, titleMax, after: term.isMaximized() });

    await tclick('#titlebar .tb-min');
    const minimized = term.isMinimized();
    summon(); await sleep(600);
    check(minimized && !term.isMinimized() && term.isVisible(), 'termwin-min-summon', { minimized, after: { min: term.isMinimized(), visible: term.isVisible() } });

    const nb = { x: wa.x + 40, y: wa.y + 30, width: 760, height: 520 };
    term.setBounds(nb); await sleep(900);
    const saved = (await fromMain()).ui.termWindow;
    check(!!saved && Math.abs(saved.x - nb.x) <= 1 && Math.abs(saved.y - nb.y) <= 1 && Math.abs(saved.width - nb.width) <= 1 && Math.abs(saved.height - nb.height) <= 1 && saved.max === false,
      'termwin-bounds-saved', { set: nb, saved });

    t0 = Date.now();
    term.close(); await sleep(500);
    check(!term.isDestroyed() && !term.isVisible() && !(await js('__t.panel()'))?.open && since(t0).some((l) => / term hide$/.test(l)), 'termwin-close-hides', { visible: term.isVisible() });
    check((await fromMain()).ui.closeOnBlur === 'never', 'termwin-blur-default', (await fromMain()).ui.closeOnBlur);

    // ---- no town (phase 2): off reloads the page without the island, the terminal's window showing and its shell alive;
    // on brings the island back. The keyboard still types into the shell after each reload ----
    await js('__t.panel(true)'); await sleep(400);
    const townTo = async (on) => {
      const s = Date.now();
      await js(`window.api.invoke('patch', ${q({ ui: { town: on } })})`).catch(() => {}); // the page reloads under it
      await waitLog(new RegExp(` town ${on ? 1 : 0}$`), s, 5000);
      await sleep(1500);
      await waitFor('!!window.__t', 20000); await js('__t.ready'); await sleep(800);
      return s;
    };
    let s0 = await townTo(false);
    const off = { island: !!isle(), visible: term.isVisible(), panel: (await js('__t.panel()'))?.open, alive: (await fromMain()).states.find((x) => x.id === id)?.alive };
    await js(`window.api.send('write', ${q(id)}, ${q('echo town-off\r')})`);
    const typedOff = await waitFor(`/^town-off/m.test(__t.dump(${q(id)}) || '')`, 8000);
    check(!off.island && off.visible && off.panel && off.alive && typedOff && (await fromMain()).ui.town === false && !since(s0).some((l) => / island open$/.test(l)), 'termwin-town-off', { ...off, typedOff });
    s0 = await townTo(true);
    const on = { island: !!isle() && isle().isVisible(), visible: term.isVisible(), panel: (await js('__t.panel()'))?.open, villager: !!(await js('__t.villager(0)')) };
    check(on.island && on.visible && on.panel && on.villager && since(s0).some((l) => / island open$/.test(l)), 'termwin-town-on', on);
    completed = true;
  }

  async function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog); // safe: each read below gives up after 2 s, so shutdown always runs
    const within = (p) => Promise.race([p, sleep(2000).then(() => { throw new Error('timeout 2 s'); })]);
    try {
      const was = await within(realClip), nowClip = await within(clipboard.readText());
      if (nowClip === was) check(true, 'real-clipboard', 'untouched (read-only compare)');
      else if (/paste line|say hi|aldea-auto/.test(nowClip)) check(false, 'real-clipboard', `the run wrote ${q(nowClip.slice(0, 40))}`);
      else check('KNOWN', 'real-clipboard', `changed (${was.length} -> ${nowClip.length} chars), not driver text: someone else copied`);
    } catch (e) { check(false, 'real-clipboard', `read failed: ${e?.message ?? e}`); }
    clearInterval(fgTimer);
    sampleFg(); // a phase shorter than a second still gets one
    // ALDEA_AUTO_REAL lifts the protections: the driver's own actions take the focus as a user's would (KNOWN, with details)
    check(win32.available && fg.samples > 0 && !fg.ours.length ? true : REAL && win32.available ? 'KNOWN' : false, 'never-foreground',
      win32.available ? { samples: fg.samples, ours: fg.ours.slice(0, 5) } : `win32 unavailable: ${win32.loadError}`);
    // Task 53: with the debug overlay on, any layout a bake drew with a check() fault or a lint failure fails the run
    if (VDEBUG) {
      try { const t = await within(js('__t.villageDebug()')); check(!!t && t.bakes > 0 && !t.check && !t.lint, 'village-debug-clean', t ?? 'no tally'); }
      catch (e) { check(false, 'village-debug-clean', `read failed: ${e?.message ?? e}`); }
    }
    if (!completed) check(false, 'incomplete', 'run() did not reach its last line');
    const code = completed && !fails ? 0 : 1;
    fs.appendFileSync(AUTO_LOG, `DONE fails=${fails} completed=${completed} exit=${code}\n`);
    log(`auto done fails=${fails} completed=${completed}`);
    console.log(`aldea auto: ${fails} FAIL, log ${AUTO_LOG}`);
    shutdown(code);
  }

  wc.once('render-process-gone', (_e, d) => { check(false, 'renderer-gone', d?.reason ?? ''); finish(); });
  wc.once('did-finish-load', () => {
    (TERMWIN ? phaseTermwin : CARD ? phaseCard : AGING_REAL ? phaseAgingReal : AGING ? phaseAging : THEMES ? phaseThemes : NAV ? phaseNav : NOTIFY ? phaseNotify : GROUPS ? phaseGroups : LIFE2 ? phaseLife2 : MOTION ? phaseMotion : SCENE ? phaseScene : GATE ? phaseGate : PAN ? phasePan : SHOTS ? phaseShots : GROW ? phaseGrow : PERF ? phasePerf : LIFE ? phaseLife : PHASE2 ? phase2 : EN ? phaseEn : GEO ? phaseGeo : SETTINGS ? phaseSettings : SETTINGS2 ? phaseSettings2 : FIRST ? phaseFirst : FEEDBACK ? phaseFeedback : TERMINAL ? phaseTerminal : phase1)().catch((e) => check(false, 'driver-error', String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '))).finally(finish);
  });
}

// the nav phase's village (stream n): 8 groups (numbered names, several words, plain ones: the strip's short names), 28
// shells in them and 6 loose ones, all asleep and none active (after a restart). Backend's are api, auth, notas, cola
export function navSeed() {
  const names = ['Backend', 'Frontend', 'Grupo 3', 'Grupo 4', 'Grupo 5', 'Grupo 6', 'Grupo 7', 'Mi Proyecto Web'];
  const words = ['web', 'docs', 'ui', 'tienda', 'horno', 'faro', 'campanas', 'colmena', 'telar', 'molino', 'puente', 'mapa', 'lago', 'pozo', 'trigo',
    'hierro', 'vela', 'barco', 'nube', 'ancla', 'cielo', 'roca', 'lana', 'miel', 'sal', 'luz', 'hoja', 'raiz', 'sol', 'mar'];
  const per = [['api', 'auth', 'notas', 'cola'], 4, 3, 3, 3, 3, 3, 5];
  let w = 0, n = 0;
  const terminals = [];
  per.forEach((p, gi) => (Array.isArray(p) ? p : Array.from({ length: p }, () => words[w++])).forEach((label, i) => terminals.push({ id: `t${++n}`, group: `g${gi + 1}`, order: i, kind: 'shell', cwd: SANDBOX, label, sessionId: null })));
  for (let i = 0; i < 6; i++) terminals.push({ id: `t${++n}`, group: null, order: i, kind: 'shell', cwd: SANDBOX, label: words[w++], sessionId: null });
  return {
    version: 1,
    groups: names.map((name, i) => ({ id: `g${i + 1}`, name, color: PALETTE[i], building: BUILDINGS[i], order: i })),
    terminals, layout: { collapsed: false }, ui: { active: null, muted: false, motion: true, fontSize: 14 },
  };
}

// the grow phase's village: the author's 4 groups, no terminal yet (the phase opens them one by one)
export const growSeed = () => ({ ...sceneSeed(), terminals: [] });

// the card phase's village: a live shell t1 (the active one: it spawns at boot; the driver posts hooks to it) and a dormant
// claude t2 (never woken: the title bar's pop-out, Ctrl+Shift+R and the menu on a claude)
export const cardSeed = () => ({
  version: 1, groups: [{ id: 'g1', name: 'Tienda', color: PALETTE[0], building: BUILDINGS[0], order: 0 }],
  terminals: [{ id: 't1', group: 'g1', order: 0, kind: 'shell', cwd: SANDBOX, label: 'wordpress', sessionId: null }, { id: 't2', group: 'g1', order: 1, kind: 'claude', cwd: SANDBOX, label: 'ghl', sessionId: null }],
  layout: { collapsed: false }, ui: { active: 't1', muted: false, motion: true, fontSize: 14 },
});

// the scene phase's village (main writes it as aldea.json before boot): the author's 4 groups and 9 shells
export function sceneSeed() {
  const g = [['g1', 'Personal', '#E69F00', 'granja'], ['g2', 'Colmena', '#56B4E9', 'deposito'], ['g3', 'horno', '#009E73', 'forja'], ['g4', 'campanas', '#F0E442', 'correo']];
  const t = [['g1', 'tejedores'], ['g1', 'aldea'], ['g1', 'cartografo'], ['g1', 'notas'], ['g1', 'dotfiles'], ['g2', 'colmena'], ['g3', 'horno'], ['g3', 'horno-api'], ['g4', 'campanas']];
  const order = {};
  return {
    version: 1,
    groups: g.map(([id, name, color, building], i) => ({ id, name, color, building, order: i })),
    terminals: t.map(([group, label], i) => ({ id: `t${i + 1}`, group, order: (order[group] = (order[group] ?? -1) + 1), kind: 'shell', cwd: SANDBOX, label, sessionId: null })),
    layout: { village: 'bottom', villageHeight: 0.3, collapsed: false, window: { x: 0, y: 0, w: 1080, h: 1920 } },
    ui: { active: null, muted: false, motion: true, fontSize: 14, recentCwds: [] },
  };
}
