# Handoff: what the author checks by hand

AUTO never takes the real focus, never shows a real tray icon or notification and never covers the screen, so these checks need a person at the real desktop. Tick each one; anything that fails goes back as a task, anything accepted as a limit goes into the overlay spec §15.

Run the installed build unless a line says otherwise.

## Overlay on the author's hardware (plan Task 31)

- [ ] The vertical monitor at 125 %: the pixels of the island are sharp, and so is the terminal text.
- [ ] Drag the island by its ground and by the title bar, fast and slow, across the main PC's three monitors (mixed DPI): a drop stays exactly where it was let go (no magnet, F2); size and scale follow the new monitor on drop; clicks around the island reach the desktop.
- [ ] Drag from the 100 % monitor to a 125 % one: the island is never cut mid-drag.
- [ ] Smoothness (2026-11-28): drag the island fast and slow on the 144 Hz monitor and on the 125 % one: no judder, no double steps (a 240 fps phone video shows one move per refresh). A drop never moves the island: it stays exactly where released.
- [ ] Smoothness: the panel opens like a drawer and closes back into the island, the text never moving; a key typed the instant it opens lands in the terminal; a click where the panel was, right after closing, reaches the app underneath.
- [ ] Smoothness: a preset change (Ctrl+wheel on the island) on a 240 fps video: count the frames where the island is off its spot (the stale-frame hiccup of a window re-rect, spec §3.2). Where the villagers change size, the old town dissolves into the new one in a pixel dither: no blur.
- [ ] The stage window (on by default): drag the island from the 100 % monitor onto the 125 % one and back: a 2-3 frame blink when the cursor leaves the monitor and at the drop, never a cut island or one at the wrong place; with the taskbar on auto-hide, toasts still show and the taskbar still pops up while the panel has the keyboard. If anything is off, `ALDEA_STAGE=0` brings back the tight window.
- [ ] Windows Settings > Accessibility > Visual effects > "Animation effects" off: every transition is instant (the drawer, the strip line, the pan, the dissolve, the fades).
- [ ] Start a drag and release the button outside the island (a fast flick): the drag ends there and the window doesn't stay glued to the cursor. Again with another app in the foreground.
- [ ] Unplug a monitor, the island's one too: the island moves to one that is left, whole.
- [ ] A real game in borderless fullscreen on the island's monitor hides the island within half a second; it comes back on Alt+Tab out and on quit, never taking the focus. Exclusive fullscreen (D3D) and an F11 browser video hide it too. The same game on ANOTHER monitor leaves it visible. A maximized window with the taskbar on auto-hide doesn't hide it.
- [ ] FPS risk: PresentMon on that game, `PresentMode` with the island hidden over it vs. Villagent closed. "Composed: Flip" only with Villagent means the invisible topmost window costs. Note the in-game FPS both ways.
- [ ] One hour of work reading one terminal on the island while typing in another app: no focus stolen, no click eaten.
- [ ] Taskbar on auto-hide: the docked island still sits right and stays reachable.
- [ ] Sleep and resume: the island, the panel and the terminals are back as they were.
- [ ] Win+D, another virtual desktop and the Start menu over the island (overlay gate G14, never confirmed).
- [ ] A terminal in `listo` turns `idle` when it is the active one AND the window gets the focus (spec §5 flow 3).

## Shortcut, tray and notifications (Task 28)

- [ ] Ctrl+Shift+Space from another app: with the panel closed it opens on the next terminal that needs you, with the keyboard in it; again while it's focused, it closes. A second launch does the same.
- [ ] With another program holding Ctrl+Shift+Space, the island says "El atajo ... está en uso por otro programa" once at boot.
- [ ] The tray icon at 100 / 125 / 150 %: crisp, no blur; the count and the muted x read. Its tooltip, and its right-click menu (Mostrar / Ocultar follows the island).
- [ ] Ocultar from the island menu, then an attn: a toast (installed build) or the tray balloon (portable, or run from the code). Its click brings the island back on that terminal.

## Settings (Task 33)

- [ ] Window mode on a real GPU: the toggle in Opciones > General and in the tray turns the island into a normal opaque window (taskbar button, Alt+Tab, minimize) and back; nothing paints gray or black.
- [ ] Hotkey capture with the real focus: Opciones > General > the shortcut row records a new combination, the new one works from another app, the old one no longer does. Ctrl+Alt+K (AltGr on a Spanish keyboard) is refused with its line, and AltGr itself never triggers anything while recording.
- [ ] Focus rings: Tab and the arrow keys through every tab and row of Opciones show the 1 px ring on each control, and never on the title bar's ≡ and ×.
- [ ] "Cerrar el panel al perder el foco" on: a click on another app closes the panel; opening and dismissing Villagent's own menus (island menu, tray menu) does not.
- [ ] Opciones > Sonido, the volume slider: moving it with the keys plays the sample sound once, after the keys stop, not on every step.
- [ ] Installed build: "Iniciar con Windows" on, sign out and back in: Villagent starts; off: it doesn't.
- [ ] Installed build, Opciones > Acerca de: the update row goes through its states with a real release (looking, none, a new version, downloading with its %, ready, Reiniciar). Turning "Buscar actualizaciones" off stops the checks.
- [ ] Portable build: no "Iniciar con Windows" (greyed with its note), no update toggle, and Acerca de shows "Ver versiones", which opens the releases page.

## First run (Task 34)

- [ ] On a machine or Windows account WITHOUT Claude Code: install Villagent; the panel opens by itself with the welcome card and "Falta Claude Code" in red.
- [ ] "Guía de instalación" opens code.claude.com/docs/en/setup in the browser.
- [ ] Install Claude Code (native installer) with Villagent still open: "Reintentar" turns it green with the version, no restart.
- [ ] "Elegir carpeta" opens the first claude and the card is gone.
- [ ] With only npm's `claude.cmd`: the orange "instalado con npm" state; run `claude install`, then "Reintentar" turns it green.
- [ ] With 2+ monitors: a click on another one in the card's mini map moves the island there.
- [ ] Each of the four tips shows once: the first terminal, the first "!", the first drag, and the first Ocultar from the island menu (its plate shows for 3 s BEFORE the island hides). A click ends a tip.
- [ ] Opciones > Acerca de > "Volver a mostrarlos" brings the tips back.

## Real work (Task 19)

- [ ] Dead keys and accents on a Spanish keyboard (á, é, ñ, ü, ´ then a space, ^, `) reach the terminal as typed, in claude and in a shell.
- [ ] IME: a Japanese or Chinese input method (Windows' own) composes and commits into the terminal; Win+. (emoji panel) and Win+H (dictation) type into it too.
- [ ] Pasting an image into claude (Alt+V or Ctrl+V, whatever claude asks for) attaches it.
- [ ] One hour of real work in Villagent as the daily terminal: nothing lost, no hang, the states always right.
- [ ] 10 terminals at once (several groups, some claude, some shells): the island stays smooth, every state shows, Ctrl+1..9 and Ctrl+Shift+A (the next "!") work.
- [ ] Both vertical-monitor sizes: 1080x1920 and 1440x2560, the island and the panel at each preset.
- [ ] A clean-machine install (a fresh Windows account or VM): SmartScreen's "Más información" > "Ejecutar de todas formas", the welcome card, the first terminal, uninstall from Windows Settings > Apps.

## Terminal basics (stream t2)

- [ ] Claude names a file (`D:/tmp/x.png`, `src/main/main.js:120`, a path in backticks or quotes): hovering underlines it and says "Ctrl+clic para abrir"; Ctrl+click asks in the panel, Abrir opens it in its Windows app (a folder in Explorer), "Mostrar en la carpeta" selects it in Explorer, Esc and a click beside the box do nothing. A plain click still selects text.
- [ ] A long path wrapped over two rows of a shell is one link.
- [ ] A `.exe` or `.ps1` path only offers "Mostrar en la carpeta".
- [ ] Ctrl+click on the PR URL Claude prints, and on `http://localhost:5173` from a dev server, opens the default browser.
- [ ] Right click copies a selection, else pastes; in claude a pasted block never submits. Ctrl+Shift+C copies.
- [ ] Drag a screenshot file from Explorer onto a claude terminal: its path is pasted (quoted when it has spaces) and Claude can read it.
- [ ] Paste 3 lines into PowerShell: the panel asks first; "No volver a preguntar" stops it (Opciones > General brings it back).
- [ ] Emoji in Claude's output (✅ 🚀) no longer push its input box out of line.
- [ ] Ctrl+Shift+F in a shell with a long log: "n de m", Enter / Shift+Enter walk the matches, Esc closes and the keyboard is back.

## The reply card (stream d-card)

- [ ] A real claude terminal: its villager's menu > "Ver respuesta en tarjeta" opens a small window on top with Claude's last reply, focused; the title bar's pop-out button and Ctrl+Shift+R do the same. It never shows in the taskbar.
- [ ] Resize it from every edge and corner with the mouse, fast and slow, on the 144 Hz monitor and the 125 % one: no white or black flash, no stutter, the text reflows and the paragraph being read stays put. It never gets smaller than about 220x140.
- [ ] Drag it by its title bar to another monitor, close it, reopen it: same monitor, same place and size. Unplug that monitor: it opens whole on another one.
- [ ] Work in a browser with the card pinned: a new reply updates it without taking the focus from the browser; scrolled down, a "Nueva respuesta" chip appears instead of a jump. The pin off: the browser covers it; reopening brings it back.
- [ ] Ctrl+click on a link in it asks, then opens the browser. Ctrl+C on a selection, a code block's Copiar and a click on inline code paste in another app.
- [ ] The island's click-through and the panel's focus work as before with a card open on the island's monitor.

## Routines and .worktreeinclude (2026-12-10, AUTO phase `routines`)

- [ ] Opciones > Rutinas > Nueva rutina: "Qué hay hoy", folder `D:\code\dardo`, its group, first message `/que-hacemos`, Lun a vie, a time two minutes from now, Guardar. Nothing runs at once (its time hadn't come); at the time (within 30 s) a villager named "Qué hay hoy" appears in the group without taking the focus, and the panel stays where it was.
- [ ] Its run ends: one Windows toast "Qué hay hoy terminó" with the first line of the reply; a click opens that terminal. The routine's row says "última: hoy HH:MM, terminó: «…»".
- [ ] Linear's MCP tools ask for permission in "Los de Claude Code" mode: the villager waits with "!" and the row says "te espera". Allow them in `D:\code\dardo\.claude\settings.json` if that's every morning.
- [ ] The next day's run closes yesterday's terminal if nobody typed in it (Ctrl+Shift+T brings it back); one you typed in stays, as a normal terminal.
- [ ] Villagent closed at the routine's time, opened later the same day: it runs once, about a minute after the start. The PC asleep at that time: it runs once about a minute after waking.
- [ ] "Correr rutina" in the tray menu and in the island menu (≡) runs it; "Crear una rutina con esta carpeta" in a terminal's menu opens the page with its folder and group.
- [ ] A repo with a `.worktreeinclude` listing `.env`: Alt+Enter in the picker (a claude in a worktree) has the `.env` in the new worktree; tracked files and `node_modules` are not copied.

## Retiring the reference terminal app

Villagent and the reference terminal app live side by side today: Villagent never touches `~/.claude/settings.json`, while the reference terminal app's hooks there still start one `node` per event in every session. Once Villagent is the daily terminal:

**Ask the author first. Never run these steps on your own.**

1. Open the reference terminal app, Settings > HOOKS, and press "desinstalar hooks". It is the reference terminal app's own uninstaller: it backs up `settings.json` to `~/.<other-app>/backups` first and removes only its own entries (and its status line, if it set one).
2. Check that `~/.claude/settings.json` still has every other hook (global-guard and the rest).
3. Open a claude terminal in Villagent: the villager still follows it (Villagent's hooks come from its own `--settings` file).
