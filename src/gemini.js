// Cliente REST mínimo para la Gemini API (sin SDK).
import { modelInfo } from './styles.js';

export class GeminiError extends Error {
  constructor(message, { code = 'API_ERROR', status = 0, retryable = false } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function friendly(status, apiStatus, message) {
  if (/API key not valid|API_KEY_INVALID/i.test(message)) return ['API key no válida. Revísala en Opciones.', 'BAD_KEY'];
  // Facturación prepago de Google AI Studio sin saldo (puede llegar como 429, 403 o 400).
  if (/prepay|prepaid|credits?\b.{0,20}\b(depleted|exhausted)|insufficient (credit|balance|funds)/i.test(message)) {
    return ['Tu saldo prepago de Google AI Studio se ha agotado. Recárgalo en AI Studio → Facturación (Billing) y vuelve a intentarlo.', 'CREDITS'];
  }
  if (/billing/i.test(message)) {
    return ['Tu proyecto de Google no tiene la facturación activa, necesaria para los modelos de imagen. Actívala en AI Studio → Facturación (Billing).', 'QUOTA'];
  }
  if (status === 403) return [`Acceso denegado por Google: ${message}`, 'FORBIDDEN'];
  if (status === 404) return [`Modelo no disponible para tu clave: ${message}`, 'MODEL_NOT_FOUND'];
  if (status === 429) {
    if (/limit: 0|free_tier/i.test(message))
      return ['Tu proyecto no tiene cuota para generar imágenes (los modelos de imagen requieren facturación activa en Google AI Studio).', 'QUOTA'];
    return ['Límite de peticiones de Google alcanzado. Reintentando más tarde.', 'RATE_LIMIT'];
  }
  if (status >= 500) return ['Google está saturado o con errores temporales.', 'SERVER'];
  return [message || `Error ${status} ${apiStatus || ''}`.trim(), 'API_ERROR'];
}

function retryDelayFrom(err) {
  const info = (err?.error?.details || []).find((d) => String(d['@type'] || '').includes('RetryInfo'));
  const m = /^(\d+(?:\.\d+)?)s$/.exec(info?.retryDelay || '');
  return m ? Math.min(60, Number(m[1])) * 1000 : 0;
}

async function post(settings, model, body, { attempts = 4, timeoutMs = 180000 } = {}) {
  const url = `${settings.apiBase.replace(/\/+$/, '')}/models/${encodeURIComponent(model)}:generateContent`;
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      lastErr = new GeminiError(
        e.name === 'AbortError' ? 'La petición a Gemini tardó demasiado.' : `No se pudo contactar con Gemini: ${e.message}`,
        { code: 'NETWORK', retryable: true }
      );
      await sleep(1500 * 2 ** i);
      continue;
    }
    clearTimeout(timer);
    if (res.ok) return res.json();

    let errJson = null;
    try {
      errJson = await res.json();
    } catch {}
    const msg = errJson?.error?.message || res.statusText;
    const [text, code] = friendly(res.status, errJson?.error?.status, msg);
    const retryable = !['QUOTA', 'CREDITS', 'BAD_KEY'].includes(code) && (res.status === 429 || res.status >= 500);
    lastErr = new GeminiError(text, { code, status: res.status, retryable });
    lastErr.raw = msg;
    if (!retryable || i === attempts - 1) throw lastErr;
    await sleep(retryDelayFrom(errJson) || 2000 * 2 ** i + Math.random() * 500);
  }
  throw lastErr;
}

function extractImage(json) {
  const cand = json?.candidates?.[0];
  const parts = cand?.content?.parts || [];
  // Los modelos con "thinking" pueden devolver imágenes intermedias marcadas como thought.
  const imgs = parts.filter((p) => (p.inlineData || p.inline_data) && !p.thought);
  const part = imgs[imgs.length - 1];
  if (part) {
    const d = part.inlineData || part.inline_data;
    return { data: d.data, mime: d.mimeType || d.mime_type || 'image/png' };
  }
  const text = parts
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join(' ')
    .trim();
  const reason = cand?.finishReason || json?.promptFeedback?.blockReason;
  if (reason && /SAFETY|PROHIBITED|BLOCK/i.test(reason)) {
    throw new GeminiError('Gemini bloqueó esta imagen por sus filtros de seguridad.', { code: 'SAFETY' });
  }
  throw new GeminiError(
    `Gemini no devolvió ninguna imagen${reason ? ` (${reason})` : ''}${text ? `: ${text.slice(0, 160)}` : '.'}`,
    { code: 'NO_IMAGE', retryable: true }
  );
}

/** Edita una foto con un modelo de imagen (Nano Banana). */
export async function editImage(settings, model, { prompt, image, aspectRatio }) {
  const imageConfig = {};
  if (aspectRatio) imageConfig.aspectRatio = aspectRatio;
  if (settings.imageSize && settings.imageSize !== 'auto' && modelInfo(model).sizes) {
    imageConfig.imageSize = settings.imageSize;
  }
  const makeBody = (withConfig) => ({
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }, { inlineData: { mimeType: image.mime, data: image.data } }],
      },
    ],
    generationConfig: {
      responseModalities: ['IMAGE'],
      ...(withConfig && Object.keys(imageConfig).length ? { imageConfig } : {}),
    },
  });

  let json;
  try {
    json = await post(settings, model, makeBody(true));
  } catch (e) {
    // Algunos modelos no aceptan imageConfig / imageSize: reintentar sin ello.
    if (e.status === 400 && /image_?config|image_?size|aspect|modalit/i.test(e.raw || e.message)) {
      json = await post(settings, model, makeBody(false));
    } else throw e;
  }
  try {
    return extractImage(json);
  } catch (e) {
    if (e.code !== 'NO_IMAGE') throw e;
    // Un segundo intento suele funcionar cuando el modelo responde solo con texto.
    return extractImage(await post(settings, model, makeBody(false)));
  }
}

/** Clasifica la foto (estancia, exterior, plano…) con un modelo de texto barato. */
export async function classifyImage(settings, { prompt, schema, image }) {
  const json = await post(
    settings,
    settings.classifierModel,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: image.mime, data: image.data } }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: schema,
        temperature: 0,
        maxOutputTokens: 200,
      },
    },
    { attempts: 2, timeoutMs: 30000 }
  );
  const text = (json?.candidates?.[0]?.content?.parts || [])
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join('');
  return JSON.parse(text);
}

/** Lista los modelos de la cuenta que parecen capaces de generar imágenes. */
export async function listImageModels(settings) {
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 10; i++) {
    const url = new URL(`${settings.apiBase.replace(/\/+$/, '')}/models`);
    url.searchParams.set('pageSize', '1000');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url, { headers: { 'x-goog-api-key': settings.apiKey } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const [text, code] = friendly(res.status, json?.error?.status, json?.error?.message || res.statusText);
      throw new GeminiError(text, { code, status: res.status });
    }
    for (const m of json.models || []) {
      const id = (m.name || '').replace(/^models\//, '');
      const methods = m.supportedGenerationMethods || [];
      if (/image/i.test(id) && methods.includes('generateContent') && !/^imagen/i.test(id)) {
        out.push({ id, label: m.displayName || id, description: m.description || '' });
      }
    }
    pageToken = json.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}
