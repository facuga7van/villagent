# La aldea como una ventana más (2026-12-18)

Pedido de Facu: "quiero poder achicar la aldea; si me paro en la terminal la aldea debería quedar atrás, hoy en día es muy molesta; solo se puede mover en una dirección, no puedo moverla y acomodarla como cualquier ventana de Windows". Decidido con Fable 5.2.

## Por qué pasaba

- **Achicar:** Chica era el 32 % x 60 % del área útil (en horizontal) y nada bajaba de lo que pide el pueblo entero a la escala mínima (`islandBox`, la "need").
- **Una dirección:** por defecto la isla está acoplada a la barra de tareas y Normal ocupa el 85 % del alto: no queda lugar arriba ni abajo. Mover ya era libre en 2D y entre monitores (`placeOnDrop`); faltaba lugar.
- **Molesta:** siempre arriba de todo, salvo debajo de la terminal de Villagent con foco y superpuesta. Y ese "debajo" fallaba: `setAlwaysOnTop(false)` es `HWND_NOTOPMOST`, que deja la ventana arriba de todas las que no son topmost, la terminal con foco incluida.

## Qué cambia

1. **`ui.islandZ`** (reemplaza `islandOnTop`): `normal` (por defecto), `top`, `bottom`. Opciones > General > La aldea.
   - `normal`: una ventana entre las demás. La que se usa queda encima; un clic en la isla (`mousedown` en `hit.js` → `raise`) o un summon la traen al frente. La isla no se puede activar (un clic no la sube), así que subir es "topmost y de vuelta" (`overlay.js raise`), sin foco.
   - `top`: como antes; al quedar debajo de la terminal, la terminal vuelve encima con `moveTop()` (sin activarla; nunca en AUTO).
   - `bottom`: el widget de escritorio de antes.
   - Migración (`store.js migrate`): `islandOnTop: false` → `bottom`; el resto → `normal` (el default viejo no se distingue de una elección, y la queja viene del default).
   - El vigía de pantalla completa sigue en las tres: además de ocultarla, calla los avisos mientras se juega.
2. **Tamaño:** Chica pasa a 20 % x 30 % (horizontal) y 100 % x 22 % (vertical). Chica y un tamaño a medida son del usuario: bajan hasta `MIN_BOX` (200 x 140 DIP) y el pueblo que no entra se recorta y se desplaza (el pan de `ladderFit`). Normal y Grande siguen creciendo con el pueblo. El marco de tamaño usa el mismo mínimo.
3. **Mover:** con cajas más chicas hay lugar en las dos direcciones. Arrastrar el suelo mueve la isla también con el pueblo recortado (`pan.js dragKind`; antes lo desplazaba y una isla chica no se podía mover): el pueblo recortado se desplaza con la rueda (Shift: de costado), y a mano solo en pantalla completa, donde la ventana no se mueve. El borde acoplado sigue sin agarre.

## Costos aceptados

- Con ventanas maximizadas, en `normal` la isla casi no se ve: los avisos (toasts, tarjetas fijadas, la bandeja) siguen llegando, y el atajo la trae. Lo dice la ayuda de la opción.
- Win+D la manda detrás del escritorio como a cualquier ventana; el atajo la trae.
- Un Chica guardado se achica con la actualización.

AUTO: `termwin-island-z` (las tres opciones y el clic que sube). Unit: `islandTop`/`zOf` (overlay), la migración (store), Chica y `MIN_BOX` (placement, frame).
