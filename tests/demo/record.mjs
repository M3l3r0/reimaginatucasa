// Graba el vídeo promocional (~30 s, 1920x1080) con la extensión REAL funcionando en Chromium.
// La ficha del inmueble y las respuestas de Gemini son simuladas (ilustraciones), para no gastar API.
// Uso: node tests/demo/record.mjs [salida.mp4]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderScenes } from './render-scenes.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT_DIR = path.join(HERE, 'out');
const OUTPUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist', 'reimagina-tu-casa-demo.mp4'));
const FRAMES = path.join(OUT_DIR, 'frames');
fs.rmSync(FRAMES, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Locución opcional (tests/demo/voice.py → out/voice/voice.json): cada escena dura al menos lo que su frase.
const VOICE_DIR = process.env.DEMO_VOICE_DIR || path.join(OUT_DIR, 'voice');
const voice = fs.existsSync(path.join(VOICE_DIR, 'voice.json')) ? JSON.parse(fs.readFileSync(path.join(VOICE_DIR, 'voice.json'), 'utf8')) : null;
const spoken = [];
let speaking = null;
function say(name) {
  if (!voice) return;
  spoken.push({ name, wall: Date.now() / 1000 });
  speaking = Date.now() + voice.durations[name] * 1000;
}
async function waitVoice(extra = 250) {
  if (speaking) {
    const ms = speaking - Date.now() + extra;
    if (ms > 0) await sleep(ms);
  }
}
const ROOMS = ['salon', 'dormitorio', 'comedor'];

// ---------- 1. Ilustraciones ----------
const scenes = await renderScenes(path.join(OUT_DIR, 'scenes'));
const b64 = (f) => fs.readFileSync(f).toString('base64');
const hashOf = (data) => crypto.createHash('sha1').update(data).digest('hex');
const beforeByHash = Object.fromEntries(ROOMS.map((r) => [hashOf(b64(scenes[`${r}-before`])), r]));
const ICON = `data:image/png;base64,${b64(path.join(ROOT, 'icons', 'icon128.png'))}`;

// ---------- 2. Gemini simulado ----------
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-goog-api-key', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    const send = (obj, delay = 0) =>
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
        res.end(JSON.stringify(obj));
      }, delay);
    const json = JSON.parse(body || '{}');
    const parts = json.contents?.[0]?.parts || [];
    const img = parts.find((p) => p.inlineData)?.inlineData;
    const room = img ? beforeByHash[hashOf(img.data)] || 'salon' : 'salon';
    if (json.generationConfig?.responseMimeType === 'application/json') {
      return send({ candidates: [{ content: { parts: [{ text: JSON.stringify({ kind: 'interior', room, empty: false, condition: 'dated' }) }] } }] }, 150);
    }
    const variant = /Japandi/i.test(parts[0]?.text || '') ? 'japandi' : 'nordico';
    const delay = { salon: 1500, dormitorio: 2100, comedor: 2600 }[room];
    send({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: b64(scenes[`${room}-${variant}`]) } }] } }] }, delay);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const API = `http://127.0.0.1:${server.address().port}/v1beta`;

// ---------- 3. Navegador con la extensión ----------
const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'rtc-demo-')), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1.5,
  args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
});
let [sw] = context.serviceWorkers();
if (!sw) sw = await context.waitForEvent('serviceworker');
const extId = sw.url().split('/')[2];
await sleep(600);
for (const p of context.pages()) if (p.url().includes('options.html')) await p.close();
await sw.evaluate(
  (api) => chrome.storage.local.set({ apiKey: 'DEMO', apiBase: api, style: 'nordico', level: 'decor', autoMode: 'off', concurrency: 3 }),
  API
);

// ---------- 4. Capturas del popup (nórdico / japandi) ----------
async function popupShot(style) {
  await sw.evaluate((s) => chrome.storage.local.set({ style: s }), style);
  const p = await context.newPage({});
  await p.setViewportSize({ width: 360, height: 760 });
  await p.goto(`chrome-extension://${extId}/popup/popup.html`);
  await sleep(500);
  await p.evaluate(() => {
    document.querySelector('#pageInfo').textContent = 'Ficha de inmueble';
    document.querySelector('#keyBox').hidden = true;
  });
  const hint = await p.locator('#levelHint').boundingBox();
  const tile = await p.locator('.style[data-id="japandi"]').boundingBox();
  const file = path.join(OUT_DIR, `popup-${style}.png`);
  await p.screenshot({ path: file, clip: { x: 0, y: 0, width: 360, height: Math.ceil(hint.y + hint.height + 14) } });
  await p.close();
  return { src: `data:image/png;base64,${b64(file)}`, tile };
}
const popNordico = await popupShot('nordico');
const popJapandi = await popupShot('japandi');
await sw.evaluate(() => chrome.storage.local.set({ style: 'nordico' }));

// ---------- 5. Ficha de inmueble simulada (sin marca) ----------
const IMG = (r) => `https://img4.idealista.com/blur/WEB_DETAIL-L-L/0/id.demo.image/${r}.jpg`;
const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Piso en venta</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;background:#f5f3f0;color:#1f1d1b;overflow:hidden}
  .top{height:52px;background:#fff;border-bottom:1px solid #e6e1da;display:flex;align-items:center;padding:0 32px;gap:10px;font-size:14px;color:#6b665f}
  .top b{color:#1f1d1b}
  .wrap{padding:18px 32px;display:grid;grid-template-columns:810px 1fr;gap:12px}
  .main img{width:810px;height:452px;object-fit:cover;border-radius:14px 0 0 14px;display:block}
  .side{display:grid;gap:12px}
  .side img{width:100%;height:220px;object-fit:cover;display:block}
  .side a:first-child img{border-radius:0 14px 0 0}.side a:last-child img{border-radius:0 0 14px 0}
  .info{padding:0 32px;display:flex;align-items:baseline;gap:24px}
  h1{font-size:24px;margin:2px 0 6px} .price{font-size:26px;font-weight:700}
  .chips{display:flex;gap:8px;padding:0 32px} .chips span{background:#fff;border:1px solid #e6e1da;border-radius:999px;padding:6px 12px;font-size:13px}
</style></head><body>
<div class="top">Venta › Madrid › Chamberí › <b>Piso luminoso de 3 habitaciones</b></div>
<div class="wrap">
  <a class="main" href="#"><img id="g0" src="${IMG('salon')}" alt="Salón"></a>
  <div class="side"><a href="#"><img id="g1" src="${IMG('dormitorio')}" alt="Dormitorio"></a><a href="#"><img id="g2" src="${IMG('comedor')}" alt="Comedor"></a></div>
</div>
<div class="info"><h1>Piso luminoso en Chamberí</h1><span class="price">385.000 €</span></div>
<div class="chips"><span>3 hab.</span><span>95 m²</span><span>2 baños</span><span>Exterior</span><span>Ascensor</span><span>A reformar</span></div>
</body></html>`;

await context.route('https://img4.idealista.com/**', (route) => {
  const room = route.request().url().split('/').pop().replace('.jpg', '');
  route.fulfill({ status: 200, body: fs.readFileSync(scenes[`${room}-before`]), headers: { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*' } });
});
await context.route('https://www.idealista.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));

const page = await context.newPage();
await page.goto('https://www.idealista.com/inmueble/40123456/');
await page.waitForFunction(() => document.getElementById('rtc-root') && [...document.images].every((i) => i.complete));

// ---------- 6. Capas del vídeo: cursor, subtítulos, portada y cierre ----------
await page.evaluate(({ ICON }) => {
  const css = document.createElement('style');
  css.textContent = `
  #demo-cursor{position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;transition:transform .05s linear;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
  #demo-cursor.click::after{content:"";position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;background:rgba(255,90,78,.45);animation:ripple .45s ease-out}
  @keyframes ripple{from{transform:scale(.3);opacity:1}to{transform:scale(2.2);opacity:0}}
  #demo-cap{position:fixed;left:50%;bottom:86px;transform:translate(-50%,20px);opacity:0;z-index:2147483647;pointer-events:none;
    background:rgba(20,18,16,.86);color:#fff;font:700 30px/1.2 Inter,system-ui,sans-serif;letter-spacing:-.01em;padding:16px 28px;border-radius:18px;
    box-shadow:0 12px 40px rgba(0,0,0,.35);transition:opacity .35s, transform .35s;white-space:nowrap}
  #demo-cap.on{opacity:1;transform:translate(-50%,0)} #demo-cap.top{bottom:auto;top:18px} #demo-cap em{font-style:normal;background:linear-gradient(135deg,#ff9a5c,#ff4d6d);-webkit-background-clip:text;color:transparent}
  .demo-card{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;text-align:center;font-family:Inter,system-ui,sans-serif;
    background:radial-gradient(1200px 700px at 50% 40%,#2a2420,#120f0d);color:#fff;transition:opacity .6s}
  .demo-card.hide{opacity:0;pointer-events:none}
  .demo-card .q{font-size:46px;font-weight:700;letter-spacing:-.02em;max-width:900px;line-height:1.15;animation:rise .7s both}
  .demo-card .q span{color:#ff8a5b}
  .demo-card .brand{display:flex;flex-direction:column;align-items:center;gap:18px;animation:rise .7s both}
  .demo-card img{width:112px;height:112px;border-radius:26px;box-shadow:0 20px 60px rgba(255,90,78,.35)}
  .demo-card h1{margin:0;font-size:64px;letter-spacing:-.03em}
  .demo-card p{margin:0;font-size:26px;color:#d9d2ca}
  .demo-card .tags{display:flex;gap:10px;margin-top:8px}.demo-card .tags span{border:1px solid rgba(255,255,255,.2);border-radius:999px;padding:8px 16px;font-size:16px;color:#e9e3dc}
  .demo-card .cta{margin-top:14px;font-size:22px;font-weight:700;padding:14px 30px;border-radius:999px;background:linear-gradient(135deg,#ff9a5c,#ff4d6d)}
  @keyframes rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
  #demo-pop{position:fixed;top:10px;right:18px;width:340px;z-index:2147483647;border-radius:12px;overflow:hidden;background:#fff;
    box-shadow:0 18px 50px rgba(0,0,0,.35),0 0 0 1px rgba(0,0,0,.08);transform-origin:top right;transform:scale(.92) translateY(-10px);opacity:0;transition:.25s}
  #demo-pop.on{opacity:1;transform:none} #demo-pop img{display:block;width:100%}`;
  document.head.appendChild(css);
  const add = (html) => {
    const t = document.createElement('div');
    t.innerHTML = html;
    const el = t.firstElementChild;
    document.documentElement.appendChild(el);
    return el;
  };
  add(`<div id="demo-cap"></div>`);
  add(`<div id="demo-pop"><img alt=""></div>`);
  add(`<div class="demo-card" id="card-title"><div class="q">¿Te encanta el piso…<br>pero <span>no cómo está decorado</span>?</div></div>`);
  window.__demo = {
    ICON,
    cap(html, top = false) {
      const c = document.getElementById('demo-cap');
      if (!html) return c.classList.remove('on');
      c.classList.remove('on');
      setTimeout(() => {
        c.classList.toggle('top', top);
        c.innerHTML = html;
        c.classList.add('on');
      }, c.innerHTML ? 250 : 0);
    },
    brand() {
      document.querySelector('#card-title').innerHTML = `<div class="brand"><img src="${ICON}" alt=""><h1>Reimagina tu casa</h1><p>Visualiza cada piso de Idealista decorado con IA</p></div>`;
    },
    hideTitle() {
      document.getElementById('card-title').classList.add('hide');
    },
    end() {
      add(`<div class="demo-card hide" id="card-end"><div class="brand"><img src="${ICON}" alt=""><h1>Reimagina tu casa</h1>
        <p>Imagina tu próxima casa antes de visitarla.</p>
        <div class="tags"><span>Extensión para Chrome</span><span>Google Gemini · Nano Banana</span><span>11 estilos</span></div>
        <div class="cta">Pruébala hoy</div></div></div>`);
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('card-end').classList.remove('hide')));
    },
    pop(src) {
      const p = document.getElementById('demo-pop');
      if (!src) return p.classList.remove('on');
      p.querySelector('img').src = src;
      p.classList.add('on');
    },
  };
  const cur = add(`<svg id="demo-cursor" viewBox="0 0 28 28"><path d="M5 3 L5 23 L10.5 18 L14 26 L17.5 24.5 L14 17 L21.5 17 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`);
  cur.style.transform = 'translate(1120px, 640px)';
  document.addEventListener('pointermove', (e) => (cur.style.transform = `translate(${e.clientX - 5}px, ${e.clientY - 3}px)`), true);
  document.addEventListener('pointerdown', () => {
    cur.classList.remove('click');
    void cur.getBoundingClientRect();
    cur.classList.add('click');
  }, true);
}, { ICON });

const cap = (html, top = false) => page.evaluate(([h, t]) => window.__demo.cap(h, t), [html, top]);
const center = async (sel) => {
  const b = await page.locator(sel).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
};
const moveTo = (x, y, steps = 28) => page.mouse.move(x, y, { steps });
const allDecorated = () =>
  page.waitForFunction(() => ['g0', 'g1', 'g2'].every((id) => document.getElementById(id).classList.contains('rtc-decorated')), null, { timeout: 30000 });

// ---------- 7. Grabación (CDP screencast) ----------
const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const file = path.join(FRAMES, `f${String(frames.length).padStart(5, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file, t: metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await page.mouse.move(1120, 640);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
const t0 = Date.now();
const mark = (label) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s  ${label}`);

// Escena 1 · Portada
mark('portada');
await sleep(300);
say('intro_a');
await sleep(2000);
await waitVoice(350);
await page.evaluate(() => window.__demo.brand());
say('intro_b');
await sleep(1900);
await waitVoice(450);
await page.evaluate(() => window.__demo.hideTitle());
await sleep(500);

// Escena 2 · Decoración automática
mark('auto');
await cap('Navega por Idealista como siempre…');
say('auto');
await sw.evaluate(() => chrome.storage.local.set({ autoMode: 'detail' }));
await moveTo(900, 640, 20);
await sleep(1000);
await cap('…y la IA <em>decora cada foto</em> al instante ✨');
await allDecorated();
await sleep(1300);
await waitVoice(300);

// Escena 3 · Antes / después
mark('comparador');
await cap('Compara el <em>antes y el después</em>', true);
say('compare');
const g0 = await center('#g0');
await moveTo(g0.x - 120, g0.y + 40, 30);
await sleep(350);
const cmpBtn = await center('#rtc-root .chip button[data-a="compare"]');
await moveTo(cmpBtn.x, cmpBtn.y, 16);
await sleep(200);
await page.mouse.click(cmpBtn.x, cmpBtn.y);
await sleep(650);
const cmp = await center('#rtc-root .modal .cmp');
await moveTo(cmp.x, cmp.y, 14);
await page.mouse.down();
await moveTo(cmp.b.x + cmp.b.width * 0.12, cmp.y, 34);
await sleep(250);
await moveTo(cmp.b.x + cmp.b.width * 0.88, cmp.y, 46);
await sleep(250);
await moveTo(cmp.b.x + cmp.b.width * 0.5, cmp.y, 26);
await page.mouse.up();
await sleep(500);
await page.keyboard.press('Escape');
await sleep(300);

// Escena 4 · Cambiar de estilo
mark('estilo');
await cap('Elige tu estilo: <em>nórdico, japandi, mediterráneo…</em>');
say('style');
await moveTo(1180, 30, 24);
await page.evaluate((src) => window.__demo.pop(src), popNordico.src);
await sleep(700);
const scale = 340 / 360;
const tile = { x: 1280 - 18 - 340 + (popNordico.tile.x + popNordico.tile.width / 2) * scale + 1, y: 10 + (popNordico.tile.y + popNordico.tile.height / 2) * scale + 1 };
await moveTo(tile.x, tile.y, 22);
await sleep(250);
await page.mouse.click(tile.x, tile.y);
await page.evaluate((src) => window.__demo.pop(src), popJapandi.src);
await sw.evaluate(() => chrome.storage.local.set({ style: 'japandi' }));
await sleep(700);
await page.evaluate(() => window.__demo.pop(null));
await moveTo(700, 600, 26);
await page.waitForFunction(() => document.querySelectorAll('img.rtc-working').length > 0, null, { timeout: 5000 }).catch(() => {});
await allDecorated();
await sleep(1200);
await waitVoice(300);

// Escena 5 · Original ↔ decorada
mark('toggle');
await cap('Original ↔ decorada, <em>en un clic</em>');
say('toggle');
const orig = await center('#rtc-root .pill button[data-p="original"]');
await moveTo(orig.x, orig.y, 26);
await sleep(200);
await page.mouse.click(orig.x, orig.y);
await sleep(1100);
const deco = await center('#rtc-root .pill button[data-p="decorated"]');
await moveTo(deco.x, deco.y, 10);
await sleep(150);
await page.mouse.click(deco.x, deco.y);
await sleep(1300);
await waitVoice(300);

// Escena 6 · Cierre
mark('cierre');
await cap(null);
await page.evaluate(() => window.__demo.end());
await sleep(400);
say('end');
await sleep(3200);
await waitVoice(1200);
mark('fin');

const stopWall = Date.now() / 1000;
await cdp.send('Page.stopScreencast');
await sleep(200);
await context.close();
server.close();

// ---------- 8. Montaje con ffmpeg ----------
const list = [];
for (let i = 0; i < frames.length; i++) {
  // El último fotograma (pantalla estática) dura hasta que paramos de grabar.
  const dur = i < frames.length - 1 ? Math.max(0.001, frames[i + 1].t - frames[i].t) : Math.max(0.5, stopWall - frames[i].t);
  list.push(`file '${frames[i].file}'`, `duration ${dur.toFixed(4)}`);
}
list.push(`file '${frames[frames.length - 1].file}'`);
const listFile = path.join(OUT_DIR, 'frames.txt');
fs.writeFileSync(listFile, list.join('\n'));
const silent = voice ? path.join(OUT_DIR, 'video-silent.mp4') : OUTPUT;
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y',
  '-f', 'concat', '-safe', '0', '-i', listFile,
  '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p,fade=t=in:st=0:d=0.4',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart',
  silent,
]);

// ---------- 9. Audio: locución + música con "ducking" ----------
if (voice) {
  const t0v = frames[0].t;
  const total = stopWall - t0v;
  const inputs = ['-i', silent];
  const chains = [];
  spoken.forEach((sp, i) => {
    inputs.push('-i', path.join(VOICE_DIR, `${sp.name}.wav`));
    const ms = Math.max(0, Math.round((sp.wall - t0v) * 1000));
    chains.push(`[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`);
  });
  const vin = spoken.map((_, i) => `[v${i}]`).join('');
  chains.push(`${vin}amix=inputs=${spoken.length}:normalize=0:dropout_transition=0,volume=1.6[voice]`);
  chains.push(`[voice]apad=whole_dur=${total.toFixed(2)},asplit=2[vk][vm]`); // sidechaincompress termina con su entrada más corta
  const hasMusic = fs.existsSync(path.join(VOICE_DIR, 'music.wav'));
  if (hasMusic) {
    inputs.push('-i', path.join(VOICE_DIR, 'music.wav'));
    const mi = spoken.length + 1;
    chains.push(`[${mi}:a]aresample=48000,atrim=0:${total.toFixed(2)},afade=t=out:st=${(total - 1.8).toFixed(2)}:d=1.8,volume=0.13[mus]`);
    chains.push(`[mus][vk]sidechaincompress=threshold=0.015:ratio=6:attack=25:release=450[duck]`);
    chains.push(`[duck][vm]amix=inputs=2:normalize=0:duration=longest,loudnorm=I=-15:TP=-1.5:LRA=9,aresample=48000[aout]`);
  } else {
    chains.push(`[vm]anullsink;[vk]alimiter=limit=0.95[aout]`);
  }
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y', ...inputs,
    '-filter_complex', chains.join(';'),
    '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
    OUTPUT,
  ]);
  console.log('Locución:', spoken.map((sp) => `${sp.name}@${(sp.wall - t0v).toFixed(2)}s`).join(', '));
}
console.log(`\n${frames.length} fotogramas → ${OUTPUT} (inicio de captura ${(frames[0].t - t0 / 1000).toFixed(2)} s tras el arranque)`);
