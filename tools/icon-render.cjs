// Electron main, run by tools/icon.mjs: rasterizes build/icon/*.svg in Chromium (the engine the app ships), each size
// natively (16, 20, 24 and 32 from their own pixel-snapped SVGs, 48 and up from full.svg; never an upscale), and writes
// { size: [RGBA bytes] } as JSON to the path in its last argument. The tray sizes also come bare ('16b'...: the `_`
// cursor, id="cursor", left out): the tray's badges take its corner, and a sliver of it beside one read as a minus.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');

const dir = path.join(__dirname, '..', 'build', 'icon');
const SIZES = [16, 20, 24, 32, 48, 64, 128, 256];
// the SVG at its target size as its intrinsic one, so Chromium rasterizes it there
const url = (s, bare) => {
  const svg = fs.readFileSync(path.join(dir, s <= 32 ? `${s}.svg` : 'full.svg'), 'utf8').replace(/width="\d+" height="\d+"/, `width="${s}" height="${s}"`);
  return 'data:image/svg+xml;base64,' + Buffer.from(bare ? svg.replace(/<rect id="cursor"[^>]*>/, '') : svg).toString('base64');
};

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('about:blank');
  const out = await w.webContents.executeJavaScript(`(async (jobs) => {
    const r = {};
    for (const [key, s, src] of jobs) {
      const i = new Image(); i.src = src; await i.decode();
      const g = new OffscreenCanvas(s, s).getContext('2d');
      g.drawImage(i, 0, 0, s, s);
      r[key] = Array.from(g.getImageData(0, 0, s, s).data);
    }
    return r;
  })(${JSON.stringify([...SIZES.map((s) => [s, s, url(s)]), ...SIZES.filter((s) => s <= 32).map((s) => [s + 'b', s, url(s, true)])])})`);
  fs.writeFileSync(process.argv[process.argv.length - 1], JSON.stringify(out));
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
