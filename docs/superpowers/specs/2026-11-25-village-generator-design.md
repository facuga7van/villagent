# Aldea: generador procedural de la aldea (diseño, 2026-11-25)

Estado: **propuesta, espera el OK de Facu sobre el mockup.** No hay código todavía.

Mockups (armados a mano con los sprites reales del pack, siguiendo las reglas de este documento):

- `D:\tmp\aldea-village-mockup-1080.png` (360x187 lógicos a 3x)
- `D:\tmp\aldea-village-mockup-1440.png` (lo mismo a 4x)
- `D:\tmp\aldea-village-mockup-tall.png` (360x280 lógicos a 3x: cómo se llena el alto extra)
- Script que los arma: `D:\tmp\aldea-mock\scene.py` (PIL, vecino más cercano). Sirve de referencia de coordenadas, no es código de producto.

Decisiones ya tomadas por Facu: aldeanos de costado OK, recolor de techos OK, **variedad de casas** (no una casa repetida), Bash = MINING + yunque, la tira queda arriba de la escena.

## 1. Idea

Procedural pero dirigido: el generador **no inventa formas**, elige y ubica **estampas** dibujadas a mano (un edificio con su entorno). El azar solo decide qué estampa, qué variante y pequeños corrimientos. Sin WFC, sin Perlin.

La escena son cuatro franjas horizontales. La densidad va por franja:

| Franja | Qué hay | Densidad |
|---|---|---|
| Fondo | Bosque detrás y entre las casas; los edificios de cada barrio | Alta |
| Calle | 4 px de pasto + 16 px de tierra, de lado a lado; un parche de tierra bajo cada puerta | Solo suelo |
| Caminata | Pasto. Acá viven los aldeanos, sus mesas y los globos | **Casi vacía** |
| Frente | Patios de cada barrio: cultivos cercados, corral, depósito, fragua, aljibe. Lo corta el borde de abajo | Alta |

Jerarquía de lectura (igual que visual-direction §4.4): `!`, `✓`, aldeanos, edificios y nombres, suelo.

## 2. Interfaz

```js
layout(groups, counts, w, h, seed, measure)
  -> { ground, objects, walkAreas, lots, labels, minHeight, minWidth }
```

Pura. `groups` ordenados; `counts { [groupId]: n }`; `w`, `h` en px lógicos; `measure.size(name) -> { w, h, foot }` y `measure.text(s) -> px` (los tamaños salen del manifest, nunca de acá).

| Campo | Forma | Notas |
|---|---|---|
| `ground` | `[{ name, x, y }]` | Tiles y parches planos, en orden de pintado. Se pre-renderizan una vez |
| `objects` | `[{ name, x, y, flip, lift?, anim?, group? }]` | `x, y` = pie del sprite y **clave del orden por Y**. `lift`: px que se dibuja por encima de su pie (chimenea sobre el techo, aspas, humo, cultivo sobre su tierra): ordena con su edificio, se dibuja arriba. `anim: { fps, phase, when? }` para tiras; `when: 'working'` = solo si alguien del grupo trabaja |
| `walkAreas` | `{ [groupId]: { x, y, w, h, calm: { y } } }` | Donde pueden pisar. `calm.y`: desde ahí hacia abajo un globo sobre la cabeza solo tapa calle o pasto; quien se detiene con `!`/`✓` se para ahí |
| `lots` | `[{ group, x, w, tier, level, door: { x, y }, sleep: [{ x, y, facing }], hit: [{ x, y, w, h }], pens: [{ x, y, w, h }] }]` | `hit` = click derecho en el edificio. `pens` = rectángulos donde deambulan los animales |
| `labels` | `[{ group, x, y, w, h, name }]` | Cartel del grupo. Se dibuja último entre lo estático |
| `minHeight` | px | Por debajo, la escena baja la escala (regla ya acordada) |
| `minWidth` | px | **Agregado propuesto**: lo mismo a lo ancho, para 7-8 grupos en ventanas angostas |

Sin mapa de colisión: las áreas de caminata están libres por construcción y un aldeano solo sale de la suya para ir a su puerta. Si algún día hace falta, se agrega.

## 3. Edificios

El manifest gana una sección `buildings`: cada edificio es una receta de rects del tileset que `sprites.js` arma **una vez** en un canvas propio. Para el layout es un sprite más (`bld.<id>.<techo>`).

| Id | Qué es | Tamaño | Estado |
|---|---|---|---|
| `hut` | Casita a dos aguas completa del tileset | 32x56 | En el mockup |
| `flat-NxR` | Casa de techo plano del kit: N columnas (1-4), R filas de techo (2-3). Pared con `w` ventana, `d` puerta, `p` lisa por columna | (16+16N) x (24+16R): de 32x56 a 80x72 | En el mockup: 4x3, 2x3, 2x2 |
| `mill` | `hut` + aspas (`spr_deco_windmill_strip9`, 9 frames) | 96x96 las aspas | En el mockup. El pack no trae cuerpo de molino |
| `gable` | Casa grande a dos aguas del kit | 128x64 | **No armada**: el kit trae huecos celestes para ventanas y puerta. Hay que armarla a mano y mostrarla antes de usarla |

Color: el techo sale del color del grupo con la tabla `roofs` del manifest (5 colores nativos, 3 por palette swap).

## 4. Estampas

Una estampa es un JSON con coordenadas **relativas al lote**: `x` desde el borde izquierdo del lote, `y` desde la línea de base de su franja (negativo = hacia arriba). El color no está en la estampa: `{roof}` se resuelve por grupo.

```json
{
  "id": "granja.casona-molino",
  "type": "granja", "role": "landmark", "level": 1,
  "band": "back", "w": 128,
  "parts": [
    { "name": "bld.hut.{roof}", "x": 20, "y": -6 },
    { "name": "mill.blades", "x": 20, "y": -6, "lift": 4, "anim": { "fps": 8, "when": "working" } },
    { "name": "bld.flat-4x3.{roof}", "x": 84, "y": 0, "main": true },
    { "name": "prop.chimney1", "x": 114, "y": 0, "lift": 50, "smoke": true },
    { "name": "prop.log", "x": 122, "y": 0 }, { "name": "prop.barrel", "x": 129, "y": -10 }
  ],
  "door": { "x": 76, "y": 0 },
  "sleep": [{ "x": 91, "y": 2, "facing": "left" }, { "x": 61, "y": 2, "facing": "right" }],
  "label": { "x": 74, "y": -72 }
}
```

```json
{
  "id": "granja.huerta",
  "type": "granja", "role": "yard", "level": 1,
  "band": "front", "w": 128, "rowH": 12,
  "parts": [
    { "fence": "run", "x": 2, "y": 0, "cols": 8, "gap": 5 },
    { "rows": "crops", "x": 9, "y": 25, "w": 72, "step": 11, "kinds": ["wheat", "pumpkin", "sunflower", "kale", "radish"], "stage": 5 },
    { "name": "animal.chicken", "x": 100, "y": 31, "anim": { "fps": 4 }, "pen": { "x": 86, "y": 16, "w": 40, "h": 22 } }
  ]
}
```

```json
{
  "id": "correo.casita-jardin",
  "type": "correo", "role": "landmark", "level": 1,
  "band": "back", "w": 72,
  "parts": [
    { "fence": "rect", "x": 6, "y": -34, "cols": 2, "rows": 2 },
    { "rows": "crops", "x": 16, "y": -16, "w": 26, "step": 13, "kinds": ["sunflower", "cabbage"], "stage": 5 },
    { "name": "prop.signRed", "x": 39, "y": 1 },
    { "name": "bld.hut.{roof}", "x": 52, "y": 0, "main": true }
  ],
  "door": { "x": 52, "y": 0 },
  "sleep": [{ "x": 66, "y": 2, "facing": "left" }],
  "label": { "x": 48, "y": -56 }
}
```

`fence` y `rows` son los dos únicos generadores dentro de una estampa (una cerca de tiles de 16 px; filas de cultivo que se repiten mientras haya alto). Todo lo demás es una lista de sprites.

Catálogo inicial (2-3 por tipo; el mockup muestra las marcadas con *):

| Tipo | Edificio principal | Patio del frente |
|---|---|---|
| `granja` | casona 4x3 + molino *; casona 3x2 + huerta cercada al lado | huerta con cerca y gallinas *; corral de ovejas |
| `deposito` | galpón alto 2x3 + cajones *; galpón 3x2 + barriles | pila de cajones y barriles *; corral con tarima y escalera |
| `forja` | taller 2x2 + casita vecina *; taller 3x2 con chimenea | fragua + pileta + mineral *; tocón, leños y fogata |
| `correo` | casita + jardín cercado + cartel rojo *; casa 2x2 + puesto | aljibe con techo y flores *; banco rojo y macetas |
| `molino` | molino + casita; molino + casa 2x2 | trigo en filas; fardos y gallinas |
| `taller` | casa 3x2 + mesa y estante afuera; casa 2x3 + tablones | tablones, escalera y cajones; tocones |
| `posada` | casa 4x2 con dos chimeneas; casa 3x3 + puesto | mesas y bancos rojos; aljibe y barriles |
| `torre` | casa 1x3 (angosta y alta) + casita; dos casas 1x3 | piedras y arbustos; estatua |

Vecinos (casas extra del barrio) según terminales: 0-1 → ninguno, 2-3 → 1, 4-6 → 2, 7+ → 3. Son `hut`, `flat-1x2` o `flat-2x2` del color del grupo. Van primero al lado del edificio principal; si no entra, a la franja del frente (si tiene 62 px o más); si tampoco, no se dibujan.

## 5. Algoritmo

1. **Franjas** (`bands(h)`): base de las casas `yb = 78`, calle `yb+4..yb+20`, caminata 48 px, frente = el resto.
   - Alto de sobra (`h > 187`): ¼ al fondo (más filas de bosque, tope +26), ¼ a la caminata (tope 70), el resto al frente. Con 62 px o más de frente aparecen los vecinos de adelante y una segunda fila de patio; las filas de cultivo se repiten hasta el borde.
   - Alto justo: el frente se achica hasta 0, después la caminata hasta 30. `minHeight = 78 + 20 + 30 + 8 = 136`.
2. **Ancho de cada lote**: peso `3 + terminales` (hoy es `max(2, n)`: con 5/1/2/1 daba 163/65/65/65; así da 133/72/83/72; el mockup usa 132/72/84/72). Mismo reparto por llenado que `zones()`. Mínimo por lote = el mayor entre su nivel y lo que necesitan sus aldeanos (`16 * ceil(n / filas) + 12`).
   - `tier: 'full'` (72 px o más): edificio principal + vecinos + patio.
   - `tier: 'compact'` (44-71): solo `hut` o `flat-1x2`, sin vecinos; patio de una sola pieza. 8 grupos x 44 = 352: entran en 360.
   - Menos que eso: `minWidth = suma de mínimos` y la escena baja la escala.
3. **Por grupo, en orden**, con `rng = mulberry32(hash(group.id) ^ seed)` (ya existe en `wander.js`):
   - Se sortea **una vez** un orden de preferencia entre las estampas de su tipo y se toma la primera que entra en el lote. Achicar la ventana solo cambia la estampa cuando deja de entrar.
   - Cada hueco (vecino 1, patio, decoración del borde) usa su propio sub-rng `hash(group.id + ':' + hueco)`: agregar un hueco no corre los sorteos de los demás.
   - Se emiten `objects`, `door`, `sleep`, `hit` y el parche de tierra de la puerta.
4. **Calle**: tiles de tierra elegidos por `hash(columna)`, bordes de pasto arriba y abajo.
5. **Caminata**: el rango x del lote menos 6 px por lado. `calm.y = calle + 35`.
6. **Relleno por zonas**, en grilla con corrimiento (`hash(celda)`), rechazando lo que pise un edificio, un cartel o un área de caminata:
   - Fondo: un árbol cada 23 px en filas de 13 px detrás de las casas; un pino o arbusto en cada límite entre lotes.
   - Caminata: solo piezas de 13 px de alto o menos (matas, flores, piedritas), como mucho una cada 48 px, y solo a menos de 10 px de un límite de lote o del borde de abajo.
   - Frente: lo que deje libre el patio, con arbustos en los límites.
7. **Carteles**: centrados sobre el techo del edificio principal, pisándolo 5 px (como el "FELIX" de la escena de ejemplo del pack). Se recortan a `x del lote + 2 .. x + w - 2` y se truncan con `…` a `w - 4`. Cada cartel queda dentro de su lote: **no se pueden superponer**. `y >= 1`.

Lo que no cambia entre lanzamientos: todo depende de `group.id`, `seed` y las medidas. Agregar un grupo reparte los anchos de nuevo, pero el contenido de cada lote (en coordenadas del lote) queda igual mientras no cambie de `tier`.

## 6. Vida ambiente

- **Humo**: sale de la chimenea del edificio principal solo si alguien del grupo está en `working`. Grupo entero dormido = sin humo.
- **Aspas del molino**: giran solo si alguien del grupo trabaja.
- **Gallinas, ovejas, patos**: tira de 4 frames a 4 fps, desfasadas. Deambulan dentro de su `pen` con el mismo `step()` de `wander.js`. El pack no trae caminata de animales: se desplazan con el frame de reposo.
- **Cultivos**: quietos en v1.
- Todo lo ambiente respeta `motion: false` y se pausa con la aldea colapsada. Costo: unos 10 sprites más en la capa dinámica.

## 7. Crecimiento (v2, no se construye ahora)

Lo único que queda hoy: el campo `level` en cada estampa y `lot.level = 1` fijo. En v2, `groups[i].level` sube con el uso y habilita estampas de nivel mayor (casita → casa 2x2 → casona → casa a dos aguas), un vecino más y la etapa de los cultivos (`_00` a `_05` ya vienen en el pack). Como cada hueco tiene su sub-rng, subir de nivel cambia solo ese hueco.

## 8. Determinismo y tests

`node:test`, sin DOM, con un `measure` de tabla:

- **Golden** (`test/fixtures/village/*.json`): los 4 grupos de Facu a 360x187, 360x280 y 360x136; 1 grupo; 8 grupos. Mismas entradas → `deepEqual`.
- **Invariantes**, en un loop de semillas x 1-8 grupos x altos 136-320:
  - ningún objeto no plano pisa un área de caminata;
  - los carteles no se superponen entre sí y quedan dentro del lienzo;
  - cada área de caminata tiene lugar para sus aldeanos (`16x14` por cabeza);
  - con `h >= minHeight`, las áreas quedan dentro de `0..h-8`;
  - cada lote tiene puerta y al menos un lugar para dormir;
  - todo `name` existe en el manifest.
- **Estabilidad**: agregar un grupo al final deja iguales los objetos de los otros lotes (restando `lot.x`) si no cambiaron de `tier`.

## 9. Rendimiento

Tres capas, cortadas por Y (la clave de orden es monótona, así que el corte es exacto):

1. **Atrás**, horneada: `ground` + objetos con pie por encima del primer lugar de dormir (bosque, edificios, carteles).
2. **Medio**, por frame: aldeanos, sus mesas, los objetos cuyo pie cae en el rango Y de la caminata y todo lo animado. Unas pocas decenas.
3. **Adelante**, horneada: objetos con pie por debajo de la caminata. Se pinta después de los aldeanos.

Las capas horneadas se rehacen solo si cambia la entrada del layout (grupos, cantidades, `w`, `h`, nivel). El presupuesto de §4.5 no cambia.

## 10. Inventario del pack

Rects `x, y, w, h` medidos sobre `Tileset/spr_tileset_sunnysideworld_16px.png` (1024x1024) salvo que diga otro archivo. `y0` por color de techo: azul 144, verde 272, naranja 400, rojo 528, violeta 656.

**Edificios**
- Casita completa: `520, y0+24, 32, 56`. Remate suelto: `520, y0+5, 32, 11`.
- Kit de techo plano, por fila `r`: viga izquierda `248, y0+r, 8, 16`; centro `256, y0+r, 16, 16`; viga derecha `272, y0+r, 8, 16`. Filas: `8` cumbrera (8 px de alto), `16` y `32` techo plano, `48` tejas, `64` alero + pared lisa, `80` alero + ventana, `96` alero + puerta roja. El plano con textura solo existe en azul: usar el liso `420, y0+64, 16, 16` y el de la cruz `288, y0+16, 16, 16`.
- Kit a dos aguas: `328, y0+16, 128, 64`, con huecos celestes. Torre angosta: `480, y0+8, 32, 104`, en piezas. Ninguno armado.
- Aspas: `Elements/Other/spr_deco_windmill_strip9.png`, 9 frames de 112x112 (contenido 96x96). Sin cuerpo.
- Chimeneas: `435, 83, 11, 13` · `452, 82, 9, 14` · `467, 80, 9, 16`.
- Humo (`Elements/VFX/Chimney Smoke/`, 30 frames cada uno): `_01` 15x37, `_02` 10x30, `_03` 18x21, `_04` 20x32, `_05` 24x19.

**Cercas** (tiles de 16x16): extremo izq. `608, 32` · tramo `624, 32` · extremo der. `672, 32` · cruce `640, 32` · esquinas: arriba-izq. `672, 16`, arriba-der. `656, 16`, abajo-izq. `624, 16`, abajo-der. `608, 16` · vertical: arriba `640, 16`, medio `640, 48`, abajo `640, 64` · postes sueltos `624, 48` y `656, 48` · portón `592, 80, 32, 31` · puente `633, 80, 30, 49` · muro de piedra `704, 17` a `768, 95`.

**Suelo**: pasto liso `32, 16` · pasto con manchas claras `16, 32` `32, 32` `48, 32` · tierra `144, 112` `160, 112` `176, 112` `144, 128` `160, 128` · borde de pasto arriba `80, 128`, abajo `64, 112` · juego completo pasto/tierra `16..112, 112..144` · parches: `224, 32, 28, 26` oscuro, `224, 80, 26, 30` claro · agua `176, 288, 64, 64` y orillas `304..400, 32..100` · arena `112, 16, 48, 16`.

**Plantas**: árbol `Elements/Plants/spr_deco_tree_01_strip4.png` (4 x 32x34) · pino `spr_deco_tree_02_strip4.png` (4 x 28x43) · pinos fijos `833, 61, 14, 35` y `823, 100, 18, 35` · copa de bosque `816, 16, 32, 32` · arbustos `788, 22, 24, 21`, con frutos rojos `788, 54`, naranjas `788, 86`, chico `816, 65, 16, 15` · matas `433, 18, 15, 13` `449, 19, 15, 12` `465, 19, 15, 12` `481, 18, 15, 13` · tréboles `435, 66, 13, 9` `451, 65, 13, 10` · flores: azules `524, 18, 4, 5` `533, 18, 5, 6` `552, 19, 7, 8`; rojas, lo mismo en `y+16`; blancas `524, 51, 4, 6` `532, 51, 7, 6` `551, 52, 9, 8` `563, 50, 11, 11` · hongos `Elements/Plants/spr_deco_mushroom_*` (4 x 16x16).

**Piedras y madera**: `497, 66, 14, 10` · `512, 65, 16, 11` · `530, 69, 11, 8` · `546, 66, 9, 6` · tocón `512, 81, 16, 14` · mineral chico `854, 349, 20, 16`, grandes de 26x26 en `784..880, 336..496` · leño `Elements/Crops/wood.png` 11x11.

**Props**: cajones `568, 144, 24, 37` `600, 152, 16, 29` `624, 144, 32, 32` · barriles `609, 256, 15, 16` `625, 256, 15, 16` `641, 256, 14, 16` `658, 252, 13, 20` · yunque `595, 287, 29, 17` · pileta `595, 272, 29, 14` · fraguas `627, 273, 21, 29` y `666, 274, 16, 27` · aljibe `598, 311, 20, 25`, con techo `646, 307, 20, 40` · balde `627, 322, 11, 13` · fogata `596, 343, 23, 20` · mesa `797, 574, 22, 27` · estante `720, 530, 16, 22` · puesto `604, 592, 24, 32` · carteles rojos con patas `737, 209, 15, 15` y `752, 208, 16, 16` · bancos rojos `720, 197, 48, 11` · tarima `633, 185, 30, 32` · escalera `672, 185, 16, 26` · vasijas `787, 306, 10, 13` `804, 305, 10, 13` `822, 310, 19, 20` · estatuas `704, 292, 64, 55` · cofres `576, 474, 64, 27`.

**Cultivos** (`Elements/Crops/`): 11 especies x 6 etapas (`<especie>_00` a `_05`, de 5x5 a 16x16): beetroot, cabbage, carrot, cauliflower, kale, parsnip, potato, pumpkin, radish, sunflower, wheat. Tierra `soil_00/01/03/04` 16x12.

**Animales** (`Elements/Animals/`, 4 frames de reposo): gallina, vaca, cerdo, oveja 32x32; pato y pájaro 16x16. Sin caminata.

**UI**: cartel `label_left/middle/right` (4/16/4 x 13) · `expression_alerted` 4x9 · `confirm` 12x11 · `cancel` 11x11 · `indicator` 8x6 · `selectbox_*` 8x9.

**Falta en el pack**: cuerpo de molino · casas grandes ya armadas · buzón o edificio de correo · puertas que no sean rojas (el zip archivado `BUILDINGS_V0.01` trae 5 colores, pero con el contorno viejo: no mezclar) · caminata de animales · carro (solo vagoneta de mina) · pila de leña · farol, bandera, banco de madera · techo amarillo y gris (salen por palette swap).

## 11. Preguntas de gusto para Facu

1. **Carteles sobre el techo** (como en el mockup) o abajo, sobre la pared. Abajo tapan la puerta: la pared del kit mide 11 px.
2. **El `!`**: en el mockup va en globo naranja con el `!` en blanco, para que no se pierda contra el globo blanco del `✓`. Sigue siendo más chico que el `✓` (el ícono del pack mide 4x9).
3. **MINING**: el arco blanco del pico (aldeano 7) es casi tan llamativo como un globo, y otro frame trae un destello amarillo. ¿Se dejan, o se saltean esos frames?
4. **Números** en placa oscura (mockup) o blanca (hoy). Oscura compite menos con los globos.
5. **Molino**: aspas sobre una casita, porque no hay cuerpo. ¿Sirve así?
6. **Casa grande a dos aguas**: hay que armarla a mano desde el kit. ¿Vale el esfuerzo para v1?
7. **Animales**: ¿solo gallinas, o también ovejas y patos en los patios (como en el mockup alto)?
