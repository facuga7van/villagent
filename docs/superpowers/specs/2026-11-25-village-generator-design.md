# Aldea: generador procedural de la aldea (diseño, 2026-11-25)

Estado: **propuesta, tercera vuelta.** Espera el OK de Facu sobre los mockups. No hay código de producto todavía.

Mockups (sprites reales del pack, ubicados a mano con las reglas de este documento; los tres pasan los 8 invariantes de §6):

| Archivo en `D:\tmp\` | Qué es |
|---|---|
| `aldea-village-mockup-1080.png` | Isla de 360x251 lógicos a 3x, sobre un escritorio oscuro con barra de tareas |
| `aldea-village-mockup-1440.png` | La misma a 4x |
| `aldea-village-mockup-tall.png` | Isla de 360x326 a 3x: más fondo, más bosque, el molino |
| `…-alpha.png` (uno por cada uno) | La isla sola, PNG con transparencia real |
| `…-debug.png` (uno por cada uno) | Huellas en rojo, umbrales de puerta en amarillo, red de caminos en azul, regiones de caminata en verde, corrales en magenta |

Script: `D:\tmp\aldea-mock\scene3.py` (PIL, vecino más cercano). Arma la escena, corre los invariantes y sale con error si alguno falla. Es referencia de reglas y coordenadas, no código de producto.

Decisiones de Facu ya incorporadas: aldeanos de costado; recolor de techos OK; **variedad de casas**; Bash = MINING + yunque; la tira va arriba de la escena; carteles sobre el techo; el `!` es el marcador más grande; números en placa oscura; molino = aspas sobre una casita; la casa grande a dos aguas queda para v2; todos los animales, en corrales; techo de Westock más apagado; **la aldea es una isla flotante** sobre el escritorio; **profundidad real**, no un pasillo.

## 1. Idea

Procedural pero dirigido: el generador **no inventa formas**. Elige y ubica **estampas** dibujadas a mano y las conecta con caminos. El azar decide qué estampa, qué variante y a qué profundidad. Sin WFC, sin Perlin.

La escena es una **isla** vista desde arriba (tipo Stardew), no una tira lateral:

- Una **calle principal** cruza la isla de lado a lado. Hay edificios **de los dos lados**: unos al fondo, contra el bosque, y otros adelante.
- De la calle salen **caminos verticales**: suben a cada puerta y bajan a los corrales, al aljibe y al borde de la isla.
- Cada grupo tiene un **lote** (una columna de la isla, de punta a punta) y sus aldeanos usan **todo el lote**: el patio de adelante, el costado, el camino, la huerta.
- El bosque es una **franja de árboles** plantados en el borde de atrás. Son lo único que puede asomar fuera de la isla.

Jerarquía de lectura: `!`, `✓`, aldeanos, edificios y nombres, suelo.

## 2. Interfaz

```js
layout(groups, counts, w, h, seed, measure)
  -> { ground, objects, walkAreas, lots, labels, minHeight, minWidth }
```

Pura. `measure.size(name) -> { w, h, foot, footprint }` y `measure.text(s) -> px`: los tamaños salen del manifest.

| Campo | Forma | Notas |
|---|---|---|
| `ground.island` | `{ x0, yb, cell: 16, top: [n…], bottom: [n…] }` | La silueta: por cada columna de 16 px, cuántas celdas le faltan arriba y abajo. La escena arma el pasto, los bordes y el acantilado con eso. Todo lo de afuera es transparente y deja pasar los clicks |
| `ground.paths` | `[{ id, x, y, w, h, end: { kind, ref } }]` | Rectángulos de tierra. `end.kind`: `door`, `gate`, `edge`, `path`. El borde de pasto se pone en cada lado que no toca más tierra |
| `ground.decals` | `[{ name, x, y }]` | Tierra de cultivo y manchas de pasto. Planos, sin huella |
| `objects` | `[{ name, x, y, flip, lift?, anim?, group?, footprint }]` | `x, y` = pie y **clave del orden por Y**: se mezclan con los aldeanos, que pasan por delante y por detrás. `footprint { x, y, w, h }`: la base en el suelo, distinta del sprite. `lift`: se dibuja más arriba que su pie (chimenea, aspas, humo). `anim: { fps, when? }` |
| `walkAreas` | `{ [groupId]: { rects: [{x,y,w,h}], spots: [{ x, y, side, kind }] } }` | La **región** del lote como unión de rectángulos, y sus **puestos de trabajo** (§5.5) |
| `lots` | `[{ group, x, w, tier, level, buildings: [{ name, x, y, door: { side, x, y }, apron }], sleep: [{x,y,facing}], pens: [{ x, y, w, h, kind }] }]` | `door.side`: `front`, `back`, `left`, `right`. `apron`: el umbral, siempre libre |
| `labels` | `[{ group, x, y, w, h, name }]` | Sobre el techo del edificio principal |
| `minHeight`, `minWidth` | px | Por debajo, la escena baja la escala. `minWidth` es un agregado propuesto |

Un aldeano se mueve así: elige un punto de su región y camina en línea recta **solo si todo el segmento queda dentro de la región** (se muestrea cada 4 px; hasta 8 intentos, como hoy con `avoid`). No hace falta pathfinding.

## 3. Edificios

El manifest gana `buildings`: cada uno es una receta de rects del tileset que `sprites.js` arma **una vez**. Para el layout es un sprite más, con su huella y su puerta.

| Id | Qué es | Tamaño | Puerta |
|---|---|---|---|
| `hut` | Casita a dos aguas completa. Sola, solo tiene ventana | 32x56 | `back`: se usa de espaldas, adelante de la calle |
| `hut-door` | La casita + la puerta roja del kit encima de la ventana | 32x56 | `front` |
| `flat-NxR` | Casa de techo plano del kit: N columnas (1-4), R filas de techo (2-3). Pared por columna: `w` ventana, `d` puerta, `p` lisa | de 32x56 a 80x72 | `front` |
| `mill` | `hut-door` + aspas de 96x96 (9 frames) | 96x102 | `front`. Solo si hay 96x96 de isla libre alrededor del eje: si no, queda como casita |
| `gable` | Casa grande a dos aguas del kit | 128x64 | v2: hay que armarla a mano |

El techo sale del color del grupo (tabla `roofs`: 5 nativos, 3 por palette swap). El plano celeste del techo azul baja un paso en su propia rampa (`#32dce8` → `#12a2d5`): era el color más chillón de la escena.

**Casa de espaldas.** Una casa puesta adelante de la calle puede mostrar la espalda (`door.side: 'back'`). No se ve la puerta, pero **el camino llega hasta donde estaría** y se pierde detrás del techo. El umbral es la celda que queda justo detrás, y tiene que verse. El pack no trae vistas de costado: `left` y `right` quedan en el formato, sin uso por ahora.

## 4. Estampas

Coordenadas **relativas al lote**: `x` desde su borde izquierdo; `y` desde la calle (negativo = al fondo, positivo = adelante). El color no está en la estampa.

```json
{
  "id": "forja.taller-y-casita",
  "type": "forja", "level": 1, "w": 84, "back": 76, "front": 96,
  "buildings": [
    { "name": "bld.flat-2x2.{roof}", "x": 56, "y": -14, "main": true, "wall": "wd",
      "door": { "side": "front", "x": 64, "y": -14 } },
    { "name": "bld.hut.{roof}", "x": 20, "y": 92,
      "door": { "side": "back", "x": 20, "y": 36 } }
  ],
  "paths": [
    { "x": 56, "y": -14, "w": 16, "h": 14, "end": { "kind": "door", "ref": 0 } },
    { "x": 12, "y": 16, "w": 16, "h": 20, "end": { "kind": "door", "ref": 1 } }
  ],
  "parts": [
    { "name": "prop.chimney3", "x": 70, "y": -14, "lift": 14, "on": 0, "smoke": true },
    { "name": "prop.forge", "x": 72, "y": 46 }, { "name": "prop.trough", "x": 64, "y": 98 },
    { "name": "prop.ore", "x": 46, "y": 40 }, { "name": "tree.pine", "x": 12, "y": -24 }
  ],
  "spots": [{ "x": 44, "y": 68, "side": "right", "kind": "yard" }],
  "sleep": [{ "x": 46, "y": -12, "facing": "right" }]
}
```

```json
{
  "id": "granja.corral",
  "type": "granja", "role": "yard", "level": 1, "w": 48, "front": 60,
  "pens": [{ "kind": "pen", "x": 0, "y": 34, "cols": 3, "rows": 3, "gate": { "side": "top", "col": 2 },
             "animals": ["cow", "chicken"] }],
  "paths": [{ "x": 32, "y": 16, "w": 16, "h": 26, "end": { "kind": "gate", "ref": 0 } }]
}
```

```json
{
  "id": "deposito.galpon-adelante",
  "type": "deposito", "level": 1, "w": 72, "back": 52, "front": 96,
  "buildings": [
    { "name": "bld.flat-2x2.{roof}", "x": 44, "y": 76, "main": true, "wall": "dw",
      "door": { "side": "front", "x": 36, "y": 76 } }
  ],
  "paths": [
    { "x": 2, "y": 16, "w": 16, "h": 76, "end": { "kind": "path" } },
    { "x": 18, "y": 76, "w": 26, "h": 16, "end": { "kind": "door", "ref": 0 } },
    { "x": 2, "y": -84, "w": 16, "h": 84, "end": { "kind": "edge" } }
  ],
  "pens": [{ "kind": "pen", "x": 20, "y": -50, "cols": 3, "rows": 3, "gate": { "side": "bottom", "col": 1 },
             "animals": ["sheep", "sheep"] }],
  "parts": [{ "name": "prop.crates1", "x": 61, "y": 98 }]
}
```

Una estampa solo tiene sprites, corrales (una cerca cerrada con un portón) y filas de cultivo. No hay tramos de cerca sueltos en el formato: no se pueden escribir.

Catálogo inicial (2-3 por tipo; el mockup muestra las marcadas con *):

| Tipo | Edificios | Patio |
|---|---|---|
| `granja` | casita/molino al fondo + casona 3x2 *; casona 4x2 sola | huerta sin cerca + corral de vaca, cerdo y gallina *; corral de ovejas |
| `deposito` | galpón 2x2 **adelante** con camino en L *; galpón 3x2 al fondo | corral de ovejas al fondo + cajones *; tarima y barriles |
| `forja` | taller 2x2 al fondo + casita de espaldas adelante *; taller 3x2 | fragua, pileta y mineral *; tocón y leños |
| `correo` | casita con puerta + huerta + cartel rojo *; casa 2x2 + puesto | aljibe + corral de patos *; banco rojo y macetas |
| `molino` | molino + casita; molino + casa 2x2 | trigo en filas; corral de gallinas |
| `taller` | casa 3x2; casa 2x3 con tablones | mesa y estante afuera; tocones |
| `posada` | casa 4x2 con dos chimeneas; casa 3x3 | mesas y bancos rojos; aljibe |
| `torre` | casa 1x3 + casita; dos casas 1x3 | piedras y arbustos; estatua |

Vecinos según terminales: 0-1 → ninguno, 2-3 → 1, 4-6 → 2, 7+ → 3. Si no entran, no se dibujan.

## 5. Algoritmo

### 5.1 La isla

1. Ancho: celdas de 16 px, con 4 px de margen por lado. Alto: lo que pida el contenido (§5.2) más 34 px de acantilado.
2. Silueta: un perfil por columna, arriba y abajo. Entre columnas vecinas el escalón es de **una celda como mucho**: así cada escalón se resuelve con las esquinas en diagonal de la isla de muestra del tileset. Reglas: hombros caídos en los extremos, un bajón donde la calle del norte sale de la isla, una loma donde hay un molino. El perfil se sortea con `hash(seed)`, dentro de lo que el contenido deja (ningún edificio, cartel ni globo fuera de la isla).
3. Abajo: acantilado de 2 celdas bajo cada columna, escalonado en las esquinas. El borde de abajo es recto: apoya sobre la barra de tareas.

### 5.2 Profundidad

Tres profundidades al fondo de la calle (pie del edificio a 14, 18 o 26 px de la calle) y dos adelante (a 60 o 76 px). Cada lote reparte sus edificios **en profundidades distintas a las de su vecino**: es lo que rompe las filas.

- Fondo: 88 px mínimo (una casa de 56, su umbral y el árbol de atrás). Calle: 16. Frente: 87 px mínimo (una casa de 56 con su umbral, o un corral de 48 con su camino).
- Con más alto: el fondo gana una fila de bosque y lugar para el molino; el frente se estira (más filas de cultivo, corrales de 4 filas).
- **Degradación.** Con menos de 192 px de pasto (88 + 16 + 87, sin contar el acantilado) no entra un edificio adelante: el generador pasa al **layout en franja** (todos los edificios al fondo, una sola franja de caminata, patios chicos adelante). `minHeight = 170`: por debajo, la escena baja la escala.

### 5.3 Lotes

Peso `3 + terminales`, mínimo 72 px, mismo reparto por llenado que `zones()`. Para los 4 grupos de Facu: 132/72/84/72. `tier: 'compact'` (44-71 px): un solo edificio chico y un patio de una pieza; 8 grupos entran en 360.

Por grupo, con `rng = mulberry32(hash(group.id) ^ seed)`:

1. Se sortea **una vez** un orden de preferencia entre las estampas de su tipo; se toma la primera que entra. Cambiar el tamaño de la ventana solo cambia la estampa cuando deja de entrar.
2. Cada hueco (vecino, patio, profundidad, decoración) usa su sub-rng `hash(group.id + ':' + hueco)`.
3. Se colocan en este orden: edificios y umbrales, corrales, caminos, props, cultivos, árboles, piezas planas. **Cada pieza se acepta solo si su huella queda libre** (§6.1); si no, se prueba hasta 8 corrimientos y después se descarta.

Agregar un grupo reparte los anchos de nuevo, pero el contenido de cada lote (en coordenadas del lote) no cambia mientras no cambie de `tier`.

### 5.4 Red de caminos

- La calle principal va de borde a borde de la isla.
- Cada puerta saca un camino de 16 px hasta la calle: recto si la casa está al fondo, en L si está adelante con la puerta al frente, y por detrás si está de espaldas.
- Cada corral saca un camino desde la celda de enfrente de su portón.
- Si la puerta de una casa del fondo y el portón de un corral de adelante quedan a menos de 8 px en x, se alinean: sale un cruce.
- Un lote sin nada adelante puede sacar un camino hasta el borde de la isla (la "salida del pueblo").

### 5.5 Región de caminata y puestos

- **Región** de un grupo = su columna de la isla, 6 px adentro del borde, **menos** las huellas (con 2 px de aire), el sprite entero de cada edificio (un aldeano tapado por una casa no se lee) y los corrales. Se entrega como unión de rectángulos.
- **Puestos**: lugares ya validados para pararse a trabajar o a esperar. Cada uno reserva el aldeano, su mesa (a izquierda o derecha) y el globo de arriba. Condiciones: nada de eso pisa una huella, un umbral, un camino con la mesa, un cartel ni otro puesto; el globo entero cae dentro de la isla. Se generan tantos como terminales + 1 y se eligen **lo más separados posible en profundidad** (el más lejano primero). El puesto de un aldeano es fijo: el k-ésimo del grupo usa el puesto k.
- Los lugares para dormir van **al costado** de la puerta, nunca en el umbral.

### 5.6 Relleno

- Bosque: un árbol cada 19 px a 15-20 px del borde de atrás, con un 15 % de huecos; segunda fila si el fondo lo permite. No tapa la calle del norte, ni un corral, ni queda escondido detrás de un edificio.
- Piezas planas (flores, matas): sin huella, como mucho una cada 48 px, lejos de los umbrales.
- Nada más. Lo que no es de una estampa no lleva cerca ni camino.

### 5.7 Carteles

Sobre el techo del edificio principal, pisándolo 5-8 px. Se recortan a su lote y se truncan con `…`. Si una esquina cae fuera de la isla, bajan hasta 6 px y después se corren hacia el centro.

## 6. Invariantes (duros, con test)

Cada uno es una función pura sobre la salida de `layout()`; el script del mockup ya los tiene escritos (`World.check`).

| # | Regla | Cómo se testea |
|---|---|---|
| 1 | **Huellas.** Todo objeto tiene una huella (base en el suelo, no el sprite). Dos huellas no se pisan, salvo dentro de un mismo grupo de composición (las tablas de un corral, una maceta sobre un cajón). Ninguna huella pisa un camino. Las regiones de caminata excluyen las huellas | Intersección de rectángulos, todos contra todos |
| 2 | **Puertas.** Toda casa declara una puerta. `front`: el rect de la puerta no queda tapado por ningún sprite que se dibuje después, ni por un aldeano quieto, un cartel o un globo. Cualquier lado: el **umbral** (16x16 delante de la puerta, o detrás del techo si es `back`) no tiene huellas, carteles, puestos ni lugares de dormir, está dentro de la isla y **lo pisa un camino**. En una casa de espaldas, lo que tiene que verse es el umbral con su camino | Rectángulos; orden de dibujo |
| 3 | **Red de caminos.** Todos los tramos se alcanzan desde la calle (se tocan). El extremo lejano de cada tramo toca lo que declara: un umbral, un portón, el borde de la isla u otro tramo (y entonces toca dos). Sin puntas sueltas | Grafo de rectángulos que se tocan + chequeo del extremo |
| 4 | **Cercas.** Solo existen como corral: rectángulo cerrado con exactamente un portón, y la celda de enfrente del portón es camino | Por construcción + un rectángulo |
| 5 | **Animales.** Cada animal pertenece a un corral y su pie cae en el interior (18 px adentro de las tablas). Nunca sobre un cultivo. Sus saltos se sortean dentro de ese interior | Punto en rectángulo |
| 6 | **Bordes.** Solo el bosque puede quedar cortado. Edificios, aspas, props, carteles, globos y aldeanos, enteros | Rect dentro de la máscara |
| 7 | **Carteles.** No se pisan entre sí ni con un globo | Rectángulos |
| 8 | **Isla.** Todo lo de 6 cae dentro de la **máscara de pasto** de la isla (las 4 esquinas y el centro del sprite). Los árboles del bosque, con la huella adentro. Las aspas del molino, como disco | Máscara |

Además: cada aldeano está parado dentro de la región de su lote, y ningún globo tapa a otro aldeano.

Tests: los 8 invariantes en un loop de semillas x 1-8 grupos x altos 170-400; golden de los 4 grupos de Facu a 360x251 y 360x326; estabilidad al agregar un grupo.

## 7. Vida ambiente

- **Humo**: solo si alguien del grupo está en `working`.
- **Aspas**: giran solo si alguien del grupo trabaja.
- **Animales** (gallina, oveja, pato, vaca, cerdo): tira de reposo de 4 frames a 4 fps, desfasados. Cada 10-30 s, uno da **un salto corto** (4-10 px, 0,3 s) a otro punto del interior de su corral. El pack no trae caminata.
- **Cultivos**: quietos en v1.
- Todo respeta `motion: false` y se pausa con la aldea colapsada.

## 8. Marcadores

- `!`: globo naranja `#feae34` de 16x20 con contorno oscuro y **un filete blanco por fuera** (se lee sobre cualquier techo). El `!` de adentro es una **edición propia** de 6x14 (visual-direction §4.6): el del pack mide 4x9 y quedaba más chico que el `✓`. Va último en el orden de dibujo.
- `✓`: globo blanco de 18x17 con el `confirm` del pack.
- Números: placa oscura `#262b44` con el dígito claro; la activa, invertida.
- **Bash**: `MINING` + yunque, **sin los frames del arco blanco y del destello amarillo** (en la tira son el 5 y el 6; confirmar el 4 y el 7 al implementar). Compiten con los globos. El pico sube y baja igual.
- Quien se detiene con un globo va a su puesto: ahí el globo ya tiene lugar.

## 9. Crecimiento (v2, no se construye ahora)

Queda `level` en cada estampa y `lot.level = 1` fijo. En v2 sube con el uso y habilita estampas mayores (casita → casa 2x2 → casona → casa a dos aguas), un vecino más y la etapa de los cultivos (`_00` a `_05`). Como cada hueco tiene su sub-rng, subir de nivel cambia solo ese hueco.

## 10. Rendimiento

Tres capas, cortadas por Y:

1. **Atrás**, horneada: la isla, los caminos y los objetos cuyo pie queda por encima del punto más alto de cualquier región.
2. **Medio**, por frame: aldeanos, mesas, todo lo animado y los objetos cuyo pie cae en el rango Y de alguna región. Con profundidad real son más que antes: unos 60-80 sprites. Sigue siendo barato; si no lo fuera, se hornea por lote y solo se rehace el lote donde algo se mueve.
3. **Adelante**, horneada: carteles (siempre encima de lo estático).

Lo horneado se rehace solo si cambia la entrada del layout. La zona transparente no se pinta.

## 11. Inventario del pack

Rects `x, y, w, h` medidos sobre `Tileset/spr_tileset_sunnysideworld_16px.png` (1024x1024) salvo que diga otro archivo. `y0` por color de techo: azul 144, verde 272, naranja 400, rojo 528, violeta 656.

**Isla** (la isla de muestra del tileset, en celdas de 16): arriba `16, 448` esquina izq. · `32, 448` borde · `48, 448` esquina der.; costados `16, 464` y `48, 464`; abajo `16, 480` · `32, 480` · `48, 480`; acantilado `16|32|48, 496` y `16|32|48, 512` (17 px de alto). Pasto liso `32, 16`; con manchas `16, 32` `32, 32` `48, 32`.

**Caminos**: tierra `144, 112` `160, 112` `176, 112` `144, 128` `160, 128` `16, 112` · borde de pasto: arriba `80, 128, 16, 3`, abajo `64, 125, 16, 3`, izquierda `48, 128, 3, 16`, derecha `109, 112, 3, 16` · diagonales `32, 112` `48, 112` `80, 112` (sin usar) · parches `224, 32, 28, 26` y `224, 80, 26, 30`.

**Edificios**
- Casita completa: `520, y0+24, 32, 56`. Puerta roja para encimarle: `256, y0+101, 16, 11`, pegada en `8, 45`.
- Kit de techo plano, por fila `r`: viga izq. `248, y0+r, 8, 16`; centro `256, y0+r, 16, 16`; viga der. `272, y0+r, 8, 16`. Filas: `8` cumbrera (8 px), `32` techo plano, `48` tejas, `64` alero + pared lisa, `80` alero + ventana, `96` alero + puerta roja. Plano liso `420, y0+64, 16, 16`; con cruz `288, y0+16, 16, 16`.
- Kit a dos aguas `328, y0+16, 128, 64` y torre angosta `480, y0+8, 32, 104`: sin armar.
- Aspas: `Elements/Other/spr_deco_windmill_strip9.png`, 9 x 112x112 (contenido 96x96). Sin cuerpo.
- Chimeneas `435, 83, 11, 13` · `452, 82, 9, 14` · `467, 80, 9, 16`. Humo (`Elements/VFX/Chimney Smoke/`, 30 frames): `_01` 15x37, `_02` 10x30, `_03` 18x21, `_04` 20x32, `_05` 24x19.

**Cercas** (16x16): tramo `624, 32` · extremos `608, 32` y `672, 32` · esquinas: arriba-izq. `672, 16`, arriba-der. `656, 16`, abajo-izq. `624, 16`, abajo-der. `608, 16` · costado `640, 48` · **portón** `592, 80` · portón de costado `608, 74, 16, 32` (sin usar) · puente `633, 80, 30, 49` · muro de piedra `704, 17` a `768, 95`.

**Plantas**: árbol `Elements/Plants/spr_deco_tree_01_strip4.png` (4 x 32x34) · pino `spr_deco_tree_02_strip4.png` (4 x 28x43) · pinos fijos `833, 61, 14, 35` y `823, 100, 18, 35` · arbustos `788, 22, 24, 21`, con frutos `788, 54` y `788, 86`, chico `816, 65, 16, 15` · matas `433, 18, 15, 13` `449, 19, 15, 12` `465, 19, 15, 12` `481, 18, 15, 13` · tréboles `435, 66, 13, 9` `451, 65, 13, 10` · flores: azules `524, 18, 4, 5` `533, 18, 5, 6` `552, 19, 7, 8`; rojas, lo mismo en `y+16`; blancas `524, 51, 4, 6` `532, 51, 7, 6` `551, 52, 9, 8` `563, 50, 11, 11`.

**Piedras y madera**: `497, 66, 14, 10` · `512, 65, 16, 11` · `530, 69, 11, 8` · `546, 66, 9, 6` · tocón `512, 81, 16, 14` · mineral `854, 349, 20, 16` · leño `Elements/Crops/wood.png`.

**Props**: cajones `568, 144, 24, 37` `600, 152, 16, 29` `624, 144, 32, 32` · barriles `609, 256, 15, 16` `625, 256, 15, 16` `641, 256, 14, 16` · yunque `595, 287, 29, 17` · pileta `595, 272, 29, 14` · fraguas `627, 273, 21, 29` y `666, 274, 16, 27` · aljibe `598, 311, 20, 25`, con techo `646, 307, 20, 40` · balde `627, 322, 11, 13` · fogata `596, 343, 23, 20` · mesa `797, 574, 22, 27` · estante `720, 530, 16, 22` · puesto `604, 592, 24, 32` · carteles rojos `737, 209, 15, 15` y `752, 208, 16, 16` · bancos `720, 197, 48, 11` · tarima `633, 185, 30, 32` · escalera `672, 185, 16, 26` · vasijas `787, 306, 10, 13` `804, 305, 10, 13` · estatuas `704, 292, 64, 55`.

**Cultivos** (`Elements/Crops/`): 11 especies x 6 etapas (`<especie>_00` a `_05`): beetroot, cabbage, carrot, cauliflower, kale, parsnip, potato, pumpkin, radish, sunflower, wheat. Tierra `soil_00/01/03/04` 16x12.

**Animales** (`Elements/Animals/`, 4 frames de reposo): gallina, vaca, cerdo, oveja 32x32; pato y pájaro 16x16. Sin caminata.

**UI**: cartel `label_left/middle/right` (4/16/4 x 13) · `expression_alerted` 4x9 · `confirm` 12x11 · `cancel` 11x11 · `indicator` 8x6.

**Falta en el pack**: cuerpo de molino · casas grandes armadas · vistas de costado de las casas · buzón · puertas que no sean rojas (el zip `BUILDINGS_V0.01` las trae con el contorno viejo: no mezclar) · caminata de animales · esquinas redondeadas de camino · borde de isla curvo (solo diagonales de una celda) · carro, pila de leña, farol, bandera.

## 12. Preguntas abiertas para Facu

1. **Costados de la isla**: hoy son rectos unos 100 px (el pack solo trae diagonales de una celda). ¿Alcanza con los hombros y las esquinas escalonadas, o se prueba un borde más recortado?
2. **El `!` propio** de 6x14: es una edición nuestra. ¿Pasa al lado del `✓` del pack?
3. **Casita de espaldas** (la verde de dardo): ¿se lee bien que el camino entra por detrás?
4. **Alto de la isla**: 251 px lógicos (753 px reales a 3x) con profundidad. ¿Es lo que querés ocupar del monitor?
5. **Puerta roja en todo**: el kit no trae otra. ¿Se recolorea al color del grupo?
