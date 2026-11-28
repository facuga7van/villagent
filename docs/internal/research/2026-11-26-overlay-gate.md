# Compuerta de la ventana overlay (Tarea 20b)

Fecha: 2026-11-26. Notebook (2560x1440 al 150 %, barra de tareas abajo, Windows 11), clon fuera de Syncthing en `C:\aldea-gate`, Electron 45.5.0. Código probado: `00806d2` + el fix `e36dff9` (ver G8).

## Decisión: UNA ventana

G1-G5, G7 y G8 PASAN y G6 es aceptable (mejor que aceptable: el texto sale idéntico píxel a píxel). Se sigue con el resto del Chunk 5 tal como está escrito. Lo que decide cada ítem para las tareas que siguen:

- **Alt+Tab (G9/G9b):** la ventana NO aparece en Alt+Tab ni tiene botón en la barra, enfocada o no. La Tarea 23b no necesita alternar `WS_EX_TOOLWINDOW`.
- **Cambio de modo (G10):** PASA por setters, ida y vuelta, sin perder el buffer. El modo pantalla completa NO necesita recrear la ventana.
- **`setShape` (G13):** PASA, sin parpadeo. La Tarea 25 también recorta con `setShape`.
- **Menús (G11):** abren donde está el cursor desde la ventana no enfocable, pero sin foco previo un click afuera NO los cierra (hace falta Esc). Con `takeFocus()` antes cierran con el click afuera y la elección con el mouse funciona. **`withFocus` (Tarea 23b) toma el foco antes de cada menú.**
- **Ocultar y mostrar (G12): resuelto en la Tarea 23b** (ver "Re-prueba de G12 y G15" al final): el modo overlay ya no llama a `hide()`, se vuelve invisible con `setOpacity(0)` y deja pasar el mouse. Lo que sigue es el hallazgo original.
- **Ocultar y mostrar (G12): FALLA, y no está en la regla de decisión.** Después de `hide()` + `showInactive()` la isla se traga los clicks izquierdos: no pasan a la ventana de abajo ni llegan al renderer, cada vez que otra app tiene el foco. Lo detallo abajo. La Tarea 23b (ocultar por bandeja y por pantalla completa) y la 29 dependen de esto: **hay que resolverlo en la 23b y volver a probarlo en la notebook antes de darla por buena.**

## Tabla

| # | Pregunta | Resultado | Evidencia |
|---|---|---|---|
| G1 | Los píxeles transparentes muestran el escritorio | PASA | En el hueco, diferencia media 0 contra la captura sin la app (`g1-gap.png`). En una corrida anterior, con el Notepad real abajo, el texto se lee a través del hueco: `overlay-gate-g1-text-through-gap.png` |
| G2 | Click en transparente llega a la ventana de abajo; en opaco no | PASA | Click en el hueco: la ventana de abajo pasa al frente y el caret salta a la fila 38 (`zzA`). Click en la franja: el foreground no cambia y `zzB` queda pegado a `zzA`, o sea que el caret no se movió |
| G3 | Los moves con `forward` llegan con la ventana ignorando y el cambio llega antes del click | PASA | `ignore 0` 3-10 ms después de llevar el puntero a la marca. Un click a 0 ms del movimiento ya cambia de terminal (`spawn t2`) |
| G4 | Matar el renderer estando interactiva: los clicks vuelven a pasar | PASA | Con `ignore 0` maté el renderer y el log dice `rearm render-process-gone`. Después, un click donde estaba la franja opaca mueve el caret de abajo (fila 42, separado de `zzH`). La ventana queda vacía (captura retirada: no mostraba nada de la app); la recarga es de la Tarea 23b |
| G5 | xterm WebGL dibuja en la ventana transparente, sin negro ni frames viejos | PASA | 8 capturas cada 120 ms con `dir -Recurse` imprimiendo: 7 de 8 cambian (diferencia 5-8), el fondo es `--bg`, 0 % negro (`g5-frame0/7.png`). Sin errores del renderer en el log |
| G6 | El texto se ve tan nítido como en una ventana opaca | PASA | Mismo xterm WebGL con las opciones de `terminals.js`, una ventana `transparent` y otra opaca, en el mismo lugar: diferencia media **0** (con 2 px de corrimiento de borde), 1136 colores en las dos. **ClearType se mantiene**: 2296 píxeles con franjas de color en la primera línea blanca, en las dos. Al 400 % no veo diferencias (`g6-transparent-400.png`, `g6-opaque-400.png`). La terminal real de la app se ve igual (`g6-app-400.png`) |
| G7 | `focusable: false`: un click en la isla no cambia el foreground | PASA | Después del click en la franja, el foreground sigue en la ventana de abajo y no hay ninguna línea `focusable` en el log |
| G8 | Click en la terminal: teclado en xterm; blur: deja de ser enfocable; F9: la app anterior vuelve al frente | PASA (con fix) | El click da `focusable 1` y el foreground pasa a ser nuestro. `echo g8probe` llega entero al PTY (`input t2 ...`). Un click afuera da `focusable 0` y el foreground queda abajo. F9 da `restore ok` y luego `restore again ok`, con la ventana de abajo al frente. **Antes del fix, F9 dejaba al frente `Shell_TrayWnd` (la barra de tareas)**: ver "Bug encontrado" |
| G9 | Overlay sin foco: sin botón en la barra; aparte, fuera de Alt+Tab | PASA | No hay botón en la barra (`g9-taskbar.png`; UIA no encuentra nada que diga Aldea/Electron) ni entrada en Alt+Tab (captura retirada: mostraba ventanas ajenas). Ex-style `TOPMOST\|NOREDIRECTIONBITMAP\|NOACTIVATE`, sin `TOOLWINDOW` |
| G9b | Overlay con el panel enfocado: sigue sin botón; Alt+Tab | PASA | Tampoco hay botón ni entrada en Alt+Tab (captura retirada: mostraba ventanas ajenas). Ex-style `TOPMOST\|NOREDIRECTIONBITMAP` |
| G10 | F6 cambia de modo con los setters, ida y vuelta | PASA | En modo ventana: aparece el botón (UIA: "Electron: 1 ventana en ejecución", `g10-taskbar-window.png`), se va `TOPMOST` y el log dice `mode window`, `alwaysOnTop 0`, `skipTaskbar 0`, `minimizable 1`. Al volver: sin botón (`g10-taskbar-overlay.png`), vuelve `TOPMOST` y la isla queda arriba de la ventana de abajo ya activa. Buffer: la captura de la terminal antes y después da diferencia 0, sin respawn ni exit |
| G11 | `Menu.popup` desde la ventana no enfocable | PASA con `takeFocus()` antes | Abre en el cursor en los dos casos (`g11-menu-open.png`). Sin foco previo, el click afuera no lo cierra: hizo falta Esc. Con foco, el click afuera lo cierra (`menu grass null null`, `focusable 0`) y elegir con el mouse funciona (`menu grass null newGroup`) |
| G12 | F8 (`hide()` y `showInactive()`): sigue topmost, no toca el foreground, el click-through sigue | **FALLA** | Lo que pide el ítem anda: sigue `TOPMOST`, no cambia el foreground y el click-through sigue (`zzC`/`zzD`). Pero los clicks izquierdos sobre la isla quedan muertos: ver abajo |
| G13 | F7: `setShape` recorta input y dibujo sin parpadeo | PASA | En la ráfaga de capturas la línea del divisor está en los frames 0-1 y desaparece en el 2, de una (`g13-shape-frame1/3.png`). La terminal nunca cambia, así que no hay parpadeo. Con la forma puesta, un click en el divisor llega a la ventana de abajo. Al volver al rect completo, la línea reaparece de una |
| G14 | Win+D, otro escritorio virtual, menú Inicio sobre la isla | SIN EVALUAR: lo mira el autor | Las combinaciones con Win que mandé no se pueden confirmar. Inicio quedó como foreground, pero la captura no lo muestra (`g14-start.png`). Con Win+D y Win+Ctrl+D no cambió nada en pantalla y la ventana de abajo siguió visible, así que lo más probable es que la combinación no haya llegado. Va al handoff de la Tarea 31 |
| G15 | Diálogo modal abierto 10 s y cerrado: el click-through sigue | PASA | Menú del grupo, "Nuevo claude", el `showOpenDialog` de pickFolder (`#32770`) queda 10 s (captura retirada: mostraba carpetas personales) y se cancela con Esc. Después, el click en el hueco pasa y el click en la franja no. Pasa SIN `rearm()` después del diálogo (la 20a todavía no lo tiene) |

## G12 en detalle: hide/show deja muertos los clicks izquierdos

Reproducción (corridas de diagnóstico D1-D9 con el mismo probe):

1. Click en la terminal (toma el foco), F8: la ventana se oculta 2 s y vuelve con `showInactive()`.
2. Se activa otra app (un click en el hueco, o en otra ventana mientras la isla está oculta: da igual).
3. A partir de ahí, un click izquierdo en la terminal o en una marca de la franja no hace nada. No pasa a la ventana de abajo (el caret no se mueve), pero tampoco llega al renderer: no aparece `panelFocus` (`focusable 1`) y una marca dormida no despierta (`spawn` no aparece). Los moves sí llegan, porque `ignore 0/1` sigue alternando, y el click derecho también, porque abre el menú.
4. Un click derecho (abrir y cerrar el menú) lo revive, pero solo hasta la próxima vez que otra app toma el foco. El viaje de ida y vuelta de modo con F6 no lo arregla.

Sin F8, la misma secuencia de clicks anda siempre (D3). La causa está dentro de Electron/Chromium y no la aislé. Para la 23b, opciones a probar en la notebook: ocultar sin `hide()` (`setOpacity(0)` + ignorar el mouse, o mover la ventana fuera de pantalla), o abrir y cerrar algo que resetee el estado del mouse de Chromium después de `showInactive()`. En la práctica, la bandeja y la pantalla completa ocultan con otra app en primer plano, pero el paso 2 muestra que igual queda roto.

## Bug encontrado y arreglado: F9 le daba el foco a la barra de tareas

`releaseFocus({ restore: true })` hacía `SetForegroundWindow(saved)` y enseguida `setFocusable(false)`. El `SetFocusable(false)` de Electron desactiva la ventana activando la siguiente en el orden z, y para una ventana topmost esa es `Shell_TrayWnd`. Lo hace siempre que nuestro proceso todavía tiene permiso para cambiar el foreground: justo después de nuestro propio `SetForegroundWindow` y dentro del blur que ese cambio provoca. La instrumentación lo mostró directo: antes del `setFocusable(false)` el foreground era la ventana de abajo y después, la barra de tareas.

Fix `e36dff9`: `releaseFocus` saca la enfocabilidad con un timer (100 ms después de un restore, 0 ms si no hay restore; un `takeFocus` en el medio lo cancela) y, si la barra igual se quedó con el foreground, vuelve a poner la ventana guardada (`restore again ok`). Tests: 125/125.

## Cómo se corrió (y en qué se apartó del plan)

- `tools/overlay-probe.ps1` (`-Gates all`, `-Gates G12,G6`, `-Gates layout`): siembra `%APPDATA%\aldea` con un grupo y dos shells (lo borra al terminar; se niega a correr si la carpeta ya existe y no es suya), arranca la app con `ALDEA_LOG=1 ALDEA_GATE=1` y la maneja con input real. Resultados crudos en `2026-11-26-overlay-gate-results-all.json` (corrida completa) y `-results-g12-g6.json` (G12 y G6 con la app recién abierta, porque en la corrida completa el menú Inicio que dejó G14 abierto le comió las teclas a G12).
- **La ventana de abajo no es el Notepad.** El Notepad de Windows 11 restaura sus pestañas y los buffers sin guardar: la primera corrida dejó una pestaña con cambios en la sesión de Notepad del autor y engañó los chequeos del caret. Ahora el probe abre su propia ventana WinForms maximizada, con un TextBox de filas numeradas, y copia el texto a un archivo cada 200 ms. Cumple el mismo papel.
- La tarea programada lanza `wscript run-gate.vbs`, que ejecuta `run-gate.cmd` oculto. Con el `.cmd` directo, la consola en Windows Terminal le robaba el foreground al probe.
- Los clicks en el hueco y en la franja caen a la derecha (`-XFrac 0.86`, franja al 55 %): the notebook tiene marcos de Docker Desktop trabados sobre el 80 % izquierdo del escritorio y un toast de Docker fijo abajo a la derecha.
- Las capturas de la notebook muestran "superficies fantasma": esos marcos de Docker, que ya estaban antes, y desde esta prueba un marco con forma de Notepad maximizado, que quedó del Notepad que maté en la primera corrida. Por eso, en las capturas de pantalla completa, la ventana de abajo no se ve aunque reciba los clicks. G1 se apoya en la igualdad de píxeles y en la captura de la corrida con el Notepad real.

## Re-prueba de G12 y G15 (Tarea 23b, 2026-11-26)

Notebook, mismo probe (`tools/overlay-probe.ps1 -Gates G12` y `-Gates G15,G12`), clon nuevo en `C:\aldea-gate` (el anterior ya no estaba). Se probó un build WIP de la 23b que todavía tenía `ALDEA_GATE` con dos teclas: F8 oculta enseguida (la ventana tiene el teclado) y F10 oculta 1,5 s después, cuando el probe ya activó la ventana de abajo. `ALDEA_GATE_HIDE` elegía la forma de ocultar y `ALDEA_GATE_PLACE={"x":99999}` llevaba la isla al borde derecho: con la geometría de la 23a la isla queda centrada y los clicks en el hueco caían sobre los marcos de Docker. Además se registraron los mensajes de ventana (`hookWindowMessage`). Resultados crudos: `2026-11-26-overlay-gate-results-g12-retest.json`.

| Variante | Tecla | G12 | Clicks izquierdos en la terminal después de mostrar |
|---|---|---|---|
| `hide()` + `showInactive()` (lo de la 20b) | F8 | FALLA | muertos (se reproduce el hallazgo) |
| primero se suelta el foco (sincrónico), después `hide()` | F8 | FALLA | muertos |
| `hide()` con otra app ya en primer plano | F10 | FALLA | muertos |
| se suelta el foco, después `hide()`, otra app en primer plano | F10 | FALLA | muertos |
| **`setOpacity(0)` + ignorar el mouse, sin `hide()`** | F8 | **PASA** | el click toma el foco (`focusable 1`) |

**Causa.** En las cuatro variantes con `hide()`, después de mostrar, cada click izquierdo llega como `WM_MOUSEACTIVATE` seguido solo de `WM_LBUTTONUP`: el `WM_LBUTTONDOWN` desaparece. Chromium (`HWNDMessageHandler::OnMouseActivate`) responde `MA_NOACTIVATEANDEAT` cuando la ventana no puede activarse (`focusable: false`), así que Windows descarta el botón apretado. Antes del primer `hide()` Windows no manda `WM_MOUSEACTIVATE` a esta ventana; después de `hide()` + `showInactive()` lo manda siempre, esté o no enfocada al ocultarla. El click derecho "revivía" la isla porque el menú toma el foco. Con `setOpacity(0)` no aparece ningún `WM_MOUSEACTIVATE`.

**Decisión (Tarea 23b).** Modo overlay: ocultar = soltar el foco si lo tenía, ignorar el mouse y `setOpacity(0)`; mostrar = `setOpacity(1)`, siempre-arriba de nuevo y `rearm()`. Nunca `hide()`. Modo ventana (activable, no le pasa): `minimize()` y `showInactive()`. Esto se aparta del §10 del diseño ("ocultar = `win.hide()`, no transparencia"): queda una ventana siempre-arriba invisible y transparente al mouse sobre la app en pantalla completa. Si en la Tarea 29 eso le cuesta rendimiento a un juego (DWM la sigue componiendo), el paso siguiente es además sacar la ventana del monitor mientras está oculta, nunca volver a `hide()`.

Captura: `docs/internal/screens/overlay-gate-g12-retest-opacity-shown.png` (vuelve entera, arriba de la ventana de abajo, recortada a la app). La captura de "oculta" se retirÃ³: no mostraba nada de la isla.

**G15: PASA** con el `withFocus` de la 23b (menú del grupo con foco tomado, "Nuevo claude", diálogo de carpeta 10 s, Esc): después el click en el hueco pasa y el de la franja no. Log: `rearm withFocus` después del menú y del diálogo. La captura del diÃ¡logo se retirÃ³: mostraba carpetas personales.

Desde la Tarea 23b la app ya no tiene `ALDEA_GATE` ni sus teclas F6-F10: los ítems del probe que las usan (G8 F9, G10, G12, G13) necesitan un build que todavía las tenga, o un disparador nuevo (la bandeja de la Tarea 28b, para G12).

## Pantalla completa ajena (Tarea 29, 2026-11-26)

Notebook (2560x1440 al 150 %), clon `C:\aldea-gate-c`, `tools/overlay-probe.ps1 -Gates FS`, la app sin `ALDEA_AUTO` (sondeo real con `koffi`). El probe abre su propia ventana sin borde que cubre el monitor (`FormBorderStyle None`, bounds = la pantalla) y después la mata. Resultados crudos: `2026-11-26-overlay-gate-results-fs.json`.

| Corrida | Ventana de abajo maximizada (con título) | Ocultar (desde que la de pantalla completa está al frente) | Alpha de la isla oculta / al volver | Mostrar (desde que se cierra) | Primer plano después |
|---|---|---|---|---|---|
| 1 | no cuenta | 252 ms | 0 / 255 | 296 ms | la de abajo |
| 2 | no cuenta | 168 ms | 0 / 255 | 39 ms | la de abajo |

**FS: PASA** (< 500 ms en las dos direcciones, nunca toma el foco). La evidencia de "oculta" es el alpha de la ventana (`GetLayeredWindowAttributes`, lo que pone `setOpacity`) y el log (`fullscreen 1`, `hide fullscreen`), no los píxeles: en esta notebook las capturas no muestran las ventanas del probe (las superficies fantasma de arriba). Aun así se ve: (captura de "oculta" retirada: solo mostraba el escritorio) (sin isla y sin barra de tareas) y `overlay-fs-off.png` (la isla de vuelta). Sondeo: 0.17 ms en Node en la PC.

**Riesgo abierto: FPS de un juego bajo la ventana invisible.** Sigue sin medir. Una ventana siempre-arriba con `setOpacity(0)` encima de un juego en pantalla completa sin borde puede impedir que DWM le dé al juego "independent flip" (pasa a "composed"): un frame más de latencia y a veces sin VRR. Con la ventana sintética del probe no se mide (no presenta con flip model). Hace falta un juego real y PresentMon (columna `PresentMode`) en la PC del autor: está en la lista de chequeos manuales. Si sale "Composed: Flip" con Villagent oculto y "Hardware: Independent Flip" sin él, el siguiente paso es el ya decidido: sacar la ventana del monitor mientras está oculta, nunca `hide()`.
