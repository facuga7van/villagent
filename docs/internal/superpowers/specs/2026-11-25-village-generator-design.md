# Aldea: generador procedural de la aldea (diseño, 2026-11-25)

Estado: **isla aprobada por el autor.** Esta vuelta agrega tamaño libre, borde recortado, puertas del color del grupo y las mejoras de §13. No hay código de producto todavía.

Mockups (sprites reales del pack, ubicados a mano con las reglas de este documento; los tres pasan los 8 invariantes de §6):

| Archivo en `docs/internal/research/village-mock/` | Qué es |
|---|---|
| `aldea-shallow2-360x176.png`, `-537x182.png`, `-288x176.png` | **Perfil bajo, con profundidad** (el vigente): la calle por el medio y los barrios en zigzag. 537x182 es el Normal apaisado real; 288 es una pantalla angosta |
| `aldea-village-mockup-short.png` | Perfil bajo, primera versión (todo al fondo). **Reemplazada**: se leía como un pasillo |
| `aldea-village-mockup-1080.png` | Isla de 360x251 lógicos a 3x, sobre un escritorio oscuro con barra de tareas |
| `aldea-village-mockup-1440.png` | La misma a 4x |
| `aldea-village-mockup-tall.png` | Isla de 360x326 a 3x: más fondo, más bosque, el molino |
| `aldea-village-mockup-wide.png` | **Pantalla completa apaisada**: isla de 640x326 a 3x (1920x1056 con el escritorio). La misma aldea, con más aire |
| `…-alpha.png` (uno por cada uno) | La isla sola, PNG con transparencia real |
| `…-debug.png` (uno por cada uno) | Huellas en rojo, umbrales de puerta en amarillo, red de caminos en azul, regiones de caminata en verde, corrales en magenta |

Scripts, en la misma carpeta: `scene4.py` (perfil hondo; `--all` rehace los cuatro) , `scene6.py` (perfil bajo vigente) y `scene5.py` (el reemplazado). PIL, vecino más cercano; leen el pack de `assets/sunnyside/` (fuera del repo). Arma la escena, corre los invariantes y sale con error si alguno falla. Es referencia de reglas y coordenadas, no código de producto.

Decisiones del autor ya incorporadas: aldeanos de costado; recolor de techos OK; **variedad de casas**; Bash = MINING + yunque; la tira va arriba de la escena; carteles sobre el techo; el `!` es el marcador más grande; números en placa oscura; molino = aspas sobre una casita; la casa grande a dos aguas queda para v2; todos los animales, en corrales; techo de Colmena más apagado; **la aldea es una isla flotante** sobre el escritorio; **profundidad real**, no un pasillo.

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
layout(groups, counts, w, h, seed, measure, opts)
  -> { profile, ground, paths, objects, pens, walkAreas, lots, labels, minHeight, minWidth, offset }
```

Pantalla completa (modo ventana) dibuja lo mismo que una caja: la isla flotante, con su acantilado, y nada alrededor (decisión del autor, 2026-11-27: el fondo transparente; antes era tierra firme con el pasto cubriendo `w x h`, y después el mar del pack). Los clicks sobre lo transparente pasan al escritorio (overlay spec §3, §6).

Pura. `measure.size(name) -> { w, h, foot, footprint }` y `measure.text(s) -> px`: los tamaños salen del manifest.

| Campo | Forma | Notas |
|---|---|---|
| `ground.island` | `{ x0, yb, cell: 16, top: [n…], bottom: [n…], cliffRows }` | La silueta: por cada columna de 16 px, cuántas celdas le faltan arriba y abajo. La escena arma el pasto, los bordes y el acantilado con eso. Todo lo de afuera es transparente y deja pasar los clicks |
| `paths` | `[{ id, x, y, w, h, far, end: { kind, ref } }]` | Rectángulos de tierra. `end.kind`: `door`, `gate`, `edge`, `path`. El borde de pasto se pone en cada lado que no toca más tierra |
| `ground.decals` | `[{ name, x, y }]` | Tierra de cultivo y manchas de pasto. Planos, sin huella |
| `objects` | `[{ name, x, y, flip, lift?, anim?, group?, footprint }]` | `x, y` = pie y **clave del orden por Y**: se mezclan con los aldeanos, que pasan por delante y por detrás. `footprint { x, y, w, h }`: la base en el suelo, distinta del sprite. `lift`: se dibuja más arriba que su pie (chimenea, aspas, humo). `anim: { fps, when? }` |
| `walkAreas` | `{ [groupId]: { rects: [{x,y,w,h}], spots: [{ x, y, side, kind }] } }` | La **región** del lote como unión de rectángulos, y sus **puestos de trabajo** (§5.5) |
| `lots` | `[{ group, x, w, tier, level, buildings: [{ name, x, y, door: { side, x, y }, apron }], sleep: [{x,y,facing}], pens: [{ x, y, w, h, kind }] }]` | `door.side`: `front` o `back` (no hay vistas de costado). `apron`: el umbral, siempre libre |
| `labels` | `[{ group, x, y, w, h, name }]` | Sobre el techo del edificio principal |
| `minHeight`, `minWidth` | px | Por debajo, la escena baja la escala. `minWidth` es un agregado propuesto |

Un aldeano se mueve así: elige un punto de su región y camina en línea recta **solo si todo el segmento queda dentro de la región** (se muestrea cada 4 px; hasta 8 intentos, como hoy con `avoid`). No hace falta pathfinding.

## 3. Edificios

El manifest gana `buildings`: cada uno es una receta de rects del tileset que `sprites.js` arma **una vez**. Para el layout es un sprite más, con su huella y su puerta.

| Id | Qué es | Tamaño | Puerta |
|---|---|---|---|
| `hut` | Casita a dos aguas completa. Sola, solo tiene ventana | 32x56 | `back`: se usa de espaldas, adelante de la calle |
| `hut-door` | La casita + la puerta del kit encima de la ventana | 32x56 | `front` |
| `flat-NxR` | Casa de techo plano del kit: N columnas (1-4), R filas de techo (2-3). Pared por columna: `w` ventana, `d` puerta, `p` lisa | de 32x56 a 80x72 | `front` |
| `mill` | `hut-door` + aspas de 96x96 (9 frames) | 96x102 | `front`. Solo si hay 96x96 de isla libre alrededor del eje: si no, queda como casita |
| `gable` | Casa grande a dos aguas del kit | 128x64 | **Fuera, por ahora.** Se intentó armarla (`<tmp>\aldea-mock\gable.png`) y no queda limpia: el kit mezcla piezas alternativas en el frontón, al naranja le falta la franja de tejas del centro y sobra un resto de puerta en la pared. Necesita una pasada a mano sobre el Aseprite, pieza por pieza, y mostrarla antes de usarla |

El techo sale del color del grupo (tabla `roofs`: 5 nativos, 3 por palette swap). El plano celeste del techo azul baja un paso en su propia rampa (`#32dce8` → `#12a2d5`): era el color más chillón de la escena.

**Puertas del color del grupo.** La puerta del kit es roja (`#f6757a` / `#e43b44` / `#a22633`). Se pasa por palette swap a una rampa de 3 tonos del color del grupo, dentro de EDG32 (naranja `#fee761/#feae34/#f77622`, celeste `#2ce8f5/#0099db/#124e89`, verde `#63c74d/#3e8948/#265c42`, amarillo `#ffffff/#fee761/#feae34`; las cuatro que no están en los mockups, a confirmar con el autor: azul `#0099db/#124e89/#262b44`, bermellón `#f77622/#be4a2f/#a22633`, rosa `#f6757a/#b55088/#68386c`, gris `#ffffff/#c0cbdc/#8b9bb4`). El manifest gana `doors: { [colorDeGrupo]: [claro, medio, oscuro] }`. Refuerza la identidad del barrio sin sumar ruido: es el mismo color que ya está en el techo y en el cartel.

**Casa de espaldas.** Una casa puesta adelante de la calle puede mostrar la espalda (`door.side: 'back'`). No se ve la puerta, pero **el camino llega hasta donde estaría** y se pierde detrás del techo. El umbral es la celda que queda justo detrás, y tiene que verse. El pack no trae vistas de costado: `left` y `right` quedan en el formato, sin uso por ahora.

## 4. Estampas

Coordenadas **relativas al lote**: `x` desde su borde izquierdo; `y` desde la calle (negativo = al fondo, positivo = adelante). El color no está en la estampa.

```json
{
  "id": "forja.taller-y-casita",
  "type": "forja", "level": 1, "w": 84, "back": 76, "front": 96,
  "buildings": [
    { "name": "bld.flat-2x2.{roof}", "x": 56, "y": -14, "main": true, "wall": "wd",
      "door": { "side": "front", "x": 64, "y": -14, "color": "group" } },
    { "name": "bld.hut.{roof}", "x": 20, "y": 92,
      "door": { "side": "back", "x": 20, "y": 36 } }
  ],
  "paths": [
    { "x": 56, "y": -14, "w": 16, "h": 14, "end": { "kind": "door", "ref": 0 } },
    { "x": 12, "y": 16, "w": 16, "h": 20, "end": { "kind": "door", "ref": 1 } }
  ],
  "parts": [
    { "name": "part.chimney3", "x": 70, "y": -14, "lift": 14, "on": 0, "smoke": true },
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

`door.color`: `"group"` (por defecto) o `"kit"` para dejarla roja.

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

El orden importa: primero lo que le da identidad a cada barrio, que **no depende del tamaño**; después lo que sí depende.

### 5.1 La isla

1. **Tamaño**: lo elige el usuario. Rango probado: de `minWidth` x 176 a **1024x640 lógicos** (un apaisado Grande a 2x anda por 768 de ancho; pantalla completa en 1440p, por 853x469). Por encima de 1024x640 la isla no crece más y se centra. Celdas de 16 px. El alto incluye el acantilado (34 px; 18 en el perfil bajo).
2. **Silueta**: dos perfiles por columna de 16 px, cuántas celdas faltan arriba y cuántas abajo. Entre columnas vecinas el escalón es de **una celda**, que es lo que resuelven las diagonales de la isla de muestra del tileset. El borde recortado sale de **encadenar escalones de largo irregular** (mesetas de 2 a 6 columnas, nunca una sola: no hay pieza para un pico de una celda).
   - Extremos: una escalera de 3 a 6 escalones arriba y abajo, así el costado recto no pasa de unas 4 celdas. Es **a lo que dé**: si un lote necesita ese lugar (isla angosta, como los mockups de 360), la escalera se acorta hasta un escalón. Por eso no suma a `minWidth`.
   - Arriba: lomas y bajones sorteados. Un bajón obligado donde la calle del norte sale de la isla; una loma obligada donde hay un molino.
   - Abajo: recto, con una o dos muescas de una celda (una, donde termina el camino del sur). Apoya sobre la barra de tareas.
   - Se sortea con `hash(seed)` sobre **posiciones relativas** (fracción del ancho), así la misma isla más grande conserva sus lomas en el mismo lugar. La cantidad de lomas crece con el ancho: una cada 8-12 columnas.
3. **El contenido manda**: se ubican primero edificios, carteles y puestos, y la silueta solo puede recortar donde no pisa nada de eso (invariante 8). Si un escalón sorteado choca, se aplana.

### 5.2 Profundidad: dos perfiles

No hay layout en franja. Según el alto lógico (ya redondeado al escalón de 16):

| Perfil | Alto | Pasto | Qué cambia |
|---|---|---|---|
| **Hondo** (`deep`) | 240 o más | 192 o más | Edificios de los dos lados de la calle. Tres profundidades al fondo (pie a 14, 18 o 26 px de la calle) y dos adelante (60 o 76). Corrales de 3-4 filas. Acantilado de 2 filas. Mockups 1080, tall y wide |
| **Bajo** (`shallow`) | 176 a 239 | 144 | **Zigzag.** La calle pasa por el medio del pasto (64 px arriba, 64 abajo) y los lotes alternan de lado: uno construye arriba y deja su patio abajo, el siguiente al revés. Acantilado de 1 fila. Detalle abajo. Mockups `aldea-shallow2-*` |

- El barrio es **el mismo** en los dos perfiles: misma estampa, mismo edificio principal, mismo orden. Cambia la profundidad, no la identidad.
- Cada lote reparte sus edificios **en profundidades distintas a las de su vecino**: es lo que rompe las filas (en el perfil bajo, del otro lado de la calle).
- `minHeight = 176` (un escalón: 14 px de aire para las copas + 144 de pasto + 18 de acantilado). Por debajo, la escena baja la escala (3x → 2x) antes que recortar; al generador nunca se le pide menos.
- `minWidth` = la suma de los mínimos de los lotes en `compact` + 8.

**El perfil bajo, en detalle** (medidas desde el borde de arriba de la calle, como en las estampas):

- **Lado por lote**: el edificio principal va arriba en los lotes pares y abajo en los impares (por su lugar en el orden, nada más). Agregar un grupo al final no da vuelta a ninguno.
- **Arriba**: pie a 6 px de la calle (el principal) o a 2 (otro edificio). Una casa de 56 px entra justo bajo el borde. Puerta al frente, con su camino corto.
- **Abajo**: pie a 76 px; el techo arranca 4 px debajo de la calle. Esas casas **se ven de espaldas** (regla de §3): la casita sin puerta, y la de techo plano con la pared toda de ventanas. Su puerta da directo a la calle: el umbral es la celda de arriba del techo, que es calle.
- **Segundo edificio** de una estampa: del lado contrario al principal. Con dos edificios, un barrio ya tiene los dos lados.
- **Patio**: la mitad del lote que el edificio principal deja libre. Arriba, corral de 2 filas con el portón abajo; abajo, de 3 filas con el portón arriba. El portón da a la calle (un tramo de 8 px). Huerta de 2 filas y props del mismo lado, solo si entran sin romper nada.
- **Carteles**: sobre el techo si la casa está arriba; **encima** del techo (2 px adentro) si está abajo, porque arriba de ese techo está su propio umbral. Quedan alternados, dos arriba y dos abajo.
- **Puestos**: de los dos lados. Arriba, pies entre 3 y 16 px sobre la calle (más arriba el globo se sale de la isla); abajo, entre 26 y 64 px. Se eligen los más separados en altura. Los que duermen: al costado de la puerta arriba, o al costado del umbral (borde de abajo de la calle) si la casa está de espaldas.
- **Bosque**: en el borde de atrás solo sobre los lotes que construyen abajo (ahí la mitad de arriba es patio) y en las esquinas; arboledas en los márgenes de los dos lados.
- **Salida norte**: por un lote que construye abajo.
- **Con más ancho** (537 px, el Normal apaisado): los mismos núcleos, más margen entre ellos, huerta más ancha, más árboles, escalones en los extremos y una muesca abajo.
- **Angosto** (288 px): estampas `compact` (un edificio por barrio), el mismo zigzag.

**Qué gana y qué cuesta, dicho de frente.** Gana: dos filas de edificios, aldeanos a seis alturas distintas (en el mockup: 72, 74, 75, 90, 124 y 142), carteles alternados que no se pisan nunca. Cuesta: la mitad de las casas principales se ve de espaldas, sin puerta a la vista; el techo de las de arriba toca casi el borde; los corrales de arriba son de 2 filas (un animal); a 288 px con 9 aldeanos queda apretado. Sigue siendo el perfil chico: el aprobado para lucirse es el hondo.

### 5.3 Lotes

Peso `3 + terminales`, mínimo 72 px, mismo reparto por llenado que `zones()`. `tier: 'compact'` (44-71 px): un solo edificio chico y un patio de una pieza; 8 grupos entran en 360.

Cada lote tiene un **núcleo** y un **margen**:

- **Núcleo**: la estampa del barrio (edificios, corrales, caminos, puestos), en coordenadas propias. Mide lo que mide la estampa (72-132 px) y **no cambia con el tamaño de la isla**.
- **Margen**: lo que sobra del lote alrededor del núcleo. El núcleo se ubica en una fracción fija del lote (sorteada una vez por grupo, entre 0,3 y 0,7), no pegado a un borde.

Por grupo, con `rng = mulberry32(hash(group.id) ^ seed)`:

1. Se sortea **una vez** un orden de preferencia entre las estampas de su tipo; se toma la primera que entra en el lote.
2. Cada hueco (vecino, patio, profundidad, decoración) usa su sub-rng `hash(group.id + ':' + hueco)`.
3. Orden de colocación: edificios y umbrales, corrales, caminos, props, cultivos, carteles, árboles, piezas planas. **Cada pieza entra solo si su huella queda libre** (§6.1); si no, hasta 8 corrimientos y se descarta.

### 5.4 Red de caminos

- La calle principal cruza la isla hasta donde la silueta la deja.
- Cada puerta saca un camino de 16 px hasta la calle: recto si la casa está al fondo, en L si está adelante con la puerta al frente, y por detrás si está de espaldas.
- Cada corral saca un camino desde la celda de enfrente de su portón.
- Si la puerta de una casa del fondo y el portón de un corral de adelante quedan a menos de 8 px en x, se alinean: sale un cruce.
- Los márgenes entre lotes sacan **salidas del pueblo**: un camino hasta el borde de atrás o hasta una muesca del borde de abajo. Una cada ~250 px de ancho.

### 5.5 Región de caminata y puestos

- **Región** de un grupo = su columna de la isla, 6 px adentro del borde, **menos** las huellas (con 2 px de aire), el sprite entero de cada edificio (un aldeano tapado por una casa no se lee) y los corrales. Unión de rectángulos.
- **Puestos**: lugares ya validados para pararse a trabajar o a esperar. Cada uno reserva el aldeano, su mesa y el globo de arriba: nada de eso pisa una huella, un umbral, un cartel, otro puesto ni (la mesa) un camino, y el globo entero cae dentro de la isla. Se generan terminales + 1 y se eligen **lo más separados posible en profundidad**. El k-ésimo aldeano del grupo usa el puesto k. Los puestos viven en el núcleo: no se mudan al agrandar la isla.
- Los lugares para dormir van **al costado** de la puerta, nunca en el umbral.

### 5.6 Relleno (lo único que cambia con el tamaño)

- **Bosque**: un árbol cada 19 px a 15-20 px del borde de atrás, con un 15 % de huecos. Filas según el fondo disponible: 1 hasta 100 px, 2 hasta 130, 3 después. En el perfil bajo, solo en los huecos y esquinas del borde de atrás.
- **Arboledas**: árboles sueltos en los márgenes. Un árbol entra solo si su huella está libre y su copa no tapa un cartel, una puerta, un umbral, un puesto, un corral ni otro prop.
- **Piezas planas** (flores, matas): sin huella, lejos de los umbrales.
- Nada de esto lleva cerca ni camino.

### 5.7 Carteles

Sobre el techo del edificio principal, pisándolo 5-8 px. Se recortan a su lote y se truncan con `…`. Si una esquina cae fuera de la isla, bajan hasta 6 px y después se corren hacia el centro.

### 5.8 Densidad según el área

La regla es **una densidad objetivo**, no una cantidad fija: una isla grande no queda pelada y una chica no queda apretada.

| Qué | Regla | 360x251 | 360x326 | 640x326 |
|---|---|---|---|---|
| Vecinos | Por terminales (§4), menos los edificios que ya trae la estampa; al margen, con su camino | 0 | 0 | los que entran |
| Cobertura visible / pasto caminable (área de sprites, decidido 2026-11-26) | **Al menos 12 %**: por debajo se agregan arboledas hasta llegar. El relleno nunca la lleva por encima de **60 %**, la cobertura de la maqueta aprobada de 360 (sus estampas solas cubren 53 %); por encima se saca, del margen hacia el núcleo. Medido: 25-60 % en todos los tamaños y de 1 a 8 grupos | 59 % | 53 % | 44 % |
| Bosque | 1-3 filas según el fondo | 1 fila | 2 | 3 |
| Arboledas en márgenes | Una cada ~1500 px² de margen libre | 0 | 0 | las que entran |
| Huerta | Columnas hasta llenar su margen (paso 11 px), filas hasta el corral (paso 12 px). Tope 8x6 | 3x3 | 3x4 | 4x4 |
| Corrales | Uno por estampa. Otro por cada 110 px de margen del lote (tope 2 extra), con su ramal y sus animales | 3 | 3 | 4 |
| Animales | 1 cada 600 px² de interior de corral, mínimo 1, tope 4 | 6 | 7 | 9 |
| Ramales | Los de la estampa + 1 salida cada ~250 px de ancho | 10 | 10 | 12 |
| Props del patio | La estampa trae los suyos; cada 60 px de margen suma uno de su tipo (cajones, mineral, fogata) | 0 extra | 0 | 4 |
| Aire libre | Cada puesto conserva su radio (24 px a los lados, 44 arriba) | | | |

Isla grande (lo que la hace verse diseñada y no sembrada al azar, 2026-11-26): los caminos que salen de la calle hacia el frente o el fondo llevan **huertas a los dos lados**, una tras otra; los corrales extra van a **profundidades distintas**, de 3-4 columnas y 2-3 filas, cada uno **con su huerta** al lado o adelante; las arboledas son **bosquecitos** de 3-7 árboles mezclados con matas, un tocón o un leño en el borde y **praderas abiertas** entre ellos (centros a 64 px o más); los props extra son comunes (cajones, barriles, piedras, tocones) y quedan a 48 px de su núcleo: **un aljibe, una estatua, una fragua o un puesto nunca se repiten** lejos de su barrio. Las salidas del pueblo se eligen antes que los corrales extra (estructura primero) y a 48 px de cualquier otro camino que sale de la isla.

Isla chica: se saca en este orden: arboledas, props extra, corrales extra, columnas de huerta, vecinos. Lo propio de la estampa no se saca nunca: si no entra, cambia el perfil (bajo) o la estampa (`compact`).

### 5.9 Estabilidad al cambiar el tamaño (regla dura)

**Mismos grupos, misma semilla y mismo escalón de tamaño dan exactamente la misma aldea.**

- **Escalones.** El tamaño se redondea hacia abajo a múltiplos de 16 px lógicos antes de generar: `layout()` recibe `floor(w/16)*16` y `floor(h/16)*16`. Lo que sobra (0-15 px) se centra. Arrastrar el borde no hace temblar nada.
- **Se aplica al soltar.** Mientras se arrastra, la isla vieja queda quieta con una línea guía (igual que el divisor de la terminal). Al soltar, un solo `layout()`.
- **Tres capas de estabilidad**, de más a menos fija:
  1. **Identidad** (depende de `group.id` y `seed`, nunca del tamaño): tipo y estampa del barrio, edificio principal, colores, orden de los lotes, los puestos y a qué profundidad va cada edificio.
  2. **Posición** (depende del escalón): dónde cae el núcleo dentro de su lote. Es una fracción fija, así que al agrandar se corre parejo y **conserva su posición relativa**: Personal sigue a la izquierda y con el molino al fondo.
  3. **Relleno** (depende del escalón y del área): bosque, arboledas, columnas de huerta, corrales extra. Cada pieza se sortea con `hash(group.id + ':' + hueco + ':' + índice)`: la k-ésima arboleda de un lote es siempre la misma, y al agrandar solo se **agregan** índices. Achicar saca los últimos.
- Una estampa solo se cambia por otra más chica cuando deja de entrar (pasa de `full` a `compact`), y vuelve a la original al agrandar: el orden de preferencia se sorteó una sola vez.
- Los aldeanos no saltan: después de un cambio caminan desde donde estaban hasta el mismo punto relativo de su núcleo. Solo se reubica de golpe al que quedó fuera de la isla nueva.
- Entre perfiles (hondo ↔ bajo) cambia la profundidad de los edificios, no cuáles son ni su orden.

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

Tests: los 8 invariantes en un loop de 1-8 grupos x anchos `minWidth`-1024 x altos 176-640, en los dos perfiles y con `full` (una semilla por caso en `npm test`; el barrido completo en `npm run test:village`); **estabilidad** (§5.9): mismo escalón de tamaño → `deepEqual`, y al cambiar de escalón cada lote conserva edificios, orden y posición relativa; golden de los 4 grupos del autor a 360x251 y 360x326; estabilidad al agregar un grupo.

## 7. Vida ambiente

Todo sale de tiras que ya trae el pack. Cada cosa tiene un significado o es de fondo, y nada usa amarillo ni blanco en bloque cerca de los aldeanos.

| Qué | Cuándo | Arte |
|---|---|---|
| Humo de chimenea | Solo si alguien del grupo está en `working`. Cada chimenea usa una de las 5 tiras, fija por edificio | `chimneysmoke_01..05` |
| Aspas del molino | Giran solo si alguien del grupo trabaja | `windmill_strip9` |
| Fuego de la fragua y la fogata | Encendido si alguien del grupo trabaja | `fire_01/02_strip4` |
| Brillo en el mineral | Un destello cada 20-40 s | `glint_01/02` |
| Árboles | Se mecen: una ráfaga de 2 s recorre la isla de izquierda a derecha cada 30-60 s, no todos a la vez | `tree_01/02_strip4` |
| Animales de corral | Reposo de 4 frames a 4 fps, desfasados. Cada 10-30 s, uno da **un salto corto** (4-10 px, 0,3 s) dentro del interior de su corral. El pack no trae caminata | `chicken`, `cow`, `pig`, `sheep`, `duck` |
| Pájaros | Cada 1-3 min, uno se posa 10-20 s en un techo o en un poste de cerca y se va. Nunca sobre un cartel ni a menos de 24 px de un globo | `bird_01_strip4` |
| Ojos en el bosque | De noche, un par parpadea entre los árboles del fondo | `blinking_strip12` |
| Hongos | En las arboledas, con su tira de 4 frames | `mushroom_*_strip4` |

**Hora del día** (reloj del sistema, 4 momentos: mañana, tarde, atardecer, noche). Es un **remapeo de paleta de las capas horneadas**, un paso por la rampa de EDG32, sin alpha ni filtros: el mismo mecanismo de `dormido`. De noche las ventanas de las casas con alguien despierto pasan a `#fee761`. Se aplica a **todo sprite estático**, esté horneado o en la capa del medio (una casa de adelante se oscurece igual que una del fondo). **Aldeanos, mesas, carteles, números y globos no se remapean nunca**: de noche los marcadores resaltan más, no menos. Costo: rehacer las capas horneadas 4 veces por día.

**Estaciones** (mes del sistema), con lo que el pack trae:

- Primavera: más flores (el doble de piezas planas). Cultivos en etapa `_02`/`_03`.
- Verano: cultivos en `_04`/`_05`, girasoles.
- Otoño: copas de los árboles por palette swap a `#f77622`/`#d77643`/`#be4a2f`, calabazas en las huertas.
- Invierno: sin cultivos (solo la tierra), copas un paso más oscuras. **Sin nieve**: el pack no trae y no se inventa.

Hora y estación se apagan con `"ambience": false`. No están en los mockups: hay que verlas en la escena real antes de darlas por buenas.

**CPU en reposo.** Lo ambiente corre a 4 fps y redibuja solo el rectángulo de cada sprite que cambió de frame. Las ráfagas, los pájaros y los saltos son eventos con temporizador, no animación continua. Con la ventana tapada o la aldea colapsada, nada. Con `motion: false`, todo quieto salvo el humo. Si la medición pasa el 5 % de un core, lo primero que se apaga son los árboles.

## 8. Marcadores

- `!`: globo naranja `#feae34` de 16x20 con contorno oscuro y **un filete blanco por fuera** (se lee sobre cualquier techo). El `!` de adentro es una **edición propia** de 6x14 (visual-direction §4.6): el del pack mide 4x9 y quedaba más chico que el `✓`. Va último en el orden de dibujo.
- `✓`: globo blanco de 18x17 con el `confirm` del pack.
- Números: placa oscura `#262b44` con el dígito claro; la activa, invertida.
- **Bash**: `MINING` + yunque, **sin los frames del arco blanco y del destello amarillo** (en la tira son el 5 y el 6; confirmar el 4 y el 7 al implementar). Compiten con los globos. El pico sube y baja igual.
- Quien se detiene con un globo va a su puesto: ahí el globo ya tiene lugar.

## 9. Crecimiento (v2, no se construye ahora)

Queda `level` en cada estampa y `lot.level = 1` fijo. En v2 sube con el uso y habilita estampas mayores (casita → casa 2x2 → casona → casa a dos aguas, cuando esté armada), un vecino más y la etapa de los cultivos (`_00` a `_05`). Como cada hueco tiene su sub-rng, subir de nivel cambia solo ese hueco.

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

## 12. Decisiones de UX (tomadas, con el porqué)

El autor dejó las decisiones visuales y de UX a criterio del diseño. Quedan así:

| Decisión | Por qué |
|---|---|
| El `!` es un globo naranja de 16x20 con filete blanco; el `✓`, blanco de 18x17 | El `!` es lo único que pide una acción: tiene que ganar siempre, también sobre un techo naranja |
| Bash sin los frames del arco y del destello | Son blanco y amarillo en bloque al lado de un aldeano: lo mismo que usa un globo |
| Carteles sobre el techo; números en placa oscura | La pared del kit mide 11 px: un cartel ahí tapa la puerta. La placa oscura no compite con los globos |
| Los que duermen, al costado de la puerta | Una puerta tapada se lee como un error |
| Puertas del color del grupo | Tres señales del mismo color por barrio (techo, cartel, puerta) y ninguna nueva |
| Animales solo en corrales, con saltos raros | Un animal suelto en la zona de los aldeanos se confunde con uno. El movimiento escaso no roba la mirada |
| El tamaño se aplica al soltar y en escalones de 16 px | Una aldea que se reacomoda mientras arrastrás marea, y se pierde de vista quién te necesitaba |
| Al agrandar, el barrio no se mueve de lugar: solo se llena el margen | La memoria espacial ("el `!` de arriba a la izquierda es Personal") es la mitad del valor de la escena |
| Isla recortada con el bosque asomando por atrás | Sobre un escritorio, un rectángulo se lee como una ventana; una silueta irregular, como un objeto |
| De noche se oscurece el mundo, nunca los marcadores | El contraste de los globos tiene que ser el mismo a cualquier hora |
| Sin nieve, sin casa a dos aguas por ahora | Lo que no sale limpio del pack no entra |
| En el perfil bajo, la calle por el medio y los barrios en zigzag | Con todo al fondo los aldeanos quedaban en fila en un pasillo, que es justo lo que la escena tiene que evitar. Repartir los edificios a los dos lados da profundidad sin un píxel más de alto; el precio (casas de espaldas) ya estaba aprobado en el perfil hondo |
| Perfil bajo entre 176 y 239 px, en vez de un layout aparte | Media pantalla es mucho para un overlay apaisado. El perfil bajo conserva la isla, los caminos y los corrales con las mismas reglas; un segundo layout sería otro código que mantener y otra cosa que testear |
| Pantalla completa = la isla flotante, transparente alrededor (decisión del autor, 2026-11-27; reemplaza "tierra firme") | El fondo transparente deja ver el escritorio y los clicks pasan ahí, como en los tamaños en caja |

## 13. Qué se mejoró en esta vuelta ("que no ratonee")

- **Estampas**: de 2 a 3-4 por tipo, y los vecinos dejan de ser solo casitas (`hut`, `hut-door`, `flat-1x2`, `flat-2x2`, `flat-1x3`). Con 8 tipos son unas 28 estampas de barrio y 16 de patio. Cada una se valida sola contra los 8 invariantes antes de entrar al catálogo.
- **Vida ambiente**: de 3 cosas (humo, aspas, animales) a 9, todas con arte del pack (§7).
- **Hora del día y estaciones**: nuevas, por remapeo de paleta de las capas horneadas.
- **Densidad por área** en vez de cantidades fijas (§5.8), y relleno estable por índice (§5.9).
- **Puertas del color del grupo**, borde recortado, salidas del pueblo.
- **Casa a dos aguas**: se intentó y no quedó limpia (§3). Queda afuera hasta armarla a mano; no se fuerza.

Límites que no se tocaron: solo assets gratis, los 8 invariantes, legibilidad de los marcadores, CPU en reposo.

## 14. Preguntas que quedan (no son de UX)

1. **Casa a dos aguas**: ¿alguien la arma en Aseprite, o se saca del catálogo?
2. **Reloj y mes del sistema** para hora y estación: ¿está bien leerlos, o va con un ajuste manual?
3. Cerrada: el tamaño del primer arranque es el preset `normal` del overlay.

## 15. Comparación con las maquetas (Task 47b, 2026-11-26)

Los goldens `test/village/golden/facu-360x251.json` y `facu-360x176.json` contra `scene4.py` y `scene5.py`, en coordenadas relativas a la calle:

| Barrio | Igual | Distinto, y por qué |
|---|---|---|
| Colmena | galpón adelante (pie +76), corral de ovejas (-50), camino del norte, bajada y L a la puerta | nada |
| horno | taller (pie -14), casita de espaldas (+92), sus dos caminos | nada |
| Personal | casita, casona, corral 3x3 (+50), huerta | todo 2 px a la izquierda (los lotes cubren la isla, la casona pasó a 128 px); la casita a -14 y no a -18 (las profundidades alternan con el vecino, §5.2); el camino del corral alineado con el de la puerta de la casona (x 76 y no 72: el cruce de §5.4) |
| campanas | casita, huerta, aljibe, corral de patos (+52), cartel | todo 4 px a la izquierda (su lote empieza en 284) |
| Perfil bajo | profundidades 14/18, corrales de 2 filas al frente, caminos | la casita de campanas conserva la x del perfil hondo (324; la maqueta baja la movía a 312): el barrio no cambia de forma entre perfiles (§5.9) |

La isla: 360x251 se genera a 360x240 (escalones de 16 px, §5.9), la calle queda 12 px más arriba en absoluto; todo lo demás, relativo a la calle, coincide.

