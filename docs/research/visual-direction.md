# Aldea: dirección visual (Task 0, 2026-11-25)

Estado: **propuesta, espera la decisión de Facu.** No se compró ni se descargó ningún pack. **Solo opciones gratis.**

Cómo leer las marcas: **[V]** verificado hoy en la página del pack o midiendo sus imágenes de preview. **[NV]** no verificado (dato de memoria o inferido): se confirma al descargar el pack, antes de Task 17.

## 1. Resumen

**Restricción de Facu: cero pesos.** Solo califican assets y fuentes gratis (tier gratis, CC0, CC-BY o "gratis con crédito"). Todo lo pago quedó afuera, también como segunda opción.

| | Pack | Precio | Por qué |
|---|---|---|---|
| **Recomendado** | **Sunnyside World** (danieldiggle) | **Gratis entero**, pago opcional [V] | No es un tier recortado: el pack completo es gratis. Es el único que ya trae lo que Aldea necesita mostrar: yunque + fragua + animación de martillar, casas con techos de colores (naranja, verde, rojo, azul), y un set de UI con `!` amarillo, `✓` verde, `×` rojo, globo de diálogo, corchetes de selección y cartel de nombre. |
| Segundo | **Tiny Swords, pack gratis** (Pixel Frog) | Gratis [V] | Completo y animado sin pagar: unidades, peones, 8 edificios, 5 colores de facción, UI. Pero grilla de 64 px y tema medieval de guerra: obliga a cambiar la escala de la escena y no es "granja cozy". |
| Tercero | **Kenney Tiny Town** | Gratis, CC0 [V] | La licencia más limpia (se commitea sin vueltas). Sin animaciones de personaje [NV]: no cumple la regla de caminata de 4+ frames. Solo como último recurso. |

Tiers gratis que **no alcanzan**: Cute Fantasy gratis (53 kB) y Sprout Lands básico (299 kB). Detalle en 2.4.

**Compromiso a decidir por Facu:** Sunnyside tiene el mundo en 3/4 pero los personajes **solo miran a izquierda/derecha** (estilo Forager) [V]. Las 4 direcciones existen en un archivo BETA solo para idle/walk/run [V, vía búsqueda]. Gratis no hay ningún pack con 4 direcciones **y** animaciones de oficio.

### Licencias de lo gratis (repo privado y crédito)

| Asset | Uso personal | Crédito | ¿Commitear en repo privado? |
|---|---|---|---|
| Sunnyside World V1 | Sí ("free and commercial projects") [V] | No obligatorio [V] | **Ambiguo.** Prohíbe "repackage and resell"; solo autoriza redistribuir en tutoriales/cursos con link. No dice nada de repos. Default: `assets/sunnyside/` en `.gitignore` + de dónde bajarlo en el README (Syncthing ya lo lleva a la notebook). Para commitearlo, preguntarle al autor |
| Tiny Swords gratis | Sí [V] | No obligatorio [V] | **No**: "You may not redistribute, resell, or repackage" [V]. `.gitignore` |
| Kenney Tiny Town | Sí | No (CC0) [V] | **Sí** |
| Cute Fantasy gratis | Sí, solo no comercial [V] | **Obligatorio**: "Please Credit: Kenmi" [V] | **No**: "can't be resold or redistributed" [V] |
| Sprout Lands básico | Sí, solo no comercial [V] | **Obligatorio**: "Cup Nooble" o link [V] | **No**: "resold/redistributed" prohibido [V] |
| m5x7, monogram | Sí | No (CC0) [V] | **Sí** |

**Descartado por licencia y por precio: Mana Seed (Seliel the Shaper).** USD 29.99 solo el personaje [V]. Además su licencia prohíbe usar el arte "in a project alongside AI generated imagery, writing, code" y dice "no vibe-coded slop" [V, https://selieltheshaper.weebly.com/user-license.html]. Aldea se escribe con Claude Code: ni gratis se podría usar.

## 2. Los packs

### 2.1 Sunnyside World (recomendado)

- Link: https://danieldiggle.itch.io/sunnyside · Artista: danieldiggle · Última novedad: devlog "Sunnyside World - EX", 2025-07-04 [V]
- Precio: **gratis**, "name your own price" sin mínimo; itch lo lista en Free y el autor escribió "The entire original asset pack remains free" [V, vía búsqueda]. Antes fue pago. Viene una secuela paga ("EX"): **no se usa**.
- Licencia V1 [V, textual]:
  - "This asset pack can be used in free and commercial projects. You can modify the assets as you need."
  - "Credit is not necessary, but always appreciated."
  - "You may not repackage and resell the assets, no matter how much they are modified - this includes as NFT's."
  - "You may not use these assets to train AI."
  - "You can redistribute the assets as part of tutorials or educational courses as long as a link to the Sunnyside World itch.io page is included"
  - Repo privado: ambiguo (ver tabla de licencias en 1). Default `.gitignore`. Aldea no entrena nada con los assets.
- Grilla: tiles 16x16 [V]. Personajes en tiras por animación, 3 capas (base, pelo, herramienta) con archivo Aseprite incluido [V, foro Defold]. Tamaño de frame 96x64 [NV].
- Paleta: **ENDESGA 32** (inferido midiendo los previews: 58-62 % de los píxeles caen exactos en EDG32; el autor no lo declara) más algunos tonos intermedios propios (pasto, madera).
- Personajes: humanos y goblins, "20 character actions" [V]; la página nombra 15: Idle, Walk, Run, Roll, Jump, Hurt, Death, Carry, Attack, Swim, Cutting Trees, Mining, Building, Fishing, Activity. Esqueleto aparte. 7 peinados animados, recoloreables por palette swap [V].
  - Frames por animación [NV, de memoria]: idle 9, walk 8, run 8, hammering 23, doing 8, axe 10, mining 10, waiting 9. Si se confirma, el walk de 8 frames cumple de sobra el mínimo de 4.
- Edificios y props vistos en previews [V]: casas chicas y grandes con techo naranja, verde, rojo y azul; torre/silo; molino; herrería de techo azul con chimenea; yunque, fragua con fuego, pileta de templado, barriles, cajones, cofres; cercas, tocones, árboles, arbustos, flores, caminos de tierra, agua, puente; humo de chimenea animado.
- UI vista en previews [V]: `!` amarillo, `?`, corazón, globo de diálogo, `✓` verde, `×` rojo, caritas de ánimo, corchetes de selección (4 esquinas), cartel de nombre, barras de progreso, cursores, íconos de herramientas.
- Falta para Aldea: atril (Read), paloma (WebFetch) [aves blancas visibles en el molino, sprite utilizable NV], animación de dormir, edificio de correo, 4 direcciones completas, fuente (no incluida).
- Previews:
  - https://img.itch.zone/aW1hZ2UvNzI5MzM5LzQ3MTYyODIucG5n/original/aE4epA.png (pueblo, techos de colores, globos)
  - https://img.itch.zone/aW1hZ2UvNzI5MzM5LzQwNTQ0MjMucG5n/original/%2BMV3To.png (herrería: yunque, fragua, martillo)
  - https://img.itch.zone/aW1hZ2UvNzI5MzM5LzQ2ODAwNTkucG5n/original/5Vw7FW.png (UI: `!`, `✓`, `×`, corchetes, cartel)
  - https://img.itch.zone/aW1nLzQzMjIzOTEuZ2lm/original/3igDW2.gif (personajes animados en escena)

### 2.2 Tiny Swords, pack gratis (segundo)

- Link: https://pixelfrog-assets.itch.io/tiny-swords · Artista: Pixel Frog
- Precio: el pack base es gratis; solo el Enemy Pack pide USD 15 [V] (**no se usa**).
- Licencia [V, textual]: "Feel free to use this asset pack in both personal and commercial projects, modifying the assets as needed." · "Crediting is not required, but it helps and is always welcome." · "You may not redistribute, resell, or repackage the assets, even if the files are modified."
- Grilla: **64x64** [V]; animación a 10 fps [V]. Paleta no declarada.
- Gratis trae [V]: unidades humanas (Warrior, Lancer, Archer, Monk), peones, 8 tipos de edificio, **5 colores de facción** (azul, rojo, violeta, amarillo, negro) para unidades y edificios, oveja, árboles, rocas y arbustos animados, FX de polvo/fuego, UI (banners, cintas, botones, 12 íconos).
- Falta: es un pack de guerra (los aldeanos serían soldados y peones); solo 5 colores de grupo, no 8; yunque, banco, atril, paloma y glifos `!`/`✓` [NV]; animaciones de oficio del peón [NV]; dormir.
- Costo técnico: con tiles de 64 px la escena va a **1x** (1080x560 lógicos), y a 1440 px no hay escala entera. Hay que rehacer `scale()` y los tamaños de `layout-scene.js`.
- Previews: https://img.itch.zone/aW1hZ2UvMTU5MTA3Ny8yMzMxNTgzMi5naWY=/original/Nsv%2F0%2F.gif · https://img.itch.zone/aW1hZ2UvMTU5MTA3Ny8yMzMxNTgzNS5naWY=/original/VJx7RJ.gif

### 2.3 Kenney Tiny Town (tercero)

- Link: https://kenney.nl/assets/tiny-town · Artista: Kenney
- Precio: gratis. Licencia: **Creative Commons CC0** [V]: sin crédito, se puede commitear.
- Grilla 16x16, 130 archivos [V]. Contenido exacto [NV]: la página no lo lista.
- Falta: ciclos de caminata y animaciones de oficio [NV, de memoria: personajes estáticos]. Habría que dibujar todos los frames nosotros: es el camino con más riesgo de slop.
- Uso real: ninguno si se elige Sunnyside. **No** sirve para tapar huecos de Sunnyside: otro artista, otra paleta, otro contorno.

### 2.4 Tiers gratis que no alcanzan

- **Cute Fantasy RPG, gratis** (Kenmi, https://kenmi-art.itch.io/cute-fantasy-rpg): 53 kB. Trae tiles de pasto/agua/camino, personaje con caminar, idle, atacar y morir, enemigos y animales [V]. Las casas, los 8 NPC, los muebles y las animaciones de trabajo son del premium (USD 2.99-3.99) [V]. Sin edificios no hay aldea. Es el más parecido a Stardew (4 direcciones); queda anotado por si algún día cambia la restricción.
- **Sprout Lands, básico** (Cup Nooble, https://cupnooble.itch.io/sprout-lands-asset-pack): 299 kB. "Grass and water tiles, simple character animations, and many other things" [V]; la página no detalla más. Las 24 animaciones (incluye arar, talar, regar) son del premium [V]. Un solo tipo de criatura, casi sin edificios.
- **Cozy People, gratis** (shubibubi, https://shubibubi.itch.io/cozy-people): 7.4 kB, solo un personaje caminando a los lados [V].

## 3. Fuentes pixel

| | Fuente | Licencia | Tamaño | Nota |
|---|---|---|---|---|
| **Recomendada** | **m5x7** (Daniel Linssen), https://managore.itch.io/m5x7 | CC0, "free to use but attribution appreciated" [V] | TTF; usar a 16 px o múltiplos [V]; mayúscula de 7 px | Proporcional: entra más texto en un cartel. "Many accented letters" [V], ñ/á/é [NV] |
| Segunda | **monogram** (datagoblin), https://datagoblin.itch.io/monogram | CC0 [V] | 5 px de ancho, monoespaciada [V]; trae atlas PNG + JSON [V] | Declara charset español [V]; el atlas bitmap puede no traer acentos [NV] |

Regla de uso: una sola fuente en toda la escena y la tira, a un solo tamaño (16 px lógicos, mayúscula de 7 px). Antes de adoptarla, probar `ñ á é í ó ú ¿ ¡`. Dibujarla desde un atlas de glifos sin antialias, no con `fillText` suavizado. La terminal sigue con su monoespaciada nítida.

## 4. Dirección visual con Sunnyside World

### 4.1 Paleta (ENDESGA 32)

Valores medidos en los previews [V] salvo los marcados.

| Rol en la escena | Hex |
|---|---|
| Contorno y sombra más oscura | `#181425` |
| Azul noche | `#262b44`, `#3a4466` [NV en preview, es de EDG32] |
| Grises fríos (piedra, metal, paneles) | `#5a6988`, `#8b9bb4`, `#c0cbdc`, `#ffffff` |
| Pasto | `#63c74d` claro, `#3e8948` medio, `#265c42` oscuro |
| Camino de tierra | `#e4a672`, sombra `#c28569` |
| Madera | `#ead4aa`, `#b86f50`, `#733e39`, `#3e2731` |
| Techos y acentos | `#feae34` naranja, `#be4a2f` rojo, `#0099db` azul, `#2ce8f5` celeste, `#124e89` azul oscuro |
| Resto de EDG32 [NV en preview] | `#d77643`, `#a22633`, `#e43b44`, `#f77622`, `#fee761`, `#193c3e`, `#ff0044`, `#68386c`, `#b55088`, `#f6757a`, `#e8b796` |

Los tonos intermedios del pack que no son EDG32 (`#6fc560`, `#68bb5b`, `#945542`, `#ceb17e`) se toman del pack tal cual; nosotros no inventamos ninguno.

### 4.2 Variables del chrome (`theme.css`)

```css
--bg:           #181425;  /* fondo de terminal, barra de título, tira */
--surface:      #262b44;  /* tooltip, input de renombrar, hover */
--border:       #3a4466;  /* divisor, bordes de 1 px lógico */
--text:         #c0cbdc;
--text-strong:  #ffffff;
--muted:        #8b9bb4;
--accent-attn:  #feae34;  /* "!" y contador de pendientes */
--accent-listo: #63c74d;  /* "✓" */
--accent-error: #e43b44;
--grass:        #63c74d;  /* fondo del canvas antes de pintar: sin flash */

/* grupos: Okabe-Ito llevado al color más cercano de la paleta */
--g1: #feae34;  /* orange */
--g2: #2ce8f5;  /* sky blue */
--g3: #265c42;  /* bluish green (no el del pasto) */
--g4: #124e89;  /* blue */
--g5: #be4a2f;  /* vermillion */
--g6: #b55088;  /* reddish purple */
--g7: #ffffff;  /* en lugar de negro: se lee sobre pasto */
--g8: #fee761;  /* yellow, último: es vecino del "!" */
```

Chrome: bordes rectos de 1 px lógico (3 px reales a 3x), sin radios, sin sombras, sin degradés. El amarillo de grupo nunca se confunde con `attn` porque `attn` es siempre la forma `!` con contorno `#181425`.

### 4.3 Estados con frames y props del pack

| Estado | Cómo se ve |
|---|---|
| `idle` | `walk` (8 frames [NV]) mientras camina, espejado según la dirección horizontal; `idle` al parar. Cada tanto, `waiting` [NV] como gesto de "mirar alrededor". |
| `working(Bash)` | Yunque del pack al costado + animación `hammering` (Building). |
| `working(Edit/Write)` | Mesa/cajón de madera del pack + `hammering` con otro desfase, o `doing` (Activity). El prop distingue; la animación acompaña. |
| `working(Read/Grep/Glob)` | Atril: **hueco** (ver 4.6). Animación `doing`/`waiting`. |
| `working(WebFetch/WebSearch)` | Ave del pack posada en un poste de cerca al lado del aldeano [NV]; aldeano en `waiting`. |
| `working(Agent)` | Un **goblin** del pack al lado, en `doing`: el aprendiz. Es del mismo artista, misma grilla, y se distingue de un aldeano humano de un vistazo. |
| tool desconocida | Cajón/barril del pack + `doing`. |
| `attn` | Quieto en `idle`. Ícono `!` amarillo del pack encima, dibujado último. Entra con 2 frames de squash (10x6 → 6x10 → normal), después rebota 1 px cada 4 frames y parpadea. |
| `listo, sin ver` | Quieto. Globo de diálogo del pack con el `✓` verde del pack adentro. Sin parpadeo: es menos urgente que `!`. |
| `error` | Quieto en frame de `hurt`. Las nubecitas de humo de chimenea del pack, pasadas a `#8b9bb4`/`#5a6988` por palette swap, salen de su cabeza. En la tira, el `×` rojo del pack. |
| `dormido` | Parado al lado de la puerta de su casa en el frame 0 de `idle`, sin animar, oscurecido por **remapeo de paleta** un paso hacia abajo (no por alpha). Una `z` en la fuente pixel que sube 1 px por frame en 3 frames. La casa sin humo en la chimenea si todo el grupo duerme. |
| activo | Los 4 corchetes de selección del pack alrededor del aldeano + su cartel de nombre siempre visible. |

La mesa "aparece" en 3 frames: sombra de 1 px, prop 2 px hundido, prop en su lugar. El número `1..9` va en la fuente pixel sobre el panel claro del pack (`#c0cbdc` con contorno `#181425`), a los pies.

### 4.4 Composición: 1080x560 a 3x = 360x186 lógicos

4 edificios, 9 aldeanos. A 1440 px la escala es 4 y el lienzo lógico es el mismo.

```
 0                90               180               270              360
 +-----------------+-----------------+-----------------+-----------------+  0
 |  ♣     [GRANJA] |     [DEPOSITO]  |  ♣    [FORJA]~~ |      [CORREO]   |
 |      /naranja \ |      / verde \  |      / azul \ ° |      / rojo \   |
 |     |  casa    ||     |  torre  | |     | herrer.|  |     |  casa   | | 64
 |     |___[]_____||     |___[]____| |     |___[]___|  |     |___[]____| |
 |       GRANJA    |      DEPOSITO   |       FORJA     |       CORREO    | 78
 |=======::=================::================::================::=======| 84  camino
 |=======================================================================| 96
 |   1        2 ▣  |      3!         |   4 ⚒    5      |    6✓      7    |
 |        .        |                 |        .        |             z   | 130
 |     8           |         9       |                 |        .        |
 | ''          ♣   |   ''            |            ''   |  ♣         ''   | 170
 +-----------------------------------------------------------------------+ 186
   ♣ árbol/arbusto   '' flores   . tocón/piedra   ~~° humo   ▣ ⚒ mesas
```

- **Franja de edificios (y 0-78):** un edificio por zona, centrado arriba. Las casas de Sunnyside miden cerca de 64x64 lógicos [NV], no los 48x40 del placeholder: `layout-scene.js` debe tomar el tamaño real del manifest. El nombre del grupo va en el cartel de madera del pack bajo la puerta, en la fuente pixel.
- **Color de grupo:** el techo cuando el pack tiene ese color (naranja, verde, rojo, azul [V]); para los demás, una bandera recoloreada por palette swap. Nombre siempre visible.
- **Camino (y 84-96):** una sola calle horizontal de tierra con un ramal corto a cada puerta. Une los edificios y le da una línea de base a la escena.
- **Zona de caminata (y 98-170):** pasto liso. Acá viven los aldeanos, las mesas y los glifos.
- **Decoración:** 2 o 3 piezas por zona como máximo (árbol, flores, tocón), pegadas a los bordes superior e inferior y a los límites entre zonas. **Nada** en el centro de la zona de caminata. Sin agua, sin cultivos, sin animales sueltos: compiten con los aldeanos.
- **Jerarquía de lectura:** 1) `!`, 2) `✓`, 3) aldeanos y mesas, 4) edificios y nombres, 5) suelo. El amarillo `#feae34` saturado solo aparece en `!` y en un techo; no hay flores amarillas.
- **Pasto:** un solo verde plano (`#63c74d`) con matas sueltas del pack. Sin el damero de los previews: es ruido detrás de los glifos.

### 4.5 Reglas anti-slop para este pack

1. **Escala entera única (3x o 4x).** Los previews del autor están a escalas raras: no copiar medidas de ahí, medir en los PNG originales.
2. **Solo vista lateral.** No mezclar los sprites BETA de 4 direcciones con los de acción: cambiarían de estilo al pasar de caminar a trabajar. Un aldeano se mueve en diagonal usando el frame lateral, como en Forager.
3. **Nunca rotar ni escalar un sprite.** Solo espejo horizontal. La herrería y los carteles con texto no se espejan.
4. **Recolor solo por palette swap dentro de EDG32**, por rampas (claro/medio/oscuro juntos). Nada de `hue-rotate`, `tint`, `globalAlpha` ni `filter`.
5. **Variedad de aldeanos con las capas del pack:** tono de piel x peinado x color de pelo, determinista por id de terminal. No inventar ropa.
6. **Cada sprite conserva su contorno `#181425`.** Los glifos nuevos (la `z`, los números) llevan el mismo contorno de 1 px.
7. **Las sombras son las del pack** (óvalo plano bajo los pies). Sin `shadowBlur`, sin degradés, sin glow en el `!`.
8. **El texto de la escena es la fuente pixel a 16 px lógicos**, en mayúsculas, sobre los paneles del pack. Cero `fillText` con fuente del sistema, cero emoji.
9. **No usar todo el pack.** Fuera esqueletos, espadas, cultivos, nubes y agua. Una escena que muestra todo lo que trae el pack es un demo, no una aldea.
10. **8 fps para frames, posición a píxel lógico entero.** `hammering` tiene muchos frames [NV]: se reproduce entero, sin saltear frames para "acelerar".
11. **Ningún sprite generado por un modelo de imágenes**, ni "en el estilo de". Lo que falta se resuelve según 4.6: piezas del pack primero, edición a mano mínima después.

### 4.6 Huecos y cómo llenarlos (todo gratis)

Orden de preferencia, siempre: **1)** un sprite que ya esté en el zip gratis de Sunnyside (V2.1 y el zip ARCHIVED, que es del mismo autor); **2)** un armado con piezas del pack (kitbash); **3)** una edición mínima nuestra, píxel a píxel, sobre el Aseprite del pack. Nunca un sprite de otro artista, ni Kenney: otra paleta y otro contorno se notan.

| Hueco | Paso 1 o 2 (piezas del pack) | Paso 3 (edición propia, solo si hace falta) |
|---|---|---|
| Atril (Read) | Poste de cartel + tabla del pack, aldeano en `doing`. Alternativa: cofre abierto como "archivo" | Atril de 16x16: copiar la rampa de madera y el contorno de la mesa del pack |
| Paloma (WebFetch) | El ave blanca del pack, si es un sprite separado [NV]; si no, la gallina del pack sobre un poste [NV] | Recolor de la gallina a `#c0cbdc`/`#8b9bb4` por palette swap, sin tocar la forma |
| Dormir | Frame 0 de `idle` quieto + remapeo oscuro + `z` (4.3) | Nada más: no dibujamos frames de personaje |
| Edificio de correo | Casa de techo rojo + cartel con el nombre | No hace falta |
| Colores de grupo sin techo | Bandera del pack con palette swap [NV: confirmar que hay bandera] | Banderín de 8x8 con la rampa de tela del pack |
| 4 direcciones | No se usan (regla 2) | No hace falta |
| Fuente | m5x7, CC0 (otro autor, pero es tipografía, no ilustración) | No hace falta |

Reglas para una edición propia: máximo 16x16, solo colores de EDG32 ya presentes en el pack, contorno `#181425` de 1 px, luz igual que el resto, y **se la mostramos a Facu al lado de un prop original** antes de usarla. Si no pasa por original, se vuelve al paso 2. Nunca frames de animación de personajes: ahí se nota siempre.

## 5. Antes de Task 17 (checklist de verificación)

1. Descargar gratis el zip V2.1 (y el ARCHIVED) fuera del repo y confirmar todos los [NV]: tamaño de frame, frames por animación, nombres de las tiras, ave, cartel, banderas, medidas de las casas.
2. Medir la paleta sobre los PNG originales y corregir 4.1 si hace falta.
3. Probar m5x7 con `ñ á é í ó ú ¿ ¡` a 16 px sin antialias.
4. Decisión de Facu: aceptar personajes laterales (Sunnyside). Gratis no hay alternativa con 4 direcciones y oficios.
5. Crédito en `README.md`: "Art: Sunnyside World by danieldiggle" y "Font: m5x7 by Daniel Linssen" (no obligatorio, se pone igual).
