// Content script: detecta las fotos de Idealista, pide su versión decorada y la muestra
// con controles para comparar, alternar, regenerar y descargar.
(() => {
  if (window.__rtcLoaded) return;
  window.__rtcLoaded = true;

  const IMG_HOST_RE = /(^|\.)idealista\.(com|pt|it)$/i;
  const EXCLUDE_RE = /logo|icon|avatar|sprite|banner|badge|\.svg(\?|$)|\/static\/|staticmap|placeholder|blank\.gif/i;
  const DETAIL_RE = /\/(inmueble|imovel|immobile|obra-nueva|nuova-costruzione|empreendimento)\/\d+/i;
  const MIN_W = 220;
  const MIN_H = 150;

  // Errores que no se arreglan reintentando: paramos el modo automático en esta página.
  const STOP_CODES = ['BUDGET', 'QUOTA', 'CREDITS', 'BAD_KEY'];
  let settings = null;
  let budgetHit = false;
  let autoCount = 0;
  let lastPath = location.pathname;
  let globalView = 'decorated'; // vista preferida para las fotos ya decoradas

  /** @type {Map<HTMLImageElement, any>} */
  const recs = new Map();

  // ---------------------------------------------------------------------------
  // Mensajería con el service worker
  // ---------------------------------------------------------------------------
  async function send(msg) {
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch (e) {
      const dead = /context invalidated|Receiving end/i.test(e?.message || '');
      return {
        ok: false,
        code: dead ? 'RELOAD' : 'ERROR',
        error: dead ? 'La extensión se actualizó: recarga la página.' : e?.message || String(e),
      };
    }
  }

  async function loadSettings() {
    const res = await send({ type: 'getSettings' });
    if (res?.ok) settings = res.settings;
    return settings;
  }

  // ---------------------------------------------------------------------------
  // Detección de imágenes
  // ---------------------------------------------------------------------------
  const isDetailPage = () => DETAIL_RE.test(location.pathname);

  function srcOf(img) {
    return img.currentSrc || img.src || '';
  }

  function isCandidateUrl(url) {
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) return false;
    try {
      const u = new URL(url, location.href);
      return IMG_HOST_RE.test(u.hostname) && !EXCLUDE_RE.test(u.pathname);
    } catch {
      return false;
    }
  }

  function bigEnough(img) {
    const r = img.getBoundingClientRect();
    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    return r.width >= MIN_W && r.height >= MIN_H && (nw === 0 || (nw >= 200 && nh >= 130));
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const rec = recs.get(e.target);
        if (!rec) continue;
        rec.visible = e.isIntersecting;
        if (e.isIntersecting) maybeAuto(rec);
      }
      updatePill();
    },
    { rootMargin: '300px 0px', threshold: 0.01 }
  );

  function track(img) {
    if (recs.has(img) || img.closest?.('#rtc-root')) return;
    const src = srcOf(img);
    if (!isCandidateUrl(src)) return;
    const rec = {
      img,
      originalSrc: src,
      originalSrcAttr: img.getAttribute('src'),
      originalSrcset: img.getAttribute('srcset'),
      originalFit: null,
      sources: [],
      state: 'idle', // idle | working | done | skipped | error
      view: 'original',
      resultUrl: null,
      dataUrl: null,
      error: null,
      reason: null,
      visible: false,
      gen: 0,
      meta: {},
    };
    recs.set(img, rec);
    io.observe(img);
  }

  function untrack(img) {
    const rec = recs.get(img);
    if (!rec) return;
    if (rec.resultUrl) URL.revokeObjectURL(rec.resultUrl);
    io.unobserve(img);
    recs.delete(img);
  }

  function scan(root = document) {
    if (root.tagName === 'IMG') track(root);
    root.querySelectorAll?.('img').forEach(track);
  }

  // Un mismo <img> puede reutilizarse (carruseles): si cambia su src, es otra foto.
  function onSrcMutation(img) {
    const rec = recs.get(img);
    if (!rec) return track(img);
    if (rec.applying) return;
    const now = img.getAttribute('src');
    if (rec.view === 'decorated' && (now === rec.resultUrl || now === rec.dataUrl)) return;
    const cur = srcOf(img);
    if (now === rec.originalSrcAttr || cur === rec.originalSrc) return;
    // La página cambió la foto: olvidamos el registro y volvemos a evaluarla.
    rec.gen++;
    untrack(img);
    img.classList.remove('rtc-working', 'rtc-decorated');
    setTimeout(() => track(img), 0);
  }

  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'childList') {
        m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n));
        m.removedNodes.forEach((n) => {
          if (n.nodeType !== 1) return;
          if (n.tagName === 'IMG') untrackLater(n);
          else n.querySelectorAll?.('img').forEach(untrackLater);
        });
      } else if (m.type === 'attributes' && m.target.tagName === 'IMG') {
        onSrcMutation(m.target);
      }
    }
  });

  function untrackLater(img) {
    // Si solo se movió en el DOM (carruseles), seguirá conectado.
    setTimeout(() => !img.isConnected && untrack(img), 1000);
  }

  // Las imágenes lazy se cargan tarde: re-evaluamos al terminar de cargar.
  document.addEventListener(
    'load',
    (e) => {
      const t = e.target;
      if (t?.tagName === 'IMG') {
        track(t);
        const rec = recs.get(t);
        if (rec && rec.visible) maybeAuto(rec);
      }
    },
    true
  );

  // ---------------------------------------------------------------------------
  // Mostrar original / decorada
  // ---------------------------------------------------------------------------
  function picture(img) {
    return img.parentElement?.tagName === 'PICTURE' ? img.parentElement : null;
  }

  function withApplying(rec, fn) {
    rec.applying = true;
    try {
      fn();
    } finally {
      // Las mutaciones se entregan en microtareas: liberamos el flag después.
      setTimeout(() => (rec.applying = false), 0);
    }
  }

  function showDecorated(rec) {
    if (!rec.resultUrl) return;
    const { img } = rec;
    withApplying(rec, () => {
      const pic = picture(img);
      if (pic && !rec.sources.length) {
        rec.sources = [...pic.querySelectorAll('source')].map((el) => ({ el, srcset: el.getAttribute('srcset') }));
      }
      rec.sources.forEach(({ el }) => el.setAttribute('srcset', rec.resultUrl));
      if (img.hasAttribute('srcset')) img.removeAttribute('srcset');
      if (rec.originalFit == null) {
        rec.originalFit = img.style.objectFit || '';
        if (getComputedStyle(img).objectFit === 'fill') img.style.objectFit = 'cover';
      }
      img.src = rec.resultUrl;
      img.classList.add('rtc-decorated');
    });
    rec.view = 'decorated';
  }

  function showOriginal(rec) {
    const { img } = rec;
    withApplying(rec, () => {
      rec.sources.forEach(({ el, srcset }) => (srcset == null ? el.removeAttribute('srcset') : el.setAttribute('srcset', srcset)));
      if (rec.originalSrcset != null) img.setAttribute('srcset', rec.originalSrcset);
      if (rec.originalSrcAttr != null) img.setAttribute('src', rec.originalSrcAttr);
      else img.src = rec.originalSrc;
      if (rec.originalFit != null) {
        img.style.objectFit = rec.originalFit;
        rec.originalFit = null;
      }
      img.classList.remove('rtc-decorated');
    });
    rec.view = 'original';
  }

  function b64ToBlob(b64, mime) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function setResult(rec, data, mime) {
    if (rec.resultUrl) URL.revokeObjectURL(rec.resultUrl);
    rec.dataUrl = `data:${mime};base64,${data}`;
    rec.resultUrl = URL.createObjectURL(b64ToBlob(data, mime));
    // Si la CSP de la página bloquease blob:, recurrimos a data:
    const probe = new Image();
    probe.onerror = () => {
      rec.resultUrl = rec.dataUrl;
      if (rec.view === 'decorated') showDecorated(rec);
    };
    probe.src = rec.resultUrl;
  }

  // ---------------------------------------------------------------------------
  // Petición de transformación
  // ---------------------------------------------------------------------------
  function autoAllowed() {
    if (!settings?.enabled || !settings.apiKey || budgetHit) return false;
    if (settings.autoMode === 'all') return true;
    return settings.autoMode === 'detail' && isDetailPage();
  }

  function maybeAuto(rec) {
    if (rec.state !== 'idle' || !autoAllowed()) return;
    if (!rec.img.complete || !bigEnough(rec.img)) return;
    if (autoCount >= (Number(settings.maxAutoPerPage) || 0)) return;
    if (isDetailPage() && linksToOtherListing(rec.img)) return; // fotos de 'viviendas similares'
    autoCount++;
    request(rec, { auto: true });
  }

  function listingId(href) {
    const m = /\/(?:inmueble|imovel|immobile|obra-nueva|nuova-costruzione|empreendimento)\/(\d+)/i.exec(href || '');
    return m ? m[1] : null;
  }

  function linksToOtherListing(img) {
    const a = img.closest('a[href]');
    const other = a && listingId(a.getAttribute('href'));
    return !!other && other !== listingId(location.pathname);
  }

  async function grabImageData(rec) {
    // Plan B si el service worker no pudo descargar la foto: la pedimos desde la página.
    try {
      const res = await fetch(rec.originalSrc, { credentials: 'omit' });
      if (res.ok) {
        const blob = await res.blob();
        return { data: await blobToB64(blob), mime: blob.type || 'image/jpeg' };
      }
    } catch {}
    try {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.src = rec.originalSrc;
      await im.decode();
      const c = document.createElement('canvas');
      c.width = im.naturalWidth;
      c.height = im.naturalHeight;
      c.getContext('2d').drawImage(im, 0, 0);
      return { data: c.toDataURL('image/jpeg', 0.92).split(',')[1], mime: 'image/jpeg' };
    } catch {}
    return null;
  }

  function blobToB64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1]);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  async function request(rec, { auto = false, force = false, forceProcess = false } = {}) {
    if (!settings?.apiKey) {
      rec.state = 'error';
      rec.error = 'Falta tu API key de Google.';
      rec.code = 'NO_KEY';
      refreshUI(rec);
      return;
    }
    const gen = rec.gen;
    rec.state = 'working';
    rec.error = null;
    rec.img.classList.add('rtc-working');
    refreshUI(rec);

    const base = { type: 'transform', url: rec.originalSrc, force, forceProcess, manual: !auto, pageUrl: location.href };
    let res = await send(base);
    if (res && !res.ok && res.code === 'FETCH_FAILED') {
      const d = await grabImageData(rec);
      if (d) res = await send({ ...base, imageData: d.data, mime: d.mime });
    }
    if (gen !== rec.gen || !recs.has(rec.img)) return; // la foto cambió mientras tanto

    rec.img.classList.remove('rtc-working');
    if (!res) res = { ok: false, error: 'Sin respuesta de la extensión.' };
    if (res.ok && res.skipped) {
      rec.state = 'skipped';
      rec.reason = res.reason;
    } else if (res.ok) {
      setResult(rec, res.data, res.mime);
      rec.state = 'done';
      rec.meta = { cached: res.cached, model: res.model, room: res.room };
      if (globalView === 'decorated') showDecorated(rec);
    } else {
      rec.state = 'error';
      rec.error = res.error;
      rec.code = res.code;
      if (STOP_CODES.includes(res.code)) budgetHit = true; // deja de lanzar peticiones automáticas
    }
    refreshUI(rec);
  }

  function resetAll() {
    for (const rec of recs.values()) {
      rec.gen++;
      if (rec.view === 'decorated') showOriginal(rec);
      if (rec.resultUrl) URL.revokeObjectURL(rec.resultUrl);
      Object.assign(rec, { state: 'idle', resultUrl: null, dataUrl: null, error: null, reason: null });
      rec.img.classList.remove('rtc-working', 'rtc-decorated');
    }
    autoCount = 0;
    budgetHit = false;
    for (const rec of recs.values()) if (rec.visible) maybeAuto(rec);
    hideChip();
    updatePill();
  }

  function setGlobalView(view) {
    globalView = view;
    for (const rec of recs.values()) {
      if (rec.state !== 'done') continue;
      view === 'decorated' ? showDecorated(rec) : showOriginal(rec);
    }
    refreshUI();
  }

  function processVisible() {
    budgetHit = false;
    for (const rec of recs.values()) {
      if (rec.visible && (rec.state === 'idle' || rec.state === 'error') && rec.img.complete && bigEnough(rec.img)) {
        request(rec, { auto: false });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // UI (Shadow DOM para no chocar con los estilos de Idealista)
  // ---------------------------------------------------------------------------
  const host = document.createElement('div');
  host.id = 'rtc-root';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>${UI_CSS()}</style>
    <div class="chip" hidden></div>
    <div class="pill" hidden></div>
    <div class="badges"></div>
    <div class="modal" hidden></div>`;
  const chip = shadow.querySelector('.chip');
  const pill = shadow.querySelector('.pill');
  const badges = shadow.querySelector('.badges');
  const modal = shadow.querySelector('.modal');
  let chipRec = null;
  let hideTimer = null;
  let pillCollapsed = false;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function chipHTML(rec) {
    switch (rec.state) {
      case 'working':
        return `<span class="spin"></span><span>Decorando…</span>`;
      case 'done':
        return `
          <button data-a="toggle" class="main">${rec.view === 'decorated' ? '👁 Ver original' : '✨ Ver decorada'}</button>
          <button data-a="compare" title="Comparar antes / después">⇆</button>
          <button data-a="regen" title="Generar otra versión">↻</button>
          <button data-a="download" title="Descargar">⬇</button>`;
      case 'skipped':
        return `<span class="muted">${esc(rec.reason || 'Omitida')}</span>
          <button data-a="forceProcess" class="main">✨ Decorar igualmente</button>`;
      case 'error':
        return `<span class="err" title="${esc(rec.error)}">⚠ ${esc(shorten(rec.error, 70))}</span>
          ${rec.code === 'CREDITS' || rec.code === 'QUOTA' ? '<button data-a="billing" class="main">Recargar saldo</button>' : rec.code === 'NO_KEY' || rec.code === 'BAD_KEY' ? '<button data-a="options" class="main">Opciones</button>' : '<button data-a="retry" class="main">Reintentar</button>'}`;
      default:
        return `<button data-a="go" class="main">✨ Reimaginar</button>`;
    }
  }

  function shorten(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  function positionChip() {
    if (!chipRec) return;
    const r = chipRec.img.getBoundingClientRect();
    if (r.width < MIN_W || r.bottom < 0 || r.top > innerHeight) return hideChip();
    const top = Math.max(8, Math.min(innerHeight - 48, r.top + 10));
    const left = Math.max(8, Math.min(innerWidth - chip.offsetWidth - 8, r.left + 10));
    chip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  function showChip(rec) {
    clearTimeout(hideTimer);
    if (chipRec !== rec || chip.hidden) {
      chipRec = rec;
      chip.innerHTML = chipHTML(rec);
      chip.hidden = false;
    }
    positionChip();
  }

  function hideChip() {
    chip.hidden = true;
    chipRec = null;
  }

  function refreshUI(rec) {
    if (chipRec && (!rec || rec === chipRec)) {
      chip.innerHTML = chipHTML(chipRec);
      positionChip();
    }
    renderBadges();
    updatePill();
  }

  chip.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    e.preventDefault();
    e.stopPropagation();
    if (!btn || !chipRec) return;
    const rec = chipRec;
    switch (btn.dataset.a) {
      case 'go':
      case 'retry':
        request(rec, { auto: false });
        break;
      case 'forceProcess':
        request(rec, { auto: false, forceProcess: true });
        break;
      case 'regen':
        request(rec, { auto: false, force: true, forceProcess: true });
        break;
      case 'toggle':
        rec.view === 'decorated' ? showOriginal(rec) : showDecorated(rec);
        refreshUI(rec);
        break;
      case 'compare':
        openCompare(rec);
        break;
      case 'download':
        download(rec);
        break;
      case 'options':
        send({ type: 'openOptions' });
        break;
      case 'billing':
        window.open('https://aistudio.google.com/', '_blank', 'noopener');
        break;
    }
  });
  // Evita que el clic atraviese y abra la galería de Idealista.
  ['pointerdown', 'mousedown', 'mouseup'].forEach((t) => chip.addEventListener(t, (e) => e.stopPropagation()));
  chip.addEventListener('pointerenter', () => clearTimeout(hideTimer));

  // Detección de hover por coordenadas: Idealista suele tapar las fotos con capas/enlaces.
  let rafPending = false;
  let lastPt = null;
  document.addEventListener(
    'pointermove',
    (e) => {
      lastPt = { x: e.clientX, y: e.clientY, path: e.composedPath()[0] };
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        hoverCheck();
      });
    },
    { passive: true }
  );

  function recAtPoint(x, y) {
    let best = null;
    let bestArea = Infinity;
    for (const rec of recs.values()) {
      if (!rec.visible) continue;
      const r = rec.img.getBoundingClientRect();
      if (r.width < MIN_W || r.height < MIN_H) continue;
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        const area = r.width * r.height;
        if (area < bestArea) {
          bestArea = area;
          best = rec;
        }
      }
    }
    return best;
  }

  function hoverCheck() {
    if (!lastPt || !settings?.enabled) return;
    if (lastPt.path === host || host.contains(lastPt.path)) return; // sobre nuestra propia UI
    const rec = recAtPoint(lastPt.x, lastPt.y);
    if (rec) showChip(rec);
    else {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hideChip, 400);
    }
  }

  addEventListener('scroll', () => {
    positionChip();
    renderBadges();
  }, { passive: true, capture: true });
  addEventListener('resize', () => {
    positionChip();
    renderBadges();
  });

  // Marcas "Decorando…" persistentes sobre cada foto en proceso.
  let badgeLoop = 0;
  function renderBadges() {
    const working = [...recs.values()].filter((r) => r.state === 'working' && r.visible && r !== chipRec);
    badges.innerHTML = '';
    for (const rec of working) {
      const r = rec.img.getBoundingClientRect();
      if (r.width < MIN_W || r.bottom < 0 || r.top > innerHeight) continue;
      const b = document.createElement('div');
      b.className = 'badge';
      b.innerHTML = '<span class="spin"></span>Decorando…';
      b.style.transform = `translate(${Math.round(r.left + 10)}px, ${Math.round(Math.max(8, r.top + 10))}px)`;
      badges.appendChild(b);
    }
    cancelAnimationFrame(badgeLoop);
    // Los carruseles se mueven sin hacer scroll: seguimos actualizando mientras haya trabajo.
    if (working.length) badgeLoop = requestAnimationFrame(() => setTimeout(renderBadges, 250));
  }

  function counts() {
    let done = 0, working = 0, skipped = 0, errors = 0, eligible = 0;
    for (const r of recs.values()) {
      if (r.state === 'done') done++;
      else if (r.state === 'working') working++;
      else if (r.state === 'skipped') skipped++;
      else if (r.state === 'error') errors++;
      if (r.visible && bigEnough(r.img)) eligible++;
    }
    return { done, working, skipped, errors, eligible, total: recs.size };
  }

  function updatePill() {
    if (!settings || !settings.showStatusPill || !settings.enabled) {
      pill.hidden = true;
      return;
    }
    const c = counts();
    const needKey = !settings.apiKey;
    const active = c.done + c.working + c.errors + c.skipped > 0;
    if (!needKey && !active && !(isDetailPage() && c.eligible)) {
      pill.hidden = true;
      return;
    }
    pill.hidden = false;
    pill.classList.toggle('collapsed', pillCollapsed);
    if (pillCollapsed) {
      pill.innerHTML = `<button data-p="expand" title="Reimagina tu casa">✨${c.working ? `<span class="spin"></span>` : ''}</button>`;
      return;
    }
    let body;
    if (needKey) {
      body = `<span>Añade tu API key de Google para empezar</span><button data-p="options" class="main">Configurar</button>`;
    } else {
      const parts = [];
      if (c.done) parts.push(`<b>${c.done}</b> decoradas`);
      if (c.working) parts.push(`<span class="spin"></span><b>${c.working}</b> en proceso`);
      if (c.skipped) parts.push(`${c.skipped} omitidas`);
      if (c.errors) parts.push(`<span class="err">${c.errors} con error</span>`);
      if (!parts.length) parts.push(settings.autoMode === 'off' || !autoAllowed() ? 'Pasa el ratón por una foto' : 'Preparando…');
      body = `<span class="stat">${parts.join(' · ')}</span>
        ${c.done ? `<div class="seg">
          <button data-p="original" class="${globalView === 'original' ? 'on' : ''}">Original</button>
          <button data-p="decorated" class="${globalView === 'decorated' ? 'on' : ''}">Decorada</button>
        </div>` : ''}
        <button data-p="visible" title="Decorar todas las fotos visibles">✨ Visibles</button>`;
    }
    pill.innerHTML = `<span class="logo">✨</span>${body}<button data-p="collapse" class="x" title="Minimizar">–</button>`;
  }

  pill.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    e.stopPropagation();
    const a = btn.dataset.p;
    if (a === 'original' || a === 'decorated') setGlobalView(a);
    else if (a === 'visible') processVisible();
    else if (a === 'options') send({ type: 'openOptions' });
    else if (a === 'collapse') pillCollapsed = true;
    else if (a === 'expand') pillCollapsed = false;
    updatePill();
  });

  // ---------- Comparador antes / después ----------
  function openCompare(rec) {
    const before = rec.originalSrc;
    const after = rec.resultUrl;
    modal.innerHTML = `
      <div class="backdrop"></div>
      <div class="dialog" role="dialog" aria-label="Comparar antes y después">
        <div class="cmp">
          <img class="after" src="${esc(after)}" alt="Decorada">
          <img class="before" src="${esc(before)}" alt="Original">
          <div class="handle"><span>⇆</span></div>
          <span class="tag l">Antes</span><span class="tag r">Después</span>
        </div>
        <div class="bar">
          <span class="muted">${esc(rec.meta.room || '')}${rec.meta.model ? ' · ' + esc(rec.meta.model) : ''}${rec.meta.cached ? ' · caché' : ''}</span>
          <span class="grow"></span>
          <button data-m="regen">↻ Otra versión</button>
          <button data-m="download">⬇ Descargar</button>
          <button data-m="close" class="main">Cerrar</button>
        </div>
      </div>`;
    modal.hidden = false;
    const cmp = modal.querySelector('.cmp');
    const beforeImg = modal.querySelector('.before');
    const handle = modal.querySelector('.handle');
    const setPos = (p) => {
      p = Math.max(0, Math.min(100, p));
      beforeImg.style.clipPath = `inset(0 ${100 - p}% 0 0)`;
      handle.style.left = `${p}%`;
    };
    setPos(50);
    const afterImg = modal.querySelector('.after');
    const fitRatio = () => {
      if (!afterImg.naturalWidth) return;
      cmp.style.aspectRatio = `${afterImg.naturalWidth} / ${afterImg.naturalHeight}`;
      cmp.style.setProperty('--r', String(afterImg.naturalWidth / afterImg.naturalHeight));
    };
    afterImg.complete ? fitRatio() : afterImg.addEventListener('load', fitRatio, { once: true });
    let drag = false;
    const move = (e) => {
      const r = cmp.getBoundingClientRect();
      setPos(((e.clientX - r.left) / r.width) * 100);
    };
    cmp.addEventListener('pointerdown', (e) => {
      drag = true;
      cmp.setPointerCapture(e.pointerId);
      move(e);
    });
    cmp.addEventListener('pointermove', (e) => drag && move(e));
    cmp.addEventListener('pointerup', () => (drag = false));
    modal.onclick = (e) => {
      const a = e.target.closest('[data-m]')?.dataset.m || (e.target.classList.contains('backdrop') ? 'close' : null);
      if (a === 'close') closeCompare();
      if (a === 'download') download(rec);
      if (a === 'regen') {
        closeCompare();
        request(rec, { auto: false, force: true, forceProcess: true });
      }
    };
  }
  function closeCompare() {
    modal.hidden = true;
    modal.innerHTML = '';
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeCompare();
  });

  function download(rec) {
    if (!rec.resultUrl) return;
    const a = document.createElement('a');
    const ext = /png/.test(rec.dataUrl || '') ? 'png' : 'jpg';
    const id = (location.pathname.match(/\d{5,}/) || ['idealista'])[0];
    a.href = rec.resultUrl;
    a.download = `reimaginada-${id}-${Date.now().toString(36)}.${ext}`;
    shadow.appendChild(a);
    a.click();
    a.remove();
  }

  // ---------------------------------------------------------------------------
  // Mensajes desde el popup / atajo de teclado
  // ---------------------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    switch (msg?.type) {
      case 'status':
        sendResponse({ ok: true, ...counts(), isDetail: isDetailPage(), view: globalView });
        break;
      case 'processVisible':
        processVisible();
        sendResponse({ ok: true });
        break;
      case 'setView':
        setGlobalView(msg.view);
        sendResponse({ ok: true });
        break;
      case 'toggleAll':
        setGlobalView(globalView === 'decorated' ? 'original' : 'decorated');
        sendResponse({ ok: true, view: globalView });
        break;
      default:
        return false;
    }
    return false;
  });

  // Si cambian el estilo / nivel / modelo / notas, regeneramos (con caché por combinación).
  const RESET_KEYS = ['style', 'customStyle', 'level', 'notes', 'model', 'imageSize', 'includeOutdoor', 'classify'];
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    const keys = Object.keys(changes);
    if (!keys.some((k) => k !== 'stats' && k !== 'resolvedModels')) return;
    const prevEnabled = settings?.enabled;
    await loadSettings();
    if (keys.some((k) => RESET_KEYS.includes(k))) resetAll();
    else if (changes.enabled && prevEnabled && !settings.enabled) {
      setGlobalView('original');
      hideChip();
    } else if (changes.enabled && settings.enabled) {
      setGlobalView('decorated');
      for (const rec of recs.values()) if (rec.visible) maybeAuto(rec);
    } else if (changes.apiKey || changes.autoMode || changes.maxAutoPerPage || changes.dailyLimit) {
      budgetHit = false;
      for (const rec of recs.values()) {
        if (rec.state === 'error' && (rec.code === 'NO_KEY' || STOP_CODES.includes(rec.code))) rec.state = 'idle';
        if (rec.visible) maybeAuto(rec);
      }
    }
    updatePill();
  });

  // Navegación SPA (por si Idealista cambia de URL sin recargar).
  setInterval(() => {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      autoCount = 0;
      for (const rec of recs.values()) if (rec.visible) maybeAuto(rec);
      updatePill();
    }
  }, 1000);

  // ---------------------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------------------
  (async () => {
    await loadSettings();
    document.documentElement.appendChild(host);
    scan();
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
    updatePill();
  })();

  function UI_CSS() {
    return `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
    [hidden] { display: none !important; }
    .chip, .pill, .badge {
      position: fixed; z-index: 2147483646; display: flex; align-items: center; gap: 6px;
      background: rgba(22, 20, 18, .82); color: #fff; backdrop-filter: blur(10px) saturate(1.4);
      -webkit-backdrop-filter: blur(10px) saturate(1.4);
      border: 1px solid rgba(255,255,255,.14); box-shadow: 0 6px 24px rgba(0,0,0,.28);
      font-size: 13px; line-height: 1; letter-spacing: .01em;
    }
    .chip { top: 0; left: 0; padding: 5px; border-radius: 999px; max-width: min(520px, calc(100vw - 16px)); }
    .chip > span { padding: 0 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .badge { top: 0; left: 0; padding: 7px 11px; border-radius: 999px; pointer-events: none; }
    .pill { right: 16px; bottom: 16px; padding: 6px 6px 6px 12px; border-radius: 999px; max-width: calc(100vw - 32px); flex-wrap: wrap; }
    .pill.collapsed { padding: 4px; }
    .pill .logo { font-size: 15px; }
    .pill .stat { white-space: nowrap; }
    button {
      appearance: none; border: 0; cursor: pointer; color: #fff; background: rgba(255,255,255,.12);
      border-radius: 999px; padding: 7px 11px; font-size: 13px; line-height: 1; white-space: nowrap;
      transition: background .15s, transform .1s;
    }
    button:hover { background: rgba(255,255,255,.24); }
    button:active { transform: scale(.96); }
    button.main { background: linear-gradient(135deg, #ff7a59, #ff4d6d); font-weight: 600; }
    button.main:hover { filter: brightness(1.08); }
    button.x { background: transparent; opacity: .7; padding: 7px 9px; }
    .seg { display: inline-flex; background: rgba(255,255,255,.08); border-radius: 999px; padding: 2px; }
    .seg button { background: transparent; padding: 6px 10px; }
    .seg button.on { background: #fff; color: #1b1917; font-weight: 600; }
    .muted { opacity: .75; }
    .err { color: #ffb4a8; }
    .spin {
      width: 13px; height: 13px; border-radius: 50%; display: inline-block; flex: none; padding: 0 !important;
      border: 2px solid rgba(255,255,255,.3); border-top-color: #fff; animation: spin .8s linear infinite; margin-right: 4px;
      vertical-align: -2px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .modal { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; }
    .backdrop { position: absolute; inset: 0; background: rgba(10,10,10,.78); }
    .dialog { position: relative; width: min(1200px, 94vw); display: flex; flex-direction: column; gap: 10px; }
    .cmp { position: relative; width: min(100%, calc(80vh * var(--r, 1.333))); margin: 0 auto; aspect-ratio: 4 / 3; border-radius: 14px; overflow: hidden;
      background: #111; cursor: ew-resize; touch-action: none; user-select: none; }
    .cmp img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
    .handle { position: absolute; top: 0; bottom: 0; width: 2px; background: #fff; transform: translateX(-1px); pointer-events: none; }
    .handle span { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 38px; height: 38px;
      border-radius: 50%; background: #fff; color: #222; display: grid; place-items: center; font-size: 16px; box-shadow: 0 2px 10px rgba(0,0,0,.4); }
    .tag { position: absolute; top: 12px; padding: 6px 10px; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; font-size: 12px; pointer-events: none; }
    .tag.l { left: 12px; } .tag.r { right: 12px; }
    .bar { display: flex; align-items: center; gap: 8px; color: #fff; font-size: 13px; }
    .bar .grow { flex: 1; }
    `;
  }
})();
