# Rutinas (2026-12-10)

Tercera idea de Orca (orca.dev, sus "Automations") que entra a Villagent, recortada al principio de siempre: ver quién te necesita y saltar ahí. Pedido de Facu: que `/que-hacemos` (la skill de dardo que revisa Linear y dice en qué trabajar) corra sola, en el grupo del proyecto. Decidido con Fable 5.2 como advisor y un revisor escéptico sin contexto.

## Qué es

Una rutina es una claude guardada: nombre, carpeta, grupo, primer mensaje (un pedido o una skill) y cuándo (Manual, Lun a vie, Todos los días o Algunos días con los siete para marcar, más una hora local; Algunos días sin ninguno marcado no se guarda). Una rutina Manual es un lanzador guardado: corre solo con Correr ahora.

- Datos: `data.routines[]` en `aldea.json` (`src/shared/routines.js` `clean` al cargar, máximo 20). `{ id, name, cwd, group, prompt, days, time, on, mode, lastKey, last }`.
- La terminal de una corrida lleva `label = name` y `routine: { id, touched? }` (solo main lo escribe).

## Cuándo corre

- Tick de 30 s en main. Una rutina por tick: tres a las 9:00 no levantan tres claudes juntas.
- Corre si está activa, hoy es uno de sus días, ya pasó su hora y no corrió hoy (`lastKey`). `lastKey` se guarda antes de lanzar: nunca dos veces el mismo día, aunque se cuelgue.
- Villagent cerrado o la PC dormida a esa hora: corre una vez al volver, ese mismo día. Nunca recupera días anteriores.
- Tras el arranque y cada `resume`, 60 s de espera (la red, el login, un "dark wake").
- Guardar una rutina cuya hora ya pasó hoy no la dispara en el momento: para eso está Correr ahora.
- Saltear hoy: marca hoy como corrido.

## Qué hace una corrida

- Una claude nueva (contexto limpio) en la carpeta y el grupo (un grupo borrado = sin grupo), con `-n <nombre>` y el primer mensaje como argumento. Probado con claude 2.1.322: una skill corre desde ese argumento.
- No roba el foco: el renderer la adopta sin mostrarla (`adopt` → `adoptQuiet`). Arranca con el tamaño compartido de las terminales (el último `resizeAll`).
- La terminal de la corrida anterior (`previous`): si una persona escribió en ella es suya y queda como una terminal común; si sigue trabajando o espera con "!", la corrida programada se saltea (`last.result = 'skipped'`) y Correr ahora salta a ella; si no, se cierra (Ctrl+Shift+T la vuelve a abrir con su conversación).
- Avisos: un toast al terminar ("Ping terminó" y la primera línea de su respuesta, leída del transcript como la tarjeta; clic = ir a la terminal: un ✓ solo no distingue "3 urgentes" de "Linear no está conectado"), salvo que la estés mirando; el "!" sigue su camino de siempre; si no pudo arrancar (carpeta borrada, sin claude) o murió, toast de error. Respeta Opciones > General > Notificaciones.
- `last` guarda la hora, el resultado y esa línea (corriendo, terminó, te espera, falló, salteada) para la fila de Opciones. El historial completo es el aldeano y su tarjeta.

## Permisos

Una rutina programada corre sin nadie mirando, y su primer mensaje puede leer texto de terceros (tickets, issues). Por eso `mode`:
- `claude` (por defecto): se quita el `--permission-mode` de Opciones > Terminal; decide la configuración de Claude Code. Lo que pida permiso queda con "!".
- `auto` (agregado el mismo día, para que `/que-hacemos auto` resuelva solo lo chico): sin el `--permission-mode` del usuario y con `--permission-mode auto`; el clasificador de Claude Code aprueba lo seguro y frena lo riesgoso (eso queda con "!"). Mejor que `mine` con bypass cuando el mensaje lee texto de terceros.
- `mine`: los argumentos de claude del usuario tal cual, con una nota en rojo.

El nombre y el mensaje van en la línea de comando (node-pty la arma, sin shell): una línea, sin caracteres de control, sin empezar con `-` (claude leería una opción) y sin empezar ni terminar con comillas (node-pty tomaría el argumento como ya entrecomillado y lo partiría).

## UI

- Opciones > Rutinas: una fila por rutina (nombre, cuándo, cómo le fue la última) con Editar, y Nueva rutina.
- La página de una rutina (sin pestaña propia, como la de feedback): nombre, carpeta (el diálogo del sistema), grupo, primer mensaje, cuándo, hora, permisos, activa; Guardar, Correr ahora (guarda primero), Saltear hoy, Borrar (dos clics) y Volver. Es un borrador hasta Guardar: main valida todo de nuevo.
- Ctrl+Shift+P: lo escrito también encuentra rutinas (por nombre o carpeta), debajo de las terminales y solo si hay texto; Enter la corre y va a su terminal nueva.
- Bandeja y menú de la isla: "Correr rutina" con cada una.
- Menú de una terminal: "Crear una rutina con esta carpeta" abre la página con su carpeta (el repo si es un worktree), su grupo y su nombre.

## Afuera (YAGNI)

Precheck, worktree por corrida (el diálogo de borrar sin nadie delante, disco), cron o intervalos, modelo por rutina, retención por tiempo, disparadores por eventos (Linear, GitHub: en Orca dependen de su nube).

AUTO: fase `routines` (una claude real con una skill de prueba).

## `.worktreeinclude` (misma ronda)

Al crear un worktree, se copian los archivos que lista `<repo>/.worktreeinclude` (sintaxis de `.gitignore`, el mismo archivo que usa Claude Code) y que git ignora, como `.env`. Nunca pisa, nunca sigue un link, tope de 5000 archivos; una falla no corta el worktree (toast). `src/main/worktree.js` `include()`.
