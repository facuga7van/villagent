# La cola de atención (2026-12-11)

Pedido de Facu: seguir sacando ideas de Orca y de herramientas parecidas, pero integradas, no como parches ("no me molesta que cambies lo que ya existe si va a quedar mejor"). Decidido con Fable 5.2 como advisor, a partir de dos investigaciones sin contexto previo: Orca a fondo (su orden "smart attention", el pedido #12577 "saltar al siguiente que espera") y otras apps (Claude Code Agent view, cmux, Warp, Superset, Cursor, Zed, la app de Codex).

## El problema

"Quién me necesita" se respondía en 8 lugares con 5 criterios: Ctrl+Shift+A (orden de la tira, `!` y después ✓), el atajo para traer el panel (el `!` más viejo), el toast (los `!` por antigüedad), Ctrl+Shift+P (`!`, ✓), el grupo plegado (el único que miraba errores), el cartel de un grupo, los contadores (`!` + ✓, sin errores) y el toast propio de las rutinas. Un error por límite de uso no contaba en ningún lado.

## La cola

`src/shared/order.js` `queue(list, states)`: las terminales que te esperan, en un solo orden.

1. Primero lo que bloquea: `!` (attn), después error, después ✓ (listo).
2. Dentro de cada clase, la que más espera (`since`, que el reducer conserva mientras el estado no cambia).
3. Empate: el orden de la tira.

La tira no se reordena: es memoria espacial, como la isla. La cola vive en las teclas, el switcher y los avisos.

Quién la usa:
- **Ctrl+Shift+A:** la siguiente de la cola después de la activa; si la activa no está en la cola, la cabeza. Repetirla recorre toda la cola y vuelve.
- **El atajo para traer el panel:** el primer `!` de la cola (`firstAttn`); un ✓ o un error nunca te traen solos.
- **Ctrl+Shift+P:** sin texto, la cola arriba (en su orden), después el resto en el orden de la tira, la activa última. Con texto, el puntaje y la cola como desempate.
- **El toast, el título "N más esperan", el contador de la tira, el cartel de un grupo, el grupo plegado.**
- **La bandeja:** el número cuenta lo que bloquea (`!` y error, `blocking`); el tooltip dice también cuántas terminaron ("Villagent · 2 te esperan · 1 terminó"). El flash de la barra de tareas sigue al número.

## Qué dice cada una (`say`)

El registro de cada terminal tiene `say`: una línea con lo que te dice mientras está en la cola. La pone el reducer y se va con cualquier cambio de estado.
- `!` por permiso: la herramienta y sobre qué ("Bash: npm test", "Edit: src/app.js"), textual (sin quitar marcas de markdown).
- `!` por pregunta: la primera pregunta de `AskUserQuestion`. `ExitPlanMode`: "Un plan para aprobar" (texto de i18n, `sayOf`).
- `!` por notificación: su mensaje, solo si nada más preciso vino antes.
- ✓: la primera línea de la respuesta, de `last_assistant_message` del `Stop` (la doc de hooks lo recomienda en vez de leer el transcript, que puede ir atrasado).
- error: el texto de la API (`last_assistant_message` del `StopFailure`), si no, el error en palabras (`errorText`).

Se ve en el toast, en la fila de Ctrl+Shift+P (en lugar de la carpeta, que queda en el tooltip), en el tooltip de la marca y en el pie de la tarjeta de respuesta.

## Visto

Una sola definición: mirar = esa terminal activa con la ventana enfocada (el evento `focus` de siempre).
- ✓ pasa a libre (como antes).
- error queda `seen`: se sigue dibujando como error, pero sale de la cola. Un error nuevo vuelve a entrar.
- `!` nunca se marca por mirarlo: sale al responderlo (una tecla, el próximo hook).

## Un solo aviso (`notify` en main)

Reemplaza `notifyAttn` y el toast de fin de las rutinas. Cuando una terminal entra a la cola, un toast (ráfaga de 800 ms) para todas las de la cola que lo merecen, en su orden, con su `say`; nunca la que estás mirando.
- `!` y error: con la isla fuera de pantalla y la ventana sin foco (como antes).
- ✓: el de una rutina siempre (nadie lo pidió); el de cualquiera con "También cuando termina" (Opciones > Sonido), como un `!`.
- El clic va a la cabeza de la cola en ese momento.

Las rutinas solo conservan su toast propio para "no pudo arrancar" (no hay terminal que lo diga). La fila de Opciones > Rutinas toma la línea del `say` del ✓.

## Segunda ronda (Fable): la cola también en la isla

- **La isla:** burbuja = está en la cola (`waits` en `scene.js`: un `!`, un ✓, un error sin ver). Un error visto conserva el humo ("está roto") pero pierde la ✗ ("te espera"). Solo el `!` de la cabeza de la cola rebota y parpadea; los demás `!` quedan quietos (mismo naranja). Con un solo `!`, nada cambia; con varios, el que se mueve es el que abre el toast y el atajo. La edad no se dibuja: el orden ya es la edad. La isla y la tira no se reordenan.
- **Auto-sueño:** nunca duerme a una que está en la cola (`sleepDue` usa `needs`): dormida, un ✓ sin leer o un error sin ver salían de la cola en silencio ("la dejé toda la noche"). Cuesta RAM hasta que la mirás.
- **La píldora de la tira:** cuenta lo mismo que la bandeja: lo que bloquea en naranja; sin eso, los ✓ en gris ("2 terminaron"). Su tooltip es la frase del tooltip de la bandeja (`waitWords`). El clic recorre toda la cola (Ctrl+Shift+A).
- **No:** "trabajando sospechoso" por inactividad (pide un umbral calibrado; sin el hook `Interrupt` es una heurística sobre otra), desvanecer ✓ viejos, que "Silenciar el grupo" saque de la cola (es solo sonido y avisos), texto o edad sobre las cabezas.

## Afuera

- **Responder un permiso desde la tarjeta reteniendo el hook `PermissionRequest`** (lo hace Orca): la doc no dice si el diálogo de la terminal se muestra mientras el hook espera; si no, "saltar ahí" mostraría una terminal vacía. Además los hooks tienen `timeout: 2` para que Villagent nunca frene a Claude, y aprobar un comando desde una línea, sin el diálogo, es menos seguro. Con `say` el salto ya llega sabiendo qué pide. Para después: probarlo a mano con una retención de 10 s.
- **Comando de setup por worktree, `sharedDirectories`, archivar:** ejecución arbitraria desde un archivo del repo; en Windows, borrar un worktree puede seguir un junction y llevarse el `node_modules` original; cerrar ya pregunta si borrar y Ctrl+Shift+T reabre.
- **Mensajes en cola, prompts guardados, lista de triage de rutinas:** Claude Code ya encola lo que se escribe mientras trabaja; una rutina Manual es un lanzador guardado; las corridas entran a la misma cola.
- **Hook `Interrupt`:** pide Claude Code 2.1.335 o más nuevo; sigue la heurística de Esc.

AUTO: `notify` (toast agrupado con el `say`, la bandeja), `nav` (Ctrl+Shift+A recorre la cola; `queue-island` y `queue-head-moves`: las burbujas, la cabeza, la píldora), `routines` (el ✓ de una corrida avisa por la cola). Unit: `order`, `reducer` (`say`, `seen`), `signals`, `switcher`, `tray`.
