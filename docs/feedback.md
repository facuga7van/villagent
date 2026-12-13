# Feedback del autor

Lo que el autor anota usando Villagent. Cada ítem: qué pasa, qué quiere, dónde vive en el código y su estado.

Estados: **pendiente**, **en curso**, **hecho** (con commit), **descartado**.

## Ventana y escritorio

### F1. Volver a Villagent con Alt+Tab o la taskbar — hecho, a probar (`620fbe7`, `34d93a1`): con un juego a pantalla completa, `Ctrl+Shift+Espacio` muestra la isla encima y al volver al juego se oculta sola; en modo isla hay un botón "Villagent" en la taskbar y en Alt+Tab que trae la isla con el panel enfocado; en modo ventana ese botón desaparece (queda el de la ventana); cerrar el panel con Esc o clic afuera NO debe reabrirlo (si pasa, revertir `34d93a1` solo); ninguna ventanita visible en ningún monitor
Jugando, el autor quiso tabear a Villagent y la ventana se ocultó; para recuperarla tuvo que tocar la tecla Windows o abrir los íconos ocultos de la bandeja. La isla va con `skipTaskbar` (`src/main/overlay.js`, único lugar que llama `setSkipTaskbar`). Existe el "modo ventana" (Opciones > General: ventana opaca con botón en la taskbar y Alt+Tab) y el atajo global `Ctrl+Shift+Espacio`, pero el autor no encontró ninguno de los dos.
Quiere: volver a la isla desde el teclado o la taskbar sin pasar por la bandeja. A decidir: botón en la taskbar también en modo isla (cuidando que Windows no la trate como app a pantalla completa) o hacer descubrible el atajo.

### F2. Soltar la isla donde uno quiere, sin imán — hecho, a probar (`e74e7da`): soltarla a pocos px de la barra de tareas o de una esquina queda exactamente ahí, sin línea guía ni deslizamiento; soltada pasando el borde queda pegada al borde; cambiar de tamaño (Chica/Normal/Grande) con una suelta conserva su esquina superior izquierda
Al moverla se pega a los bordes (hoy: guía y anclaje a menos de 24 px de un borde del dock). Quiere dejarla exactamente donde la suelta. El imán vive en `src/renderer/hit.js` (`magnet()`, el asentado de 2 frames, la animación `land`) y en `src/main/placement.js` (`dock`, `placeOnDrop`). Sin imán, al soltar la isla no se mueve ni un píxel.

### F3. Arrastre suave, sin saltitos — hecho en parte, a probar (`e74e7da`): arrastrar rápido y lento dentro de un monitor y soltar; no debe haber rebote al soltar
Ni durante el drag ni al soltar. Va con F2. Se fueron los dos saltos del imán al soltar (el resorte de main y el "asentado" de 2 frames, 2 px). Sospechosos que quedan, sin tocar: (a) `carry()` (`src/main/main.js`, al salir el cursor del monitor de la isla): la ventana vuelve a medir isla + panel y se re-ubica detrás de un velo de opacidad hasta 500 ms, un parpadeo esperable al cruzar de monitor; (b) al soltar dentro del monitor, el renderer toma la posición de su último `pointermove` (`landing` en `src/renderer/hit.js`) y main la de su último `dragTick` (`drag.at`, con su propia lectura del cursor): si el puntero se movió en el último frame difieren unos px y `land` desliza esa diferencia (además del redondeo a px físicos de `dev()` a 125 %); (c) la unión de 420 ms del recorte en `dragEnd` solo afecta el recorte, no la posición.

### F4. La terminal puede crecer hasta el 100 % — hecho, a probar (`befd177`): en vertical (Chica, Normal, Grande) el agarre llega hasta arriba de todo menos la fila de la barra; en pantalla completa vertical tapa la isla entera; en apaisado al costado de la isla llega a todo el alto
Hoy el panel topa en ~70 % del alto (`Math.round(a.height * 0.7)` / `island.height * 0.7` en `src/main/placement.js`, ~líneas 159 y 185). Quiere poder taparlo todo, aldea incluida.

### F5. Ocultar la aldea sola al agrandar mucho la terminal — hecho, a probar (`befd177`): agrandar la terminal hasta tapar 2/3 de la aldea y soltar: se oculta sola; achicarla bajo la mitad y soltar: vuelve; si la ocultaste con `Ctrl+Shift+H`, achicar no la muestra; entre 1/2 y 2/3 no cambia; en modo ventana o pantalla completa nunca se oculta sola
Con F4: pasado cierto alto, la aldea se oculta sola (lo mismo que `Ctrl+Shift+H`, `layout.collapsed`) y vuelve al achicar. Con histéresis para que no titile en el límite, y sin pisar lo que el usuario eligió a mano: si la ocultó con `Ctrl+Shift+H`, achicar la terminal no la vuelve a mostrar.

### F6. "Mini" pasa a llamarse "Ocultar aldea" — hecho (`329322c`)
El autor no entendió el modo mini: la aldea desaparece entera y queda solo la barra. Decisión del autor: se llama **Ocultar aldea** / **Mostrar aldea** en menús, tooltips, ayuda y en el `▲` de la barra. El comportamiento no cambia. Revisar además, con la aldea oculta, la franja de ~150 px entre la barra y la taskbar donde se veía otra ventana de atrás.

### F22. La terminal se mueve como una ventana normal; modo sin aldea — hecho, a probar (`9f2d541`, `c746dec`; spec `docs/internal/superpowers/specs/2026-12-07-terminal-window-design.md`): arrastrar desde la barra de título (fluido, queda donde se suelta), Aero Snap contra un borde, doble clic maximiza, agrandar desde los bordes, pasarla a otro monitor con otra escala; la × la esconde y vuelve con un aldeano, el atajo, la bandeja o la barra de tareas, en el mismo lugar y tamaño (también después de reiniciar); Ctrl+Shift+H u Opciones > General > Mostrar la aldea apaga y prende la aldea
Probando con un amigo (2026-12-07): mover la terminal daba trompicones, se acomodaba donde no quería, al cambiar de monitor se rompía, la barra de abajo igual. Causa: el panel vivía dentro de la ventana transparente de la isla (una ventana transparente no se redimensiona ni maximiza en Windows). Ahora la terminal es su propia ventana (la dueña del JS) y la isla una ventana hija transparente. Se fueron la isla mini (F5, F6 quedan obsoletos), los agarres del panel (F4) y el cierre al perder el foco por defecto (sigue en Opciones).

### F23. Minimizar la terminal congela el monitor de Villagent — hecho, a probar: Opciones > General > Compatibilidad de video (apaga DirectComposition al reiniciar; Fable: opt-in, no global, porque en algunas máquinas pone la transparencia negra). Si no alcanza, es de NVIDIA/Windows (driver), no nuestro
Rodrigo (2026-12-13, dos monitores): al minimizar la terminal, el monitor donde usa Villagent muestra una copia del primer monitor y queda congelado. No reproducido acá. Sospecha: con la terminal minimizada queda arriba solo la isla (ventana transparente, sin marco, `alwaysOnTop`; `src/main/overlay.js:409`), y si cubre el monitor entero (modo ventana o isla completa: `shapeOf` sin recorte) Windows/DWM o Chromium la tratan como app a pantalla completa y dejan de componer ese monitor. `restack()` (`src/main/main.js:1607`) corre en cada `minimize` y vuelve a apilar la isla. Datos de Rodrigo: Villagent en el monitor secundario (60 Hz), principal a 144 Hz, RTX 3060, la aldea en su tamaño más chico (no cubre el monitor: descarta la sospecha de pantalla completa), se descongela solo a los pocos segundos. Nueva sospecha: con la terminal minimizada, la isla transparente (DirectComposition) queda sola arriba del escritorio y Windows la pasa a un plano de overlay (MPO); MPO con NVIDIA y monitores de distinta frecuencia es una falla conocida (monitor congelado o mostrando otra imagen unos segundos; NVIDIA lo arregla apagando MPO). Pruebas pedidas: con la aldea oculta (Ctrl+Shift+H) ¿pasa?; abriendo `Villagent.exe --disable-direct-composition` ¿pasa?; con los dos monitores a 60 Hz ¿pasa?

## Terminal

### F7. Ctrl+Espacio: nueva claude en la misma carpeta — hecho (`dad4b3d`)
Como en Warp. Ya existe con `Ctrl+Shift+N` (`beside()` en `src/renderer/app.js:242`: mismo grupo, la carpeta real de la shell activa), pero nadie lo encuentra. Decisión del autor: `Ctrl+Espacio` hace eso y `Ctrl+Shift+N` queda como alias. Sin choques: el idioma del teclado de Windows es `Win+Espacio` y Claude Code no usa `Ctrl+Espacio` (verificado en https://code.claude.com/docs/en/keybindings). Costo aceptado: en PowerShell `Ctrl+Espacio` deja de abrir la lista de autocompletado (`MenuComplete`; `Tab` sigue andando).

### F8. Ctrl+V no pega imágenes — hecho (`b4d5238`, 0.4.1)
**En 0.4.0 seguía sin andar (reporte del autor).** Causa: el `clipboard` de main en Electron 45 no tiene `readImage` ni `readBuffer` (verificado corriendo el electron.exe del repo: "is not a function"); `clipFile` tiraba y `pasteClip` caía al `.catch` sin llegar a la rama de imagen. Los tests no lo vieron porque el portapapeles falso de AUTO sí tenía esas funciones. Ahora: `clip.has('image/png')` y `text/uri-list` → ruta. Prueba real en ConPTY con claude: `v` (Alt+V) pega `[Image #1]`, `` no hace nada.
La terminal intercepta Ctrl+V (`pasteClip` en `src/renderer/terminals.js`) y pide `clipRead`, que es solo `clip.readText()` (`src/main/main.js` ~1127): con una imagen viene vacío y no pasa nada. Arreglo: si el portapapeles no tiene texto pero sí una imagen, mandarle a la terminal la tecla con la que Claude Code pega imágenes, para que él lea el portapapeles (verificar en la doc de Claude Code cuál es en Windows: `Ctrl+V` crudo, `\x16`, o `Alt+V`).

### F9. Arrastrar un archivo desde el Explorador no pega su ruta — hecho, a probar (`491359c`; antes `f4bca34`)
El código existe (`src/renderer/terminals.js` ~41: `dragover`/`drop` sobre `#terms`; `webUtils.getPathForFile` en `src/preload.cjs`; `dropPaths` la pega entre comillas, sin Enter), pero el autor arrastró una imagen desde el Explorador y no lo dejó. Sospechas: la zona de la aldea deja pasar el mouse (`setIgnoreMouseEvents` en `overlay.js`) y se come el arrastre; Villagent corriendo como administrador y el Explorador no (Windows bloquea el arrastre entre niveles de integridad). Si anda, sumar una pista visual al arrastrar encima.
**Dato del autor (2026-12-01): no salía el cursor de prohibido, simplemente no pasaba nada.** O sea, Villagent sí recibía el arrastre: la teoría del mouse ignorado (`f4bca34`, chequeo cada 100 ms en main) probablemente no era la causa. Causa nueva más probable: el renderer le pasaba al puente (`api.pathsOf`) el `FileList` entero; el contextBridge lleva objetos `File` (el ejemplo de Electron para `getPathForFile`), pero un `FileList` puede llegar como objeto vacío → cero rutas, sin error. `491359c` pasa un arreglo de `File`. A probar: arrastrar una imagen del Explorador a la terminal abierta. Si anda, revertir `f4bca34` (sobra).

### F10. Cerrar una terminal con la ruedita (botón del medio) — hecho (`9732a07`)
Como las pestañas de Chrome, sobre las marcas de la barra (`src/renderer/strip.js`). Misma confirmación que el cierre normal si la sesión está ocupada. Cancelar el autoscroll de Chromium (`preventDefault` en `mousedown` con `button === 1`).

### F11. Permisos al abrir claude — hecho (por configuración)
El autor puso `--permission-mode bypassPermissions` en Opciones > Terminal > "Argumentos de claude" y le alcanza (la doc dice que equivale a `--dangerously-skip-permissions`). Mejora menor que queda: que ese campo sea más fácil de encontrar.

### F19. El autodormir mataba las tareas Bash en segundo plano — hecho (0.5.2)
El autor preguntó cuánto consumen las terminales dormidas; al medir apareció el riesgo. Una sesión de claude con tareas Bash en segundo plano (`run_in_background`: un dev server, un watcher, un Monitor) puede estar sin entrada ni salida en la PTY durante 60 min; el autodormir la mata (`ptys.kill`) y las tareas mueren con ella, sin aviso. Medido: `dardo` tenía ~12 `bash.exe` colgando de su claude.
Dónde: `sleepDue` en `src/shared/life.js` mira solo el estado del aldeano (`working`/`attn`/activa/`sessionId`); el tick de `src/main/main.js` (~689) no mira nada más. El reducer (`src/shared/reducer.js:42`) lee `background_tasks` del `Stop`, pero se queda solo con `type === 'subagent'`: las de Bash se descartan.
Hacer: no dormir una terminal con tareas en segundo plano vivas. Dos fuentes posibles: guardar en el registro las de `background_tasks` que no son subagentes (ver qué `type` y `status` trae Claude Code para Bash, no están documentados), o mirar si el proceso de claude tiene hijos `bash.exe` vivos (más robusto, cuesta un listado de procesos por tick). Al despertar una sesión dormida, esas tareas no vuelven: si igual se duerme, que el tooltip o la línea de dormido lo diga.
**Hecho:** el reducer cuenta en `shells` las `background_tasks` vivas que no son subagentes (`Stop` y `SubagentStop` traen la lista; un proceso nuevo o muerto las borra) y `sleepDue` no duerme a una terminal con alguna. Si un shell termina sin que llegue otro `Stop`, la cuenta queda vieja y solo la mantiene despierta (gasta RAM, no corta trabajo). Queda sin hacer: el aviso al dormirla a mano con Dormir.

## Aldea

### F12. Clic en el cartel del grupo abre su terminal — hecho (`96e461e`)
`hit()` en `src/renderer/scene/scene.js:1074` ya devuelve `kind: 'group'` para el cartel (`:1087`), pero el listener de clic (`scene.js:126`) solo atiende `'terminal'` y `'well'`. Sumar la rama: la terminal del grupo que pide atención, si hay; si no, la primera del grupo en la barra. Después `A.pick(id)` (`app.js:463`).

### F13. Un aldeano queda dibujado detrás de un arbusto — hecho (`89d1dc1`)
Causa: las regiones de paseo recortaban el sprite entero solo de las casas; de props, árboles y cultivos solo la huella, así que un destino de paseo podía caer detrás del arte. Ahora recortan el sprite de todo objeto con huella (menos animales): puede pasar caminando por detrás, nunca quedarse ahí.
Análisis: el orden de dibujo es correcto (aldeanos y objetos se ordenan por el pie, `scene.js` draw(); `prop.bushS` tiene foot 15 = su alto, sin error de dato). Lo que pasa: la huella de `prop.bushS` es de 7 px (`footprints.kinds.prop.maxH`) sobre 15 de arte, y un aldeano con los pies arriba de la huella queda detrás del cuerpo del arbusto, con las piernas tapadas. Probado agrandar la huella (`footprints.sprites` "prop.bushS" de 11 px): arregla eso pero rompe `test/villagers.test.js` ("a wander target...", t4 leg 1: un tramo recto que `nav.clear` no da por libre) con cualquier tamaño de 8 a 13 px, y mueve el golden y el sweep de decor (los temas reemplazan el arbusto y exigen caber en su huella). Hace falta primero entender ese tramo del nav; sin captura del caso no se tocó.
Captura del autor: el aldeano pelirrojo, al borde de un bosquecito, tapado por un arbusto que debería quedar detrás. Orden de dibujo por profundidad. Los arbustos los pone `src/shared/village/fill.js` (`EDGES`, slot `bush:i:j`, corridos al azar dentro de la celda). Revisar con qué pie se ordenan contra los aldeanos, o si el aldeano camina por donde el arbusto debería bloquear.

### F14. Piezas sueltas sin sentido junto al acantilado — hecho (`19ad276` + `e909fa9`, 0.4.1)
**En 0.4.0 quedaba una forja apagada sola en el pasto ("una chimenea"), con mineral y tocón.** `e909fa9`: el corral de cierre (`closing()`) ya no pone piezas de oficio sueltas (forja, mineral, fogata, yunque, estante, mesa, balde, etc.); solo tronco, tocón, barril, banco, macetas, cajas, arbustos, rocas y estatua.
Eran `prop.forge` + `prop.forgeB` apagadas (una montada sobre la otra) y una fogata: el corral de cierre del barrio (`closing()` en `town.js`) metía todos los props del tipo en dos filas. Ahora pone uno de cada clase (variantes y fuegos cuentan como uno) y ninguno de adelante tapa a otro. Efecto: el corral de torre pasa de 3 rocas a 1.
Captura del autor: junto a una casa, al borde del acantilado, dos columnas de bloques de piedra gris y una fogata con un tronco. Ninguna regla pone piedras junto a una fogata (`prop.campfire` en `assets/stamps.json` va con `log`/`stump`/`bench`/`barrelA`), y no hay sprites de muro ni columna en `assets/manifest.json`. Hipótesis: tiles de acantilado o escalera mal recortados. Hace falta el modo debug sobre esa celda.

### F15. Sombra ajena arriba del yunque — hecho (`3e5a8bf`)
En la animación de `Bash` (`assets/manifest.json:336`, `strike` sobre `prop.anvil`). Confirmado mirando la hoja: el recorte de `prop.anvil` (`manifest.json:137`, y 286, alto 18) se trae 2 filas de la sombra de la pieza de arriba. Arreglo: `y: 288, h: 16, foot: 13`. Verificar que el aldeano siga alineado al golpear.

## Barra de abajo

### F16. Nada indica que un grupo tiene menú con clic derecho — hecho (`ea792a6`)
El menú existe (`src/renderer/menu.js`), pero no se descubre. Hacer: un "⋯" que aparece al pasar el mouse sobre el grupo y abre el mismo menú con clic izquierdo, más un tooltip.

### F17. El grupo elegido en el selector se perdía al crear la terminal — hecho (`0fdcb8d`)
El autor eligió el grupo Westock abajo en el selector de nueva terminal y la terminal se creó sin grupo. Causa: en `src/renderer/picker.js` el grupo elegido a mano (`pickedGroup`) se reseteaba al pasar el mouse por otra fila (camino al clic), con las flechas o al escribir, y volvía el grupo por regla de la carpeta (ninguno). Ahora la elección queda hasta cerrar el selector.

### F18. Terminal con subagentes corriendo se veía libre o lista — hecho (`a72ba29`)
El autor: si una terminal tiene subagentes corriendo, no está libre ni terminó, está trabajando. Causa: el `Stop` del turno principal llega aunque sigan subagentes en segundo plano (`background_tasks` del propio `Stop`), y `src/shared/reducer.js` lo pasaba a listo/libre: sonaba, contaba como pendiente y el aldeano paraba con sus aprendices trabajando al lado. Ahora un `Stop` con aprendices vivos deja al aldeano trabajando (`held`); al terminar el último (`SubagentStop`) espera a que el principal se despierte a leer los resultados (la doc de sub-agents dice que llegan en un turno siguiente) y es ese `Stop` el que dice listo, una sola vez. Una pregunta de permiso gana (atención). Si nada llega: a los 2 min del último fin lo resuelve el tick de cada minuto de `main.js`; un fin perdido lo limpia `SessionStart` startup/clear/resume, el cierre del proceso o el vencimiento de 2 h que ya tenían los aprendices. Esc con el turno terminado ya no lo pasa a libre.

### F20. La bolita de una marca sin número no quedaba centrada — hecho
Con 10 o más terminales, las que no tienen atajo Ctrl+número (de la 9ª a la anteúltima de la barra; `numberOf` en `src/shared/order.js`, decidido así, como los navegadores) quedaban con la bolita corrida: el `.n` vacío seguía sumando el `gap` de la marca. Ahora `.mark .n:empty` no se muestra (`src/renderer/app.css`).

### F21. Un grupo se puede plegar — hecho, a probar
El autor: un grupo debería poder plegarse en la barra y mostrar un estado general, sobre todo si alguna terminal lo necesita o si terminó alguna. Clic en el nombre del grupo (en la barra) lo pliega y otro clic lo despliega; arrastrar el nombre sigue reordenando. Plegado muestra una sola marca con el estado más urgente: te necesita, después error, terminó, trabajando, libre, dormido (`foldSummary` en `src/shared/order.js`). Un clic en esa marca abre la terminal de ese estado; clic derecho da el menú del grupo; no se arrastra ni se cierra con la ruedita. Si la activa está en un grupo plegado, la marca lleva la línea de activa. Los Ctrl+número siguen igual. Se guarda en `ui.foldedGroups` (como `ui.mutedGroups`; "sin grupo" también se pliega). A probar: plegar, que llegue un "!" y que la marca lo muestre; reordenar arrastrando el nombre sin que se pliegue.

## Del 2026-11-28, ya resueltos en código

- La aldea no volvía a su lugar: superado, hoy el problema es el imán (F2).
- Grupo "Personal" impuesto en el primer arranque: ya no existe.
- No se entendía cómo abrir otra terminal: botón `+` en la barra y clic en el pozo.
- Selector de proyectos conocidos al abrir una terminal: existe (`src/renderer/picker.js`, carpetas de `~/.claude/projects/`).
- Barra con muchos grupos: scrollbar visible y pista de desborde (`strip.js`).
- Carrusel de la landing: flechas y rueda vertical → horizontal (`site/src/main.js`).

También de esa tanda, resueltos el 2026-12-01:
- **Espacio vacío entre la terminal y la aldea:** con la aldea visible ya es solo el `GAP` de 8 DIP. Con la aldea oculta la barra se separaba del panel (reporte del autor del 2026-12-01): ahora el panel se apoya sobre la barra sin hueco, a cualquier alto (`placement.miniPanel`, `9d879e3`).
- **Manejo de grupos:** las cuatro acciones existían; se hicieron descubribles (`cd0449d`): "Nuevo grupo" en el ⋯ del grupo y en la plaza, tooltip en cada marca ("arrastrá a otro grupo"), destino "sin grupo" al arrastrar aunque no haya terminales sueltas, párrafo de Grupos en el README.

## Ideas (no son bugs)

### El aldeano envejece con la ventana de contexto
Cuanto más cerca del 100 % está el contexto de su sesión, más viejo se ve el aldeano: pelo gris, camina más lento, pasado el 85 % encorvado y con bastón; el tooltip dice "contexto 83 %". Al compactar (`PreCompact`, después `SessionStart` con `source: "compact"`): entra a su casa a escribir sus memorias y sale joven, con una marca de veterano por cada compactación. Dato: `usage` del último mensaje del asistente en el `transcript_path` de los hooks, dividido por la ventana del modelo. Villagent no debe pisar el statusline del usuario. (Ya hay trabajo hecho: `src/shared/aging.js`, `test/aging.test.js`.)

### Temas
Tres niveles: tema de la interfaz (`theme.css`), tema del mundo por recoloreo de los sprites, y packs de arte nuevos (el más caro). Primero dark fantasy con algunas piezas. También le gustan: invierno nevado, embrujado/Halloween (necesita más árboles y piezas temáticas), otoño/cosecha (revisar decoraciones), primavera sakura (árboles enteros rosas; las casas se ven raras), desierto/oasis, volcánico, sepia y GameBoy (recolorear también a los aldeanos; el «!» nunca se toca), pastel acogedor. No eligió: cyberpunk, submarino.
