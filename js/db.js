// طبقة IndexedDB — كل البيانات والصور محليًا وتعمل بدون إنترنت
const DB_NAME = 'tire-inventory';
const DB_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) {
        const s = db.createObjectStore('items', { keyPath: 'id' });
        s.createIndex('code', 'code', { unique: false });
        s.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('batches')) {
        const s = db.createObjectStore('batches', { keyPath: 'id' });
        s.createIndex('itemId', 'itemId', { unique: false });
      }
      if (!db.objectStoreNames.contains('images')) {
        const s = db.createObjectStore('images', { keyPath: 'id' });
        s.createIndex('itemId', 'itemId', { unique: false });
        s.createIndex('batchId', 'batchId', { unique: false });
      }
      if (!db.objectStoreNames.contains('movements')) {
        const s = db.createObjectStore('movements', { keyPath: 'id' });
        s.createIndex('itemId', 'itemId', { unique: false });
        s.createIndex('at', 'at', { unique: false });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function store(name, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export async function all(name) {
  return wrap((await store(name)).getAll());
}

export async function get(name, id) {
  return wrap((await store(name)).get(id));
}

export async function put(name, value) {
  return wrap((await store(name, 'readwrite')).put(value));
}

export async function putMany(name, values) {
  if (!values.length) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(name, 'readwrite');
    const s = t.objectStore(name);
    values.forEach((v) => s.put(v));
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error);
  });
}

export async function remove(name, id) {
  return wrap((await store(name, 'readwrite')).delete(id));
}

export async function removeMany(name, ids) {
  if (!ids.length) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(name, 'readwrite');
    const s = t.objectStore(name);
    ids.forEach((id) => s.delete(id));
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error);
  });
}

export async function clear(name) {
  return wrap((await store(name, 'readwrite')).clear());
}

export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  return put('settings', { key, value });
}

export async function countAll() {
  const db = await openDB();
  const names = ['items', 'batches', 'images', 'movements'];
  const out = {};
  await Promise.all(names.map(async (n) => {
    out[n] = await wrap(db.transaction(n).objectStore(n).count());
  }));
  return out;
}
