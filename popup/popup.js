import { STYLES, LEVELS, levelById } from '../src/styles.js';
import { getSettings, saveSettings } from '../src/settings.js';

const $ = (s) => document.querySelector(s);
let settings = await getSettings();
let tabId = null;

function renderStyles() {
  const box = $('#styles');
  box.innerHTML = '';
  for (const st of STYLES) {
    const b = document.createElement('button');
    b.className = 'style';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(settings.style === st.id));
    b.dataset.id = st.id;
    b.innerHTML = `<span class="sw">${st.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span>${st.emoji} ${st.name}</span>`;
    b.onclick = async () => {
      settings.style = st.id;
      await saveSettings({ style: st.id });
      renderStyles();
    };
    box.appendChild(b);
  }
  const custom = $('#customStyle');
  custom.hidden = settings.style !== 'custom';
  custom.value = settings.customStyle || '';
}

function renderLevels() {
  const box = $('#levels');
  box.innerHTML = '';
  for (const lv of LEVELS) {
    const b = document.createElement('button');
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(settings.level === lv.id));
    b.textContent = lv.name;
    b.onclick = async () => {
      settings.level = lv.id;
      await saveSettings({ level: lv.id });
      renderLevels();
    };
    box.appendChild(b);
  }
  $('#levelHint').textContent = levelById(settings.level).hint;
}

let customTimer;
$('#customStyle').addEventListener('input', (e) => {
  clearTimeout(customTimer);
  customTimer = setTimeout(() => saveSettings({ customStyle: e.target.value.trim() }), 700);
});

$('#enabled').checked = settings.enabled;
$('#enabled').onchange = (e) => saveSettings({ enabled: e.target.checked });
$('#autoMode').value = settings.autoMode;
$('#autoMode').onchange = (e) => saveSettings({ autoMode: e.target.value });
$('#openOptions').onclick = (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
};

$('#keyBox').hidden = !!settings.apiKey;
$('#saveKey').onclick = async () => {
  const k = $('#quickKey').value.trim();
  if (!k) return;
  await saveSettings({ apiKey: k });
  settings.apiKey = k;
  $('#keyBox').hidden = true;
};

async function refreshStats() {
  const res = await chrome.runtime.sendMessage({ type: 'getStats' });
  if (!res?.ok) return;
  const s = res.stats;
  $('#stats').textContent = `Hoy: ${s.today} imágenes · ~$${s.todayCost.toFixed(2)}${s.cacheHits ? ` · ${s.cacheHits} desde caché` : ''}`;
}

async function refreshPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  let st = null;
  try {
    st = tabId != null ? await chrome.tabs.sendMessage(tabId, { type: 'status' }) : null;
  } catch {}
  if (!st?.ok) {
    $('#pageActions').hidden = true;
    $('#pageInfo').textContent = 'Abre una vivienda en Idealista';
    $('#pageStatus').textContent = '';
    return;
  }
  $('#pageActions').hidden = false;
  $('#pageInfo').textContent = st.isDetail ? 'Ficha de inmueble' : 'Listado de Idealista';
  const bits = [];
  if (st.done) bits.push(`${st.done} decoradas`);
  if (st.working) bits.push(`${st.working} en proceso`);
  if (st.skipped) bits.push(`${st.skipped} omitidas`);
  if (st.errors) bits.push(`${st.errors} con error`);
  $('#pageStatus').textContent = bits.join(' · ');
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === st.view));
}

$('#processVisible').onclick = async () => {
  if (tabId != null) await chrome.tabs.sendMessage(tabId, { type: 'processVisible' }).catch(() => {});
  setTimeout(refreshPage, 300);
};
document.querySelectorAll('[data-view]').forEach((b) => {
  b.onclick = async () => {
    if (tabId != null) await chrome.tabs.sendMessage(tabId, { type: 'setView', view: b.dataset.view }).catch(() => {});
    refreshPage();
  };
});

renderStyles();
renderLevels();
refreshStats();
refreshPage();
setInterval(() => {
  refreshStats();
  refreshPage();
}, 2000);
