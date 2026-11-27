import { DEFAULTS, getSettings, saveSettings, getStats } from '../src/settings.js';
import { KNOWN_MODELS, modelInfo } from '../src/styles.js';
import { buildPrompt } from '../src/prompts.js';

const $ = (s) => document.querySelector(s);
let settings = await getSettings();

const FIELDS = {
  apiKey: 'text',
  imageSize: 'text',
  costPerImage: 'number',
  notes: 'text',
  includeOutdoor: 'bool',
  classify: 'bool',
  classifierModel: 'text',
  autoMode: 'text',
  maxAutoPerPage: 'number',
  dailyLimit: 'number',
  concurrency: 'number',
  showStatusPill: 'bool',
  apiBase: 'text',
};

function toast(text = 'Guardado ✓') {
  const el = $('#saved');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 1400);
}

function fillModels(extra = []) {
  const sel = $('#model');
  const seen = new Set();
  sel.innerHTML = '';
  const add = (id, label) => {
    if (seen.has(id)) return;
    seen.add(id);
    const o = document.createElement('option');
    o.value = id;
    o.textContent = label === id ? id : `${label}`;
    sel.appendChild(o);
  };
  KNOWN_MODELS.forEach((m) => add(m.id, m.label));
  extra.forEach((m) => add(m.id, `${m.label} (${m.id})`));
  if (!seen.has(settings.model)) add(settings.model, settings.model);
  sel.value = settings.model;
}

function load() {
  for (const [k, type] of Object.entries(FIELDS)) {
    const el = $('#' + k);
    if (type === 'bool') el.checked = !!settings[k];
    else if (k === 'costPerImage') el.value = settings[k] > 0 ? settings[k] : '';
    else el.value = settings[k] ?? '';
  }
  $('#costPerImage').placeholder = `auto (~${modelInfo(settings.model).cost})`;
  fillModels();
  preview();
}

function readField(k) {
  const el = $('#' + k);
  const type = FIELDS[k];
  if (type === 'bool') return el.checked;
  if (type === 'number') {
    const n = Number(el.value);
    return el.value === '' || Number.isNaN(n) ? (k === 'costPerImage' ? 0 : DEFAULTS[k]) : n;
  }
  const v = el.value.trim();
  return v || (k === 'apiKey' || k === 'notes' ? '' : DEFAULTS[k]);
}

for (const k of Object.keys(FIELDS)) {
  const el = $('#' + k);
  const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
  let t;
  el.addEventListener(ev, () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      settings[k] = readField(k);
      await saveSettings({ [k]: settings[k] });
      toast();
      preview();
    }, ev === 'input' ? 600 : 0);
  });
}

$('#model').addEventListener('change', async (e) => {
  settings.model = e.target.value;
  await saveSettings({ model: settings.model });
  $('#costPerImage').placeholder = `auto (~${modelInfo(settings.model).cost})`;
  toast();
});

$('#toggleKey').onclick = () => {
  const el = $('#apiKey');
  el.type = el.type === 'password' ? 'text' : 'password';
};

async function detect(showResult) {
  const out = $('#keyResult');
  const key = $('#apiKey').value.trim();
  if (!key) {
    out.className = 'result bad';
    out.textContent = 'Introduce la clave primero.';
    return null;
  }
  out.className = 'result';
  out.textContent = 'Consultando a Google…';
  const res = await chrome.runtime.sendMessage({ type: 'listModels', apiKey: key });
  if (!res?.ok) {
    out.className = 'result bad';
    out.textContent = `✗ ${res?.error || 'Error desconocido'}`;
    return null;
  }
  if (showResult) {
    const ids = res.models.map((m) => m.id);
    const has = ids.includes(settings.model);
    out.className = 'result ok';
    out.textContent = `✓ Clave válida. ${res.models.length} modelos de imagen disponibles${has ? ` (incluido ${settings.model})` : ids.length ? `. Ojo: ${settings.model} no aparece; elige uno de la lista.` : ''}.`;
  }
  return res.models;
}

$('#testKey').onclick = async (e) => {
  e.target.disabled = true;
  settings.apiKey = $('#apiKey').value.trim();
  await saveSettings({ apiKey: settings.apiKey });
  const models = await detect(true);
  if (models) fillModels(models);
  e.target.disabled = false;
};

$('#detectModels').onclick = async (e) => {
  e.target.disabled = true;
  const models = await detect(false);
  if (models) {
    fillModels(models);
    $('#keyResult').className = 'result ok';
    $('#keyResult').textContent = `✓ ${models.length} modelos de imagen encontrados: ${models.map((m) => m.id).join(', ')}`;
  }
  e.target.disabled = false;
};

$('#clearCache').onclick = async () => {
  if (!confirm('¿Borrar todas las imágenes generadas guardadas en caché?')) return;
  await chrome.runtime.sendMessage({ type: 'clearCache' });
  refreshInfo();
  toast('Caché vaciada');
};

function preview() {
  $('#promptPreview').value = buildPrompt(settings, { kind: 'interior', room: 'living room', empty: false });
}

async function refreshInfo() {
  const res = await chrome.runtime.sendMessage({ type: 'getStats' });
  if (!res?.ok) return;
  const mb = (res.cache.bytes / 1048576).toFixed(1);
  $('#cacheInfo').textContent = `${res.cache.results} imágenes guardadas · ${mb} MB`;
  const s = res.stats;
  $('#statsLine').textContent = `Hoy: ${s.today} imágenes (~$${s.todayCost.toFixed(2)}). Total: ${s.total} imágenes (~$${s.totalCost.toFixed(2)}). Reutilizadas de caché: ${s.cacheHits}.`;
}

chrome.storage.onChanged.addListener(async (changes) => {
  if (changes.style || changes.level || changes.customStyle) {
    settings = await getSettings();
    preview();
  }
  if (changes.stats) refreshInfo();
});

load();
refreshInfo();
