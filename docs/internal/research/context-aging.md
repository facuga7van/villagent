# El aldeano envejece con la ventana de contexto

Fecha: 2026-11-29. Claude Code 2.1.322 (el de la PC). Idea del autor: `docs/feedback.md`, "## Ideas", 2026-11-28. Rama `night/aging`.

## De dónde sale el dato (verificado contra la doc oficial)

| Pregunta | Respuesta | Fuente |
|---|---|---|
| ¿Algún hook trae el % de contexto? | **No.** Los campos comunes son `session_id`, `transcript_path`, `cwd`, `permission_mode`, `effort`, `hook_event_name` (+ `prompt_id`, `scratchpad_dir`). Ninguno trae tokens ni %. | [hooks: Common input fields](https://code.claude.com/docs/en/hooks#common-input-fields) |
| ¿Y `context_tokens`? | Existe, pero solo en `SessionStart` con `source` `resume`/`fork` (y en `PreModelSwitch`). No sirve para seguir la sesión en vivo. | [hooks: SessionStart input](https://code.claude.com/docs/en/hooks#sessionstart-input) |
| Inicio de compactación | `PreCompact`, matcher/`trigger` `manual` (`/compact`) o `auto` (ventana de auto-compact **y** compactación por inactividad). Trae `custom_instructions`. Acepta hooks `http`. Un 2xx vacío no bloquea ni agrega instrucciones al resumen. | [hooks: PreCompact](https://code.claude.com/docs/en/hooks#precompact) |
| Fin de compactación | `PostCompact` existe: `trigger` + `compact_summary`. Acepta `http`. Además `SessionStart` corre con `source: "compact"` (solo `command`/`mcp_tool`; Villagent ya lo recibe por su curl). | [hooks: PostCompact](https://code.claude.com/docs/en/hooks#postcompact), [hooks: SessionStart](https://code.claude.com/docs/en/hooks#sessionstart) |
| Qué eventos aceptan `http` | PreCompact y PostCompact están en la lista "command, http y mcp_tool". SessionStart solo command/mcp_tool. | [hooks: hook types per event](https://code.claude.com/docs/en/hooks#prompt-based-hooks) (lista justo antes) |
| `transcript_path` | Se escribe en forma asíncrona y puede ir atrasado respecto del hook. | [hooks: Common input fields](https://code.claude.com/docs/en/hooks#common-input-fields) |
| Status line | Tiene `context_window.used_percentage` = `input + cache_creation + cache_read` sobre `context_window_size`. Villagent **no** lo usa: para recibirlo habría que poner un `statusLine` en el `--settings` de la terminal, y eso pisa el del usuario. | [statusline: context window fields](https://code.claude.com/docs/en/statusline#context-window-fields) |
| 200K vs 1M | 1M nativo: Fable, Sonnet 5+, Haiku 5.5, Opus 4.7+. Opus/Sonnet 4.6: 200K salvo la variante `[1m]`. `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` vuelve todo a 200K. | [model-config: Extended context](https://code.claude.com/docs/en/model-config#extended-context) |
| Umbral de auto-compact | Por defecto compacta al llegar al límite del modelo; los de 1M nativo, cerca de **967K**. Se puede fijar con `/autocompact`, `autoCompactWindow`, `--autocompact` o `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (este gana). La doc aclara que con la variable puesta, `used_percentage` ya no dice cuándo compacta. | [model-config: auto-compact window](https://code.claude.com/docs/en/model-config#set-the-auto-compact-window), [default thresholds](https://code.claude.com/docs/en/model-config#default-auto-compact-thresholds) |
| Compactación por inactividad | `idleCompaction` (default on): compacta una conversación de 200K+ tokens tras ~1 h sin actividad. Llega como `PreCompact` `auto`. | [settings: idleCompaction](https://code.claude.com/docs/en/settings-reference#idlecompaction) |

**Lo que se ve en transcripts reales (los del autor, solo lectura):** cada respuesta del asistente es una línea `"type":"assistant"` con `message.model` y `message.usage`. Las compactaciones dejan una línea `{"type":"system","subtype":"compact_boundary","compactMetadata":{"trigger","preTokens","postTokens"?,...}}`; `postTokens` aparece en las versiones nuevas. Una misma sesión de Opus 5.5 compactó a 223K, 311K, 640K (inactividad) y 967K (ventana). El `model` del transcript nunca lleva `[1m]`; hay un `requestedModel` (no documentado) que podría llevarlo. Existen respuestas `"model":"<synthetic>"` (errores de API) con usage en cero: se saltean. Transcript más grande visto: 70 MB.

## Decisión: cómo se calcula el %

- **Fuente:** la cola de `transcript_path` (el de cualquier hook). `main/context.js` lee 256 KB desde el final (4x más si no encuentra nada, tope 16 MB, nunca el archivo entero). Medido sobre el transcript de 70 MB: 2 ms.
- **Fórmula:** la de la status line, `input + cache_creation + cache_read` de la última respuesta de la conversación principal (sin `isSidechain`, sin `<synthetic>`), sobre la ventana. Así el número coincide con el que el usuario ve en su status line / en Warp.
- **Ventana:** por el `model` de esa respuesta (tabla de arriba); `[1m]` en el `model` de SessionStart o en `requestedModel` fuerza 1M; pasar los 200K implica 1M.
- **Si hay ventana de auto-compact explícita** (`CLAUDE_CODE_AUTO_COMPACT_WINDOW` en el entorno de Villagent, o `--autocompact` en los argumentos de claude de Opciones), el 100 % es esa ventana: es cuando de verdad compacta.
- **Cuándo se lee:** tras `Stop`, `PostToolUse(Failure)`, `PostCompact`, `SessionStart`, `SubagentStop`, con debounce de 1,5 s por terminal (el transcript va atrasado).
- **Compactación:** `PreCompact` (ahora registrado como `http`, igual que los demás) abre; `PostCompact` o `SessionStart compact`, el primero que llegue, la cuenta y borra el %. Un `Stop`/`StopFailure` en el medio la cierra sin contar (falló: el % queda, el aldeano sale viejo). Un timer de 10 min cierra una que nunca avisó. `SessionStart` `startup`/`clear` pone todo en cero.

## Huecos conocidos

- Una sesión de Opus/Sonnet 4.6 `[1m]` sin `model` en SessionStart lee 200K hasta pasar los 200K tokens: envejece de más.
- Gateways con IDs desconocidos: 200K por defecto.
- `transcript_path` atrasado: el % puede ir una respuesta atrás.

## Diseño elegido (valores por defecto, para revisar)

| % de la ventana | Etapa | Qué cambia |
|---|---|---|
| < 25 | 0 joven | nada |
| 25-50 | 1 | se agrisan las luces del pelo (las primeras canas) |
| 50-75 | 2 | pelo gris (rampa gris oscura de ENDESGA 32), pasea a 0,9x |
| 75-85 | 3 | pelo gris claro, pasea a 0,8x |
| ≥ 85 | 4 viejo | pelo blanco, encorvado (la cabeza 1 px abajo y 1 adelante), bastón dibujado a mano, pasea a 0,6x: la etapa final se distingue a simple vista de la anterior |

- **La sombra del flequillo no es pelo (revisión del autor):** la capa de pelo también pinta, en tonos de piel, la sombra que el pelo proyecta sobre la frente (la fila sobre los ojos; bowlhair y mophair). Antes se agrisaba como pelo y en bowlhair quedaba una línea blanca. Ahora `shadowOf` la encuentra por posición (un tono de piel con la cara visible justo debajo, más lo que se le une) y la deja intacta; el swap de piel la sigue alcanzando. La corona de bowlhair, también #bb6d53, sí se agrisa. Verificado en los 6 peinados y las 5 animaciones (`aging/v2/shadow-fix-*`).
- **Ventana de auto-compact de los settings (solo lectura):** `autoCompactWindow` y `modelSettings[modelo].autoCompactWindow` (gana sobre el de arriba en el mismo archivo), en `<cwd>/.claude/settings.local.json`, `<cwd>/.claude/settings.json` y `~/.claude/settings.json`, en ese orden de precedencia; `"auto"` = ninguna. Por encima: `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, luego `--autocompact`. Los managed settings no se leen. Nunca se escriben.
- **El conteo de compactaciones se guarda en la terminal** (`aldea.json`): sobrevive a reiniciar Villagent; una sesión nueva (`startup`/`clear`) arranca en 0.
- Más lento solo el paseo (`wander`/`move`): nunca la caminata a su lugar cuando cambia de estado (lo que el usuario espera ver).
- Encorvado y bastón solo en `idle`/`walk`/`look`: las herramientas necesitan las dos manos.
- Al compactar: camina a su casa y se queda adentro; los vidrios de esa casa se encienden (#fee761, a cualquier hora: ventanas, el montante sobre la puerta, la ventana propia de una choza y la del ala de un salón) y su chimenea humea si la tiene (muchas casas no tienen: entonces solo la luz). Al terminar sale joven, con una pluma más en la cabeza (cañón azul, punta blanca: se lee también sobre pelo blanco; hasta 3, el tooltip dice el número real).
- El "!" siempre gana: con `attn` el aldeano no entra (o sale) aunque compacte, y la caja del "!" es idéntica sobre un viejo (check `aging-bang-same`).
- Tooltip: `... · contexto 83 % · compactada 2 veces` (`compactando` mientras dura).
- Opciones > Isla > "Envejecer con el contexto", encendido por defecto. Apagado: todos jóvenes, nada en el tooltip.
- Movimiento reducido: entra y sale de la casa sin caminar.

### Alternativas descartadas

- **Statusline propia** (dato exacto y en vivo): pisa la del usuario. Descartada por regla.
- **Denominador = umbral de auto-compact por defecto (967K en 1M):** no coincide con lo que muestra la status line y depende de detalles no documentados con precisión ("about 967K").
- **Leer el transcript entero para contar compactaciones:** 70 MB en el SSD lento.
- **Plumas en abanico / cinta:** a 3 px no se cuentan 1/2/3. Las plumas separadas 2 px sí.
- **La biblioteca (ir al salón a dejar libros):** más camino y más ocupación del pueblo; la casa ya existe y es suya.
- **Marca de atención al fallar:** el naranja es del "!"; una compactación fallida ya deja un aldeano viejo (y si Claude falla, el estado `error`).

## Verificado con un Claude Code real (notebook, 2.1.326, 2026-11-29)

- **El archivo de settings que genera Villagent valida:** `claude -p --debug --settings <archivo> "di hola en una palabra"` no tira ningún error de settings ni de hooks. El log de debug muestra los POST `http` a `/PreCompact` y `/PostCompact`.
- **Orden real de un `/compact` manual:** `PreCompact` (manual), `SubagentStop` (el resumen corre como subagente), `SessionStart` `compact` (trae `model`) y `PostCompact` (~2,3 KB de `compact_summary`). La compactación la cuenta el `SessionStart compact`. En el transcript queda `compact_boundary` con `postTokens` (44.306 → 12.476): el % sale de ahí (1 %).
- **El % coincide con la cuenta propia:** 40.955 tokens de la última respuesta (Opus 5.5, 1M) = 4 %, tanto en el log de main como contado aparte en la fase AUTO `aging-real`.
- **Versión mínima:** `PostCompact` existe desde 2.1.76, los hooks `http` desde 2.1.63 y `PreCompact` desde mucho antes (CHANGELOG de anthropics/claude-code). El piso de Villagent es 2.1.78, así que no hace falta condicionar los dos hooks nuevos a la versión.
- **`/compact` y después Esc:** no llega ni `PostCompact` ni `Stop`. El reducer la cierra con el Esc (`interrupt`) o con el próximo prompt o herramienta (fase `aging-real-cancel`).
- **Un aldeano con "terminó" (listo) o con error se queda afuera aunque compacte.** Una compactación manual desde la terminal enfocada arranca en idle, así que ahí sí entra.
