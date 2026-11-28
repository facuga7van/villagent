# Release notes template

Copy this into the GitHub release body and fill in the `x.y.z` and the lists. Keep the download line first: the release page lists the assets alphabetically (`latest.yml` and the `.blockmap` come first and are only for the updater).

---

**Download:** recommended **`Villagent-Setup-x.y.z.exe`** (installs for your user, no admin rights, updates itself). Or `Villagent-x.y.z-portable.exe` (one file, nothing installed, no auto-update). Ignore `latest.yml` and the `.blockmap`: the updater uses them. Direct links: https://villagent.wampaland.com.ar/download/setup · https://villagent.wampaland.com.ar/download/portable

**What's new**
- …

**Fixed**
- …

**Requirements:** Windows 10 or 11 (64-bit) and [Claude Code](https://code.claude.com/docs/en/setup) 2.1.78 or newer, **the native build** (`claude.exe` on your `PATH`). If you installed Claude Code with npm, run `claude install` once.

**Windows SmartScreen:** Villagent isn't code-signed, so Windows may say it protected your PC. Click "More info", then "Run anyway".

**SHA-256**
```
<hash>  Villagent-Setup-x.y.z.exe
<hash>  Villagent-x.y.z-portable.exe
```
(`Get-FileHash .\Villagent-Setup-x.y.z.exe -Algorithm SHA256` in PowerShell.)

---

**Descarga:** recomendado **`Villagent-Setup-x.y.z.exe`** (se instala para tu usuario, sin permisos de administrador, se actualiza solo). O `Villagent-x.y.z-portable.exe` (un solo archivo, no instala nada, no se actualiza solo). `latest.yml` y el `.blockmap` son para el actualizador.

**Requisitos:** Windows 10 u 11 (64 bits) y Claude Code 2.1.78 o más nuevo, **la versión nativa**. Si se instaló con npm, ejecutar `claude install` una vez.

**SmartScreen:** el instalador no está firmado; si Windows muestra el aviso, hacer clic en "Más información" y luego en "Ejecutar de todas formas".

Website: https://villagent.wampaland.com.ar
