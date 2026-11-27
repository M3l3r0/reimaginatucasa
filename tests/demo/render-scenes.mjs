// Renderiza las ilustraciones a JPEG (tests/demo/out/scenes/<sala>-<variante>.jpg)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { roomSVG, ROOM_IDS } from './scenes.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export async function renderScenes(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const files = {};
  for (const room of ROOM_IDS) {
    for (const v of ['before', 'nordico', 'japandi']) {
      await page.setContent(`<html><body style="margin:0">${roomSVG(room, v)}</body></html>`);
      const file = path.join(outDir, `${room}-${v}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
      files[`${room}-${v}`] = file;
    }
  }
  await browser.close();
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), 'out', 'scenes');
  const files = await renderScenes(out);
  console.log(Object.values(files).join('\n'));
}
