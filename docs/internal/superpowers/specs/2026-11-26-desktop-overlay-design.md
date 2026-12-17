# Aldea: overlay de escritorio (diseño, 2026-11-26)

Cambio aprobado por el autor: Aldea deja de ser una ventana con marco y pasa a ser un **juego de escritorio** como el juego de referencia: una isla flotante pegada a la barra de tareas, transparente alrededor, con un panel de terminal opaco que crece desde la isla. El tamaño de la isla lo elige el usuario (hasta pantalla completa) y la aldea se genera para llenarlo. Además se distribuye en público (sección 14).

Reemplaza de `2026-11-25-aldea-design.md`: la fila "Layout" de §1, el divisor y "arriba/abajo" de §4.1, "Barra de tareas" de §4.3, "Arranque" de §4.4 y `layout` de §5. Todo lo demás sigue igual (estados, reducer, atajos dentro del panel, PTY, hooks).

Fuente de las lecciones de Windows: `el CLAUDE.md del juego de referencia` ("Requisitos técnicos", "Helper nativo", "Regla de ubicación de la ventana") y su `docs/native-helper.md`.

**Nombre del producto (el autor, 2026-11-26): Villagent.** `appId` `ar.facu.villagent`, repo futuro `facuga7van/villagent`. Todo lo que ve el usuario dice "Villagent"; "Aldea" queda como nombre interno del código y de este documento (donde acá dice "Aldea" como producto, es Villagent).

El autor delegó las decisiones de UX: están tomadas acá, cada una con su porqué (resumen en §16). Solo quedan abiertas las que no son de UX (§17).

## 1. Boceto

Monitor vertical (el del autor), barra abajo, isla "Normal":

```
┌────────────────┐
│  escritorio    │  rect de la ventana (fijo) = isla + panel máximo
│┌──────────────┐│
││grupo·term  × ││  panel OPACO, ancho completo,
││              ││  alto hasta (área útil − isla − 8)
││   terminal   ││  borde de arriba = agarre para cambiar el alto
││              ││
││ tira  ● ! ✓ 2││  la tira queda del lado de la isla
│└──────────────┘│
│   ▓▓▓  ▓▓▓▓    │  isla: lo que no es isla es transparente
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │  y deja pasar el click
├────────────────┤
│ barra de tareas│
└────────────────┘
```

Monitor apaisado, barra abajo, isla "Normal":

```
┌──────────────────────────────────────────────┐
│   escritorio (click-through)                 │
│          ┌────────────────────┐              │
│          │grupo·term        × │  panel: 960 px de ancho (≈115 columnas),
│          │      terminal      │  alto ≤ 800 px, centrado sobre la isla
│          │ tira     ● ! ✓   2 │  y corrido lo justo para no salirse
│          └────────────────────┘              │
│            ▓▓▓▓▓▓ isla ▓▓▓▓▓▓                │
├──────────────────────────────────────────────┤
│ barra de tareas                              │
└──────────────────────────────────────────────┘
```

Isla a pantalla completa (monitor apaisado dedicado): ventana normal, panel encima anclado a la derecha:

```
┌──────────────────────────────┬───────────────┐
│ ▓▓ aldea llenando todo ▓▓▓▓▓ │grupo·term   × │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │               │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │   terminal    │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │ tira  ● ! ✓ 2 │
├──────────────────────────────┴───────────────┤
│ barra de tareas (Aldea tiene su botón acá)   │
└──────────────────────────────────────────────┘
```

Barra arriba: isla pegada arriba, panel hacia abajo, agarre en el borde de abajo y la tira arriba, al lado de la isla. **La barra de título queda siempre arriba del panel**, sea cual sea el borde: no se espeja (decisión de UX en la revisión de la Tarea 26c; antes decía "todo espejado"). Barra a un costado u oculta: borde inferior del monitor.

## 2. Modelo de ventana

**UNA ventana transparente de tamaño fijo** (isla + panel máximo, por monitor), como el juego de referencia. No cambia de tamaño al abrir o cerrar el panel: cambia qué zona toma el mouse. Solo se re-arma cuando el usuario cambia el tamaño de la isla, la mueve de monitor o cambian los monitores.

**El escenario (2026-11-28, spec de suavidad §3.3).** La ventana es el área útil del monitor de la isla y el recorte (`setShape`) es el contenido: isla, panel y margen del tooltip, igual que antes. Así un preajuste, el tamaño a medida, el crecimiento, el panel que cambia de lado y el arrastre dentro del monitor no llaman nunca a `setBounds` (ni el salto de un frame con el diseño viejo en el rect nuevo, §3.2 de esa spec): el renderer los anima por CSS y el recorte es la unión del antes y el después hasta que aterrizan (≤ 420 ms), después exactamente el de siempre. Arrastrar dentro del monitor mueve la página, no la ventana (1:1, píxeles de dispositivo enteros); si el cursor sale del monitor, la ventana vuelve a ser el rect justo de isla + panel y se la lleva como antes, y al soltar se re-arma en el monitor nuevo. Todo cambio de rect (otro monitor, entrar o salir del modo ventana) pasa detrás de un velo de opacidad hasta que el renderer avisa que ya dibujó (`staged`, o 500 ms). Con la barra de tareas auto-oculta la ventana queda 1 DIP más corta que el monitor (Windows no la toma por pantalla completa). Compuerta medida en la PC del autor: el mismo costo en reposo (renderer ~0.1 %, GPU de DWM 1.97 % contra 2.03 % sin escenario y 1.47 % sin Villagent), los mismos estilos de ventana (nada en alt-tab, la barra ni el orden de foco) y la zona muerta de un renderer colgado es el recorte, nunca el área útil. Desde el 2026-12-17 está apagado por defecto (`ALDEA_STAGE=1` lo prende): una ventana transparente del tamaño de un monitor de 60 Hz junto a uno de 144 Hz es lo más probable que dispare, de lo que controlamos, el congelamiento de NVIDIA al minimizar la terminal (feedback F23; mitigación sin confirmar).

| | Una ventana (elegida) | Dos ventanas (isla + panel) |
|---|---|---|
| Código | El renderer queda entero: un documento, un modelo, menús y renombrar como hoy | Dos renderers: sincronizar el modelo por main, rutear acciones, +60-80 MB |
| Foco | Hay que alternar `setFocusable` en runtime | Gratis: isla nunca enfocable, panel normal |
| Terminal | xterm WebGL dentro de una ventana transparente (el texto puede perder ClearType) | Ventana opaca: sin dudas |
| Si el click-through se traba | Zona muerta de hasta todo el rect de la ventana | Solo el rect de la isla |
| Tooltip, menú, guías de arrastre | Tienen lugar (la ventana ya reserva el panel) | Tooltip recortado en la ventana de la isla |
| Parpadeo al abrir | Ninguno (no hay resize) | Ninguno |

La ventana tiene **dos modos**, según el tamaño de la isla (§5):

| | Modo overlay (Chica, Normal, Grande, a medida) | Modo ventana (Pantalla completa) |
|---|---|---|
| Siempre arriba | Sí | No |
| Click-through | Sí, por píxel | Sí, por píxel: alrededor de la isla no se dibuja nada (decisión del autor, stream u) |
| Enfocable | Solo a pedido (§7) | Sí, como cualquier app |
| Barra de tareas y Alt+Tab | No | Sí |
| Se puede minimizar | No | Sí |
| Ocultar en pantalla completa ajena | Sí | No hace falta (el juego la tapa) |

Opciones base: `transparent`, `frame: false`, `backgroundColor: '#00000000'`, `resizable/maximizable/minimizable/fullscreenable: false`, `hasShadow: false`, `show: false` + `showInactive()`. `backgroundThrottling: false` sigue (las terminales ocultas tienen que seguir leyendo). El modo se cambia con los setters (`setAlwaysOnTop`, `setSkipTaskbar`, `setFocusable`, `setIgnoreMouseEvents`): no se recrea la ventana (se perderían los buffers de xterm). Dos trampas de Electron en Windows, vistas en su código: `setFocusable(true)` vuelve a poner el botón en la barra de tareas (hay que llamar `setSkipTaskbar(true)` después, siempre), y `skipTaskbar` no saca la ventana de Alt+Tab (si aparece, se alterna `WS_EX_TOOLWINDOW` por modo con `koffi`).

**La Tarea 20b es una compuerta.** Valida en vivo: transparencia, click-through, nitidez del texto de xterm WebGL, el alternado de foco y el cambio de modo ida y vuelta. Si falla el texto o el foco, el plan B es dos ventanas (panel opaco y enfocable aparte) y se decide ahí, antes de construir encima.

Protección contra la zona muerta: main arranca en "ignorar mouse" y vuelve a eso ante `unresponsive`, `render-process-gone` y cada recarga. Si `setShape` anda bien con transparencia (se prueba en la Tarea 20b), además se recorta la ventana a isla + panel abierto, actualizando solo al abrir/cerrar (lección del juego de referencia: `SetWindowRgn` parpadea si se actualiza seguido).

## 3. Click-through (modo overlay y pantalla completa)

La misma regla rige en pantalla completa (modo ventana): la ventana sigue enfocable, en la barra de tareas y sin siempre-arriba, y además deja pasar los clicks donde no hay nada dibujado. `WS_EX_TRANSPARENT` solo cambia el hit-test del mouse, no el teclado ni la activación. La excepción es `ui.windowMode` (el respaldo sin transparencia, Tarea 33a): opaca y sin click-through.

`win.setIgnoreMouseEvents(true, { forward: true })` por defecto. Con `forward`, Chromium sigue recibiendo `mousemove`; el renderer decide y avisa a main solo cuando cambia.

Regla de decisión (`hit.js`), en este orden:

1. Arrastre en curso (mover la isla, agarre del panel, ajustar tamaño) → interactivo siempre.
2. `document.elementFromPoint`: dentro del panel abierto, la tira, el marco de ajuste o un cuadro de renombrar → interactivo.
3. Sobre el canvas → `scene.hit(x, y)`: aldeano, edificio, cartel o suelo de la isla → interactivo; **`null` = nada acá** → pasa de largo.
4. Cualquier otra cosa → pasa de largo.

La silueta sale de una máscara de 1 bit que se arma una vez al hornear el suelo (alfa > 0), no de leer el canvas en cada movimiento.

| Caso borde | Qué se hace |
|---|---|
| El mouse está quieto y un aldeano camina hasta quedar debajo | Se re-evalúa el último punto conocido en cada frame en que algo se movió |
| Abrir/cerrar el panel con el mouse quieto | Se re-evalúa al cambiar |
| Arrastre rápido que saca el cursor de la ventana | Captura de puntero + regla 1; main mueve la ventana leyendo `screen.getCursorScreenPoint()` |
| Renderer colgado o recargado | Main vuelve a "ignorar" (§2) |
| El hilo principal se frena (un diálogo sincrónico) | Windows saca en silencio el gancho de mouse del que depende `forward`. Por eso los diálogos son siempre asíncronos, y se rearma ("ignorar" sin y con `forward`) después de cada diálogo, al volver de suspensión y al volver a mostrarse |
| Ventana elevada en foco (Administrador de tareas, un instalador) | `forward` deja de andar mientras dure (UIPI, documentado por Electron): la isla no responde al mouse hasta que cambia el foco. El atajo global sigue andando. Se acepta |
| Toque o lápiz sin `mousemove` previo | El primer toque puede pasar de largo. Se acepta |

Nunca `-webkit-app-region: drag`: en Windows se come el click, el click derecho y el hit-test.

## 4. Ubicación

Módulo puro `placement.js` (port de `ScreenPlacement` del juego de referencia), todo en DIP:

- **Lado de la barra**: `display.bounds` contra `display.workArea`. Abajo → imán abajo. Arriba → imán arriba. Costados u oculta (área útil = monitor) → borde inferior.
- **Por defecto**: monitor principal, pegada a la barra, centrada, tamaño Normal. Sin supuestos sobre los monitores de nadie.
- **Arrastrar**: desde cualquier punto libre del suelo de la isla o desde la barra de título del panel (umbral de 4 px para distinguirlo de un click); isla y panel se mueven juntos. Sin imán (feedback F2, 2026-12-01): al soltar queda exactamente donde se soltó, acotada al área útil, sin moverse un píxel. Soltada tocando o pasando el borde de la barra de ese monitor queda pegada (`docked`: sigue en ese borde si cambia el tamaño), que es donde la deja el acotado; no hay línea guía ni resorte. La ventana sigue al cursor a ritmo de pantalla: un paso por cada frame en que el puntero se movió (el `rAF` del renderer), nunca un timer de 16 ms que a 144 Hz da dos pasos en un frame y ninguno en el siguiente (spec de suavidad §5.1). Main solo revisa el botón cada 100 ms como red de seguridad.
- **Sin arrastrar**: menú de la isla "Mover a ▸" con la lista de monitores (sirve también en pantalla completa) y "Volver al lugar por defecto" (por si quedó en un lugar incómodo).
- Durante el arrastre la ventana solo cambia de posición (`setPosition`); el rect completo, con su tamaño para el monitor nuevo, se aplica al soltar. Redimensionar en cada paso pelea con el ajuste de DPI de Windows al cruzar de monitor.
- **Regla de la ventana** (`window_offset` del juego de referencia): la isla se ubica sola; después la ventana se arma alrededor sin moverla y entera dentro del área útil.
- **Se guarda por monitor** (solo ante acciones del usuario): posición relativa al área útil, `docked`, tamaño de la isla y alto del panel. Cada monitor recuerda lo suyo: llevar la isla al apaisado no pisa lo del vertical. Clave = `id` del display, con sus `bounds` como respaldo.
- **Reconciliar** en `display-added`, `display-removed` y `display-metrics-changed` (Electron sí avisa; el juego de referencia tenía que sondear cada 2 s): pegada → sigue pegada al borde nuevo; suelta → se acota; su monitor ya no existe → al principal con lo guardado para ese, o el defecto. Reconciliar no guarda: si el monitor vuelve, la isla vuelve.
- **DPI**: Electron ya es per-monitor v2, no hace falta el override de AppCompat del juego de referencia. Riesgo conocido: `setBounds` entre monitores con distinto escalado puede cambiar el tamaño; siempre se pasa el rect completo, se lee `getBounds()` y se re-aplica si difiere (máx. 2 veces).

## 5. Tamaño de la isla

El usuario elige el tamaño; la aldea se genera para llenarlo.

**Preajustes** (menú de la isla "Tamaño ▸" y Opciones), como fracción del área útil:

| | Vertical (ancho × alto) | Apaisado (ancho × alto) |
|---|---|---|
| Chica | 100 % × 30 % | 40 % × 28 % |
| **Normal** (defecto) | 100 % × 40 % | 56 % × 35 % |
| Grande | 100 % × 55 % | 80 % × 50 % |
| Pantalla completa | toda el área útil, modo ventana (§6) | ídem |

El generador tiene dos perfiles: **bajo** desde 176 px lógicos de alto (su mínimo) y **profundo** desde 240 (el de los mockups de 360 x 251). Normal en vertical y Grande llegan al profundo; Normal en apaisado es el bajo a propósito (un tercio de la pantalla, no la mitad); Chica puede quedar en el bajo.

Un preajuste nunca queda por debajo de lo que la aldea necesita a la escala mínima legible: en una notebook de 1366x768 la caja se agranda hasta ese mínimo. Esa escala mínima (`floorScale`) es el menor `S` con el que el aldeano mide **al menos 24 px lógicos**, aunque quede por debajo del rango de abajo (nunca por encima de su menor candidato). Así un 1920x1080 apaisado al 125 % o al 150 % deja Normal en un 35 % del alto a `S = 2` (aldeanos de 28,8 y 24 px lógicos), en vez de agrandar Chica y Normal hasta el 52 %: un tercio, no la mitad. Al 150 % Chica y Normal quedan iguales (las dos en el mínimo). Ese mínimo lo calcula el generador en el renderer y se lo informa a main cada vez que cambian los grupos o las terminales: **agregar un grupo puede agrandar la ventana.**

**A medida**, de dos maneras que hacen lo mismo:

- **Directa**: con el mouse quieto 150 ms sobre un borde libre de la caja de la isla (franja de 6 px) aparece el agarre de píxeles y el cursor de redimensionar. La espera es para que un click que pasa por ahí hacia el escritorio no se lo coma la isla.
- **Por menú**: "Ajustar tamaño" deja a la vista el marco entero con sus agarres hasta Enter, Esc o un click afuera. Es el camino que se descubre solo.

En las dos se mueve solo una línea guía y el tamaño se aplica **al soltar** (como el divisor de hoy). La guía se imanta a los preajustes y a los bordes del área útil (12 px) y una placa de píxeles dice qué se va a aplicar ("Normal", "Pantalla completa", "62 %"). `Ctrl+rueda` sobre la isla pasa al preajuste siguiente o anterior (como el juego de referencia).

**Escala** (`pickScale`, pura): entero `S` de píxeles físicos por píxel de arte, elegido para que los aldeanos se lean, no para llenar.

- Rango objetivo del alto del aldeano en pantalla: **32-56 px lógicos** (× el factor DPI del monitor = px físicos). Opción "Tamaño de los aldeanos" lo corre: chico 24-40, normal 32-56, grande 48-80.
- Entre los `S` del rango se toma el **mayor** con el que la aldea actual entra sin compactar (`minWidth` / `minHeight` del generador); si ninguno, el menor del rango; si ni ese entra, se baja hasta 1; si tampoco, queda solo la tira.
- Área lógica = caja de la isla en px físicos ÷ `S`. El generador llena esa área (`layout(groups, counts, w, h, …)`).
- El alto del aldeano sale del manifest (`human.figureH`, 18 px de arte: el aldeano dibujado mide 16-19 según el pelo), nunca de una constante.

Ejemplos (aldeano de 18 px de arte): vertical 1080 px al 125 %, Normal → único candidato 3 → 360 x 248 lógicos, casi los 360 x 251 de los mockups. Apaisado 1920x1080 al 100 % → candidatos 2 y 3: Normal entra a 2 (537 x 180, perfil bajo) y pantalla completa a 3 (640 x 344).

La escena recibe su caja y se dibuja adentro; ya no depende de `villageHeight` ni del divisor. La lógica de "muy bajo" se conserva.

## 6. Isla a pantalla completa

**Deja de ser overlay y pasa a ser una ventana normal** que ocupa el área útil del monitor: no es siempre-arriba, es enfocable, tiene botón en la barra de tareas y está en Alt+Tab. Es automático: no hay opción.

Por qué:

- Siempre-arriba y opaca a pantalla completa deja el monitor inutilizable.
- "Fondo de pantalla" (detrás de todo) exige colgarse de ventanas internas del shell (`WorkerW`), que se rompe entre versiones de Windows, y queda tapada por cualquier ventana maximizada.
- El caso real es un monitor dedicado a la aldea: ahí una ventana normal es exactamente lo esperado, y si otra app la tapa, se vuelve con la barra de tareas, Alt+Tab o el atajo.

En este modo vuelven las señales de barra de tareas que ya existen en el código (`flashFrame` y el contador sobre el ícono). **Alrededor de la isla no se dibuja nada** (decisión del autor, 2026-11-27: "yo quería que sea transparente el fondo"; reemplaza al pasto y después al mar del pack que la rodeaban): la isla flota sobre el escritorio igual que en los tamaños en caja, en el mismo lugar y a la misma escala, y los clicks sobre lo transparente pasan a lo que está detrás (§3). La isla y el panel toman el mouse. Con `ui.windowMode` (el respaldo sin transparencia) la ventana sigue opaca y sin click-through.

**Panel sobre la isla.** Regla única para cualquier tamaño: si del lado libre de la isla hay al menos 320 px, el panel va **al lado** de la isla (bocetos 1 y 2). Si no hay (pantalla completa, o una isla a medida enorme), el panel va **encima de la isla, opaco y anclado a un lado**:

- Apaisado: columna a la derecha, alto completo, ancho `min(960, 50 % del ancho)`. El agarre es su borde izquierdo.
- Vertical: bloque arriba, ancho completo, alto hasta toda la isla (feedback F4, 2026-12-01; antes el 70 %). El agarre es su borde de abajo. Por defecto (sin redimensionar) baja hasta dejar el pueblo entero a la escala mínima (stream r), nunca por debajo de 12 filas.

Por qué anclado y no un cajón que empuja: re-generar la aldea en el espacio que queda la haría saltar de lugar en cada apertura; taparla en parte no mueve nada y la tira del panel sigue mostrando a todos (incluidos los que quedaron debajo). Se despliega desde su borde anclado, igual que el otro (§7).

**La terminal siempre gana** (decisión del dueño, 2026-11-27, stream v): Villagent tiene algo de juego, pero su meta es la productividad. Los tamaños por defecto dejan el pueblo entero, pero el usuario **siempre** puede agrandar la terminal hasta el máximo del panel aunque tape parte del pueblo. El pueblo cede: la escena se queda con el rectángulo libre que deja el panel (`sceneBox`, el mayor de los cuatro lados) y, si el pueblo no entra ahí ni a la escala mínima, se muestra **recortado** y se recorre a mano (§7, "Pueblo recortado").

## 7. El panel

- **Abrir**: click en un aldeano, atajo global, click en el ícono de bandeja, o cualquier acción que termina en una terminal. Abrir es mostrar: no hay reflow, no dispara resize de PTY y no mueve el scroll. Única excepción: la primera vez que se crea el contexto WebGL se reajusta una vez si la medida vieja (hecha con el renderer DOM, con el panel cerrado) no coincide; solo manda resize si las columnas o filas cambian de verdad. Meta < 50 ms, como cambiar de terminal.
- **Tamaño al lado de la isla**:

| Orientación | Ancho | Alto por defecto | Alto máximo (`panelMax`) |
|---|---|---|---|
| Vertical (alto útil > ancho útil), Chica, Normal y Grande | todo el ancho útil | alto útil − isla − 8 (el pueblo entero) | alto útil − 28 (la fila de la barra), **sobre la isla** (F4; antes el 70 %) |
| Apaisado | `min(ancho útil, max(isla, 960))` | el máximo | arriba o abajo `min(alto útil − isla − 8, 800)`; al costado, todo el alto útil (F4; antes 800) |

  Mínimo 160 px. Lo elegido se guarda por monitor y por tipo de isla (`panel` para los tamaños en caja, `panelFull` para pantalla completa), como fracción del máximo, con `fit: false` (un tamaño elegido). Sin `fit: false` y con fracción 1, el alto es el **automático**: el que deja el pueblo entero (vertical Normal y Grande: el lugar al lado de la isla; vertical pantalla completa: §6). 960 px ≈ 115 columnas: más ancho cansa de leer, pero quien quiera más lo estira.
  - **Vertical Normal y Grande (stream v):** el 70 % llegaría a la isla, así que el panel queda anclado al borde lejano del área útil (arriba con la barra de tareas abajo, abajo con la barra arriba), como el de pantalla completa, con el agarre en su borde **interno**, el que da a la isla. Por defecto mide lo mismo que antes y no toca la isla; arrastrando el agarre hacia la isla crece sobre ella hasta todo el alto útil menos la fila de la barra (F4, 2026-12-01: la terminal puede taparlo todo; antes el 70 %). Un tamaño elegido más chico que el automático queda pegado al borde lejano (antes quedaba pegado a la isla). Chica también: con el tope nuevo su máximo pasa el lugar de al lado.
  - **La aldea se oculta sola (F5, 2026-12-01):** al soltar el agarre, si el panel tapa 2/3 o más de la isla, main la oculta (`layout.collapsed`, lo mismo que `Ctrl+Shift+H`) y anota `layout.autoCollapsed`; si al soltar tapa 1/2 o menos, la vuelve a mostrar, solo si la ocultó él (la franja entre 1/2 y 2/3 evita que titile). Se mide con la aldea mostrada. Un `Ctrl+Shift+H` a mano borra la marca: lo que eligió el usuario no se pisa. No pasa en modo ventana ni en pantalla completa. `autoCollapsed` es de main: el renderer no puede escribirlo; se entera por el evento `layout`.
  - **Apaisado (Chica, Normal, Grande, pantalla completa):** el agarre ya llega a su `panelMax`; no cambió. En Grande ese máximo lo limita el lado libre (760 px en 1080p contra los 960 de pantalla completa): taparlo es una decisión pendiente del dueño.
- **Cambiar el tamaño**: arrastrando el borde opuesto a la isla (alto; el de adentro cuando va encima) o un borde lateral (ancho, en apaisado). El borde sigue al puntero en vivo (lo que se ve es lo que queda); xterm conserva sus columnas y filas hasta soltar y una placa sobre el borde dice cuántas va a tener. Un solo resize de PTY al soltar, y la escena no se re-hornea mientras se arrastra. Esc o perder el foco lo devuelven deslizándose a donde estaba. **El agarre siempre llega al máximo**, aunque eso recorte el pueblo. A 12 px o menos del alto automático, al soltar se desliza hasta él y lo vuelve a dejar automático (el pueblo entero otra vez). Doble click en el agarre alterna entre el máximo y el último tamaño elegido (o el automático, si estaba en él), deslizando el borde (180 ms).
- **Pueblo recortado** (stream v): cuando la escena no muestra el pueblo entero (el ajuste `pan` de la escalera: ni recortando el prado entra a la escala mínima), el usuario lo recorre con el mouse para encontrar la terminal que busca y la abre con un click en su aldeano, como siempre.
  - **Arrastre:** apretar sobre el suelo del pueblo y arrastrar mueve la vista. Si el pueblo entra entero, el mismo arrastre sigue moviendo la ventana de la isla, como antes. La barra de título siempre mueve la ventana. Menos de 4 px es un click (`hit.js`). Sobre un aldeano, una casa o un cartel no se arrastra: es un click. El suelo muestra el cursor de agarrar mientras el pueblo está recortado.
  - **Rueda:** con el puntero sobre un pueblo recortado, la rueda lo mueve arriba y abajo y `Shift`+rueda de costado. Si un eje no tiene lugar, la rueda mueve el otro. Cada muesca del mouse son 24 px lógicos con un resorte corto (las muescas se suman en un solo destino); un touchpad de precisión mueve 1:1 con sus deltas, sin resorte.
  - **Inercia:** soltar el arrastre con impulso deja que la vista siga un poco y frene sola (la velocidad cae con `exp(-t/0.22 s)`, tope 1500 px lógicos/s). Un arrastre que se detuvo antes de soltar no sigue. Los bordes son duros: sin rebote (pasado el borde no hay nada).
  - **Límites:** la vista nunca pasa los bordes del pueblo y se mueve de a píxeles lógicos enteros a la escala actual (una sola grilla, nunca un subpíxel). Un eje donde el pueblo es más angosto que la vista queda centrado.
  - **Cuánto dura:** un paneo a mano se queda donde lo dejó el usuario (también ante cambios de estado o un nuevo tamaño, ajustado a los bordes) hasta que cambia la terminal activa. Ahí vuelve el seguimiento automático: la vista va hasta el barrio de la activa con un resorte suave (~250 ms para 50 px lógicos), siempre en px lógicos enteros y a ritmo de pantalla. Si el aldeano de la nueva activa queda fuera de la vista (por ejemplo, al clickear su marca en la tira), la vista va hasta él. Con el pueblo entero otra vez (el panel cerrado) el paneo a mano se olvida.
  - **Foco:** paneo y rueda nunca piden el foco. El teclado sigue en xterm y nunca se le saca el foco a otra app en modo overlay (la ventana no es enfocable). En pantalla completa la ventana es una app normal: Windows la activa con cualquier click sobre ella, como antes.
- **Adentro**: arriba de todo, siempre, la barra de título (`grupo · etiqueta · cwd · estado`, silencio, botón **≡** con el menú de Aldea, **botón ×**; todo en pixel art); después la terminal; la tira va del lado de la isla (abajo con el panel arriba de la isla; arriba, justo debajo de la barra de título, con el panel abajo). El agarre es el borde opuesto a la isla (el de adentro cuando va encima). Solo se mueven la tira y el agarre: la barra de título nunca, porque es donde se busca el ×, el ≡ y de donde se arrastra cualquier ventana. El ≡ existe para que Opciones y "Nuevo grupo" no dependan de descubrir el click derecho ni de encontrar el ícono de bandeja.
- **Apertura**: el panel sale de la isla como un cajón (180 ms, curva de salida): el contenido queda quieto y solo avanza el borde, con su línea de 1 px, siempre en `--px` enteros. Es una cortina por `transform` (la caja de `#panel` contra `#panel-in`), así que corre en el compositor y no pierde frames aunque Claude esté escupiendo texto. El teclado ya está en la terminal desde el primer frame: se puede escribir mientras termina. No se redimensiona nada (cero resize de PTY). Reabrir a mitad de un cierre vuelve desde donde está.
- **Cierre**: se repliega hacia la isla en 120 ms. Desde el primer frame los clicks pasan a la app de abajo y el teclado vuelve a la app que lo tenía; el contexto WebGL se suelta al terminar (pinta mientras se va) y recién ahí el recorte de la ventana deja de incluir el panel. Con movimiento reducido, abrir y cerrar son instantáneos.
- **La tira sigue existiendo**: es el resumen exacto (nombres, números, estados por forma, contador) y el ancla de renombrar. Se ve con el panel abierto y es, sola, la "isla mini". Con el panel cerrado y la isla visible se oculta: la isla ya dice lo mismo.
- **Isla mini** (`Ctrl+Shift+H`, menú de la isla): reemplaza a "colapsar". Queda solo la tira, opaca, pegada a la barra; se arrastra y se imanta igual que la isla. Click en una marca abre el panel; doble click en la tira vuelve a la isla. Para cuando la isla tapa algo que hace falta ver. Al plegarse, el pueblo se hunde por su borde de la barra (220 ms) mientras la tira sale de ese mismo borde (140 ms desde los 80 ms); al volver, la tira se mete en el borde (100 ms) y después el pueblo sube desde ahí (260 ms). Con movimiento reducido, cambio instantáneo.
- **Cerrado**: `visibility: hidden` (no `display: none`): xterm puede medir y no hay reflow al abrir. Se suelta el contexto WebGL y se recrea al abrir.

### Regla de cierre

**Esc nunca cierra: es de Claude.** El panel se cierra solo por una acción explícita:

1. El atajo global, con Aldea en foco.
2. Click en el aldeano activo (o su marca en la tira), con Aldea en foco.
3. El botón × de la barra de título.

**Perder el foco NO lo cierra.** Leer una terminal mientras se escribe en otra app es un uso central: el panel queda visible, encima, y deja de ser enfocable (un click en la isla no le saca el foco a la otra app). Un click dentro del panel o en un aldeano trae el foco de vuelta. Con el panel abierto pero sin foco, los puntos 1 y 2 **enfocan** en vez de cerrar: nunca se cierra algo que se estaba mirando por querer escribir en él.

Si Claude termina en la terminal que se está leyendo sin foco, queda `listo, sin ver` y suena suave: no se puede saber si alguien mira.

Quien prefiera el estilo "asomarse y seguir" tiene en Opciones "Cerrar el panel al perder el foco" (apagado por defecto).

## 8. Teclado y foco

La regla "el teclado queda SIEMPRE en la terminal" (§4.1 del diseño v1) pasa a: **nunca se le saca el foco a la app de abajo; el foco va a la terminal solo cuando el usuario lo pide.** (En modo ventana rige la regla vieja: es una app normal.)

- Overlay: ventana `focusable: false` por defecto. Abrir el panel (o click adentro): `setFocusable(true)` + `focus()` + `term.focus()`. Al perder el foco (`blur`): `setFocusable(false)`. Al cerrar: `setFocusable(false)` y se le devuelve el foco a la app anterior de forma explícita: Windows no lo hace solo, así que antes de tomar el foco se guarda la ventana en primer plano (`GetForegroundWindow`, por `koffi`) y al cerrar se la restaura (`SetForegroundWindow`). Lo mismo después de un menú o un diálogo.
- Diálogos y menús nativos (carpeta, confirmar, menú contextual) pasan por un mismo ayudante que toma el foco antes y lo restaura después.
- **Atajo global** (`globalShortcut`), uno solo: "traer Aldea". Por defecto **`Ctrl+Shift+Space`**: una mano, no lo usa Claude Code ni Windows (sí Excel y VS Code, para funciones poco usadas: el tip de primera vez avisa que se puede cambiar), y evita `Ctrl+Alt+…` (en teclado español es AltGr: se dispararía al escribir `@` o `#`). Se cambia en Opciones; si otro programa lo tiene, se avisa ahí.

| Estado | Qué hace el atajo |
|---|---|
| Oculta desde la bandeja | La muestra y sigue |
| Panel cerrado | Lo abre en el próximo que te necesita; si no hay, en la última activa |
| Panel abierto sin foco | Le da el foco (y salta al próximo que te necesita, si hay) |
| Panel abierto con foco | Lo cierra |

  Un solo atajo porque, una vez adentro, `Ctrl+Shift+A` ya recorre a los que esperan. Si al arrancar el atajo está ocupado por otro programa, la isla lo dice una vez con una placa (no solo en Opciones).
- **Dentro del panel el mapa de §4.2 no cambia**: `Ctrl+1..9`, `Ctrl+Tab`, `Ctrl+Shift+A/N/O/W/M`, y todo lo demás (Esc incluido) va al PTY. `Ctrl+Shift+H` = isla mini. `Menu.setApplicationMenu(null)` sigue.
- **Nuevo, para usar Aldea sin mouse**: `Ctrl+Shift+E` abre el menú de la terminal activa (renombrar, mover, reiniciar, cerrar) y `Ctrl+Shift+,` abre Opciones. `Ctrl+rueda` sobre la terminal cambia el tamaño de letra (un resize de PTY al terminar de girar).
- El reducer no cambia: "ventana en foco" sigue siendo `win.isFocused()`.

## 9. Señales sin botón en la barra de tareas

En modo overlay no hay `flashFrame`, ni contador sobre el ícono, ni título. Quedan:

- **La isla**: `!` y `✓` sobre el aldeano (opacos y con contorno: se leen sobre cualquier escritorio). Es la señal principal.
- **Sonido**: sin cambios (campana / suave, anti-rebote), ahora con volumen.
- **Bandeja**: ícono con el contador (se reusa el dibujo de `badge.js`) y tooltip `Villagent · 2 pendientes`. Es secundaria: Windows 11 esconde los íconos nuevos en el desborde "^".
- **Tira**: contador y marcas, con el panel abierto o en isla mini.

- **Notificación de Windows** (`Notification` de Electron, gratis y nativa) solo para `attn` y solo cuando la isla no se ve (oculta desde la bandeja). Click en la notificación = ir a esa terminal. Se apaga en Opciones. En el portable y corriendo desde el código no hay acceso en el menú Inicio y Windows no muestra la notificación: ahí se usa el globo del ícono de bandeja.

Oculta por una app en pantalla completa queda **solo el sonido, y suena**: es el único canal para saber que Claude espera (Windows ya retiene las notificaciones durante un juego). Quien no quiera que suene sobre un juego o una película tiene "Silenciar mientras hay algo en pantalla completa" en Opciones (apagado por defecto).

Respuesta al mouse en la isla, toda en recursos de pixel art: contorno claro de 1 px al pasar sobre un aldeano, 1 px hacia abajo al apretarlo, la isla se desliza hasta la barra y "se asienta" en 2 frames al llegar. Al cambiar de terminal: la línea de la marca activa se desliza de la vieja a la nueva en la tira (140 ms) y el puntero blanco cae sobre el aldeano nuevo (3 frames a 8 fps); el contenido de la terminal cambia de una (< 50 ms). Un "!", ✓ o ✗ que se va sube 1 px un frame y desaparece.

## 10. Ocultar cuando otra app está en pantalla completa

Solo en modo overlay. Electron no tiene API para esto. Comparación:

| Opción | Dependencia | Peso | Notas |
|---|---|---|---|
| **`koffi` (elegida; se instala en la Tarea 20a porque también hace falta para devolver el foco)** | 1 paquete npm, MIT, N-API con binario precompilado | 2.9 MB instalado (1.1 MB el de win32-x64) | En proceso, sin hijos ni pipes. **Verificado**: `koffi` 3.3.8 carga sin recompilar en Electron 45.5.0 (Node 24.22.3) y un sondeo completo cuesta 0.13 ms |
| Helper C# del juego de referencia (`csc` de Windows) | Ninguna de npm | exe de 9 KB, 15 MB de RAM | Ya escrito, pero suma paso de build, proceso hijo, pipes, reinicios y un exe sin firmar más en el instalador |
| PowerShell con `Add-Type` | Ninguna | 40-90 MB de RAM, ~1 s de arranque | Mal visto por antivirus |

Se porta el algoritmo de `helper.cs` tal cual, como predicado puro + sondeo cada 300 ms:

- Hay pantalla completa si `SHQueryUserNotificationState` dice modo presentación, o si la ventana en primer plano (no la nuestra, ni del shell: `Progman`, `WorkerW`, `Shell_TrayWnd`…, ni oculta, minimizada o cloaked) está **en el monitor de la isla** y (estado BUSY/D3D, o su rect cubre todo el monitor y no es una ventana normal maximizada: con barra auto-ocultable esas también lo cubren).
- En otro monitor: la isla sigue a la vista. Sin histéresis.
- Ocultar = soltar el foco si lo tenía + ignorar el mouse + `setOpacity(0)`; volver = `setOpacity(1)` + reafirmar `setAlwaysOnTop` + rearmar. Cuando lo pide la persona (bandeja, Ocultar, el atajo) la opacidad hace una rampa: 100 ms al ocultar (el mouse y el teclado ya se fueron antes del primer paso) y 120 ms al volver (el panel abre mientras aparece). Por pantalla completa ajena es instantáneo. **Nunca `win.hide()`** (cambio de la Tarea 23b, compuerta G12): después de un `hide()` + `showInactive()` Windows le manda `WM_MOUSEACTIVATE` en cada click y Chromium se come el botón izquierdo de una ventana no enfocable. El costo: queda una ventana siempre-arriba invisible y transparente al mouse sobre el juego; si eso le resta rendimiento, además se la saca del monitor mientras está oculta. En modo ventana: minimizar. El estado del panel no se toca y los PTY siguen.
- Opción `hideFullscreen` (por defecto sí). Si `koffi` no carga: la opción queda en gris y la app anda igual.

## 11. Bandeja

Click izquierdo = lo mismo que el atajo global. Menú: Mostrar / Ocultar Aldea · Silenciar · Opciones… · Abrir carpeta de datos · (Actualizar a vX.Y.Z, si hay) · Salir. El ícono (pixel art, 16 y 32 px) tiene cuatro caras: normal, con contador, silenciado y "hay actualización".

Como el ícono puede estar escondido en el desborde, el click derecho sobre el suelo de la isla tiene lo mismo más lo del menú "pasto" de antes: Nuevo grupo · Tamaño ▸ · Ajustar tamaño · Mover a ▸ · Volver al lugar por defecto · Isla mini · Silenciar · Opciones… · Ocultar · Salir. Es el mismo menú que abre el botón ≡. "Aldea arriba/abajo" desaparece (lo decide el lado de la barra).

"Oculta" no se guarda: al abrir, Aldea siempre se ve (si no, con el ícono escondido parecería que no arrancó). Salir confirma una vez si hay terminales trabajando.

## 12. Rendimiento

- El loop de la escena ya dibuja solo si algo cambió. Se mide de nuevo con la ventana transparente (renderer y proceso GPU, 30 s, 10 aldeanos), en Normal y en pantalla completa: renderer < 5 % de un núcleo, GPU < 3 %. Si se pasa, el movimiento baja a 30 fps (perilla ya prevista en §4.5 del diseño v1).
- **Oculta** (bandeja o pantalla completa ajena): escena detenida (0 frames) y sin contexto WebGL. Ya no existe `minimize`: main manda `hidden` / `shown` y la escena se pausa con eso.
- **Panel cerrado**: sin contexto WebGL; las terminales siguen leyendo.
- Sondeo de pantalla completa: 0.13 ms cada 300 ms.
- Las transiciones duran ≤ 300 ms en general y ≤ 200 ms todo lo que está entre la persona y la terminal (abrir, cerrar, cambiar de terminal), y no dejan ningún loop, timer ni `Animation` corriendo al terminar (spec de suavidad, 2026-11-28). Siempre caen en la grilla: un objeto rígido en px de dispositivo enteros, lo de adentro del pueblo en px de arte, el cromo del HUD en `--px`; nunca se escala nada. Al cambiar la escala de los aldeanos el pueblo viejo se disuelve en el nuevo con un tramado ordenado (cada pixel es viejo o nuevo, nunca una mezcla) mientras los dos viajan juntos, del centro del viejo al del nuevo (340 ms, en px de arte de la escala más gruesa), así que siempre se superponen; con la misma escala el pueblo se desliza. Los aprendices que aparecen o se van sin caminar (sin camino a la puerta) saltan 2 frames en su lugar. La guía del marco a medida entra y sale de sus imanes en 60 ms. "Mover a" y el mapa de la tarjeta se desvanecen (80 ms), se re-arman detrás del velo y vuelven (140 ms); un cambio de monitores es solo el velo. Con movimiento reducido (Windows "Efectos de animación" apagado, o la opción de Aldea) todo salta al final en el mismo frame. Ocultar y volver por pantalla completa ajena es instantáneo: nunca se demora sobre un juego.
- Al volver de suspensión (`powerMonitor` `resume`) se reafirman siempre-arriba e "ignorar mouse". Si el renderer se cae, se recarga solo y se le da a cada PTY un empujón de resize para que Claude repinte su pantalla.

## 13. Qué se saca o cambia, y tests

| Cosa | Destino |
|---|---|
| Ventana con marco, restaurar bounds (`bounds.js`) | Fuera. Ubicación y tamaño por monitor (`placement.js`) |
| Divisor | Pasa a ser el agarre del panel (mismo código de guía) |
| Aldea arriba/abajo (`layout.village`) | Fuera. Lo decide el lado de la barra |
| `villageHeight` | Fuera. La isla tiene su tamaño; del panel se guarda el suyo |
| Colapsar (`Ctrl+Shift+H`) | Isla mini |
| Contador en el título | Fuera |
| `flashFrame`, contador sobre el ícono | Solo en modo ventana; en overlay, bandeja + isla + sonido |
| `minimize` / `restore` | `hidden` / `shown` |
| Menú "pasto" | Menú de la isla + bandeja |
| Línea de ayuda del primer arranque | Tarjeta de bienvenida (§14.1) |

Archivos: `main/main.js` (ventana, señales, cierre), `main/bounds.js` + test (se borran), `main/store.js`, `main/patch.js`, `main/menus.js`, `preload.cjs`, `renderer/index.html`, `app.css`, `app.js`, `layout.js`, `terminals.js`, `strip.js`, `badge.js`, `glyphs.js` (`clampVillage`), `menu.js`, `scene/scene.js`, `main/auto.js`. Nuevos: `main/overlay.js`, `main/placement.js`, `main/fullscreen.js`, `main/tray.js`, `renderer/hit.js`.

### Lo que la escena tiene que cambiar (revisión de código)

| # | Problema | Arreglo |
|---|---|---|
| 1 | El frame no se limpiaba: el suelo opaco tapaba lo viejo | `clearRect` en buffer y canvas (ya en curso) |
| 2 | `paintGround` pinta todo el rect con `groundColor` | La forma de la isla sale de `ground` del layout; la escena no rellena nada |
| 3 | Fondos CSS opacos en `#village`, `#scene`, `#scene.tiny` | Transparentes |
| 4 | `hit()` devuelve `'grass'` en todo el canvas | Devuelve `null` fuera de la silueta; el menú "pasto" pasa al suelo de la isla y a la bandeja |
| 5 | Tamaño y ciclo de vida atados a la ventana de terminal | Caja propia (§5); pausa con `hidden` / `shown` |
| 6 | Foco siempre en la terminal | §8 |
| 7 | Tooltip acotado a 4 px del borde de la ventana | La ventana ya reserva el lado del panel: el tooltip va de ese lado (arriba si la isla está abajo) |

### Tests

**El driver AUTO nunca roba el foco ni tapa la pantalla**: en AUTO la ventana no es siempre-arriba, nunca se hace enfocable, no registra el atajo global, no crea ícono de bandeja y no sondea la pantalla completa real (se inyecta, como el `fs=` del juego de referencia). Un chequeo nuevo falla si Aldea llega a ser la ventana en primer plano durante la corrida.

| Automático | Manual (el autor, o la notebook con `schtasks /it` y captura) |
|---|---|
| `placement`: lado de la barra, defecto, imán, acotar, reconciliar, rect de ventana, preajustes, lado del panel (unit) | Click real que atraviesa lo transparente y llega a la ventana de abajo |
| `pickScale` con las tablas de §5 (unit) | Arrastrar entre monitores con distinto escalado; imán |
| Predicado de pantalla completa con los casos del juego de referencia (unit) | Foco real: click en aldeano → escribir; atajo desde otra app; cerrar → vuelve a la app anterior |
| Decisión de hit-test por punto (transparente, aldeano, panel, panel cerrado) y que main la sigue | Alt+Tab, Win+D, escritorios virtuales, menú inicio |
| Abrir/cerrar el panel: 0 resizes de PTY, < 50 ms, `activeElement` = xterm | Juego o video en pantalla completa: se oculta y vuelve |
| Soltar el agarre o el marco de ajuste = un resize | Nitidez al 125 % en el vertical; texto de la terminal |
| Isla mini y oculta: 0 frames | Pantalla completa: botón en la barra, Alt+Tab, vuelta a overlay |
| Captura con alfa: esquina transparente, panel opaco | Ícono de bandeja y su contador |
| Bandeja, atajo y notificación: se prueba el manejador, no el shell | Desenchufar un monitor; barra auto-ocultable |
| El despliegue no demora el foco: se puede escribir en el primer paso | Suspender y volver; matar el renderer a mano |
| i18n: ninguna clave falta en un idioma | Instalar en una PC limpia (sin Claude Code): tarjeta, SmartScreen, actualización |

Chequeos del driver que se reescriben: `focus-divider-release`, los de bounds de la fase 2, `scene-loop-collapsed`, `window-WxH`, `scene-short-window`, `scene-too-short`, `scene-1440x2560`, el menú `grass`, la línea de primer arranque y el badge. Los que comparan textos corren con el idioma fijo en español.

## 14. Distribución

Aldea se publica como proyecto abierto. Windows 10/11 x64.

### 14.1 Usuarios que no son el autor

- Sin supuestos: ni monitores (§4), ni rutas (los datos van a `app.getPath('userData')`; no hay rutas fijas en `src/`), ni idioma, ni configuración de Claude (nunca se toca `~/.claude/settings.json`).
- **Detección de Claude Code** al arrancar y con "Reintentar" (se reusa `which` + `freshPath` de `pty.js`, que relee el PATH del registro: instalarlo no exige reiniciar Aldea): `ok` (`claude.exe`) · `cmd` (solo el `claude.cmd` de npm: hace falta `claude install`) · `missing`.
- **Primer arranque**: la isla aparece en el monitor principal y el panel se abre solo con una tarjeta de bienvenida (reemplaza la línea de ayuda):
  1. Con 2 monitores o más: "¿Dónde va la isla?", un mini mapa de los monitores en píxeles; click en uno la lleva ahí.
  2. Claude Code: encontrado ✓ / falta, con qué hacer, botón a la guía oficial de instalación y "Reintentar".
  3. Botón "Elegir carpeta": crea la primera terminal en el grupo inicial. Sin Claude, ofrece abrir una shell.
- La tarjeta se va al crear la primera terminal. Nadie necesita leer documentación para llegar ahí.
- **Tips de primera vez** (una placa de píxeles junto a la isla, 6 s o un click, una vez en la vida cada uno; "Volver a mostrar los tips" en Opciones): al crear la primera terminal ("Click en un aldeano abre su terminal · Ctrl+Shift+Space desde cualquier app"), en el primer `!` ("Claude espera una respuesta"), al ocultar por primera vez ("Aldea sigue en la bandeja") y tras el primer arrastre ("Click derecho en la isla: tamaño y más").
- A verificar al implementar: versión mínima de Claude Code que soporta hooks `http` (si es menor, se avisa en la tarjeta) y la URL vigente de la guía de instalación.

### 14.2 Opciones (UI mínima, estilo HUD pixel)

Se abre desde la bandeja, el menú de la isla, el botón ≡ o `Ctrl+Shift+,`, y ocupa el lugar de la terminal dentro del panel (como los paneles del juego de referencia). Fuente m5x7, variables de `theme.css`, íconos en la grilla de píxeles.

- Cuatro pestañas: **General** (idioma, atajo global, iniciar con Windows, cerrar al perder el foco, notificaciones) · **Isla** (tamaño, tamaño de los aldeanos, ocultar en pantalla completa, reducir movimiento) · **Sonido** (silenciar, volumen, silenciar en pantalla completa) · **Acerca de** (versión, buscar actualizaciones y novedades, créditos y licencias, el aviso de no afiliación, abrir carpeta de datos, volver a mostrar los tips).
- Todo se aplica en el momento, sin botón "Guardar". El volumen suena al soltarlo; el idioma cambia sin reiniciar; el tamaño se ve en la isla mientras se elige.
- Acá Esc cierra Opciones (no es una terminal). Todo se recorre con Tab y flechas.

`aldea.json` ya no se edita a mano. Esquema (se conservan los contenedores de hoy; lo viejo que sobra se descarta al cargar):

| Clave | Tipo | Por defecto | En Opciones |
|---|---|---|---|
| `ui.language` | `'auto' \| 'es' \| 'en'` | `'auto'` (idioma del sistema; si no es español, inglés) | Idioma |
| `ui.muted` | bool | `false` | Sonido |
| `ui.volume` | 0-100 | `100` | Volumen |
| `ui.hotkey` | acelerador de Electron, o `''` | `'Ctrl+Shift+Space'` | Atajo global (se captura la combinación; avisa si está ocupada) |
| `ui.hideFullscreen` | bool | `true` | Ocultar en pantalla completa |
| `ui.motion` | bool | `true` (`false` = reducido; además se respeta el del sistema) | Reducir movimiento |
| `ui.villagerSize` | `'chico' \| 'normal' \| 'grande'` | `'normal'` | Tamaño de los aldeanos |
| `ui.updates` | bool | `true` | Buscar actualizaciones |
| `ui.fontSize` | 8-32 | `14` | Tamaño de letra (y `Ctrl+rueda`) |
| `ui.closeOnBlur` | bool | `false` | Cerrar el panel al perder el foco |
| `ui.notify` | bool | `true` | Notificaciones de Windows |
| `ui.muteFullscreen` | bool | `false` | Silenciar en pantalla completa |
| `ui.tipsSeen` | lista de ids | `[]` | "Volver a mostrar los tips" la vacía |
| `ui.active`, `ui.recentCwds` | como hoy | | no |
| `layout.collapsed` | bool | `false` | no (isla mini) |
| `layout.display` | clave del monitor actual | `null` = principal | no |
| `layout.places[clave]` | `{ bounds, x, y, docked, preset: 'chica' \| 'normal' \| 'grande' \| 'full' \| null, w, h, panel: { w, h } }` (`w`, `h` solo a medida; `panel` = fracciones 0-1 del máximo) | defecto de §4 | Tamaño de la isla (el del monitor actual) |
| `layout.village`, `villageHeight`, `window` | | | se descartan |

"Iniciar con Windows" también va en Opciones, apagado por defecto. No se guarda: se lee y escribe con `app.getLoginItemSettings` / `setLoginItemSettings`, así el check refleja lo que Windows tiene (lección del juego de referencia).

### 14.3 Idiomas

Una tabla chica `src/shared/i18n.js` (`{ es, en }` + `t(clave, ...args)`), usada por main y renderer. Si falta la clave, `t` devuelve lo que recibió. Maneja plurales ("1 pendiente" / "2 pendientes") y el cambio de idioma se ve sin reiniciar. Un test falla si a un idioma le falta una clave del otro. El español de la UI es neutro (sin voseo ni tuteo: "Elegir carpeta", "Falta Claude Code"): la app es pública.

Textos fijos de hoy a extraer: `app.js` (ayudas, confirmaciones, mensajes de error), `layout.js` ("sin terminal activa", tooltip de silencio), `strip.js` ("pendiente(s)", tooltip), `glyphs.js` (palabras de estado), `menus.js` (todos los rótulos y nombres de colores), `main.js` (diálogo de cierre, errores, "pendientes"), `pty.js` y `groups.js` (errores), `store.js` (nombre del grupo inicial).

Trampa: `RESUME_FAILED` hoy es un texto y se compara por igualdad. Pasa a ser un código que se traduce al mostrarlo. Los nombres de grupo se crean en el idioma del momento y después son datos.

### 14.4 Empaquetado

- **Instalador**: electron-builder NSIS de un click, por usuario (sin admin, sin preguntas), acceso en el menú Inicio (lo necesitan las notificaciones), sin ícono en el escritorio, abre Aldea al terminar. Desinstalar conserva los datos salvo que se marque lo contrario. Además un `.exe` portable para quien no quiera instalar: ese no se actualiza solo ni ofrece "Iniciar con Windows" (lo dice el README). El `appId` (`ar.facu.villagent`) queda congelado antes del primer build publicado.
- **Actualización**: `electron-updater` (MIT) contra GitHub Releases del repo público, el mismo modelo que la app de referencia. Es la **única salida a la red**: solo lectura, sin datos del usuario, sin telemetría, se apaga desde Opciones. Chequea al arrancar y cada 4 h; no baja nada solo (bajar y reiniciar corta las terminales: lo decide el usuario). La bandeja y "Acerca de" muestran "Actualizar a vX.Y.Z" con las novedades de esa versión → baja con progreso → "Reiniciar para actualizar" (confirma si hay terminales trabajando). Al volver, una placa dice "Villagent se actualizó a vX.Y.Z" y las terminales quedan dormidas, listas para retomar. Publicar: el mantenedor corre el build con `GH_TOKEN` local; nunca un token en el repo. Se porta desde el primer día el arreglo de la app de referencia: la versión a ofrecer es la más alta por semver según la API, no el puntero "Latest" de GitHub (que puede quedar atrasado y actualizar de a una versión).
- **Sin firmar** (firmar cuesta plata, presupuesto cero). El README explica el aviso de SmartScreen: "Windows protegió su PC" → "Más información" → "Ejecutar de todas formas", y cómo verificar el hash publicado en la release.
- **El pack de arte no va en el repo.** Sunnyside World se puede usar en proyectos pero no redistribuir suelto. `assets/sunnyside/` ya está en `.gitignore` y nunca se commiteó (verificado en el historial).
  - Paso de build `tools/stage-pack.js`: lee `assets/manifest.json`, toma las hojas de `ALDEA_PACK_DIR` (por defecto `assets/sunnyside/`, que Syncthing ya lleva entre las máquinas del autor), copia **solo las que el manifest usa** a `build/pack/` y electron-builder las mete en el paquete. Si falta una, el release **falla** (nunca se publica con arte de reemplazo).
  - Los releases se arman en la máquina del mantenedor, no en CI (CI no tiene el pack).
  - **Quien colabora sin el pack**: `npm start` anda igual con los sprites procedurales que ya existen (un aviso en consola por clave). El README dice de dónde bajar el pack gratis para ver el arte real.
- Antes de hacer público el repo: revisar `docs/` (rutas y datos personales) y buscar secretos en el historial.

### 14.5 Marca

- Nombre: **Villagent** (village + agent), lema "a pixel village for your AI coding agents". Sin "Claude" en el nombre, el exe, el `appId` ni el instalador.
- Ícono propio en pixel art (una casita de la aldea). Nada del logo, la chispa ni los colores de marca de Anthropic.
- README, en la primera pantalla: "Proyecto independiente. No está afiliado, respaldado ni patrocinado por Anthropic. Claude y Claude Code son marcas de Anthropic." "Claude Code" se nombra solo para describir qué hace Aldea ("hospeda tus terminales de Claude Code").
- Créditos: Sunnyside World (Daniel Diggle), m5x7 (Daniel Linssen).

### 14.6 Licencia del código

**Sin licencia por ahora** (el autor, 2026-11-26): no se crea `LICENSE`; el código queda con todos los derechos reservados. El repo es público solo para que la actualización funcione sin token, y el README lo dice. Las dependencias no lo impiden: Electron, xterm.js y sus addons, node-pty, koffi, electron-updater y electron-builder son MIT; m5x7 es CC0. `CREDITS.md` lista esas licencias y la del pack.

## 15. Riesgos

1. `setFocusable` alternado en runtime, cambio de modo en runtime y texto de xterm en ventana transparente: sin validar. Compuerta en la Tarea 20b, con plan B (dos ventanas).
2. Click-through trabado = zona muerta del tamaño de la ventana. Mitigado en §2; se prueba matando el renderer.
3. `setBounds` entre monitores con distinto DPI.
4. Menú nativo desde una ventana no enfocable (puede no cerrarse al hacer click afuera): pasa por el ayudante de foco.
5. Una isla Normal es mucho más alta que la franja del juego de referencia: tapa el pie de las ventanas maximizadas. Para eso están Chica y la isla mini.
6. Escritorios virtuales: la ventana vive en uno solo (Electron no ofrece "en todos" en Windows).
7. El pack va dentro de una app pública y gratuita: es el uso que su licencia permite, pero un asar se abre fácil. Aceptado por el autor.
8. Sin firma: SmartScreen y algún antivirus van a desconfiar (más con `koffi` y `node-pty` nativos).

## 16. Decisiones de UX tomadas (delegadas por el autor)

| Tema | Decisión | Por qué |
|---|---|---|
| Cierre del panel | Solo explícito: atajo, click en el activo, ×. Nunca Esc ni perder el foco | Esc es de Claude; leer sin foco es un uso central |
| Panel sin foco | Atajo y click en el activo enfocan, no cierran | No se cierra lo que se estaba mirando |
| Atajo global | Uno, `Ctrl+Shift+Space`, configurable | Una mano, libre en Windows y en Claude Code, sin AltGr |
| Isla a pantalla completa | Ventana normal, no siempre-arriba, automático | Siempre-arriba opaca inutiliza el monitor; "fondo de pantalla" es frágil y queda tapado |
| Panel con isla a pantalla completa | Encima, opaco, anclado (derecha en apaisado, arriba en vertical) | Re-generar la aldea en cada apertura la haría saltar |
| Preajustes | Chica, Normal, Grande, Pantalla completa, `Ctrl+rueda` entre ellos | Cuatro tamaños con nombre cubren casi todo sin pensar en píxeles |
| Tamaño a medida | Agarrar el borde (con 150 ms de espera) y también "Ajustar tamaño" con marco visible; guía con imán y placa | Lo directo para quien lo busca, lo visible para quien no; la espera evita comerse clicks del escritorio |
| Mover | Arrastrar suelo o barra de título, guía de imán, "Mover a ▸" y "Volver al lugar por defecto" | La barra de título es donde todo el mundo agarra una ventana |
| Panel | Alto y ancho ajustables; doble click en el agarre; se despliega en 4 pasos de píxeles | 960 px es un buen defecto, no una imposición |
| Barra de título | Siempre arriba del panel, con cualquier borde; solo la tira (y el agarre) cambian de lado para quedar junto a la isla | Es donde todo el mundo busca el ×, el ≡ y de donde arrastra; espejarla con la barra de tareas arriba la dejaba abajo, contra el agarre |
| Menú ≡ y atajos de menú | Botón en la barra de título, `Ctrl+Shift+E`, `Ctrl+Shift+,` | Nada importante depende del click derecho ni del mouse |
| Notificación de Windows | Solo `attn`, solo si la isla no se ve | Sin isla a la vista hace falta otro canal; con isla sería ruido |
| Cerrar al perder el foco, silenciar en pantalla completa | Opciones, apagadas por defecto | Hay dos tipos de usuario; el defecto es el que no pierde nada |
| Tips de primera vez | 4, una vez cada uno, re-activables | Enseñan en el momento, sin manual |
| Escala | Automática por legibilidad (32-56 px lógicos de aldeano), con una perilla de 3 pasos | La distancia al monitor y la vista varían; el juego de referencia cambió sus escalas dos veces por playtest |
| La tira | Sigue: dentro del panel y como isla mini | Es el resumen exacto y cubre a los aldeanos que el panel tapa |
| Colapsar | Isla mini | La isla tapa parte del escritorio; hace falta una salida de un atajo |
| Sonido mientras está oculta | Suena | Es el único canal que queda |
| "Oculta" | No se guarda | Con el ícono de bandeja escondido parecería que no arrancó |
| Click izquierdo en la bandeja | Igual que el atajo | Una sola idea de "traer Aldea" |
| Actualizaciones | Avisar, nunca bajar ni reiniciar solo | Reiniciar corta las terminales |
| Español de la UI | Neutro | App pública |
| Iniciar con Windows | En Opciones, apagado por defecto | Es lo esperado de un juego de escritorio, sin imponerlo |
| Primer arranque | El panel se abre solo con la tarjeta | Una isla vacía sin explicación no dice qué hacer |

## 17. Preguntas para el autor

Ninguna abierta. Resueltas el 2026-11-26: nombre **Villagent** y repo `facuga7van/villagent`; sin licencia de código por ahora; no hace falta el OK escrito del autor del pack (se usa dentro de la app, que es lo que su licencia permite, y el pack crudo nunca se publica).
