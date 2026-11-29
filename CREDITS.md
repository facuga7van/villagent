# Credits

Villagent's code is MIT licensed (see LICENSE). That license covers the code only: the art and the font below keep their own licenses.

## Art: Sunnyside World

Pixel art by **Daniel Diggle** ([danieldiggle](https://danieldiggle.itch.io/sunnyside)), the free *Sunnyside World* asset pack. Villagent bundles the sprites it draws inside the packaged app only. The pack itself is not in this repository and is never redistributed on its own.

The pack's license, as published on its itch.io page:

> This asset pack can be used in free and commercial projects. You can modify the assets as you need.
> Credit is not necessary, but always appreciated.
> You may not repackage and resell the assets, no matter how much they are modified - this includes as NFT's.
> You may not use these assets to train AI.
> You can redistribute the assets as part of tutorials or educational courses as long as a link to the Sunnyside World itch.io page is included.

## Font: m5x7

By **Daniel Linssen** ([managore](https://managore.itch.io/m5x7)), CC0. It ships in `assets/fonts/`.

## Icon

The app icon is original pixel art made for Villagent in the pack's palette (ENDESGA 32). The grids live in `tools/icon.mjs`.

## World themes

The world themes' props (dead trees, graves, lanterns and the rest in `src/shared/themes/*-props.js`) are original pixel art drawn for Villagent in the pack's style, not derived from its sprites. A theme's data (`src/shared/themes/*.json`) holds color-grading numbers only; the pack's art is recolored at runtime from the local copy and never stored.

## Software

Villagent runs on [Electron](https://www.electronjs.org/) (MIT) and is packaged with [electron-builder](https://www.electron.build/) (MIT). Production dependencies and their licenses (`npx license-checker --production`):

| Package | License |
|---|---|
| @xterm/xterm, @xterm/addon-fit, @xterm/addon-webgl | MIT |
| node-pty | MIT |
| koffi, @koromix/koffi-win32-x64 | MIT |
| electron-updater, builder-util-runtime | MIT |
| debug, fs-extra, js-yaml, jsonfile, lazy-val, lodash.escaperegexp, lodash.isequal, ms, node-addon-api, tiny-typed-emitter, universalify | MIT |
| semver | ISC |
| graceful-fs, sax | BlueOak-1.0.0 |
| argparse | Python-2.0 |
