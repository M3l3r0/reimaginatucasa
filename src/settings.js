// Ajustes persistidos en chrome.storage.local (la API key nunca se sincroniza).

export const DEFAULTS = {
  apiKey: '',
  enabled: true,
  model: 'gemini-3.1-flash-image',
  style: 'auto',
  customStyle: '',
  level: 'decor',
  notes: '',
  // 'detail' = automático solo en la ficha de un inmueble; 'all' = también en listados; 'off' = solo manual
  autoMode: 'detail',
  maxAutoPerPage: 15,
  dailyLimit: 150,
  concurrency: 2,
  imageSize: 'auto', // 'auto' | '1K' | '2K' | '4K'
  classify: true,
  classifierModel: 'gemini-flash-lite-latest',
  includeOutdoor: true,
  costPerImage: 0, // 0 = usar el estimado del modelo
  showStatusPill: true,
  apiBase: 'https://generativelanguage.googleapis.com/v1beta',
};

export const SETTING_KEYS = Object.keys(DEFAULTS);

export async function getSettings() {
  const stored = await chrome.storage.local.get(SETTING_KEYS);
  return { ...DEFAULTS, ...stored };
}

export async function saveSettings(patch) {
  const clean = {};
  for (const [k, v] of Object.entries(patch)) if (k in DEFAULTS) clean[k] = v;
  await chrome.storage.local.set(clean);
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function getStats() {
  const { stats } = await chrome.storage.local.get('stats');
  const s = stats || {};
  const day = today();
  return {
    day,
    today: s.day === day ? s.today || 0 : 0,
    todayCost: s.day === day ? s.todayCost || 0 : 0,
    total: s.total || 0,
    totalCost: s.totalCost || 0,
    cacheHits: s.cacheHits || 0,
  };
}

export async function bumpStats({ generated = 0, cost = 0, cacheHit = 0 }) {
  const s = await getStats();
  await chrome.storage.local.set({
    stats: {
      day: s.day,
      today: s.today + generated,
      todayCost: s.todayCost + cost,
      total: s.total + generated,
      totalCost: s.totalCost + cost,
      cacheHits: s.cacheHits + cacheHit,
    },
  });
}
