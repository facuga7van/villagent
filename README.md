# Villagent

**A pixel village for your AI coding agents.** Every Claude Code terminal is a villager on a small floating island that sits on your taskbar. You see at a glance who is working, who needs you and who is done, and one click takes you to that terminal.

![Villagent's island](docs/screens/readme-island.png)

> Independent project. Not affiliated with, endorsed or sponsored by Anthropic. Claude and Claude Code are trademarks of Anthropic.

*[Español más abajo](#español)*

## What it does

- Each terminal is a real terminal (a Windows pseudo console) running `claude` or a shell. Villagent shows one at a time, in its own window: a normal Windows window you can move, resize, snap to an edge, maximize or take to another monitor. Its × hides it and the terminals keep running; it comes back with a click on a villager, the shortcut, the tray or its taskbar button, where you left it.
- Each villager shows its terminal's state: working, needs you (a `!` when Claude asks for a permission or a question), done (`✓`), error, or asleep (exited, resumed when you open it).
- **Who needs you, in one order:** first the ones with a `!` (they can't go on without you), then the errors, then the ones done; inside each, the one waiting longest. **Ctrl+Shift+A** walks that order, **Ctrl+Shift+P** shows it on top, and the notifications, the tray and a group's sign follow it too. On the island only the first `!` bounces; the others hold still. Each one says what it waits for: the command it asks permission for, its question, the first line of its reply or the error. A `✓` or an error leaves the order once you look at it; a `!` only when you answer it.
- Terminals are grouped by project; each group is a house in the village.
- The island is transparent and lets clicks through around it, in full screen too. By default it sits among your windows like any other: the terminal and the apps you use go over it, and a click on it or the shortcut brings it to the front (Settings > General > The village: Always on top, or Behind everything). Drag it anywhere and resize it from its edges; Small and a size of your own can be smaller than the town, which then scrolls with the mouse wheel. It hides by itself while another app is fullscreen on its monitor (Settings > Island can turn that off).
- **Ctrl+Shift+Space** from any app brings the panel back on the terminal you were in, or on one waiting with a `!` (Settings > General can make it always go back to the last one); press it again to close it, or to go to the next one waiting. Change the combination in Settings > General.
- The tray icon shows how many terminals wait on you (a `!` or an error; its tooltip also counts the ones done), and a click on it does what the shortcut does. Its menu: Show or Hide the island, Run routine (when you have routines), Show the village, Mute, Settings, Send feedback, Window mode, Open the data folder and Quit, plus the update when there is one.
- The terminal works like Windows Terminal: **Ctrl+click** opens a URL in your browser, or a file or folder path (Claude's `D:/tmp/shot.png`, `src/main.js:120`) in its Windows app after a confirmation in the panel (programs and scripts are only shown in their folder). Right click copies the selection or pastes, **Ctrl+Shift+C** / **Ctrl+Shift+V** copy and paste, dropping files pastes their paths, and **Ctrl+Shift+F** searches the scrollback. Pasting several lines into a shell asks first.
- **Worktrees:** **Alt+Enter** in the picker (or "New claude in a worktree" in a terminal's menu) starts a claude in its own git worktree of that repo, in your home's `villagent-worktrees` folder on a branch `villagent/<repo>-N`, so several claudes never step on each other. Closing it asks whether to delete the worktree and its branch (the default when nothing changed in it). Files listed in a `.worktreeinclude` at the repo root (same format as Claude Code's) that git ignores, like `.env`, are copied into the new worktree.
- **Two at once:** **Ctrl+Shift+D** puts the previous terminal beside the active one (again removes the split); Ctrl+click a mark, drag a mark onto the terminal, or use "Open beside" in its menu for a given one. Side by side in a wide window, one over the other in a tall one; drag the bar between them.
- **Routines:** Settings > Routines saves a claude launch: a folder, a group and a first message, which can be a skill (`/whats-today`). It runs by itself at a time on weekdays, every day or the days you tick, or with **Run now**, also from "Run routine" in the tray and island menus, or by typing its name in **Ctrl+Shift+P** (a Manual one is a saved launch). A run opens a new claude quietly, never taking the focus; its villager works and says ✓ or `!` like any other, and a notification with the first line of its reply tells you when it's done (Settings > Routines keeps it too). The last run's terminal closes when a new one starts (Ctrl+Shift+T brings it back), unless you typed in it or it's still working. Routines only run while Villagent is open: one that was due while it was closed or the PC asleep runs once when it's back, the same day. By default a routine leaves out the `--permission-mode` from Settings > Terminal (Claude Code's own settings decide); "Auto mode" runs it with `--permission-mode auto`, so it can do the work with nobody there (Claude Code approves the safe steps and stops the risky ones); "My arguments" uses yours as they are. "Create a routine with this folder" in a terminal's menu starts one from it.
- **No village:** turn off **Show the village** (Settings > General, the tray, the island menu or **Ctrl+Shift+H**) and Villagent is just the terminals window. Turn it on again whenever you like.
- If the island shows up gray or black (some graphics drivers can't do transparency), turn on **Window mode (no transparency)** in Settings > General or in the tray menu: the island becomes a normal window.

Windows 10 or 11 (64-bit) only. You need [Claude Code](https://code.claude.com/docs/en/overview) 2.1.78 or newer, the native build (`claude.exe` on your `PATH`). If you installed it with npm, run `claude install` once.

## Getting started

1. **Install Claude Code**, Anthropic's coding agent that runs in your terminal: follow the [setup guide](https://code.claude.com/docs/en/setup) (the native build).
2. **Install Villagent**: download `Villagent-Setup-x.y.z.exe` ([direct link to the latest](https://villagent.wampaland.com.ar/download/setup)) and run it. It opens by itself when it's done; later, find it in the Start menu.
3. **Open your first terminal**: a welcome card checks for Claude Code (when it's missing it links to the install guide, when it's npm-only or too old it says what to run, and Retry checks again without a restart), lets you pick the island's monitor when you have more than one, and **Choose folder** starts claude there, with its villager.
4. **Open more**: **Ctrl+Shift+O** opens a new terminal in a folder you pick; **Ctrl+Space** (or Ctrl+Shift+N) opens another claude in the same folder as the active one. **Groups**: the picker's **Group** (Tab) puts the new terminal in a group or a new one; a group's **⋯** (or right-click its name) has **New terminal here** and **New group**; right-click a mark > **Move to** sends it to another group, to no group or to a new one (or drag the mark onto a group's name).
5. **Get around**: **Ctrl+Shift+P** finds a terminal by name, folder, group or state; drag the marks in the bottom strip to reorder them or move them to another group. Every shortcut (also in Settings > Shortcuts):

<!-- shortcuts:en -->
| Keys | What it does |
| --- | --- |
| Ctrl+Shift+P | Find a terminal (name, folder, group, state) |
| Ctrl+Shift+A | Go to the next one that needs you |
| Ctrl+Shift+N | Another claude in the same folder |
| Ctrl+Shift+O | New terminal in another folder |
| Ctrl+Shift+W | Close the terminal |
| Ctrl+Shift+T | Reopen the last closed |
| Ctrl+Shift+E | Terminal menu |
| Ctrl+Shift+G | Group menu |
| Ctrl+Shift+I | Island menu |
| Ctrl+Shift+F | Search the scrollback |
| Ctrl+Shift+R | Show the last reply in a card |
| Ctrl+Shift+H | Show or hide the village |
| Ctrl+Shift+D | Split with the previous one, or remove the split |
| Ctrl+Shift+M | Mute |
| Ctrl+Shift+, | Settings |
| Ctrl+Space | Another claude in the same folder |
| Ctrl+1..8 | Go to terminal 1 to 8 |
| Ctrl+9 | Go to the last terminal |
| Ctrl+Tab | Next terminal (wakes a sleeping one) |
| Ctrl+Shift+Tab | Previous terminal |
| Ctrl+= / Ctrl+- / Ctrl+0 | Bigger, smaller, normal font |
| Ctrl+Shift+Space | Bring Villagent from any app |
| Win+Shift+N | New claude from any app |
<!-- /shortcuts:en -->

## Install

Download from [Releases](https://github.com/facuga7van/villagent/releases), or straight from the website: [installer](https://villagent.wampaland.com.ar/download/setup) · [portable](https://villagent.wampaland.com.ar/download/portable). If in doubt, take the installer.

- **Installer** (`Villagent-Setup-x.y.z.exe`, recommended): installs for your user only (no admin rights) and adds a Start-menu entry. It checks for new versions and offers them in the tray and in Settings > About; it can start with Windows (Settings > General).
- **Portable** (`Villagent-x.y.z-portable.exe`): one file, nothing installed. It does not update itself and cannot start with Windows.

**SmartScreen.** Villagent is not code-signed (a certificate costs money and this is a free project), so Windows shows *"Windows protected your PC"* the first times a new version is opened. Click **More info**, then **Run anyway**.

**Check the download.** Each release lists the SHA-256 of its files. In PowerShell:

```powershell
Get-FileHash .\Villagent-Setup-x.y.z.exe -Algorithm SHA256
```

Uninstall it from Windows Settings > Apps. Your terminals and settings stay in `%APPDATA%\Villagent` until you delete that folder.

## How it knows what Claude is doing: hooks

Villagent never edits your `~/.claude/settings.json`. For each Claude terminal it writes a small settings file in its own data folder and starts Claude with `claude --settings <that file>`. Claude Code adds those hooks to your own.

- The hooks are Claude Code [`http` hooks](https://code.claude.com/docs/en/hooks) that post each event to a server Villagent runs on `127.0.0.1`, on a random port chosen at every launch. The events are `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop` (subagents show up as apprentices next to their villager), `PreCompact` and `PostCompact` (the villager goes home while its session compacts). To age villagers, Villagent also reads the end of the session's transcript (the `transcript_path` the hooks send) for the context in use; it never writes it.
- `SessionStart` only accepts command hooks, so that one is a `curl` call to the same local server (`curl` ships with Windows 10 and 11). It tells Villagent the session id, which is how a terminal resumes its conversation after a restart.
- The server answers every hook at once with an empty reply: it never approves or denies anything and never slows Claude down. It only reads the event to move the villager. Requests from a web page are refused.

Nothing of this leaves your computer.

## Privacy

Villagent makes network requests in two cases only. The update check: a read-only request to this repository's GitHub Releases, at start and every 4 hours, that sends no data about you or your work. You can turn it off in Settings > About. The portable build never checks; its About tab has a See versions button that opens the releases page instead. And feedback, only when you press Send in Settings > About > Send feedback (also in the tray menu): one request with your message, the kind you picked, your email if you add it, the app language, the Villagent version and the Windows version. Never logs, paths, terminal content or project names. A draft you haven't sent stays on your PC. There is no telemetry.

## The art is not in this repository

The pixel art is [Sunnyside World](https://danieldiggle.itch.io/sunnyside) by Daniel Diggle. Its license lets it be used in free and commercial projects, so the released app bundles the sprites it draws. The pack itself is never published here or on its own.

Running from source without the pack works: the village is drawn with simple stand-ins and the console says so once. To use the real art, download the free pack from its itch.io page and extract it into `assets/sunnyside/pack/`, so that `assets/sunnyside/pack/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/` exists. That folder is ignored by git.

## From source

```bash
npm ci
npm start          # run it
npm test           # unit tests
npm run dist       # installer + portable in dist/ (copies only the art files it needs; fails if one is missing)
```

`ALDEA_PACK_DIR=<folder>` points the build at a pack outside the repo.

The code is MIT licensed ([LICENSE](LICENSE)). The Sunnyside art bundled in the released app keeps its own license and is not covered by it. Credits are in [CREDITS.md](CREDITS.md).

---

## Español

**Una aldea pixel art para los agentes de programación con IA.** Cada terminal de Claude Code es un aldeano en una pequeña isla flotante que se apoya sobre la barra de tareas. De un vistazo se ve quién trabaja, quién necesita atención y quién terminó, y con un clic se llega a esa terminal.

> Proyecto independiente. No está afiliado a Anthropic, ni respaldado ni patrocinado por Anthropic. Claude y Claude Code son marcas de Anthropic.

### Qué hace

- Cada terminal es una terminal real (una pseudoconsola de Windows) que corre `claude` o una shell. Villagent muestra una por vez, en su propia ventana: una ventana normal de Windows que se mueve, se agranda desde los bordes, se acomoda contra un borde, se maximiza o se lleva a otro monitor. Su × la esconde y las terminales siguen corriendo; vuelve con un clic en un aldeano, el atajo, la bandeja o su botón en la barra de tareas, donde la dejaste.
- Cada aldeano muestra el estado de su terminal: trabajando, necesita atención (un `!` cuando Claude pide un permiso o hace una pregunta), listo (`✓`), error o dormido (la terminal se cerró y se retoma al abrirla).
- **Quién te necesita, en un solo orden:** primero las que tienen `!` (no pueden seguir sin una respuesta), después los errores y al final las que terminaron; dentro de cada grupo, la que más espera. **Ctrl+Shift+A** recorre ese orden, **Ctrl+Shift+P** lo muestra arriba, y las notificaciones, la bandeja y el cartel de un grupo también lo siguen. En la isla solo rebota el primer `!`; los demás quedan quietos. Cada una dice qué espera: el comando para el que pide permiso, su pregunta, la primera línea de su respuesta o el error. Un `✓` o un error salen del orden al mirarlos; un `!`, al responderlo.
- Las terminales se agrupan por proyecto; cada grupo es una casa de la aldea.
- La isla es transparente y deja pasar los clics a su alrededor, también en pantalla completa. Por defecto está entre las ventanas como una más: la terminal y las aplicaciones en uso quedan encima, y un clic en ella o el atajo la traen al frente (Opciones > General > La aldea: Siempre arriba, o Detrás de todo). Se arrastra a cualquier lugar y se agranda o achica desde sus bordes; Chica y un tamaño a medida pueden ser más chicos que el pueblo, que entonces se desplaza con la rueda del mouse. Se oculta sola mientras otra aplicación está en pantalla completa en su monitor (se puede desactivar en Opciones > Isla).
- **Ctrl+Shift+Space** desde cualquier aplicación vuelve a abrir el panel en la terminal donde se estaba, o en una que espera con `!` (en Opciones > General se puede hacer que vuelva siempre a la última); otra vez lo cierra, o va a la próxima que espera. La combinación se cambia en Opciones > General.
- El ícono de la bandeja muestra cuántas terminales te esperan (un `!` o un error; su tooltip también cuenta las que terminaron), y un clic en él hace lo mismo que el atajo. Su menú: Mostrar u Ocultar la isla, Correr rutina (si hay rutinas), Mostrar la aldea, Silenciar, Opciones, Enviar comentarios, Modo ventana, Abrir carpeta de datos y Salir, más la actualización cuando hay una.
- La terminal funciona como Windows Terminal: **Ctrl+clic** abre una URL en el navegador, o una ruta de archivo o carpeta (el `D:/tmp/captura.png` o `src/main.js:120` que nombra Claude) con su programa de Windows después de confirmar en el panel (los programas y scripts solo se muestran en su carpeta). El clic derecho copia la selección o pega, **Ctrl+Shift+C** / **Ctrl+Shift+V** copian y pegan, soltar archivos pega sus rutas y **Ctrl+Shift+F** busca en el historial. Pegar varias líneas en una shell pregunta antes.
- **Worktrees:** **Alt+Enter** en el selector (o "Nueva claude en un worktree" en el menú de una terminal) abre una claude en su propio worktree de git de ese repo, en la carpeta `villagent-worktrees` de tu usuario, con la rama `villagent/<repo>-N`: varias claudes nunca se pisan. Al cerrarla pregunta si borrar el worktree y su rama (es lo propuesto cuando no cambió nada). Los archivos listados en un `.worktreeinclude` en la raíz del repo (mismo formato que el de Claude Code) que git ignora, como `.env`, se copian al worktree nuevo.
- **Dos a la vez:** **Ctrl+Shift+D** pone la terminal anterior al lado de la activa (otra vez quita la división); Ctrl+clic en una marca, arrastrar una marca sobre la terminal o "Abrir al lado" en su menú para elegir cuál. Lado a lado con la ventana ancha, una arriba de la otra con la alta; la barra del medio se arrastra.
- **Rutinas:** Opciones > Rutinas guarda una claude: una carpeta, un grupo y un primer mensaje, que puede ser una skill (`/que-hacemos`). Corre sola a una hora de lunes a viernes, todos los días o los días que marques, o con **Correr ahora**, también desde "Correr rutina" en el menú de la bandeja y el de la isla, o escribiendo su nombre en **Ctrl+Shift+P** (una Manual es un lanzador guardado). Cada corrida abre una claude nueva sin robar el foco; su aldeano trabaja y muestra ✓ o `!` como cualquier otro, y una notificación con la primera línea de su respuesta avisa cuando termina (Opciones > Rutinas también la guarda). La terminal de la corrida anterior se cierra al empezar la nueva (Ctrl+Shift+T la vuelve a abrir), salvo que hayas escrito en ella o siga trabajando. Las rutinas corren solo con Villagent abierto: una que tocaba con Villagent cerrado o la PC dormida corre una vez al volver, ese mismo día. Por defecto una rutina deja afuera el `--permission-mode` de Opciones > Terminal (decide la configuración de Claude Code); "Modo automático" la corre con `--permission-mode auto`, así puede hacer el trabajo sin nadie mirando (Claude Code aprueba lo seguro y frena lo riesgoso); "Mis argumentos" usa los tuyos tal cual. "Crear una rutina con esta carpeta" en el menú de una terminal arranca una desde ahí.
- **Sin aldea:** desactivar **Mostrar la aldea** (Opciones > General, la bandeja, el menú de la isla o **Ctrl+Shift+H**) y Villagent queda como la ventana de las terminales, nada más. Se vuelve a activar cuando se quiera.
- Si la isla se ve gris o negra (algunos drivers de video no manejan la transparencia), activar **Modo ventana (sin transparencia)** en Opciones > General o en el menú de la bandeja: la isla pasa a ser una ventana normal.

Solo Windows 10 u 11 (64 bits). Hace falta [Claude Code](https://code.claude.com/docs/en/overview) 2.1.78 o más nuevo, la versión nativa (`claude.exe` en el `PATH`). Si se instaló con npm, correr `claude install` una vez.

### Primeros pasos

1. **Instalar Claude Code**, el agente de programación de Anthropic que funciona en la terminal: seguir la [guía de instalación](https://code.claude.com/docs/en/setup) (la versión nativa).
2. **Instalar Villagent**: descargar `Villagent-Setup-x.y.z.exe` ([enlace directo a la última](https://villagent.wampaland.com.ar/download/setup)) y ejecutarlo. Se abre solo al terminar; después se encuentra en el menú Inicio.
3. **Abrir la primera terminal**: una tarjeta de bienvenida busca Claude Code (si falta, enlaza la guía de instalación; si está instalado con npm o es viejo, dice qué correr; Reintentar vuelve a buscar sin reiniciar), permite elegir el monitor de la isla cuando hay más de uno, y **Elegir carpeta** arranca claude ahí, con su aldeano.
4. **Abrir más**: **Ctrl+Shift+O** abre una terminal nueva en la carpeta que se elija; **Ctrl+Espacio** (o Ctrl+Shift+N) abre otro claude en la misma carpeta que la terminal activa. **Grupos**: el **Grupo** del selector (Tab) pone la terminal nueva en un grupo o en uno nuevo; el **⋯** de un grupo (o clic derecho en su nombre) tiene **Nueva terminal aquí** y **Nuevo grupo**; clic derecho en una marca > **Mover a** la pasa a otro grupo, a sin grupo o a uno nuevo (o arrastrar la marca sobre el nombre de un grupo).
5. **Moverse**: **Ctrl+Shift+P** busca una terminal por nombre, carpeta, grupo o estado; las marcas de la tira de abajo se arrastran para ordenarlas o pasarlas a otro grupo. Todos los atajos (también en Opciones > Atajos):

<!-- shortcuts:es -->
| Teclas | Acción |
| --- | --- |
| Ctrl+Shift+P | Buscar una terminal (nombre, carpeta, grupo, estado) |
| Ctrl+Shift+A | Ir a la próxima que te necesita |
| Ctrl+Shift+N | Otra claude en la misma carpeta |
| Ctrl+Shift+O | Nueva terminal en otra carpeta |
| Ctrl+Shift+W | Cerrar la terminal |
| Ctrl+Shift+T | Reabrir la última cerrada |
| Ctrl+Shift+E | Menú de la terminal |
| Ctrl+Shift+G | Menú del grupo |
| Ctrl+Shift+I | Menú de la isla |
| Ctrl+Shift+F | Buscar en el historial |
| Ctrl+Shift+R | Ver la última respuesta en una tarjeta |
| Ctrl+Shift+H | Mostrar u ocultar la aldea |
| Ctrl+Shift+D | Dividir con la anterior o quitar la división |
| Ctrl+Shift+M | Silenciar |
| Ctrl+Shift+, | Opciones |
| Ctrl+Space | Otra claude en la misma carpeta |
| Ctrl+1..8 | Ir a la terminal 1 a 8 |
| Ctrl+9 | Ir a la última terminal |
| Ctrl+Tab | Siguiente terminal (despierta una dormida) |
| Ctrl+Shift+Tab | Terminal anterior |
| Ctrl+= / Ctrl+- / Ctrl+0 | Letra más grande, más chica, normal |
| Ctrl+Shift+Space | Traer Villagent desde cualquier app |
| Win+Shift+N | Nueva claude desde cualquier app |
<!-- /shortcuts:es -->

### Instalación

Descarga desde [Releases](https://github.com/facuga7van/villagent/releases), o directo desde la web: [instalador](https://villagent.wampaland.com.ar/download/setup) · [portable](https://villagent.wampaland.com.ar/download/portable). Ante la duda, el instalador.

- **Instalador** (`Villagent-Setup-x.y.z.exe`, recomendado): se instala solo para el usuario actual (sin permisos de administrador) y agrega una entrada en el menú Inicio. Busca versiones nuevas y las ofrece en la bandeja y en Opciones > Acerca de; puede iniciarse con Windows (Opciones > General).
- **Portable** (`Villagent-x.y.z-portable.exe`): un solo archivo, no instala nada. No se actualiza solo ni puede iniciarse con Windows.

**SmartScreen.** Villagent no está firmado (un certificado cuesta dinero y este es un proyecto gratuito), así que Windows muestra *"Windows protegió su PC"* las primeras veces que se abre una versión nueva. Para seguir: **Más información** y luego **Ejecutar de todas formas**.

**Verificar la descarga.** Cada versión publica el SHA-256 de sus archivos. En PowerShell:

```powershell
Get-FileHash .\Villagent-Setup-x.y.z.exe -Algorithm SHA256
```

Se desinstala desde Configuración de Windows > Aplicaciones. Las terminales y la configuración quedan en `%APPDATA%\Villagent` hasta que se borre esa carpeta.

### Cómo sabe qué hace Claude: hooks

Villagent nunca modifica `~/.claude/settings.json`. Para cada terminal de Claude escribe un pequeño archivo de configuración en su propia carpeta de datos e inicia Claude con `claude --settings <ese archivo>`. Claude Code suma esos hooks a los propios.

- Son [hooks `http`](https://code.claude.com/docs/en/hooks) de Claude Code que envían cada evento a un servidor de Villagent en `127.0.0.1`, en un puerto al azar elegido en cada inicio. Los eventos son `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop` (los subagentes aparecen como aprendices junto a su aldeano), `PreCompact` y `PostCompact` (el aldeano va a su casa mientras su sesión se compacta). Para envejecer a los aldeanos, Villagent también lee el final de la transcripción de la sesión (el `transcript_path` que mandan los hooks) para saber cuánto contexto usa; nunca la escribe.
- `SessionStart` solo acepta hooks de comando, así que ese es una llamada a `curl` al mismo servidor local (`curl` viene con Windows 10 y 11). Le informa a Villagent el id de la sesión, que es lo que permite retomar la conversación después de reiniciar.
- El servidor responde cada hook al instante con una respuesta vacía: nunca aprueba ni rechaza nada y nunca demora a Claude. Solo lee el evento para mover al aldeano. Los pedidos que vienen de una página web se rechazan.

Nada de esto sale de la computadora.

### Privacidad

Villagent usa la red en solo dos casos. La búsqueda de actualizaciones: un pedido de solo lectura a las Releases de GitHub de este repositorio, al iniciar y cada 4 horas, que no envía datos de la persona ni de su trabajo. Se desactiva en Opciones > Acerca de. La versión portable nunca busca actualizaciones; en su pestaña Acerca de, el botón Ver versiones abre la página de Releases. Y los comentarios, solo al hacer clic en Enviar en Opciones > Acerca de > Enviar comentarios (también en el menú de la bandeja): un pedido con el mensaje, el tipo elegido, el email si se escribe, el idioma de la app, la versión de Villagent y la de Windows. Nunca registros, rutas, contenido de las terminales ni nombres de proyectos. Un borrador sin enviar queda en la PC. No hay telemetría.

### El arte no está en este repositorio

El pixel art es [Sunnyside World](https://danieldiggle.itch.io/sunnyside), de Daniel Diggle. Su licencia permite usarlo en proyectos gratuitos y comerciales, así que la aplicación publicada incluye los sprites que dibuja. El pack en sí nunca se publica aquí ni por separado.

Correr desde el código fuente sin el pack funciona: la aldea se dibuja con reemplazos simples y la consola lo avisa una vez. Para usar el arte real, descargar el pack gratuito desde su página de itch.io y extraerlo en `assets/sunnyside/pack/`, de modo que exista `assets/sunnyside/pack/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/`. Git ignora esa carpeta.

### Desde el código fuente

```bash
npm ci
npm start          # ejecutar
npm test           # tests unitarios
npm run dist       # instalador + portable en dist/ (copia solo el arte que usa; falla si falta un archivo)
```

`ALDEA_PACK_DIR=<carpeta>` usa un pack que está fuera del repositorio.

El código tiene licencia MIT ([LICENSE](LICENSE)). El arte de Sunnyside que incluye la aplicación publicada mantiene su propia licencia y no está cubierto por ella. Los créditos están en [CREDITS.md](CREDITS.md).
