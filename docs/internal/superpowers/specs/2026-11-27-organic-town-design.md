# Aldea: el pueblo orgánico (diseño, 2026-11-27)

Estado: **aprobado por el autor (2026-11-27).** En apaisado, el Normal es una caja casi cuadrada contra una esquina de abajo (§7). Reemplaza el núcleo de ubicación de `2026-11-25-village-generator-design.md` (lotes en columnas sobre una calle, perfiles hondo y bajo, escalones de tamaño). Todo lo demás de ese documento sigue en pie: invariantes, edificios, marcadores, vida ambiente, hora y estaciones.

**Por qué.** Los tres layouts anteriores (hondo, bajo, zigzag) cuelgan los lotes de **una** calle horizontal: siempre se leen como un pasillo. El autor: "quiero que el pueblo se vaya agrandando y se vaya acomodando de manera procedural para encajar en la cantidad de terminales y grupos".

Mockups (`docs/internal/research/village-mock/`, hechos por un **prototipo que genera**, no ubicados a mano; todos pasan los 9 invariantes):

| Archivo | Qué es |
|---|---|
| `aldea-town-facu-square.png` | Los 4 grupos del autor (5/1/2/1 = 9 casas) en una caja cuadrada de 1080 px. Isla de 384x460 lógicos, entra a 2x |
| `aldea-town-facu-landscape.png` | El mismo pueblo en la caja del Normal apaisado (1611x546 px): solo entra a 1x. Ver §7 |
| `aldea-town-growth.png` | La misma semilla con 1 grupo/2 terminales → 2/4 → 4/9 → 6/15 → 8/20. El script verifica que ninguna casa cambia de lugar |
| `…-debug.png` | Huellas, umbrales, red de caminos, corrales |

Script: `town.py` (`plan()` es el generador: 60 líneas, puro; `hull()` arma la isla).

## 1. Idea

- **La plaza es la semilla.** Un aljibe en el centro, un anillo de tierra alrededor, un cartel. De ahí salen las calles.
- **Las calles crecen en 2D.** De la plaza salen cuatro (este, oeste, norte, sur). De la calle este-oeste salen transversales hacia arriba y hacia abajo. No hay una calle principal: hay una red con esquinas y cruces.
- **Cada grupo es un barrio** alrededor de la plaza: el primero al oeste, después este, norte, sur, y los cuatro siguientes en las diagonales, sobre las transversales. Ocho sitios, uno por color de la paleta.
- **Cada terminal es una casa** de su barrio. La primera es el **edificio del grupo** (su tipo y su cartel); las demás son casas del mismo techo. Abrir una terminal levanta una casa; cerrar la terminal la saca. **El pueblo crece con el trabajo.**
- **La isla se forma alrededor del pueblo**: el contorno de lo construido más un margen de prado y bosque. El tamaño de la caja del overlay ya no le da forma a nada: elige la escala.

## 2. Estabilidad (regla dura)

Lo construido **no se mueve nunca**. Se logra con dos números guardados y una función pura:

- `group.site` (0-7): el sitio del barrio. Se asigna al crear el grupo (el primer sitio libre) y se guarda en `aldea.json`. Borrar un grupo libera su sitio; los demás no se corren.
- `terminal.plot` (0, 1, 2…): la parcela dentro del barrio. Se asigna al crear la terminal (la primera libre) y se guarda. Cerrar una terminal libera su parcela; la próxima terminal del grupo la reusa.
- `plot(seed, site, plot, catalog, measure, type) -> { edificio, x, y, puerta, camino, puesto, cama, reserva }` es **pura**: no depende de cuántas casas ni cuántos barrios hay. `type` es el tipo del grupo (`granja`, `forja`…: fijo de por vida), que elige el edificio de la parcela 0 (el principal de su estampa líder, hasta 3 columnas) y el cierre. Agregar algo solo agrega; nada de lo anterior se recalcula distinto.
- `main.js` asigna `site` al crear el grupo y `plot` al crear la terminal (`freeSite`, `freePlot` de `store.js`); mover una terminal de grupo le da la primera parcela libre del nuevo (`patch.js`). El renderer no puede escribir ninguno de los dos.
- Las calles se dibujan hasta la última puerta que sirven. Una transversal reserva su lugar (un hueco de 16 px en la fila de casas) aunque todavía no exista: cuando llega el barrio de la diagonal, la calle aparece sin correr a nadie.
- Lo único que cambia al crecer es el **relleno** (bosque, prado, huertas) y el **cierre de cada barrio** (su corral va al final de su calle y se corre hacia afuera cuando el barrio suma casas). El relleno es por índice: el árbol k de una zona es siempre el mismo.

Mismos grupos, mismas terminales, misma semilla: el mismo pueblo en cada arranque, a cualquier tamaño de caja.

## 3. Geometría

Coordenadas del pueblo: la plaza en `(0, 0)`, celdas de 16 px.

- **Plaza**: anillo de 48x48 de tierra, el aljibe en la celda del centro.
- **Calle este-oeste**: 16 px de alto a la altura de la plaza. Parcelas **arriba** (casa de frente, pie a 16-24 px de la calle, con su tramo de camino; el edificio del grupo, siempre a 16) y **abajo** (casa **de espaldas**, techo siempre a 16 px bajo la calle; el camino llega hasta donde estaría la puerta). Sobre esta calle el edificio del grupo tiene a lo sumo 2 filas de techo (la torre de 3 filas queda para las calles verticales): así la franja de la calle este-oeste tiene una sola altura y las calles verticales arrancan pegadas a ella. Los 16-24 px (no los 4-12 del prototipo) son el patio: ahí se para el aldeano sin pisar la calle, y el que duerme junto a una puerta escondida queda a menos de 28 px de ella (lint V2). El orden de parcelas alterna arriba y abajo. En `x = ±(transversal + 8)` queda el hueco de la transversal.
- **Calles norte, sur y transversales**: verticales. Parcelas a la derecha y a la izquierda, de frente, con un ramal horizontal desde la calle hasta su umbral. Filas cada 76 px. La primera fila arranca más allá de las casas de la calle este-oeste, así que entre la plaza y el barrio del norte hay un tramo de calle entre casas.
- **Tipo de casa por parcela**: `hash(seed, site, plot)` entre casita y casa 2x2; la parcela 0 es el edificio del grupo. Si una casa ancha pisa el hueco de la transversal, esa parcela usa la casita.
- **Aldeano de una casa de espaldas**: trabaja debajo de ella (12 px bajo su pie, la mesa sin salirse de su ancho) y duerme junto a la esquina de la puerta escondida. Así su parcela ocupa el ancho de la casa más 16 px y la fila de abajo queda tan apretada como la de arriba.
- **Cierre del barrio**: según su tipo, un corral (vaca, ovejas, patos, cerdo, gallinas) o un patio de props, en la próxima parcela de su fila o su lado más corto, al costado de su calle: en la calle este-oeste con un tramo de 10 px hasta el portón, en una vertical con un ramal hasta él. Nunca más allá de la punta de la calle. El patio no es una entrada: no agranda la isla, y sus props quedan solo donde la isla ya llega.
- **Variación** (lo que el prototipo todavía no hace y la versión real sí, siempre como función pura de `seed`, `site`, `plot`): el orden de los sitios girado media vuelta y/o espejado por la semilla (nunca un cuarto de vuelta: los dos primeros grupos quedan sobre la calle este-oeste, que crece a lo ancho; uno vertical crece a lo alto, el lado escaso, §7 y §10.1); las calles norte y sur corridas 16 px del centro; un quiebre de una celda cada 3-4 parcelas; la distancia de la transversal entre 176 y 208 (con 128-160 las parcelas de una calle norte o sur y las de la diagonal de al lado se pisan apenas tienen 2-3 casas; `cross()` sube a 208 cuando la calle norte o sur está corrida hacia ese lado). El edificio del grupo es siempre la parcela 0 (el plan lo fija así).

Más de 8 grupos: no hay color para un noveno (la paleta tiene 8). Si algún día hace falta, un segundo anillo de sitios sobre las transversales.

## 4. La isla

1. Se juntan los rectángulos de todo lo construido (edificios con su cartel y su umbral, calles, corrales, la plaza).
2. Por cada columna de 16 px: desde su contenido más alto menos el margen hasta el más bajo más el margen (10 px de prado, más 8 arriba para los carteles), en una grilla fija en coordenadas del pueblo. Una columna tiene pasto donde lo tienen columnas a los dos lados (convexa por columnas): el hueco entre dos casas es prado, la esquina entre dos brazos queda abierta.
3. Se suaviza a escalones de una celda (las diagonales del pack) y sin picos de una celda. Un tercio de las columnas (elegidas por su lugar) baja una celda más: el borde de abajo sale desparejo, con escalones y mesetas, como en el mockup. Un pueblo en cruz da una isla con forma de rombo irregular.
4. Acantilado de 2 filas debajo de cada columna.

La isla crece cuando crece el pueblo. No hay perfiles ni escalones de tamaño: `generate` ya no recibe `w` ni `h`.

## 5. Relleno

En el prado que queda entre los barrios y en el borde, con las reglas de siempre (huella libre, nada que tape un cartel, una puerta, un umbral, un globo): huertas junto a las granjas, bosque en el borde y arboledas en las esquinas, flores. Por índice y por zona, para que al crecer solo se agregue o se tape lo que una casa nueva necesita.

**Parcelas reservadas**: en las próximas 2 parcelas libres de cada barrio solo caen huertas y flores (la casa que llega las saca); en el hueco de una transversal, huertas hasta que llega la calle. Una huerta al costado de cada casa, en la parcela que le sigue.

**El bosque** (decidido 2026-11-28, opción 1): árboles mezclados en arboledas y sueltos, con arbustos, tocones y piedras en el borde de las arboledas, en todo el prado libre, también en el suelo donde un barrio va a crecer, salvo sus próximas 2 parcelas libres. Un árbol sale solo cuando una casa, una calle, un corral o una de esas parcelas reservadas cae donde está (test: todo árbol que se va queda debajo de algo nuevo; ninguna casa se mueve). Así el bosque enmarca el pueblo como en el mockup: con los 4 barrios del autor, 16-26 árboles. Cada pieza está en su propia celda fija (20 x 18 px), así que ninguna depende de otra.

## 6. Aldeanos

- La región de un barrio = el suelo libre de su territorio (el cuadrante o la franja de su sitio) más sus calles y la plaza. Unión de rectángulos, como hoy.
- Cada aldeano tiene **su casa**: duerme al costado de su puerta y su puesto de trabajo está junto a ella (la parcela reserva el lugar del aldeano, su mesa y su globo).
- Deambulan por su barrio y pueden ir hasta la plaza: es donde se cruzan los de barrios distintos.

## 7. Caja, escala y qué pasa cuando no entra

El orden es: **primero el pueblo, después la escala.**

1. `generate` devuelve `need = { w, h }`: el tamaño de la isla. Depende solo de grupos y terminales.
2. La escena elige la escala entera más grande con `need * S <= caja` y el aldeano en su rango de tamaño.
3. Si no entra ni al piso (aldeano de 24 DIP: 2x en una pantalla al 100 %), se recorta el **margen de prado** (hasta dejar 1 celda alrededor de lo construido).
4. Si todavía no entra, **la caja crece** hasta lo que necesita (el `need` que el overlay ya respeta), con tope en el área de trabajo.
5. Si ni así, la isla se muestra **recortada y centrada en el barrio de la terminal activa**, y se desplaza cuando cambia la activa. La tira sigue mostrando todo. El usuario la recorre a mano (arrastre sobre el suelo o rueda; un paneo a mano dura hasta que cambia la activa): spec del overlay §7, "Pueblo recortado". Al mismo paso cae el pueblo que tapa un panel agrandado por el usuario (la terminal siempre gana, stream v).

Números de hoy: los 9 del autor piden 384x460 lógicos: 768x920 px a 2x. En el monitor vertical entra. **En un 1080p apaisado no entra a 2x** (pide el 85 % del alto): cae en el paso 5 o en 1x. Con 8 grupos y 20 terminales, 544x540.

**Es el costo real de este diseño**: un pueblo con profundidad necesita alto. **Decidido:** en un monitor apaisado el preset Normal es una **caja casi cuadrada contra una esquina de abajo** (por defecto la derecha; 45 % del ancho x 85 % del alto del área de trabajo: en 1080p, 864x884 px, donde los 9 del autor entran a 2x), no una franja a lo ancho. Chica y Grande siguen la misma forma. Los pueblos que la pasan caen en el paso 5.

## 8. Invariantes

Los 8 de antes, sin cambios de regla (huellas, puertas y casas de espaldas, red de caminos conectada con extremos declarados, cercas cerradas con un portón, animales en corrales, bordes, carteles, isla). Cambia de dónde cuelga la red: la raíz es la plaza, no "la calle". Y uno nuevo:

**9. Chimeneas.** La chimenea sale del hogar, lejos de la entrada. En toda receta:

- va sobre una columna de pared **lisa** (`p`): nunca sobre la columna de la puerta ni sobre una ventana;
- si hay más de una columna lisa, en la **más lejana** a la puerta;
- en una casa de espaldas, lo mismo respecto de la puerta escondida;
- una casa sin columna lisa no lleva chimenea (las de 2 columnas `dw`, las casitas a dos aguas).

La posición deja de escribirse a mano: la estampa dice `"chimney": true` y `chimneyCol(wall, doorCol)` la calcula. **Arreglo de lo que ya existe**: la casona de Personal (`flat-3x2`, pared `dww`, chimenea sobre la puerta) pasa a `dwp` con la chimenea sobre la tercera columna; las otras 11 chimeneas del catálogo se recalculan igual, y las casas de 2 columnas la pierden o pasan a 3. Test a nivel receta y como regla 9 de `check()`. En los mockups, la casona corregida es la de Personal.

## 9. Qué se conserva del código y qué se reemplaza

| Se conserva | Cambio |
|---|---|
| `geom.js`, `pens.js`, `sizes.js` | `sizes.js` suma `chimneyCol` |
| `invariants.js` | La raíz de la red es `plaza`; regla 9; las regiones son por barrio, no por columna |
| `island.js` (`cells`, `inside`, `grass`) | `inside` revisa todas las columnas del rect; `silhouette` deja lugar a `hull(rects)` |
| `paths.js` `tiles()` | Igual |
| `fill.js` (bosque, arboledas, huertas, flores, densidad) | Trabaja sobre el prado libre, respeta las parcelas reservadas |
| `stamps.js` y el catálogo | Las estampas pasan a ser **parcelas**: una casa con su puerta, su camino, su puesto y su lugar de dormir; y **cierres** de barrio (corral, patio). Se va `SHALLOW` y `expand(…, profile)` |
| Renderer, marcadores, ambiente, debug | Igual (el debug ya pinta lo que `check()` lee) |

| Se reemplaza | Por |
|---|---|
| `lots.js` (`widths`, `core`, `depths`, `pickStamp`) | `town.js`: sitios, parcelas, `plot()` |
| `paths.js` `street`, `branches`, `exits` | `roads.js`: la red desde la plaza |
| `regions.js` `region(lot…)`, `spotSpan` | Región por barrio; puestos por parcela |
| `generate.js` `build`, `profileOf`, escalones, `MIN_HEIGHT` | `generate(groups, terminals, seed, measure, catalog) -> { need, ground, … }` |
| El adaptador `village.js` y la escala | Paso 1-5 de §7 |

## 10. Riesgos

1. **Alto en apaisado** (§7). Es el principal.
2. **El prototipo es una cruz**: se lee como pueblo, pero la red es regular. La variación de §3 es lo que la vuelve orgánica, y cada variación tiene que seguir siendo función pura de la parcela o rompe la estabilidad.
3. **Barrios grandes** (más de 6 casas) alargan su calle: el pueblo se estira en esa dirección. Tope sugerido: después de 6 casas por tramo, la calle dobla.
4. **Relleno que cambia al crecer**: en el prototipo los árboles se vuelven a sortear en cada etapa. En la versión real van por índice y con parcelas reservadas (§5).
5. **Dos números más en `aldea.json`** (`site`, `plot`): hay que migrar los archivos que ya existen (asignarlos por orden).
6. **Se tira trabajo hecho**: `lots.js`, la mitad de `generate.js` y `regions.js`, los goldens y la Task 47c.

## 11. Lint de realismo

Los 9 invariantes dicen que el pueblo es **legal**. El lint dice que **se cree**: una regla de composición por tipo de estructura, cada una con su porqué. Son chequeos puros sobre el layout y las recetas, en `src/shared/village/lint.js` (`RULES: [{ id, structure, why, check(L, measure, catalog) }]`), aparte de `check()` pero corridos junto con él en el barrido y en el debug (`ALDEA_VILLAGE_DEBUG` marca cada falla con su id).

Cada regla tiene dos tests en `test/village/lint.test.js`: un caso mínimo armado a mano que la rompe (y la regla lo nombra por su id), y la regla corrida sobre el barrido de semillas sin una sola falla.

| Id | Estructura | Regla | Porqué |
|---|---|---|---|
| H1 | Casa | La chimenea va sobre una columna de pared lisa, nunca en la columna de la puerta | Sale del hogar, lejos de la entrada |
| H2 | Casa | La chimenea nunca queda encima de una ventana del frente | Debajo de una chimenea hay un hogar, no un vidrio |
| H3 | Casa | La puerta da a un camino o a un patio: su umbral no cae en el acantilado, una cerca, otra pared ni agua | Una puerta que no lleva a ningún lado no la construye nadie |
| H4 | Casa | Ninguna ventana en la columna de la puerta | En esa columna está la puerta |
| H5 | Casa | Una casa de espaldas tiene su camino hasta la puerta escondida | Si no se ve la puerta, se tiene que ver por dónde se entra |
| H6 | Casa | Techo, vigas y pared salen del mismo kit de color; la puerta, de la rampa del grupo | Una casa se hace de una vez, con un solo material |
| H7 | Casa | Ningún edificio pisa el borde de la isla ni una muesca: se revisan todas sus columnas | Nadie construye con media casa en el aire |
| F1 | Corral | La cerca es un lazo cerrado, sin huecos | Un corral abierto no encierra nada |
| F2 | Corral | Cada esquina usa la pieza de esquina; cada tramo, la de tramo | Los postes de esquina sostienen dos lados |
| F3 | Corral | Exactamente un portón, en un tramo recto, nunca en una esquina | Se entra por un solo lugar, y un portón no dobla |
| F4 | Corral | El portón da a una celda de camino | Al corral se llega caminando |
| F5 | Corral | Nada ocupa la celda de afuera del portón | Un portón tapado no abre |
| F6 | Corral | Una cerca nunca atraviesa un árbol, un edificio, un cultivo ni un camino | La cerca rodea las cosas, no las corta |
| F7 | Corral | El interior alcanza para sus animales: 300 px² por vaca, cerdo u oveja; 120 por gallina o pato | Un animal necesita lugar para darse vuelta |
| F8 | Corral | Los animales están adentro, nunca sobre las tablas | Para eso es la cerca |
| F9 | Corral | Bebederos y comederos van adentro del corral, nunca afuera ni sobre la cerca | El agua es para los que están adentro |
| F10 | Corral | El interior de un corral no pisa tierra de cultivo | Los animales se comen la huerta |
| F11 | Corral | Dos animales nunca se enciman: el arte de cada uno (su cuadro menos el margen transparente) no pisa el de otro, tampoco a mitad de un salto | Cada animal ocupa su lugar |
| C1 | Huerta | Todo cultivo crece sobre su tierra | No se siembra en el pasto |
| C2 | Huerta | Las filas están alineadas: misma y por fila, mismo paso entre plantas | Se siembra en surcos |
| C3 | Huerta | Ningún cultivo bajo la copa de un árbol ni bajo un edificio | Ahí no da el sol |
| C4 | Huerta | Una huerta toca un camino o tiene portón | Hay que poder llegar a cosechar |
| C5 | Huerta | Una sola especie por fila | Cada surco se siembra de una cosa |
| P1 | Plaza | El aljibe y la plaza se alcanzan por un camino | Al agua va todo el pueblo |
| P2 | Props | Un cartel mira a una calle y está a menos de 12 px de ella | Un cartel es para el que pasa |
| P3 | Props | Un banco no mira a una pared: la celda de adelante está libre | Nadie se sienta a mirar un muro |
| P4 | Props | Un carro está sobre un camino o pegado a uno | Un carro anda por donde hay camino |
| P5 | Props | Ningún prop tapa una puerta, un portón ni la boca de un camino | Lo que estorba el paso se corre |
| M1 | Molino | El disco de las aspas no pisa otro techo, una copa de árbol ni un cartel | Las aspas tienen que poder girar |
| T1 | Árboles | Ningún tronco sobre un camino ni sobre tierra de cultivo | Un árbol en el camino se tala |
| T2 | Árboles | Ninguna copa tapa una puerta, un portón, un cartel ni un globo | Lo que hay que leer no queda detrás de un árbol |
| V1 | Aldeanos | Una mesa de trabajo nunca tapa una puerta ni un portón | Nadie arma el taller en la entrada |
| V2 | Aldeanos | Quien duerme lo hace al costado de la puerta de su propia casa | Cada uno duerme en su casa |
| V3 | Aldeanos | En una simulación larga, los pies de un aldeano nunca entran en un bloqueo, cruzan una cerca, salen de la isla ni se pisan con los de otro | La gente rodea las cosas y no se atraviesa |
| V4 | Aldeanos | Las cajas de dibujo de dos aprendices (16x11) nunca se tocan; si no hay lugar para 3 junto al banco se ven menos y el resto va al +N | Cada aprendiz tiene su lugar: dos no se enciman |

Varias repiten por adentro un invariante (H5 es la regla 2, F1/F3/F4 la 4, F8 la 5, H7 la 8): quedan igual en el lint, con su id, porque el reporte que le sirve a quien diseña una estampa es por estructura.

El catálogo de hoy no usa bebederos en corrales, bancos ni carros: F9, P3 y P4 entran con su test de caso mínimo y cubren esas piezas cuando se agreguen.

## 12. Navegación

Hoy un aldeano camina en línea recta dentro de su región: puede cruzar una mesa, una cerca o una casa, y dos aldeanos pueden encimarse. Se reemplaza por navegación de verdad. Todo puro y con tests: `src/shared/village/nav.js` (grilla y caminos) y `src/shared/villagers.js` (quién va a dónde).

**Grilla.** Celdas de 4 px, una vez por layout. Una celda es `libre`, `camino` o `bloqueada`. Bloquean: las huellas de los edificios, los tramos de cerca, las mesas y props, los troncos, el aljibe, los carros, la tierra de cultivo, el agua y todo lo que está fuera de la isla (borde y muescas). Cada bloqueo se engorda 3 px: es el medio ancho de los pies, así el aldeano se trata como un punto. El portón de un corral es paso solo para los animales de ese corral; para un aldeano está cerrado, salvo que tenga un puesto adentro.

**Capa dinámica.** Encima de la grilla fija: los pies de cada aldeano detenido y su mesa (con su globo no: no ocupa suelo). Cambia solo cuando alguien se detiene o arranca.

**Caminos largos: A\*.** Para ir al puesto, a la casa, a la puerta en `/exit`, y para caminar después de un cambio de layout. 8 direcciones sin cortar esquinas; una celda de `camino` cuesta 1 y una de pasto 2, así que prefieren las calles sin estar obligados. El resultado se **alisa** en pocos tramos rectos: se saltea cada punto intermedio mientras el tramo directo siga despejado (el mismo chequeo de segmento, sobre la grilla). Sin camino posible: el aldeano se queda donde está y reintenta en el próximo evento; nunca atraviesa.

**Deambular.** El destino se elige solo entre celdas **alcanzables** desde donde está (un relleno por inundación por barrio, hecho una vez por layout). Si el tramo recto está despejado, va derecho; si no, A\*.

**Separación.** Dos aldeanos nunca se enciman:
- uno detenido es un bloqueo para los demás (capa dinámica);
- dos en movimiento: antes de cada paso, si la caja de pies del próximo punto toca la de otro, el de id mayor espera ese paso (hasta 0,6 s) y después recalcula su camino con el otro como bloqueo. El de id menor sigue: no hay abrazo mortal.

**Mesas que aparecen.** Cuando un aldeano empieza a trabajar, su mesa aparece solo si su huella no pisa a otro aldeano, una puerta, un portón ni la boca de un camino (V1). Si está ocupado, espera de pie hasta 2 s y prueba el lado contrario; si tampoco, trabaja sin mesa en ese puesto y lo reintenta al próximo cambio de herramienta.

**Costo.** Se calcula un camino **solo en eventos**: destino nuevo, cambio de estado, cambio de layout, un bloqueo que aparece sobre un camino en curso. Nunca por frame. La grilla del pueblo del autor son unas 11.000 celdas; un A\* ahí es bien menos de 1 ms. Por frame queda lo de hoy: avanzar por el tramo actual y el chequeo de separación contra los aldeanos del mismo barrio.

**V3** (en el lint, §11): una simulación de semillas x tamaños de pueblo x 5.000 pasos a `dt = 0,1`, con los aldeanos cambiando de estado al azar, afirma en cada paso que ninguna caja de pies entra en una celda bloqueada, cruza una cerca, sale de la isla ni toca la de otro aldeano.
