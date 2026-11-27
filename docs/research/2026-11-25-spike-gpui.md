# Spike Aldea: Rust + GPUI + alacritty_terminal (Windows)

Fecha: 2026-11-25. Código descartable en `src/` (un solo `main.rs`). Binario: `aldea-gpui.exe` (+ `conpty.dll` y `OpenConsole.exe` opcionales). Scripts de build y del harness en `scripts/`.

Stack final: `gpui-pre =0.3.14` + `gpui-pre-platform =0.3.14` (snapshots en crates.io del GPUI de Zed, commit `f126950`, 2026-11-22) + `alacritty_terminal 0.26` (crates.io, su tty ConPTY) + `async-channel` + `serde_json`. Sin dependencia git al repo de Zed.

## Cómo se probó

- Compilado en la notebook, corrido en la PC. Toolchain instalado ahí con winget: rustup (stable 1.100, msvc, perfil minimal) + VS 2022 Build Tools (solo `VC.Tools.x86.x64` + `Windows11SDK.22621`). La elevación por ssh no bloqueó: la sesión ssh ya es admin.
- Todo el checklist se manejó con un self-test dentro de la app (`ALDEA_SELFTEST=1`) que inyecta teclas y mouse por el camino real de GPUI (`window.dispatch_keystroke` / `window.dispatch_event`), más un harness en PowerShell (`scripts/run.ps1`) que manda `WM_CHAR` y `WM_KEYDOWN VK_RETURN` reales al HWND, saca capturas con CopyFromScreen en cada marca `SHOT` y mide CPU y RAM. La ventana se puso topmost sin activarse. Las dos primeras corridas igual le sacaron el foco a Opera por la consola (gotcha 2); desde que se arregló, no lo tomó.
- Prompts triviales: "di hola en 3 palabras con un emoji", "escribí los números del 1 al 70", "crea el archivo hola.txt con el texto hi" (en el sandbox). Nunca usé `--dangerously-skip-permissions`. Agregué `--permission-mode default` para forzar el diálogo de permiso (ver gotcha 5). No toqué `~/.claude/settings.json`.

## Checklist

| # | Ítem | Resultado | Evidencia |
|---|---|---|---|
| 1 | Ventana GPUI + PTY ConPTY con el `claude` real del PATH, cwd sandbox | **PASS** | Se resolvió `<home>\AppData\Local\Programs\<shim>\bin\claude.exe` (el primero del PATH). El header de la TUI muestra `<tmp>\aldea-spikes\sandbox`. Con `conpty.dll` al lado del exe, los hijos son `OpenConsole.exe` y no `conhost.exe`: alacritty lo carga solo |
| 2 | La TUI se ve bien | **PASS** | Logo en block-art, truecolor, separadores `────` continuos, spinner `✻ Actualizing…`, `ñandú á ú`, emoji a color (🦤). No hubo texto duplicado ni distorsionado en pantalla (screenshot-1) |
| 3 | Input | **PARTIAL** (todo pasa salvo IME, que no se probó) | Tipeo ✓. Enter ✓ (un `WM_KEYDOWN VK_RETURN` real). Shift+Enter → `\n` (= Ctrl+J) arma `linea1/linea2` sin enviar ✓. Ctrl+C con selección copia (portapapeles: `"  43\n  44\n  45"`) ✓. Ctrl+C sin selección interrumpe (`Interrupted · What should Claude do instead?`) y también limpia el input ✓. Ctrl+V multilínea va con bracketed paste y no se envía ✓. ↑ trae el historial y Esc limpia ✓. `ñ ú á` entran como `WM_CHAR` reales al InputHandler ✓. **IME**: el camino está implementado (`EntityInputHandler`, la ventana de candidatos se ubica en el cursor, el preedit no se dibuja) pero no se probó con un IME real. Los combos con modificadores pasaron por el dispatch de GPUI, no por el estado real del teclado de Windows |
| 4 | Resize sin líneas duplicadas | **PARTIAL** | La pantalla visible reflowea limpia: probé 8 resizes, incluida una ráfaga cada 120 ms. Guard no-op de cols/rows. **Pero el scrollback** pierde 3 líneas (32 a 34) después de achicar y volver a agrandar, y es determinista. Sin resize, el scrollback queda perfecto. El resultado es el mismo con el ConPTY del sistema, con `conpty.dll` 1.25, con `PSEUDOCONSOLE_RESIZE_QUIRK` y con `PASSTHROUGH_MODE` (parcheé alacritty para probarlo y después lo revertí). Sospecha: el repintado que hace Claude al recibir el resize, o el reflow de alacritty. Hay que compararlo con el spike de Electron: si xterm.js muestra lo mismo, es de Claude |
| 5 | Scrollback con la rueda + seleccionar y copiar | **PASS** | La rueda sube por el historial; el `Scroll::Delta` de alacritty muestra las líneas 7 a 54 de una salida de 70. El drag con selección local resalta y Ctrl+C copia el texto exacto. Si la app pidió el mouse (modo SGR), Shift fuerza la selección local; en modo clásico Claude no lo pide |
| 6 | Dos terminales, Ctrl+1/Ctrl+2, la oculta sigue recibiendo | **PASS** | Mandé un prompt a la 2 y salté a la 1 en 300 ms. Mientras la 1 estaba visible, la 2 pasó por `PreToolUse Write` y `PermissionRequest`, y su aldeano mostró `!` (screenshot-2). Al volver, el diálogo de permiso estaba entero (screenshot-3). Cada término de alacritty parsea en su propio hilo de IO, así que la oculta no depende de pintarse |
| 7 | Hooks por `--settings` → estado del sprite | **PARTIAL** (falta `SessionStart`) | Un JSON por terminal en `%TEMP%\aldea-gpui\hooks-<id>.json`, hooks `type: http` a `http://127.0.0.1:<puerto efímero>/h/<id>/<Evento>`, servidor con `std::net::TcpListener` (unas 30 líneas). Llegaron `UserPromptSubmit`→working, `PreToolUse` (con `tool_name`: Bash, Write, Agent)→working(tool), `PermissionRequest`→attn, `PostToolUse`→working, `Stop`→idle y `SessionEnd`→closed (con `/exit`, y además `ChildExit` del PTY). **`SessionStart` por http no llegó nunca** en 4 corridas |
| 8 | Franja con sprites 16×16 a 3×, 8 fps, animación según estado, click para cambiar | **PASS** | El sprite es un ASCII-art procedural pintado con un `paint_quad` por píxel, a escala entera 3× (48 px). Un timer de 125 ms mueve los frames. working sube y baja 1 px, attn muestra un `!` amarillo que titila, idle cierra los ojos y sube `z/zZ/zZz`, closed queda gris. Un click (MouseDown real por el dispatch de GPUI) sobre el sprite 2 cambió de terminal |
| 9 | Mediciones | ver abajo | |

## Mediciones (PC: RTX 5070 Ti, 20 hilos; build en la notebook: Ryzen 5 5600H, 12 hilos)

| Métrica | Valor |
|---|---|
| RAM de la app (working set), **sin** los `claude` | **64 MB** (private 91 MB), con 2 terminales y la franja animándose |
| RAM de cada `claude` (referencia) | unos 300 MB, más unos 140 MB por terminal de los MCP globales del usuario (uv/python/spotify) que lanza cada sesión |
| CPU en idle, 2 terminales | **0.20 % del total**, o sea 4.1 % de un core (30 s medidos con `TotalProcessorTime`). Incluye repintar la ventana entera a 8 fps por la animación |
| Arranque en frío | primer frame a **0.40 s** de `main()` (log interno). Ventana visible para PowerShell a 0.77-0.87 s de `Start-Process`. La TUI de Claude queda lista a unos 1.5 s (por el cambio de título) |
| Latencia de input | **sin medir de forma subjetiva**: no hubo una persona tipeando. En el self-test, el eco de Claude aparece en el frame siguiente a la escritura en el PTY, sin lag visible en las capturas. Falta que el autor la pruebe a mano |
| Tamaño | `aldea-gpui.exe` **11.1 MB** (release, stripped). Opcional: `conpty.dll` 0.12 MB + `OpenConsole.exe` 1.09 MB |
| Build release limpio en la notebook | **258 s** (`cargo build --release -j 6`, sin contar la descarga de crates). Los rebuilds del crate propio tardan 6-10 s. RAM libre mínima en la notebook durante el build: 1.47 GB |
| Disco del build | `target/` 1.1 GiB, registry unos 0.5-1 GB, toolchain Rust 0.6 GB, Build Tools + SDK unos 3.7 GB |
| Líneas escritas | `main.rs` 1018 líneas (unas 860 sin el self-test): mapa de teclas unas 60, pintado de la grilla unas 110, hooks unas 50, sprite y franja unas 90. `Cargo.toml` 20 |

## Estado de GPUI en Windows (noviembre 2026)

- **El backend de Windows anda y es serio**: DirectX 11 + DirectWrite, IME con `WM_IME_COMPOSITION`, fallback de fuentes para emoji, `focus: false` respetado con `SW_SHOWNOACTIVATE`, y un tope de 30 fps cuando la ventana está inactiva. Los shaders HLSL se compilan con `fxc.exe` del Windows SDK en el build release; en debug se compilan en runtime.
- **Distribución confusa**: el `gpui` de crates.io está en 0.2.2, de octubre de 2025, y quedó congelado. Lo que se usa en la práctica son los snapshots semanales **`gpui-pre`**, que publica **huacnlee (Longbridge), no Zed**. gpui-kit los pinea con `=` exacto y avisa en su `Cargo.toml` que "any snapshot may change GPUI's API". Además hay una docena de forks republicados (gpui-unofficial, bezel, rgpui, mhr, xgpui...). La alternativa es una dependencia git a `zed-industries/zed`, que en esta notebook no entraba en disco.
- **API churn visible solo en este spike**: GPUI se partió en `gpui` + `gpui_platform` + `gpui_windows` (`Application::new()` pasó a `gpui_platform::application()`), `ScrollWheelEvent` pasó a `ScrollEvent` y `on_scroll_wheel` a `on_scroll` (los nombres viejos quedan como deprecated). Plan realista: pinear un snapshot y actualizar a mano cada tanto.
- **Docs**: docs.rs compila `gpui-pre`, pero casi no hay prosa. La documentación real es la carpeta `examples/` del crate más el código de Zed. Con eso alcanzó: los únicos errores de compilación fueron 2 de inferencia de tipos.
- **gpui-component / gpui-kit** (Longbridge, Apache-2.0, unas 21k estrellas, release semanal 0.11.0): trae widgets (inputs, listas, tabs, menús) y no trae terminal. Para el spike no hizo falta; su valor real es que define qué snapshot de `gpui-pre` compila junto. Sirve para el chrome de Aldea más adelante.
- No verifiqué la afirmación de que Discord eligió GPUI para su reescritura en Rust.

## Licencias

- `gpui-pre`, `gpui-pre-platform`, `gpui-pre-windows` (GPUI): **Apache-2.0**.
- `alacritty_terminal` 0.26 (crates.io): **Apache-2.0**. Zed usa un fork propio por git rev con APIs extra; no hizo falta.
- Los crates `terminal` y `terminal_view` de Zed: **GPL-3.0-or-later**. **No copié código**: los leí solo para entender la estructura (EventLoop + Notifier de alacritty, runs de texto agrupados por estilo con `force_width = ancho de celda`, InputHandler) y escribí una versión mínima propia. Depender de ellos o adaptarlos vuelve GPL-3 a Aldea, y no conviene.
- `conpty.dll` + `OpenConsole.exe` (NuGet `Microsoft.Windows.Console.ConPTY` 1.25.261109001): **MIT**.
- gpui-kit: Apache-2.0 en crates.io (la API de GitHub dice NOASSERTION).

## Gotchas encontrados

1. **Disco de la notebook**: tenía 7.8 GB libres y las Build Tools + SDK se comieron unos 5.6. `cargo fetch` falló por "espacio en disco insuficiente". **Borré el cache de descargas de npm** (`npm cache clean --force`, 4.2 GB, se regenera solo) para poder seguir. No toqué nada más (la papelera tiene 4 GB y Downloads 7.6 GB).
2. **Binario de consola**: sin `#![windows_subsystem = "windows"]` aparece una ventana de consola que **se roba el foco** aunque GPUI abra la suya con `focus: false`. Con el atributo, el foco no se tocó.
3. **Env heredado**: lanzado desde una sesión de Claude Code, el hijo hereda `CLAUDE_CODE_CHILD_SESSION` y compañía. Efectos: "Transcript saving is off" y el modo de permisos del padre. Aldea tiene que limpiar ese env antes de lanzar `claude`, igual que `ELECTRON_RUN_AS_NODE` en la app de referencia.
4. **Los eventos de alacritty los contesta el frontend**: `PtyWrite` (respuestas DSR/DA), `ColorRequest` (Claude pregunta el fondo con OSC 11 para elegir tema), `TextAreaSizeRequest` y `ClipboardStore` (OSC 52). Si no se contestan, la TUI espera.
5. **PermissionRequest no salía**: la allowlist del autor permite `echo` y había auto mode. Hizo falta `--permission-mode default` y una herramienta que pida permiso (Write).
6. **`SessionStart` por http nunca llegó**. Para "arrancó" hay que usar la primera salida del PTY, o un hook `command` para ese evento.
7. **Ctrl+C (interrupt) no dispara `Stop`**: el aldeano queda en "working". Aldea necesita una regla: Ctrl+C o Esc mientras está working pasa a idle, o un timeout.
8. **Teclado en GPUI/Windows**: todo `WM_KEYDOWN` llega como `KeyDown`. Si el handler corta la propagación, GPUI no llama a `TranslateMessage` y no hay `WM_CHAR`. El reparto queda limpio: las teclas especiales se convierten en secuencias de escape y el texto va al InputHandler, que resuelve teclas muertas, AltGr (`prefer_character_input`) e IME. Shift+Enter manda `\n`, que es Ctrl+J, y Claude lo toma como nueva línea en cualquier terminal según su doc.
9. **Scrollback tras resize** (ítem 4): no se arregló con ninguna combinación de flags de ConPTY. Hay que cruzarlo con el spike de Electron antes de culpar al stack.
10. **El alacritty de crates.io llama a `CreatePseudoConsole` con flags 0** y no expone opciones. Cambiar flags exige un `[patch]` con el crate vendoreado (lo probé y lo saqué).
11. **Cosmético**: la última columna queda pegada al borde de la ventana (unos 1-2 px). Las barras verticales de cajas pueden mostrar huecos con `line_height` de 1.2; Zed dibuja los box-drawing y los bloques a mano por esto.
12. **Sin probar**: IME real, el reporte de mouse SGR con Claude en fullscreen (`CLAUDE_CODE_NO_FLICKER=1`), pegar imágenes y una hora de uso real a mano.

## Veredicto

1. Técnicamente viable: GPUI + alacritty_terminal hospedaron la TUI real de Claude en Windows con buen render, input correcto, hooks y sprites, en unas 860 líneas propias, con 64 MB de RAM, 11 MB de binario y 0.4 s hasta el primer frame.
2. El costo está en otro lado: no hay terminal "lista". Todo lo de xterm.js (input, selección, OSC, mouse, box-drawing) se escribe a mano o se toma de Zed, que es GPL. A eso se suma GPUI distribuido por snapshots de un tercero con API que cambia, y un toolchain MSVC de unos 6 GB.
3. Pierde contra Electron si el spike de Electron no tiene el problema del scrollback tras resize. Si lo tiene igual, es de Claude y GPUI queda como opción seria solo si importan la RAM y el tamaño; para el MVP, no lo elegiría sobre el stack donde la app de referencia ya pagó los bordes.

Capturas: `screenshot-1-render-emoji-acentos.png`, `screenshot-2-oculta-en-attn.png`, `screenshot-3-permiso-y-sprite.png`.
