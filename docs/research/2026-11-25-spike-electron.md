# Spike Aldea: Electron 45 + xterm.js 6 + node-pty 1.1 + canvas 2D

Fecha: 2026-11-25. Electron 45.5.0, @xterm/xterm 6.0.0, addon-webgl 0.19.0, addon-fit 0.11.0, node-pty 1.1.0 (prebuild N-API), electron-builder 26.18.0, Claude Code 2.1.322.
Build en la notebook (C:\aldea-spikes\electron); corridas y mediciones en la PC. Las pruebas las maneja un driver automático (src/auto.js, se activa con ALDEA_AUTO=1) que manda eventos de input reales de Chromium (webContents.sendInputEvent), así que pasan por el mismo handler de teclas de xterm que el teclado. Hubo tres corridas completas: run1 con --debug=hooks, run2 sin asar y run3 con el build final con asar. Los resultados coinciden entre corridas.

## Checklist

| # | Ítem | Resultado | Evidencia |
|---|---|---|---|
| 1 | ConPTY con el claude real del PATH, cwd sandbox, sin --dangerously-skip-permissions | PASA | events.log: `spawn t1 ...\<shim>\bin\claude.exe --settings ...\hooks\t1.json --permission-mode default 120x38`. El primer claude del PATH es el shim de <shim>, que lanza ~\.local\bin\claude.exe. El header de la TUI muestra el cwd del sandbox (shot-1-tui.png) |
| 2 | Colores, box drawing, spinner, unicode/emoji, sin duplicados | PASA | shot-1-tui.png: logo, separadores `─`, glifo `✻` del spinner, "¡Hola, saludos del ñandú! 🐦". 0 líneas duplicadas en las 3 corridas. El spinner animado se vio en vivo; en las capturas queda solo el glifo final |
| 3 | Tipeo, Enter, Shift+Enter, Ctrl+C, Ctrl+V multilínea, flechas, Esc | PASA (input sintético) | Shift+Enter: el UserPromptSubmit trae "...ñandú\nsecond line ok" como un solo prompt. Enter → hook en 89-330 ms. Ctrl+V manda `\e[200~paste line A\r\npaste line B\e[201~` sin enviar. Ctrl+C sin selección manda \u0003 y claude limpia el input; con selección copia "  76" y no manda \u0003. `abc ← ← x` da `axbc`. Up recupera del historial. Esc corta el turno: "Interrupted", el prompt vuelve al input y no hay Stop |
| 4 | Resize sin duplicados | PASA | 720×560 → 1200×820 → 1000×760: 0 duplicados en cada dump (run3/dump-06-resize.txt). 3 resizes de PTY en el log, deduplicados y con debounce (run3/04-resized-small.png) |
| 5 | Rueda, seleccionar y copiar | PASA | La rueda mueve el transcript de claude (alt-screen + SCROLL_SPEED=3; run3/03-wheel-up.png). Drag-select: claude emite OSC 52, nuestro handler escribe el clipboard ("54") y claude muestra "copied 2 chars". La selección de xterm + Ctrl+C también copia |
| 6 | Dos terminales, Ctrl+1/2, estado conservado, la oculta recibe | PASA | Ctrl+2 cambia. t2 oculta recibió "1 a 40" completo, con su Stop. El dump de t1 quedó idéntico |
| 7 | Hooks por terminal (--settings) | PASA, con 2 gotchas | Secuencia: UserPromptSubmit→working, PreToolUse Bash→working(Bash), PermissionRequest→attn(Bash), tecla de aprobación→working, PostToolUse→working, Stop→idle, SessionEnd→closed (exit del PTY 1.2 s después) |
| 8 | Franja canvas 2D 3× nearest-neighbor, animación por estado, click | PASA | Píxeles lógicos con CSS 3× pixelated. Spritesheet procedural de 2 frames. working = bobbing; attn = "!" amarillo que parpadea (shot-2-attn.png); idle = Z; closed = gris (run2/08-closed.png). Click en el aldeano 2 → t2, en el 1 → t1 |
| 9 | Mediciones | HECHO | Ver abajo |

## Hooks: ¿--settings suma o reemplaza?

SUMA. No se tocó ~/.claude/settings.json (mtime 2026-11-21). la app de referencia no está corriendo y el puerto 4517 lo tiene workerd.exe (un wrangler dev), así que no levanté listener propio. Lo probé de dos formas:

1. Debug log de claude (run1/claude-debug-t2.txt):
   16:27:45.288Z HTTP hook POST to http://127.0.0.1:64972/h/t2/PreToolUse
   16:27:47.238Z PreToolUse:Bash [python global-guard.py] finished with status 0 (1957ms)
   16:27:47.714Z PreToolUse:Bash [node .../la app de referencia/.../post.js PreToolUse 4517] finished with status 0 (2430ms)
   16:27:48.055Z HTTP hook POST to .../h/t2/PermissionRequest
   Pasa lo mismo en UserPromptSubmit, Stop y SessionStart; en SessionStart también corren los hooks de los plugins.
2. Comportamiento: el global-guard.py global bloqueó "echo guarded_word --scenario x" (shot-3-hooks-globales.png), y en la misma tool call nos llegó PreToolUse por HTTP.

### Latencias (run2 / run3)

| Señal | run2 | run3 |
|---|---|---|
| Enter → UserPromptSubmit | 330 ms | 89 ms |
| PermissionRequest vs. diálogo visible en el PTY | −163 ms | −36 ms (llega antes) |
| Notification permission_prompt vs. diálogo | +5957 ms | +6001 ms |

Hallazgo extra: entre PreToolUse y el diálogo pasan ~2.1-2.4 s. Son los hooks command globales: claude espera a todos los de PreToolUse; post.js tarda 2430 ms y global-guard.py 1957 ms en frío. El HTTP de Aldea no agrega tiempo.

## Gotchas

1. SessionStart no acepta hooks http (docs: "Only command and mcp_tool"). Fix: hook command con `curl -s -m 2 --data-binary @- http://127.0.0.1:<port>/h/<id>/SessionStart`, un proceso por sesión. Igual, session_id viene en todos los demás payloads.
2. Esc o Ctrl+C cortan el turno sin Stop y el aldeano quedaba en working. Fix: Esc o Ctrl+C sueltos en working pasan a idle; el hook siguiente corrige si hace falta.
3. En Electron 45 el clipboard del main es asíncrono (readText/writeText devuelven Promise). En la app no rompe nada; en el driver pisó el clipboard del autor. Se restauró 3 veces desde el historial de Windows (<tmp>\aldea-spikes\cliphist.ps1). Las entradas de prueba siguen en Win+V.
4. El defaultMode "auto" global evita el diálogo de permiso. Para medir attn se lanzó con --permission-mode default.
5. El claude del PATH es un shim (a launcher shim): hay 2 claude.exe por terminal. Funciona.
6. Se borra el env ^CLAUDE* heredado de la sesión de Claude Code, menos CLAUDE_CONFIG_DIR. Es preventivo: no probé qué pasa si no se borra.
7. El texto del diálogo de permiso usa movimientos de cursor en lugar de espacios; la sonda de latencia matchea "proceed?". Aldea no parsea el PTY.
8. Capturas con capturePage y no con CopyFromScreen: esta es la PC de uso diario y CopyFromScreen captura lo que haya encima. En modo test se apaga CalculateNativeWinOcclusion. La ventana se abre con showInactive y no roba foco.
9. Artefactos del driver: un char sintético sin Shift llega en minúscula. Y el primer chequeo de Up estaba mal planteado: claude guarda en el historial el borrador que limpió Ctrl+C.
10. Ningún bug de terminal nuevo. Se portó todo lo de la sección 7: a34cc28, c6c3f0f, f9c2cb6, 26bf545, fcf639b/a049c3b/0a8dbed, 11cd852, 90cbfd4, 6bcafbc, 4e88a58/797abe2, d255ea0.
11. node-pty 1.1.0 carga sin rebuild (npmRebuild false, sin MSVC) y también desde asar: electron-builder 26 desempaqueta solo node-pty (9.7 MB) y run3 pasa completa.

## Mediciones (PC, 20 cores lógicos)

RAM con 2 terminales idle, sin claude ni sus hijos: main 120 MB WS / 63 MB privada; renderer 108 / 105; GPU 112 / 54; utility 45 / 11; 2 conhost 18 / 3. Total: 403 MB WS / 236 MB privada. Para comparar, claude y sus hijos: 910 MB en 16 procesos.
CPU idle: 3.0 % de un core con la animación a 8 fps (0.15 % del total); 0.68 % sin animación (0.034 % del total).
Arranque: hasta la ventana, 1180 ms en el primer arranque (frío), 786 ms en caliente, 1059 ms en el primer arranque del build con asar. Hasta el prompt ❯ de claude en las dos terminales: 1.8-2.4 s.
Latencia de tecla a eco: p50 5 ms, p90 9 ms, máx 25 ms (n=385). La subjetiva no la puede evaluar un agente.
Tamaño: 376 MB instalado (app.asar 8.4 MB + node-pty 9.7 MB); instalador NSIS de 126 MB.
Líneas: app 364 (main 165, renderer 162, html 25, preload 12). Driver aparte: auto.js 145, measure.ps1 27.

## No cubierto

Teclas muertas del teclado español e IME, pegar imágenes, la hora de trabajo real y la carga con 10 terminales.

## Veredicto

1. Pasan los 9 ítems con 364 líneas, sin rebuild nativo y portando la app de referencia tal cual. Los gotchas nuevos son de hooks y del clipboard async, no de la terminal.
2. --settings SUMA a los hooks globales; PermissionRequest llega antes que el diálogo y Notification ~6 s tarde. attn por PermissionRequest queda confirmado.
3. Costo: 236 MB privados, 376 MB en disco, idle 0.7-3 % de un core. Es aceptable al lado de lo que cuesta cada claude: seguir con Electron.

## Costo de la isla overlay (Tarea 30, 2026-11-26)

`ALDEA_AUTO_PHASE=perf` (el `cost()` del driver): la aldea de la fase scene más una 10.ª shell, 10 aldeanos deambulando, panel cerrado, 30 s por caso, `app.getAppMetrics` (% de un core). Límites del diseño §12: renderer < 5 %, GPU < 3 %; oculta: 0 frames y renderer < 0.5 %.

| Caso | Notebook, `ALDEA_AUTO_REAL=1` (siempre-arriba y transparente de verdad; Ryzen 5 5600H, RX 6600M, 2560x1440 al 150 %) | PC, AUTO (no siempre-arriba) |
|---|---|---|
| Normal, panel cerrado | renderer 0.12 %, GPU 0.21 %, 28 dibujos/s | renderer 0.55 %, GPU 0.25 %, 23 dibujos/s (en la fase scene: 0.14 % / 0.19 %) |
| Isla a pantalla completa (modo ventana) | renderer 0.12 %, GPU 0.21 %, 30 dibujos/s | no se mide: taparía la pantalla 30 s (`KNOWN`) |
| Oculta (otra app en pantalla completa) | 0 frames, renderer 0 %, GPU 0 % | 0 frames, renderer 0 %, GPU 0.01 % |

Todo muy por debajo de los límites: no hace falta bajar el movimiento a 30 fps. La primera corrida en la notebook dio números del mismo orden (Normal 0.24 % / 0.40 %, completa 0.28 % / 0.51 %); en esa corrida la 10.ª shell falló al arrancar porque faltaba la carpeta sandbox, así que vale la segunda.

## MVP: build empaquetado (Tareas 18 y 35, 2026-11-26)

`npm run dist` (staging del pack + electron-builder 26.18.0, sin firma): Villagent 0.1.0, `appId` `ar.facu.villagent`, `name` `villagent` (fija la carpeta de instalación `%LOCALAPPDATA%\Programs\villagent`; con `aldea` quedaba en `Programs\aldea`). Datos del usuario: `%APPDATA%\Villagent` (antes `%APPDATA%\aldea`; el `aldea.json` de desarrollo no se migra).

| | |
|---|---|
| Instalador NSIS (`Villagent-Setup-0.1.0.exe`, un clic, por usuario) | 127.6 MB |
| Portable (`Villagent-0.1.0-portable.exe`) | 114.1 MB |
| `win-unpacked` | 381 MB; `app.asar` 11.8 MB; `app.asar.unpacked` (node-pty, koffi, @koromix) 12 MB |
| Arte dentro del build | 93 archivos (exactamente `sheetsOf`), 221 KB; `npx @electron/asar list` no muestra nada más bajo `assets/sunnyside` |
| RAM del árbol de la app con 10 shells, sin claude (`app.getAppMetrics`, PC) | 456 MB working set, 356 MB privada |
| CPU con 10 terminales, isla Normal, panel cerrado (PC, empaquetado, AUTO) | renderer 0.10 %, GPU 0.17 % de un core; oculta: 0 frames |
| Arranque: creación del proceso hasta `__t.ready` (primer arranque tras el build, disco tibio) | 809 ms |

Todas las fases AUTO pasan contra `dist/win-unpacked/Villagent.exe` (1+2: 48 PASS; scene: 35; en: 5; geo: 12; perf: 4; `scene-cpu-full` KNOWN, como en dev). Las capturas de la fase scene muestran el arte real del pack, no los reemplazos.

**Actualización de punta a punta** (notebook, feed genérico local con `ALDEA_UPDATE_FEED` + `ALDEA_UPDATE_AUTO=1`, servidor HTTP propio sirviendo `latest.yml` y el instalador 0.1.1): instalar 0.1.0 en silencio (12.8 s, acceso en el menú Inicio, sin acceso en el escritorio) → la app pide `latest.yml` 0.4 s después de arrancar, ve 0.1.1, la baja y llama a `quitAndInstall` → 17.4 s después de arrancar el exe instalado ya es 0.1.1 y la app se relanzó sola (`ui.lastVersion` = 0.1.1). Desinstalar: se va el exe y el acceso, quedan los datos. El portable registra `updates off portable`.

**SmartScreen (sin firma, a propósito):** un instalador bajado con el navegador muestra "Windows protegió su PC" con editor desconocido; se sigue con "Más información" → "Ejecutar de todas formas". Hasta que el archivo junte reputación pasa en cada versión. `publisherName` queda sin definir (no hay certificado). El texto exacto en una cuenta limpia queda para la checklist manual del autor (Tarea 18 paso 8).
