# Worktrees y la división (2026-12-07)

Dos ideas de Orca (orca.dev) que Facu eligió para Villagent: cada claude en su propio git worktree, y dos terminales a la vez.

## Worktrees (`src/main/worktree.js`)

- Dónde: `<home>/villagent-worktrees/<repo>/<repo>-N`, en C: (fuera de Syncthing y del disco lento: decisión de Facu). Rama `villagent/<repo>-N` desde el HEAD del repo. N = el menor libre entre carpetas y ramas.
- Cómo se abre: Alt+Enter en el selector (claude), o "Nueva claude en un worktree" en el menú de una terminal (usa el repo de esa terminal; si ya es un worktree, su repo original).
- El registro de la terminal guarda `worktree: { repo, path, branch, base }` (solo main lo escribe; `store.load` lo valida). Su cwd es el worktree.
- Al cerrar, pregunta (decisión de Facu): sin cambios ni commits nuevos desde `base`, "Borrar worktree y rama" es el default; con algo, "Dejarlo" es el default y "Borrar igual" la otra. Nunca mientras otra terminal trabaje en él. AUTO: cola de confirmaciones, vacía = dejarlo.
- Borrado: `fs.rmSync` (desenlaza un junction o symlink, nunca lo sigue: probado en `test/worktree.test.js` con un junction a una carpeta de afuera), después `git worktree prune` y `git branch -D`. Nunca `git worktree remove --force` (sigue junctions: la trampa que ya costó una carpeta). Rechaza cualquier ruta fuera de la raíz de worktrees.
- Reabrir (Ctrl+Shift+T) una terminal cuyo worktree quedó: vuelve con él.

## La división (`src/renderer/terminals.js`)

- Dos paneles: en fila con la ventana ancha, en columna con la alta (al abrir). Barra movible (20 %–80 %), doble clic = 50 %.
- El activo tiene el teclado y una línea arriba; en la barra de terminales su marca va con línea llena y la del otro panel punteada.
- Cada panel ajusta su caja y su PTY recibe ese tamaño (`pty.resize`); las vistas escondidas conservan el tamaño compartido. Al quitar la división, todos vuelven al compartido (`resizeAll`).
- Cómo se abre: Ctrl+Shift+D (con la anterior; otra vez la quita), Ctrl+clic en una marca, arrastrar una marca sobre la terminal, menú "Abrir al lado" / "Quitar la división". Con la división puesta, "al lado" reemplaza el otro panel.
- Cerrar la terminal de un panel deja la otra entera y activa.
- No se guarda entre reinicios (YAGNI).

AUTO: fase `panes`.
