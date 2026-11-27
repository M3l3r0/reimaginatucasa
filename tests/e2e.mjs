// Prueba end-to-end: carga la extensión en Chromium, simula una ficha de Idealista
// (Playwright intercepta www.idealista.com e img4.idealista.com) y un servidor
// Gemini falso en localhost. Uso: node tests/e2e.mjs [carpeta-capturas]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests', 'fixtures');
const SHOTS = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'rtc-shots-'));
fs.mkdirSync(SHOTS, { recursive: true });

// ---------------- Servidor Gemini simulado ----------------
const calls = [];
const decorated = fs.readFileSync(path.join(FIX, 'decorada.png')).toString('base64');
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const m = /\/v1beta\/models\/([^:/]+):generateContent/.exec(req.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type, x-goog-api-key',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    const send = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify(obj));
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method === 'GET' && /\/v1beta\/models/.test(req.url)) {
      return send(200, {
        models: [
          { name: 'models/gemini-3.1-flash-image-preview', displayName: 'Nano Banana 2', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-flash-lite-latest', displayName: 'Flash Lite', supportedGenerationMethods: ['generateContent'] },
        ],
      });
    }
    if (!m) return send(404, { error: { message: 'not found' } });
    const model = decodeURIComponent(m[1]);
    const json = JSON.parse(body);
    const key = req.headers['x-goog-api-key'];
    calls.push({ model, key, json });
    if (key === 'NO-CREDITS')
      return send(429, { error: { code: 429, message: 'Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.', status: 'RESOURCE_EXHAUSTED' } });
    if (key !== 'TEST-KEY') return send(400, { error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } });
    const img = json.contents[0].parts.find((p) => p.inlineData).inlineData;
    if (json.generationConfig?.responseMimeType === 'application/json') {
      const isPlan = Buffer.from(img.data, 'base64').includes('PLAN');
      const cls = isPlan ? { kind: 'floorplan', room: '', empty: true } : { kind: 'interior', room: 'living room', empty: false, condition: 'dated' };
      return send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(cls) }] } }] });
    }
    // Simula que el modelo por defecto no existe para esta clave → debe usar la alternativa.
    if (model === 'gemini-3.1-flash-image') return send(404, { error: { message: `models/${model} is not found`, status: 'NOT_FOUND' } });
    setTimeout(() => {
      send(200, {
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { text: 'pensando…', thought: true },
                { inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' }, thought: true },
                { inlineData: { mimeType: 'image/png', data: decorated } },
              ],
            },
          },
        ],
      });
    }, 400);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

// ---------------- Página falsa de Idealista ----------------
const IMG = 'https://img4.idealista.com/blur/WEB_DETAIL/0/id.pro.es.image.master';
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Piso en venta</title>
<style>body{font-family:sans-serif;margin:0;padding:20px;background:#fff} .gal{display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:1100px}
.gal a{position:relative;display:block} .gal img{width:100%;height:330px;object-fit:cover;display:block} .cover{position:absolute;inset:0}</style></head>
<body><h1>Piso en calle Falsa 123</h1><img class="logo" src="${IMG}/logo/agency-logo.jpg" width="120" height="80">
<div class="gal">
 <a href="#"><picture><source type="image/webp" srcset="${IMG}/aa/bb/salon.webp"><img id="p1" src="${IMG}/aa/bb/salon.jpg" alt="salón"></picture><span class="cover"></span></a>
 <a href="#"><img id="p2" src="${IMG}/aa/bb/dormitorio.jpg" alt="dormitorio"><span class="cover"></span></a>
 <a href="#"><img id="p3" src="${IMG}/aa/bb/plano.jpg" alt="plano"></a>
 <a href="/inmueble/12345678/foto/"><img id="p5" src="${IMG.replace('WEB_DETAIL', 'WEB_DETAIL-XL')}/aa/bb/salon.jpg" alt="salón grande"></a>
</div>
<h2>Viviendas similares</h2>
<div class="gal"><a href="/inmueble/55555555/"><img id="p4" src="${IMG}/cc/dd/dormitorio.webp" alt="otra vivienda"></a></div></body></html>`;

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtc-profile-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
});

let failures = 0;
const step = async (name, fn) => {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failures++;
    console.log(`✗ ${name}\n   ${e.message.split('\n').join('\n   ')}`);
  }
};

try {
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker');
  const extId = sw.url().split('/')[2];

  // Cierra la pestaña de opciones que se abre al instalar sin clave
  await new Promise((r) => setTimeout(r, 800));
  for (const p of context.pages()) if (p.url().includes('options.html')) await p.close();

  await sw.evaluate(
    (port) => chrome.storage.local.set({ apiKey: 'TEST-KEY', apiBase: `http://127.0.0.1:${port}/v1beta` }),
    PORT
  );

  const serveFixture = (route) => {
    const name = route.request().url().split('/').pop();
    const file = path.join(FIX, name.includes('logo') ? 'logo.jpg' : name);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({
      status: 200,
      body: fs.readFileSync(file),
      headers: {
        'Content-Type': name.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
        'Access-Control-Allow-Origin': '*',
      },
    });
  };
  await context.route('https://img4.idealista.com/**', serveFixture);
  await context.route('https://www.idealista.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: PAGE })
  );

  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && console.log('  [page error]', m.text()));
  await page.goto('https://www.idealista.com/inmueble/12345678/');

  await step('las fotos de estancias se decoran automáticamente en la ficha', async () => {
    await page.waitForFunction(
      () => ['p1', 'p2'].every((id) => document.getElementById(id).classList.contains('rtc-decorated')),
      null,
      { timeout: 30000 }
    );
    const srcs = await page.evaluate(() => ['p1', 'p2'].map((id) => document.getElementById(id).src));
    for (const s of srcs) assert.match(s, /^(blob|data):/);
    // <picture>: el <source> también debe apuntar a la imagen decorada
    const sourceSet = await page.evaluate(() => document.querySelector('picture source').getAttribute('srcset'));
    assert.match(sourceSet, /^(blob|data):/);
    const shown = await page.evaluate(() => document.getElementById('p1').naturalWidth);
    assert.equal(shown, 1024, 'el navegador debe mostrar la imagen decorada (1024px)');
  });

  await step('el plano se omite (clasificación) y el logo ni se toca', async () => {
    await page.waitForTimeout(800);
    const p3 = await page.evaluate(() => document.getElementById('p3').src);
    assert.match(p3, /plano\.jpg$/);
    const logo = await page.evaluate(() => document.querySelector('.logo').src);
    assert.match(logo, /agency-logo/);
    const genCalls = calls.filter((c) => !c.json.generationConfig?.responseMimeType && c.model !== 'gemini-3.1-flash-image');
    assert.equal(genCalls.length, 2, `se esperaban 2 generaciones, hubo ${genCalls.length}`);
  });

  await step('la misma foto en otro tamaño reutiliza el resultado; «viviendas similares» no se decoran solas', async () => {
    await page.locator('#p4').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.getElementById('p5').classList.contains('rtc-decorated'), null, { timeout: 15000 });
    await page.waitForTimeout(1000);
    assert.equal(await page.evaluate(() => document.getElementById('p4').classList.contains('rtc-decorated')), false);
    const genCalls = calls.filter((c) => !c.json.generationConfig?.responseMimeType && c.model !== 'gemini-3.1-flash-image');
    assert.equal(genCalls.length, 2, `no debería haber generaciones extra (hubo ${genCalls.length})`);
    await page.evaluate(() => window.scrollTo(0, 0));
  });

  await step('usa la alternativa cuando el modelo no existe y envía imageConfig correcto', async () => {
    const gen = calls.filter((c) => !c.json.generationConfig?.responseMimeType);
    assert.ok(gen.some((c) => c.model === 'gemini-3.1-flash-image'));
    const ok = gen.filter((c) => c.model === 'gemini-3.1-flash-image-preview');
    assert.ok(ok.length >= 2, 'debió usar gemini-3.1-flash-image-preview');
    assert.deepEqual(ok[0].json.generationConfig.responseModalities, ['IMAGE']);
    assert.equal(ok[0].json.generationConfig.imageConfig.aspectRatio, '4:3');
    assert.match(ok[0].json.contents[0].parts[0].text, /same camera position/i);
  });

  await page.screenshot({ path: path.join(SHOTS, '1-decoradas.png') });

  await step('el chip aparece al pasar el ratón (aunque haya una capa encima) y alterna original/decorada', async () => {
    const box = await page.locator('#p2').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width / 2 + 5, box.y + box.height / 2 + 5);
    const chip = page.locator('#rtc-root .chip');
    await chip.waitFor({ state: 'visible', timeout: 3000 });
    await page.screenshot({ path: path.join(SHOTS, '2-chip.png') });
    await chip.locator('button[data-a="toggle"]').click();
    await page.waitForFunction(() => /dormitorio\.jpg$/.test(document.getElementById('p2').src));
    await chip.locator('button[data-a="toggle"]').click();
    await page.waitForFunction(() => /^(blob|data):/.test(document.getElementById('p2').src));
  });

  await step('comparador antes/después', async () => {
    await page.locator('#rtc-root .chip button[data-a="compare"]').click();
    await page.locator('#rtc-root .modal .cmp').waitFor({ state: 'visible' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, '3-comparador.png') });
    await page.keyboard.press('Escape');
    await page.locator('#rtc-root .modal').waitFor({ state: 'hidden' });
  });

  await step('el plano se puede forzar con «Decorar igualmente»', async () => {
    const box = await page.locator('#p3').boundingBox();
    await page.mouse.move(box.x + 40, box.y + 60);
    await page.mouse.move(box.x + 45, box.y + 65);
    const btn = page.locator('#rtc-root .chip button[data-a="forceProcess"]');
    await btn.waitFor({ state: 'visible', timeout: 3000 });
    await btn.click();
    await page.waitForFunction(() => document.getElementById('p3').classList.contains('rtc-decorated'), null, { timeout: 15000 });
  });

  await step('vista global: barra flotante y mensaje del popup', async () => {
    await page.locator('#rtc-root .pill button[data-p="original"]').click();
    await page.waitForFunction(() => /salon\.jpg$/.test(document.getElementById('p1').src));
    const srcset = await page.evaluate(() => document.querySelector('picture source').getAttribute('srcset'));
    assert.match(srcset, /salon\.webp$/);
    await page.locator('#rtc-root .pill button[data-p="decorated"]').click();
    await page.waitForFunction(() => /^(blob|data):/.test(document.getElementById('p1').src));
  });

  await step('recargar la página usa la caché (sin nuevas llamadas)', async () => {
    const before = calls.length;
    await page.reload();
    await page.waitForFunction(
      () => ['p1', 'p2'].every((id) => document.getElementById(id).classList.contains('rtc-decorated')),
      null,
      { timeout: 15000 }
    );
    assert.equal(calls.length, before, 'no debería haber llamado a Gemini');
  });

  await step('cambiar de estilo regenera las fotos con el nuevo prompt', async () => {
    const before = calls.length;
    await sw.evaluate(() => chrome.storage.local.set({ style: 'japandi', notes: 'tengo un perro' }));
    await page.waitForFunction(
      () => ['p1', 'p2'].every((id) => document.getElementById(id).classList.contains('rtc-decorated')),
      null,
      { timeout: 15000 }
    );
    await page.waitForTimeout(300);
    const newGen = calls.slice(before).filter((c) => !c.json.generationConfig?.responseMimeType && c.model.endsWith('preview'));
    assert.ok(newGen.length >= 2);
    assert.match(newGen[0].json.contents[0].parts[0].text, /Japandi/);
    assert.match(newGen[0].json.contents[0].parts[0].text, /tengo un perro/);
  });

  await step('en un listado no se decora automáticamente (modo por defecto)', async () => {
    const before = calls.length;
    await page.goto('https://www.idealista.com/venta-viviendas/madrid-madrid/');
    await page.waitForTimeout(1500);
    const decorated = await page.evaluate(() => document.querySelectorAll('img.rtc-decorated').length);
    assert.equal(decorated, 0);
    assert.equal(calls.length, before);
  });

  await step('saldo prepago agotado → mensaje claro, sin reintentos y sin más peticiones automáticas', async () => {
    await sw.evaluate(() => chrome.storage.local.set({ apiKey: 'NO-CREDITS', style: 'nordico' }));
    await page.goto('https://www.idealista.com/inmueble/777/');
    const box = await page.locator('#p2').boundingBox();
    await page.mouse.move(box.x + 50, box.y + 50);
    await page.mouse.move(box.x + 55, box.y + 55);
    await page.locator('#rtc-root .chip .err').waitFor({ state: 'visible', timeout: 15000 });
    assert.match(await page.locator('#rtc-root .chip').innerText(), /saldo prepago/);
    await page.locator('#rtc-root .chip button[data-a="billing"]').waitFor({ state: 'visible' });
    await page.screenshot({ path: path.join(SHOTS, '6-sin-saldo.png') });
    await page.waitForTimeout(1500);
    const n = calls.filter((c) => c.key === 'NO-CREDITS').length;
    // p1, p2 y p5 (p5 comparte foto con p1) → como mucho 1 petición por foto, sin reintentos
    assert.ok(n <= 3, `demasiadas peticiones con saldo agotado: ${n}`);
  });

  await step('clave inválida → error claro en el chip', async () => {
    await sw.evaluate(() => chrome.storage.local.set({ apiKey: 'MALA', style: 'boho' }));
    await page.goto('https://www.idealista.com/inmueble/999/');
    const box = await page.locator('#p2').boundingBox();
    await page.mouse.move(box.x + 50, box.y + 50);
    await page.mouse.move(box.x + 55, box.y + 55);
    await page.locator('#rtc-root .chip .err').waitFor({ state: 'visible', timeout: 15000 });
    const txt = await page.locator('#rtc-root .chip').innerText();
    assert.match(txt, /API key no válida/);
  });

  await step('popup y opciones cargan sin errores', async () => {
    const errors = [];
    for (const url of [`chrome-extension://${extId}/popup/popup.html`, `chrome-extension://${extId}/options/options.html`]) {
      const p = await context.newPage();
      p.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
      await p.goto(url);
      await p.waitForTimeout(700);
      await p.screenshot({ path: path.join(SHOTS, url.includes('popup') ? '4-popup.png' : '5-opciones.png'), fullPage: true });
      if (url.includes('options')) {
        const preview = await p.locator('#promptPreview').inputValue();
        assert.match(preview, /Boho/i);
        await p.locator('#apiKey').fill('TEST-KEY');
        await p.locator('#testKey').click();
        await p.locator('#keyResult.ok').waitFor({ timeout: 5000 });
      }
      await p.close();
    }
    assert.deepEqual(errors, []);
  });
} finally {
  await context.close();
  server.close();
}

console.log(`\nCapturas en ${SHOTS}`);
if (failures) {
  console.log(`${failures} paso(s) fallaron`);
  process.exit(1);
}
console.log('Todo OK');
