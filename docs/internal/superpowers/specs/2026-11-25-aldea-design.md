# Aldea: diseño (v1, 2026-11-25)

App de escritorio para Windows que **hospeda** las terminales de Claude Code del autor y las muestra como una aldea pixel-art estilo Stardew Valley: cada terminal es un aldeano, cada grupo es un edificio. Objetivo: ver de un vistazo quién te necesita y saltar ahí, en un monitor vertical, sin lag.

Investigación previa (leer para el detalle):
- `docs/internal/research/2026-11-25-scope-v0.md`: scope inicial, lecciones de la app de referencia (sección 7), Warp y Terax (8b), riesgos.
- `docs/internal/research/2026-11-25-spike-electron.md`: spike ganador (9/9).
- `docs/internal/research/2026-11-25-spike-gpui.md`: spike descartado (6/9 + 3 parciales).

## 1. Decisiones tomadas

| Tema | Decisión | Por qué |
|---|---|---|
| Hospedar vs. monitorear | **Hospeda** las terminales (PTY real). El autor trabaja adentro | Pedido explícito |
| Stack | **Electron + xterm.js + node-pty + canvas 2D** | Spike 9/9 con 364 líneas; xterm.js resuelve los bordes de terminal. GPUI: 3× código, API inestable. La RAM del host es ruido al lado de cada `claude` |
| Estilo visual | **Cenital 3/4 tipo Stardew** (2D, orden por Y) | Profundidad sin 3D; arte barato; no ata el stack |
| Arte | **Asset pack de itch.io** (cozy farm), reemplazable por arte propio después | Aldea linda en días |
| Layout | Una ventana. **Escena de aldea + terminal activa grande**, divisor arrastrable. Aldea **abajo por defecto**, movible arriba, colapsable a tira | Monitor vertical: el alto sobra, el ancho no |
| Aldeanos | **Deambulan** en la zona de su edificio; al tener estado **se frenan y sacan su propia mesa de trabajo** | Sin estaciones fijas que se amontonan o quedan vacías |
| la app de referencia | Conviven al principio; **Aldea lo reemplaza** y se desinstalan sus hooks (hoy suman ~2.4 s por tool call) | Un solo orquestador |
| Restore | **Perezoso**: aldeanos dormidos, `claude --resume` recién al hacer click | RAM (con 16 `claude` la PC quedó con 2.4 GB libres) |
| Permisos | Nunca `--dangerously-skip-permissions` por defecto. Se respeta el `defaultMode` global (hoy `auto`) | Seguridad |

## 2. MVP: adentro

1. Terminales `claude` y `shell` (pwsh) en PTY ConPTY, una visible.
2. Escena de aldea con edificios por grupo (bandera del color del grupo + nombre) y aldeanos por terminal.
3. Estados por aldeano (sección 4) con animación, mesa de trabajo por tool, "!" y burbuja ✓, con sonido.
4. Cambio rápido: click en aldeano y atajos (sección 4.2). El principal: **`Ctrl+Shift+A` = próximo que te necesita**.
5. Grupos y terminales: crear, renombrar, color, mover, cerrar. Todo por **menú contextual nativo** (sección 4.4), sin pantalla de configuración.
6. Persistencia de grupos, terminales y layout; restore perezoso.
7. Aldea movible arriba/abajo, alto ajustable, colapsable a tira.
8. Lo ya resuelto en la app de referencia y validado en el spike: copiar/pegar, Shift+Enter, Ctrl+C con/sin selección, OSC 52, resize con debounce, PATH fresco, env `CLAUDE*` limpio.
9. Avisos fuera de la escena (sección 4.3): sonido, flash y contador en la barra de tareas, barra de título de la terminal activa.

## 3. MVP: afuera (v2+)

- Progresión idle: XP, oro (tokens), energía (contexto). Camino barato anotado en el scope v0 §3.
- Splits / dos terminales visibles.
- Aprobar permisos desde la aldea.
- Monitorear sesiones que Aldea no lanzó; leer `.jsonl` para estado.
- Pantalla de configuración (alcanza el menú contextual + `aldea.json` a mano), auto-update, instalador firmado, macOS/Linux.
- Git diff, visor de archivos, pickers de `/` y `@`, command palette.
- Atajo global para traer Aldea al frente desde otra app; notificación del sistema; zoom de fuente con atajo (hoy `fontSize` en `aldea.json`); arrastrar aldeanos entre edificios; `Ctrl+Tab` por uso reciente; transiciones animadas de colapsar/expandir.

## 4. Estados y comportamiento de los aldeanos

| Estado | Origen | Qué se ve |
|---|---|---|
| `dormido` | Restaurado sin PTY, o `claude` salió bien | Durmiendo (zZz) junto a su casa, atenuado; click o `Ctrl+n` → lo despierta |
| `idle` | Sin actividad, ya visto | Deambula despacio por la zona de su edificio |
| `working(tool)` | UserPromptSubmit / PreToolUse / PostToolUse | Se frena y saca su mesa: yunque (Bash), banco de carpintero (Edit/Write), atril (Read/Grep/Glob), paloma (WebFetch/WebSearch), aprendiz (Agent). Cambia de mesa en el lugar si cambia la tool; tool desconocida (MCP, etc.) = mesa genérica |
| `attn` | PermissionRequest (y afines, ver reducer) | Quieto, **"!" amarillo** con brillo, siempre dibujado encima de todo; campana |
| `listo, sin ver` | Stop, en terminal no activa o ventana sin foco | Quieto con burbuja **✓** encima de todo hasta que la enfocás; sonido suave |
| `error` | StopFailure, spawn fallido, PTY sale con código ≠ 0 | Humo. Click → lo relanza |

Una `shell` no tiene hooks: está siempre `idle` y cualquier salida la deja `dormido` (pwsh devuelve el código del último comando, no es un error).

Legibilidad con aldeanos en movimiento: solo se mueven los que no te necesitan; hitbox de click generoso (mínimo 2× el sprite); los atajos cubren todo.

### 4.1 El loop: notar → saltar → responder → seguir

- **La terminal siempre gana** (dueño, 2026-11-27): hay algo de juego, pero la meta es la productividad. El usuario siempre puede agrandar la terminal aunque tape parte del pueblo, y el pueblo nunca tapa contenido. El pueblo cede: queda recortado y se recorre a mano (spec del overlay §6 y §7).
- **Saltar es 1 atajo o 1 click, y el teclado queda SIEMPRE en la terminal.** Después de cualquier cambio de terminal, click en la escena, menú contextual, arrastre del divisor, colapsar o volver a la ventana: `term.focus()` sobre la activa. El canvas y el divisor no son enfocables (`mousedown` con `preventDefault`).
- **Cambiar no mueve el scroll.** Cada terminal conserva su posición; nunca `scrollToBottom` al mostrarla.
- **Cambiar no dispara resize.** Todas las terminales vivas comparten cols×filas: al cambiar el tamaño se aplica el mismo a todas (visibles u ocultas), con debounce y el guard no-op de la app de referencia. Cambiar de terminal es solo mostrar/ocultar + mover el WebGL, en el mismo frame (sin frame en blanco). Meta: < 50 ms.
- **Divisor**: al arrastrar se mueve solo una línea guía; el tamaño se aplica **al soltar** (un solo resize de PTY, sin tormenta de repintados de ConPTY). Doble click = colapsar/expandir. Colapsar, expandir y mover arriba/abajo son instantáneos (un reflow), sin transición.
- **Quién es la activa**: marcador bajo los pies del aldeano activo + su etiqueta siempre visible. Barra de título de 24 px sobre la terminal: `grupo · etiqueta · cwd · estado`. Hover sobre cualquier aldeano: cursor de mano y tooltip con lo mismo.
- **Números**: cada aldeano lleva su número `1..9` (orden estable: grupo, después terminal). Es el de `Ctrl+n`.

### 4.2 Atajos

Aldea solo toma `Ctrl+dígito`, `Ctrl+Tab` y `Ctrl+Shift+letra`. **Todo lo demás va al PTY** (Ctrl+C, Esc, Shift+Tab, Ctrl+R, Ctrl+T, Ctrl+O, Ctrl+B, Ctrl+L, Ctrl+W, F-keys...). Para eso se quita el menú por defecto de Electron (`Menu.setApplicationMenu(null)`): si no, Ctrl+R recarga la app, Ctrl+W cierra la ventana y Ctrl+± hace zoom.

| Atajo | Acción |
|---|---|
| `Ctrl+Shift+A` | Próximo que te necesita: primero `attn`, después `listo, sin ver`, el que más espera primero. Si no hay ninguno, no hace nada |
| `Ctrl+1..9` | Ir a esa terminal (si está dormida, la despierta) |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Siguiente / anterior en orden de aldea, **saltando dormidos** (no despierta 9 `claude` por pasar) |
| `Ctrl+Shift+N` | Nuevo `claude` en el mismo grupo y cwd que la activa |
| `Ctrl+Shift+O` | Nuevo `claude` en el grupo de la activa, eligiendo carpeta (diálogo nativo) |
| `Ctrl+Shift+W` | Cerrar la terminal activa (confirma si está en `working`) |
| `Ctrl+Shift+H` | Colapsar / expandir la aldea |
| `Ctrl+Shift+M` | Silenciar / activar sonido (se persiste; ícono en la barra de título) |
| `Ctrl+Shift+F` | Buscar en el historial de la terminal activa (caja en la barra de título; Enter / Shift+Enter: siguiente / anterior; Esc cierra) |

Copiar y pegar son de la terminal (`terminals.js`, como Windows Terminal): `Ctrl+C` copia si hay selección (si no, va al PTY), `Ctrl+Shift+C` siempre copia, `Ctrl+V` / `Ctrl+Shift+V` pegan, y el clic derecho copia si hay selección o pega. Soltar archivos pega sus rutas (entre comillas si tienen espacios). En una shell, pegar más de una línea pregunta antes (se puede apagar). `Ctrl+clic` abre una URL en el navegador, o una ruta de archivo o carpeta que existe, siempre después de confirmar en el panel; un programa o script solo ofrece "Mostrar en la carpeta".

### 4.3 Señales fuera de la escena

- **Sonido**: campana para `attn`, un sonido corto y más suave para `listo, sin ver`. Solo si esa terminal no es la activa o la ventana no tiene foco. No se repite; anti-rebote de 3 s por terminal y como mucho un sonido por segundo en total (si terminan tres juntas, suena una vez).
- **Barra de tareas**: `flashFrame` hasta que la ventana recibe foco, y contador de pendientes (`attn` + `listo, sin ver`) como overlay del ícono y en el título de la ventana: `Aldea (2)`.
- **Tira colapsada**: inicial del grupo + una marca por terminal, con el contador a la derecha. Click en una marca = saltar.
- **Nunca solo color.** El estado se lee por forma, en la escena y en la tira: `!` attn, `✓` listo, punto lleno working, punto hueco idle, `z` dormido, `×` error. Los grupos usan una paleta fija de 8 colores segura para daltonismo (Okabe-Ito) y siempre llevan el nombre.
- **Movimiento reducido** (`prefers-reduced-motion` del sistema o `"motion": false`): los aldeanos no deambulan (quedan en su lugar) y el "!" no parpadea. El resto igual.

### 4.4 Crear y administrar (menú contextual nativo, `Menu.popup`)

- **Click derecho en un edificio**: Nuevo claude acá… (diálogo de carpeta), Recientes ▸ (últimos 8 cwd), Nueva shell, Renombrar grupo, Color ▸, Eliminar grupo (solo vacío).
- **Click derecho en un aldeano**: Renombrar, Mover a ▸ (grupos), Reiniciar, Cerrar.
- **Click derecho en el pasto**: Nuevo grupo, Aldea arriba/abajo, Silenciar.
- Renombrar = un `<input>` sobre el nombre; Enter confirma, Esc cancela, y el foco vuelve a la terminal.
- **Etiqueta** de una terminal: la manual, o si no el nombre de la carpeta del cwd (`demo`, `demo 2`).
- **Cerrar** (`Ctrl+Shift+W` o menú) mata el PTY y saca al aldeano de la aldea. Si `claude` sale solo (`/exit`), el aldeano entra a su casa y queda `dormido`: un click lo retoma con `--resume`.
- **Primer arranque** (`aldea.json` no existe): se crea el grupo "Personal" vacío y el área de terminal muestra una sola línea: "Ctrl+Shift+O: nueva terminal · click derecho en la aldea: grupos". Un grupo vacío muestra su edificio igual.
- **Arranque**: la ventana se muestra recién con la escena pintada (`ready-to-show`, mismo color de fondo: sin flash blanco), en la posición y tamaño guardados. Todos dormidos salvo la última terminal activa, que se despierta sola (pregunta abierta 2).

### 4.5 Animación

- **Posición a la frecuencia del monitor, frames del sprite a 8 fps.** Caminar a 8 fps se ve a saltos; el sprite sigue siendo pixel-art de 8 fps pero se desplaza suave (posición redondeada a píxel de pantalla, escala entera).
- Deambular = caminar 1-2 s y quedarse parado 5-12 s, desfasado entre aldeanos. Nunca salen de la zona de su edificio ni se superponen con un aldeano quieto.
- El canvas solo redibuja si algo cambió: `requestAnimationFrame` mientras alguien camina, 8 fps si solo hay animaciones en el lugar, nada si todo está quieto. Pausa con la ventana minimizada o la aldea colapsada.
- Presupuesto: < 5 % de un core con 10 aldeanos (el spike midió 3 % a 8 fps). Si se pasa, el movimiento baja a 30 fps.

## 5. Arquitectura

```
MAIN (Node)
  PtyManager    node-pty: spawn/resize/kill, env limpio
  HookServer    http 127.0.0.1:<puerto efímero>
  StateMachine  reducer puro: (estado, evento) → estado
  Store         %APPDATA%\aldea\aldea.json (escritura atómica)
      │ IPC mínimo (contextBridge)
RENDERER
  Terminales    xterm.js; UN contexto WebGL (la visible); las ocultas parsean sin WebGL
  Escena        canvas 2D: tilemap (Tiled JSON del pack) + sprites, orden por Y, animación según 4.5
  Input         atajos, click en aldeanos, divisor
```

### Flujo de estado
1. Al crear una terminal, main escribe `hooks-<id>.json`: hooks `http` a `http://127.0.0.1:<puerto>/h/<id>/<Evento>` para UserPromptSubmit, PreToolUse, PostToolUse, PermissionRequest, Notification, Stop, StopFailure; SessionStart como hook `command` con `curl` (no acepta `http`) para capturar `session_id`.
2. Spawn `claude --settings <archivo> [--resume <sid>]` en el PTY. Los hooks de `--settings` **se suman** a los globales (probado). Si `--resume` falla (la sesión ya no existe), el aldeano queda en `error` y "Reiniciar" lanza sin `--resume`.
3. Cada POST → reducer. El renderer también emite: `focus(id)` (esa terminal pasa a ser la activa **con la ventana en foco**; también se emite para la activa cuando la ventana recupera el foco), `input(id)` (una tecla enviada al PTY) e `interrupt(id)` (Esc, o Ctrl+C sin selección, porque una interrupción no dispara Stop).
4. Main manda al renderer solo diffs de estado. Cada estado guarda `since` (para ordenar `Ctrl+Shift+A`).
5. `session_id` se actualiza en **cada** SessionStart (cambia con `/clear` y `/compact`): el guardado es el que usa `--resume`.

### Reducer

| Evento | Estado resultante |
|---|---|
| despertar(id) (click / `Ctrl+n` en `dormido` o `error`) | spawn → `idle` |
| UserPromptSubmit / PreToolUse(tool) / PostToolUse | `working(tool)` (limpia `attn`) |
| PermissionRequest; Notification `agent_needs_input` / `elicitation_dialog`; PreToolUse de `AskUserQuestion` / `ExitPlanMode` (a validar, riesgo 2) | `attn` |
| Stop | `idle` si es la activa y la ventana tiene foco; si no, `listo, sin ver` |
| focus(id) | `listo, sin ver` → `idle`. Cualquier otro estado queda igual (`attn` se limpia al responder, no al mirar) |
| input(id) en `attn` | `working` (no queda pegado si un evento no llega) |
| interrupt(id) en `working` | `idle` |
| StopFailure | `error` (sale con el próximo UserPromptSubmit) |
| PTY exit 0, o cualquier exit de una `shell` | `dormido` |
| PTY exit ≠ 0 (claude) / spawn fallido | `error` |
| cerrar(id) | mata el PTY y elimina la terminal (no pasa por `error`) |

SessionEnd **no** cambia el estado: también se dispara con `/clear`, y ahí el PTY sigue vivo. La verdad de "terminó" es el exit del PTY. El resto de `Notification` se ignora.

### Persistencia (`aldea.json`)
- `groups[]`: id, nombre, color, edificio, orden.
- `terminals[]`: id, grupo, orden, tipo (`claude`/`shell`), cwd, etiqueta, último `session_id`.
- `layout`: aldea `top|bottom`, alto, colapsada, ventana `{x,y,w,h}`.
- `ui`: terminal activa, `muted`, `motion`, `fontSize`, `recentCwds[]` (8).
- Escritura atómica (temporal + rename). **Nunca se toca `~/.claude/settings.json`.**

### Reglas de rendimiento (lecciones de la app de referencia)
- No leer `.jsonl`. No pollers (git ni nada). Un solo contexto WebGL. Sin `innerHTML` de listas enteras.
- Animación pausada con la ventana minimizada o la aldea colapsada.
- El resize de PTY nunca corre durante un arrastre: solo al soltar.

### Errores
- POST de hook que falla: `claude` sigue; el aldeano queda en su último estado.
- Spawn que falla: aldeano en `error` con el mensaje en el tooltip y en el área de terminal.
- Puerto: efímero, sin conflicto (el 4517 puede estar ocupado por otro proceso).
- Cerrar la ventana con terminales en `working`: confirma una vez.

## 6. Testing
- Reducer: tests con `node:test` (función pura, es la lógica central). Incluye: `focus` no limpia `attn`, `input` sí; Stop con y sin foco; SessionEnd no cambia nada; exit de `shell` ≠ 0 → `dormido`.
- Driver automático de input (patrón `ALDEA_AUTO=1` del spike) para smoke de terminal: Enter, Shift+Enter, paste, Ctrl+C, resize, cambio de terminal.
- **Chequeos de UX en el driver**: tras cada cambio de terminal (atajo, click en aldeano, menú, soltar el divisor) `document.activeElement` es el textarea de xterm; el scroll de una terminal no cambia al ir y volver; cambiar de terminal no emite ningún resize de PTY; Ctrl+R y Ctrl+W llegan al PTY.
- **Nuevo chequeo**: scrollback tras achicar y agrandar (el spike GPUI perdía 3 líneas; el de Electron solo midió duplicados).
- El driver nunca usa el portapapeles real del autor (el spike lo pisó 3 veces).
- Sin probar aún, a validar a mano por el autor: teclas muertas del teclado español, IME, pegar imágenes, una hora de uso real, 10 terminales.

## 7. Riesgos abiertos
1. Scrollback perdido tras resize: ¿de Claude o del stack? Chequeo en el plan.
2. `attn` pegado o faltante en casos raros (permiso denegado, AskUserQuestion, plan mode).
3. Legibilidad de la escena con 10+ aldeanos deambulando.
4. Licencia del asset pack (uso en proyecto personal; verificar antes de comprar).
5. Mover el WebGL de una terminal a otra en < 50 ms sin frame en blanco (el spike lo probó con 2 terminales, sin medirlo).

## 8. Cambios de la revisión UX

| Cambio | Por qué |
|---|---|
| Foco siempre en la terminal; scroll intacto; cambiar no hace resize (4.1) | El loop se rompe si después de saltar hay que clickear la terminal o el texto salta |
| Divisor aplica al soltar; colapsar instantáneo (4.1) | ConPTY repinta en cada resize: arrastre en vivo = texto bailando |
| Mapa de atajos completo y regla "todo lo demás va al PTY"; se quita el menú de Electron (4.2) | Ctrl+R y Ctrl+W son de Claude Code y Electron se los comía. El colapsar del scope (`Ctrl+Shift+V`) chocaba con el pegar clásico de terminal |
| `Ctrl+Tab` salta dormidos | Recorrer la aldea despertaba todos los `claude` (RAM) |
| Sonido también para `listo, sin ver`, con anti-rebote; mute (4.3) | Con `defaultMode: auto` es la señal principal y era muda |
| Contador en barra de tareas y título; barra de título de la activa; marcador y número por aldeano | Saber cuántos esperan sin mirar la aldea, y cuál es la activa |
| Forma además de color; paleta Okabe-Ito; movimiento reducido | Accesibilidad básica, costo casi nulo |
| Menú contextual nativo, `Ctrl+Shift+N/O/W`, recientes, etiqueta por defecto, primer arranque (4.4) | El MVP pedía crear/renombrar/mover sin decir cómo. Nueva terminal = 1 atajo |
| Movimiento a la frecuencia del monitor, sprites a 8 fps; redibujo solo si algo cambia (4.5) | Caminar a 8 fps se ve a saltos |
| Reducer: fila `focus` reescrita; `despertar`, `input`, `cerrar`, StopFailure, Notification; `since` | Faltaban transiciones (`dormido`) y la limpieza de `attn` por teclado del scope §6 |
| `closed` eliminado: exit 0 → `dormido`; SessionEnd ya no cambia estado | SessionEnd se dispara con `/clear` (dormía un aldeano vivo); un `closed` sin salida no servía |
| `shell`: sin estados, cualquier exit → `dormido` | pwsh sale con el código del último comando: humo falso |
| `session_id` se actualiza en cada SessionStart; fallback si `--resume` falla | `/clear` cambia el id |
| Persistencia: orden, ventana, activa, `muted`, `motion`, `fontSize`, `recentCwds` | Lo necesitan los puntos de arriba |

### Preguntas abiertas para el autor (ya aplicado el default)

| # | Pregunta | Default aplicado |
|---|---|---|
| 1 | ¿Sonido al terminar (`listo, sin ver`)? Con 9 terminales puede sonar seguido | Sí, suave y distinto de la campana; `Ctrl+Shift+M` silencia todo |
| 2 | Al abrir, ¿despertar sola la última terminal activa? | Sí, solo esa (1 `claude`); el resto dormidos |
| 3 | `Ctrl+Tab`: ¿orden de aldea o uso reciente (tipo Alt+Tab)? | Orden de aldea; reciente a v2 |
| 4 | ¿Importar los grupos de la app de referencia (`~/.<other-app>/dock.json`) una vez? | No: se recrean con `Ctrl+Shift+O` (9 veces) o editando `aldea.json` |
| 5 | ¿Atajo global para traer Aldea al frente desde otra app? | v2; hoy alcanza el flash + contador en la barra de tareas |
