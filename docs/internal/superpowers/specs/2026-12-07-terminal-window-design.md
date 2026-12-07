# La terminal en su propia ventana (2026-12-07)

Reemplaza el modelo de ventana de `2026-11-26-desktop-overlay-design.md` §2 para el panel. La isla sigue como está ahí.

## Por qué

Facu, probando con un amigo (2026-12-07): mover la terminal da trompicones, se acomoda donde no quiere, al cambiar de monitor se rompe, la barra de abajo igual; "parece que tiene muchas restricciones raras". Quiere que se comporte como una ventana normal de Windows, y un modo sin aldea.

Causa: el panel vive dentro de la ventana transparente de la isla (la elegida en la spec de overlay §2, con "dos ventanas" como plan B). Moverlo es mover la isla con `setPosition` por cuadro y re-ubicarla al soltar (`dropPlace`, dock por monitor); una ventana transparente no se puede redimensionar ni maximizar en Windows (doc de Electron: "Transparent windows are not resizable", "can not be maximized").

## Decisión

Dos ventanas, **un solo renderer**: la **terminal es la dueña** (carga `index.html`, opaca, normal) y abre la isla con `window.open('about:blank', 'villagent-island')`. La isla hija comparte proceso y contexto JS (el modelo sigue siendo uno, sin sincronizar nada por main), como las ventanas auxiliares de VS Code. Los nodos del pueblo (`#village`, tooltips y carteles de la isla, el marco de tamaño) se adoptan en el documento hijo.

Por qué la terminal y no la isla como dueña (crítico independiente, Opus, a ciegas): la terminal es lo que nunca se puede romper, y así queda en un documento normal sin re-apuntar nada (foco, blur, atajos, `activeElement`, soltar archivos, DPR, `ResizeObserver` del fit). Lo que se re-apunta es el pueblo: si falla, falla el pueblo. Además: una recarga por crash deja la ventana de la terminal en su lugar (Snap, barra de tareas) y solo reabre la isla, y el modo sin aldea es no abrir la hija.

Compuertas medidas en la notebook (spikes en `D:\tmp\villagent-spike`, Electron 45.5, xterm 6.0, 150 %):
- Mismo proceso; una xterm WebGL dibuja en una ventana hija (cols/filas siguen al resize y al maximizar); `-webkit-app-region: drag` aplicado.
- Isla hija con la dueña oculta: transparente (alfa 0 alrededor de lo dibujado), no enfocable, `requestAnimationFrame` de las dos sigue (~130/s).
- Con entrada real (`mouse_event`, que sí pasa por `WH_MOUSE_LL`): `setIgnoreMouseEvents(true, { forward })` entrega 10/10 `mousemove` a la hija, igual que una ventana creada por main (la isla de hoy). `setShape` recorta la entrada (`WindowFromPoint`: adentro la isla, afuera el escritorio).
- La hija **no** es ventana poseída (`getParentWindow` null, sin `GW_OWNER`): minimizar o esconder la terminal no esconde la isla.
- Pendiente con mouse real de Facu: arrastre nativo, Aero Snap, cruzar monitores.

Trampas que deja el crítico: `control()` manda `rearm`/`hidden`/`shown` a `win.webContents` (la hija no tiene listeners: el canal es el de la dueña); la hija necesita su propio `will-navigate` preventDefault y `setWindowOpenHandler` deny (los links OSC 8 llaman `window.open`); menús y diálogos se abren sobre la ventana donde se hizo clic; ante `render-process-gone` se cierra la isla antes del `reload()`.

## La ventana de la terminal

- Opaca, `frame: false`, `thickFrame`, redimensionable, minimizable, maximizable, en la barra de tareas y Alt+Tab, nunca siempre-arriba. Fondo = `--bg` del tema (sin flash blanco).
- Barra de título propia de Villagent: arrastre nativo (`-webkit-app-region: drag`, Windows maneja mover, Aero Snap, doble clic = maximizar, cruzar monitores con otro DPI), botones propios _ □ X (`no-drag`).
- Tamaño, posición y maximizada se guardan en `ui.termWindow` (con el display) y se restauran; fuera de todo monitor → centrada en el monitor de la isla.
- La barra de terminales (marcas y grupos) queda abajo, dentro de la ventana, como hoy.
- **X = esconder**: las terminales siguen. Vuelve con clic en un aldeano, el atajo, la bandeja, el botón de la barra de tareas (el ancla, mientras está escondida) o una notificación. Salir: menú o bandeja.
- **Cerrar al perder el foco** (`ui.closeOnBlur`) se mantiene: esconde la ventana al perder el foco.
- Abrir = `show()` + foco (a pedido de una persona: el mismo `forceForeground` que hoy). Esconder = `hide()`; Windows le devuelve el foco a la ventana anterior.

## La isla

- Solo el pueblo y el margen de los tooltips: el rect de la ventana y el recorte ya no reservan el panel.
- Sigue transparente, click-through por píxel, nunca enfocable salvo menús y renombrar (`withFocus`).
- Desaparecen: lado del panel, `over`/`hside`, agarres del panel, `panelFit`/`panelAuto`, plegado automático, unión de recortes del panel, la cortina (`wipe`) y el foco alternado para escribir en el panel.

## Isla mini: sale

`layout.collapsed` y la tira suelta en el borde se borran; la reemplaza el modo sin aldea. Un `aldea.json` con `collapsed: true` arranca con el pueblo visible.

## Modo sin aldea (fase 2)

`ui.town: false`: no se abre la ventana de la isla y la escena no corre. La terminal es la app. Avisos: badge y bandeja como hoy.

## Fases

1. Ventana de la terminal + isla sin panel + isla mini fuera. Tests unitarios y fases AUTO actualizados. Prueba en la notebook.
2. Modo sin aldea.
3. Prueba con mouse real de Facu (arrastre, Snap, dos monitores) y release.
