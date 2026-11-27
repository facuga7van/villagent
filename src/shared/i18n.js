// The es/en string table (spec §14.3), used by main and renderer. t(key, ...args): {0} placeholders; a [one, other]
// pair picks by args[0] === 1; a missing key returns the key itself (so an untranslated error message passes through).
// Files that use `t` as a local name import it as `tr`; test/i18n.test.js scans src/ for literal t(<quoted key>) / tr(<quoted key>) calls.
export const TABLE = {
  es: {
    // first run, hints and notices (app.js)
    'hint.first': 'Ctrl+Shift+O: nueva terminal · click derecho en la aldea: grupos',
    'hint.pick': 'Ctrl+1..9: ir a una terminal · Ctrl+Shift+O: nueva terminal',
    'notice.notResumed': 'no se pudo retomar la conversación · sesión nueva',
    'confirm.restart': 'Esta terminal está trabajando. ¿Reiniciarla igual?',
    'confirm.close': 'Esta terminal está trabajando. ¿Cerrarla igual?',
    'boot.failed': 'Aldea no pudo arrancar',
    // the spawn-error line: "<error> · <how> reintenta · Ctrl+Shift+W cierra"
    'err.byKey': 'Ctrl+{0}',
    'err.byClick': 'click en su aldeano',
    'err.retry': '{0} reintenta',
    'err.fresh': '{0} empieza de cero',
    'err.close': 'Ctrl+Shift+W cierra',
    // title bar and strip
    'tb.none': 'sin terminal activa',
    'tb.muted': 'silenciado · Ctrl+Shift+M',
    'tb.menu': 'Menú de la aldea',
    'tb.close': 'Cerrar el panel',
    'pending': ['pendiente', 'pendientes'],
    'pending.count': ['{0} pendiente', '{0} pendientes'],
    'pending.next': 'ir al próximo · Ctrl+Shift+A',
    // state words (glyphs.js)
    'state.attn': 'te necesita',
    'state.listo': 'listo',
    'state.working': 'trabajando',
    'state.idle': 'libre',
    'state.dormido': 'dormido',
    'state.error': 'error',
    // context menus (menus.js)
    'menu.newGroup': 'Nuevo grupo',
    'menu.mute': 'Silenciar',
    'menu.unmute': 'Activar sonido',
    'menu.newClaude': 'Nuevo claude acá…',
    'menu.recent': 'Recientes',
    'menu.newShell': 'Nueva shell',
    'menu.rename': 'Renombrar',
    'menu.color': 'Color',
    'menu.deleteGroup': 'Eliminar grupo',
    'menu.moveTo': 'Mover a',
    'menu.display': '{0} · {1}',
    'menu.displayPrimary': '{0} · {1} · principal',
    'menu.resetPlace': 'Volver al lugar por defecto',
    'menu.size': 'Tamaño',
    'size.chica': 'Chica', 'size.normal': 'Normal', 'size.grande': 'Grande', 'size.full': 'Pantalla completa',
    'menu.restart': 'Reiniciar',
    'menu.close': 'Cerrar',
    // the Okabe-Ito set, PALETTE order
    'color.0': 'Naranja', 'color.1': 'Celeste', 'color.2': 'Verde', 'color.3': 'Amarillo',
    'color.4': 'Azul', 'color.5': 'Bermellón', 'color.6': 'Rosa', 'color.7': 'Gris',
    // the close dialog (main.js)
    'close.busy': 'Hay terminales trabajando. ¿Cerrar igual?',
    'close.ok': 'Cerrar',
    'confirm.restartOk': 'Reiniciar',
    'close.cancel': 'Cancelar',
    // groups (store.js, groups.js)
    'group.first': 'Personal',
    'group.n': 'Grupo {0}',
    // error lines (main.js, pty.js, groups.js, reducer.js)
    'resume-failed': 'no se pudo retomar la sesión',
    'err.noTerm': 'no existe: {0}',
    'err.noGroup': 'grupo no existe: {0}',
    'err.badKind': 'tipo inválido: {0}',
    'err.noCwd': 'falta la carpeta',
    'err.badPlace': 'lugar inválido',
    'err.lastGroup': 'no se puede borrar el último grupo',
    'err.groupNotEmpty': 'el grupo tiene terminales: solo se borra vacío',
    'err.alive': 'ya está viva: {0}',
    'err.noFolder': 'carpeta no existe: {0}',
    'err.claudeCmd': 'solo está claude.cmd (npm): hace falta el binario nativo: ejecutar `claude install`',
    'err.noClaude': 'claude.exe no está en el PATH',
  },
  en: {
    'hint.first': 'Ctrl+Shift+O: new terminal · right-click the village: groups',
    'hint.pick': 'Ctrl+1..9: go to a terminal · Ctrl+Shift+O: new terminal',
    'notice.notResumed': "couldn't resume the conversation · started a new session",
    'confirm.restart': 'This terminal is still working. Restart it anyway?',
    'confirm.close': 'This terminal is still working. Close it anyway?',
    'boot.failed': "Aldea couldn't start",
    'err.byKey': 'Ctrl+{0}',
    'err.byClick': 'click its villager',
    'err.retry': '{0} to retry',
    'err.fresh': '{0} to start over',
    'err.close': 'Ctrl+Shift+W to close',
    'tb.none': 'no active terminal',
    'tb.muted': 'muted · Ctrl+Shift+M',
    'tb.menu': 'Village menu',
    'tb.close': 'Close the panel',
    'pending': ['pending', 'pending'],
    'pending.count': ['{0} pending', '{0} pending'],
    'pending.next': 'go to the next one · Ctrl+Shift+A',
    'state.attn': 'needs you',
    'state.listo': 'done',
    'state.working': 'working',
    'state.idle': 'idle',
    'state.dormido': 'asleep',
    'state.error': 'error',
    'menu.newGroup': 'New group',
    'menu.mute': 'Mute',
    'menu.unmute': 'Unmute',
    'menu.newClaude': 'New claude here…',
    'menu.recent': 'Recent',
    'menu.newShell': 'New shell',
    'menu.rename': 'Rename',
    'menu.color': 'Color',
    'menu.deleteGroup': 'Delete group',
    'menu.moveTo': 'Move to',
    'menu.display': '{0} · {1}',
    'menu.displayPrimary': '{0} · {1} · primary',
    'menu.resetPlace': 'Back to the default place',
    'menu.size': 'Size',
    'size.chica': 'Small', 'size.normal': 'Normal', 'size.grande': 'Large', 'size.full': 'Full screen',
    'menu.restart': 'Restart',
    'menu.close': 'Close',
    'color.0': 'Orange', 'color.1': 'Sky blue', 'color.2': 'Green', 'color.3': 'Yellow',
    'color.4': 'Blue', 'color.5': 'Vermilion', 'color.6': 'Pink', 'color.7': 'Gray',
    'close.busy': 'Some terminals are still working. Close anyway?',
    'close.ok': 'Close',
    'confirm.restartOk': 'Restart',
    'close.cancel': 'Cancel',
    'group.first': 'Personal',
    'group.n': 'Group {0}',
    'resume-failed': "couldn't resume the session",
    'err.noTerm': 'no such terminal: {0}',
    'err.noGroup': 'no such group: {0}',
    'err.badKind': 'invalid kind: {0}',
    'err.noCwd': 'no folder given',
    'err.badPlace': 'invalid place',
    'err.lastGroup': "can't delete the last group",
    'err.groupNotEmpty': 'the group still has terminals: only an empty group can be deleted',
    'err.alive': 'already running: {0}',
    'err.noFolder': "folder doesn't exist: {0}",
    'err.claudeCmd': 'only claude.cmd (npm) was found: the native binary is needed, run `claude install`',
    'err.noClaude': 'claude.exe is not on the PATH',
  },
};

let lang = 'es';

export const setLang = (l) => { if (Object.hasOwn(TABLE, l)) lang = l; };
export const has = (key, l = lang) => Object.hasOwn(TABLE[l], key);
// 'auto' (or anything else) -> es when the system locale is Spanish, else en
export const resolveLang = (setting, locale) => (setting === 'es' || setting === 'en' ? setting : /^es\b/i.test(locale ?? '') ? 'es' : 'en');

export function t(key, ...args) {
  if (!has(key)) return key;
  let s = TABLE[lang][key];
  if (Array.isArray(s)) s = s[args[0] === 1 ? 0 : 1];
  return s.replace(/\{(\d+)\}/g, (m, i) => (i < args.length ? String(args[i]) : m));
}
