// Caché local (IndexedDB) de imágenes generadas y clasificaciones,
// para no pagar dos veces por la misma foto.

const DB_NAME = 'reimagina-tu-casa';
const DB_VERSION = 1;
const MAX_RESULTS = 600;

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('results')) {
          d.createObjectStore('results', { keyPath: 'key' }).createIndex('createdAt', 'createdAt');
        }
        if (!d.objectStoreNames.contains('classes')) d.createObjectStore('classes', { keyPath: 'url' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(store, mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(store, mode);
        const s = t.objectStore(store);
        let out;
        Promise.resolve(fn(s)).then((v) => (out = v));
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

const reqP = (r) => new Promise((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))));

export async function getResult(key) {
  return tx('results', 'readonly', (s) => reqP(s.get(key)));
}

export async function putResult(entry) {
  await tx('results', 'readwrite', (s) => s.put({ ...entry, createdAt: Date.now() }));
  prune().catch(() => {});
}

async function prune() {
  const count = await tx('results', 'readonly', (s) => reqP(s.count()));
  if (count <= MAX_RESULTS) return;
  let toDelete = count - MAX_RESULTS;
  await tx('results', 'readwrite', (s) => {
    const cur = s.index('createdAt').openCursor();
    cur.onsuccess = () => {
      const c = cur.result;
      if (c && toDelete-- > 0) {
        c.delete();
        c.continue();
      }
    };
  });
}

export async function getClass(url) {
  return (await tx('classes', 'readonly', (s) => reqP(s.get(url))))?.cls;
}

export async function putClass(url, cls) {
  await tx('classes', 'readwrite', (s) => s.put({ url, cls }));
}

export async function cacheInfo() {
  const results = await tx('results', 'readonly', (s) => reqP(s.count()));
  let bytes = 0;
  try {
    const est = await navigator.storage.estimate();
    bytes = est.usage || 0;
  } catch {}
  return { results, bytes };
}

export async function clearCache() {
  await tx('results', 'readwrite', (s) => s.clear());
  await tx('classes', 'readwrite', (s) => s.clear());
}
