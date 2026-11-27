// Service worker: descarga las fotos, habla con Gemini, cachea y lleva la cuenta del gasto.
import { getSettings, saveSettings, getStats, bumpStats } from './settings.js';
import { editImage, classifyImage, listImageModels, GeminiError } from './gemini.js';
import { buildPrompt, shouldProcess, nearestAspect, CLASSIFY_PROMPT, CLASSIFY_SCHEMA, PROMPT_VERSION } from './prompts.js';
import { MODEL_FALLBACKS, modelInfo } from './styles.js';
import * as cache from './cache.js';

const MAX_SIDE = 1600;

// ---------- Referer para las imágenes de Idealista ----------
// Algunos CDN rechazan peticiones sin Referer; las peticiones del service worker no lo llevan.
async function installRefererRules() {
  const tlds = ['com', 'pt', 'it'];
  const rules = tlds.map((tld, i) => ({
    id: 100 + i,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [{ header: 'referer', operation: 'set', value: `https://www.idealista.${tld}/` }],
    },
    condition: {
      regexFilter: `^https?://([a-z0-9-]+\\.)*idealista\\.${tld}/`,
      tabIds: [-1],
      resourceTypes: ['xmlhttprequest', 'other'],
    },
  }));
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: rules.map((r) => r.id),
      addRules: rules,
    });
  } catch (e) {
    console.warn('[RTC] No se pudieron instalar las reglas de Referer', e);
  }
}
installRefererRules();

chrome.runtime.onInstalled.addListener(async (details) => {
  installRefererRules();
  if (details.reason === 'install') {
    const s = await getSettings();
    if (!s.apiKey) chrome.runtime.openOptionsPage();
  }
});

// ---------- Utilidades ----------
function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(bin);
}
function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function err(message, code) {
  return new GeminiError(message, { code });
}

/** Normaliza (redimensiona/recodifica) la foto y devuelve base64 + dimensiones. */
async function prepareImage(blob) {
  let bmp;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    throw err('La imagen descargada no es válida.', 'BAD_IMAGE');
  }
  const { width, height } = bmp;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const okMime = /^image\/(jpeg|png|webp)$/.test(blob.type);
  if (scale < 1 || !okMime) {
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return { data: toBase64(await out.arrayBuffer()), mime: 'image/jpeg', width: w, height: h };
  }
  bmp.close?.();
  return { data: toBase64(await blob.arrayBuffer()), mime: blob.type, width, height };
}

/**
 * Identidad de una foto de Idealista independiente del tamaño/servidor:
 * img3|img4.idealista.com/blur/WEB_DETAIL-L-L/0/id.pro.es.image.master/aa/bb/123.jpg
 * → img.idealista.com/id.pro.es.image.master/aa/bb/123
 * Así la miniatura, la galería y la pantalla completa comparten caché.
 */
export function imageIdentity(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/blur\/[^/]+\/\d+\//, '/').replace(/\.(jpe?g|webp|png|avif|gif)$/i, '');
    return u.hostname.replace(/^img\d*\./, 'img.') + path;
  } catch {
    return url;
  }
}

/** Para miniaturas de listados intenta primero la versión grande de la misma foto. */
function largerCandidates(url) {
  const out = [];
  if (/\/blur\/WEB_LISTING[^/]*\//.test(url)) out.push(url.replace(/\/blur\/WEB_LISTING[^/]*\//, '/blur/WEB_DETAIL-L-L/'));
  out.push(url);
  return out;
}

async function fetchImage(url) {
  let lastErr;
  for (const candidate of largerCandidates(url)) {
    try {
      return await fetchOne(candidate);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function fetchOne(url) {
  let res;
  try {
    res = await fetch(url, { credentials: 'omit', cache: 'force-cache' });
  } catch (e) {
    throw err(`No se pudo descargar la foto (${e.message}).`, 'FETCH_FAILED');
  }
  if (!res.ok) throw err(`No se pudo descargar la foto (HTTP ${res.status}).`, 'FETCH_FAILED');
  const blob = await res.blob();
  if (!/^image\//.test(blob.type) && blob.size < 1000) throw err('La respuesta no es una imagen.', 'FETCH_FAILED');
  return prepareImage(blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/jpeg' }));
}

// ---------- Cola con concurrencia limitada ----------
const queue = {
  active: 0,
  items: [],
  limit: 2,
  run(fn, { urgent = false } = {}) {
    return new Promise((resolve, reject) => {
      const item = { fn, resolve, reject };
      urgent ? this.items.unshift(item) : this.items.push(item);
      this.pump();
    });
  },
  pump() {
    while (this.active < this.limit && this.items.length) {
      const it = this.items.shift();
      this.active++;
      keepAlive(true);
      Promise.resolve()
        .then(it.fn)
        .then(it.resolve, it.reject)
        .finally(() => {
          this.active--;
          if (!this.active && !this.items.length) keepAlive(false);
          this.pump();
        });
    }
  },
};

// Mantiene vivo el service worker mientras haya generaciones en curso (pueden tardar >30 s).
let keepAliveTimer = null;
function keepAlive(on) {
  if (on && !keepAliveTimer) keepAliveTimer = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
  if (!on && keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

// ---------- Badge del icono con el nº de fotos en proceso por pestaña ----------
const perTab = new Map();
function tabWork(tabId, delta) {
  if (tabId == null || tabId < 0) return;
  const n = Math.max(0, (perTab.get(tabId) || 0) + delta);
  perTab.set(tabId, n);
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#ff6b4a' }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text: n ? String(n) : '' }).catch(() => {});
}
chrome.tabs.onRemoved.addListener((id) => perTab.delete(id));

// ---------- Resolución de modelo (con alternativas si el elegido no existe) ----------
async function generateWithFallback(settings, payload) {
  const { resolvedModels = {} } = await chrome.storage.local.get('resolvedModels');
  const first = resolvedModels[settings.model] || settings.model;
  const candidates = [first, ...MODEL_FALLBACKS.filter((m) => m !== first)];
  let lastErr;
  for (const model of candidates) {
    try {
      const out = await editImage(settings, model, payload);
      if (model !== settings.model && resolvedModels[settings.model] !== model) {
        resolvedModels[settings.model] = model;
        await chrome.storage.local.set({ resolvedModels });
      }
      return { ...out, model };
    } catch (e) {
      lastErr = e;
      if (e.code !== 'MODEL_NOT_FOUND') throw e;
      console.warn(`[RTC] Modelo ${model} no disponible, probando el siguiente…`);
    }
  }
  throw lastErr;
}

// ---------- Transformación principal ----------
const inflight = new Map();

async function transform(msg, sender) {
  const settings = await getSettings();
  queue.limit = Math.max(1, Math.min(6, Number(settings.concurrency) || 2));
  if (!settings.apiKey) throw err('Falta tu API key de Google. Ábrela en Opciones.', 'NO_KEY');

  const url = msg.url;
  const ident = imageIdentity(url);
  const key = await sha256(
    JSON.stringify([
      PROMPT_VERSION,
      ident,
      settings.model,
      settings.style,
      settings.style === 'custom' ? settings.customStyle : '',
      settings.level,
      settings.notes,
      settings.imageSize,
    ])
  );

  if (!msg.force) {
    const hit = await cache.getResult(key);
    if (hit) {
      bumpStats({ cacheHit: 1 });
      return { ok: true, data: hit.data, mime: hit.mime, cached: true, model: hit.model, room: hit.room };
    }
  }

  const flightKey = key + (msg.force ? ':force' : '') + (msg.forceProcess ? ':fp' : '');
  if (inflight.has(flightKey)) return inflight.get(flightKey);

  const tabId = sender?.tab?.id;
  const job = (async () => {
    tabWork(tabId, +1);
    try {
      return await queue.run(
        async () => {
          const image = msg.imageData
            ? await prepareImage(new Blob([fromBase64(msg.imageData)], { type: msg.mime || 'image/jpeg' }))
            : await fetchImage(url);

          // 1) Clasificar (barato) para no gastar en planos, fachadas, vistas…
          let cls = null;
          if (settings.classify) {
            cls = await cache.getClass(ident).catch(() => null);
            if (!cls) {
              try {
                cls = await classifyImage(settings, { prompt: CLASSIFY_PROMPT, schema: CLASSIFY_SCHEMA, image });
                await cache.putClass(ident, cls);
              } catch (e) {
                if (['BAD_KEY', 'CREDITS', 'QUOTA'].includes(e.code)) throw e;
                console.warn('[RTC] Clasificación fallida, se continúa sin ella:', e.message);
              }
            }
            if (!msg.forceProcess) {
              const decision = shouldProcess(cls, settings);
              if (!decision.ok) return { ok: true, skipped: true, reason: decision.reason, kind: cls?.kind };
            }
          }

          // 2) Presupuesto diario
          const stats = await getStats();
          if (settings.dailyLimit > 0 && stats.today >= settings.dailyLimit) {
            throw err(`Has alcanzado tu límite diario de ${settings.dailyLimit} imágenes (configurable en Opciones).`, 'BUDGET');
          }

          // 3) Generar
          const prompt = buildPrompt(settings, cls);
          const out = await generateWithFallback(settings, {
            prompt,
            image,
            aspectRatio: nearestAspect(image.width, image.height),
          });
          const cost = Number(settings.costPerImage) > 0 ? Number(settings.costPerImage) : modelInfo(out.model).cost;
          await bumpStats({ generated: 1, cost });
          await cache.putResult({ key, url, data: out.data, mime: out.mime, model: out.model, style: settings.style, room: cls?.room || '' });
          return { ok: true, data: out.data, mime: out.mime, cached: false, model: out.model, room: cls?.room || '' };
        },
        { urgent: !!msg.manual }
      );
    } finally {
      tabWork(tabId, -1);
    }
  })();

  inflight.set(flightKey, job);
  try {
    return await job;
  } finally {
    inflight.delete(flightKey);
  }
}

// ---------- Mensajería ----------
const handlers = {
  async transform(msg, sender) {
    return transform(msg, sender);
  },
  async getSettings() {
    return { ok: true, settings: await getSettings() };
  },
  async getStats() {
    const [stats, info] = await Promise.all([getStats(), cache.cacheInfo().catch(() => ({ results: 0, bytes: 0 }))]);
    return { ok: true, stats, cache: info, queue: { active: queue.active, waiting: queue.items.length } };
  },
  async openOptions() {
    await chrome.runtime.openOptionsPage();
    return { ok: true };
  },
  async listModels(msg) {
    const s = { ...(await getSettings()), ...(msg.apiKey ? { apiKey: msg.apiKey } : {}) };
    if (!s.apiKey) throw err('Introduce primero tu API key.', 'NO_KEY');
    return { ok: true, models: await listImageModels(s) };
  },
  async clearCache() {
    await cache.clearCache();
    return { ok: true };
  },
  async saveSettings(msg) {
    await saveSettings(msg.patch || {});
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const h = handlers[msg?.type];
  if (!h) return false;
  h(msg, sender).then(sendResponse, (e) =>
    sendResponse({ ok: false, error: e?.message || String(e), code: e?.code || 'ERROR' })
  );
  return true;
});

chrome.commands?.onCommand.addListener(async (command) => {
  if (command !== 'toggle-view') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) chrome.tabs.sendMessage(tab.id, { type: 'toggleAll' }).catch(() => {});
});
