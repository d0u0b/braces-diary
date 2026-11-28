// IndexedDB 存取層。所有資料只存在這台裝置的瀏覽器裡。
const DB_NAME = 'braces-diary';
const DB_VERSION = 1;
export const STORES = ['visits', 'weekly', 'appointments', 'settings', 'photos'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    const r = fn(s);
    if (r) r.onsuccess = () => { result = r.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const all = store => tx(store, 'readonly', s => s.getAll());
export const get = (store, id) => tx(store, 'readonly', s => s.get(id));
export const put = (store, obj) => tx(store, 'readwrite', s => s.put(obj));
export const del = (store, id) => tx(store, 'readwrite', s => s.delete(id));

// 一次寫入多筆（匯入用），全部成功或全部不寫
export function putMany(entries) {
  const names = [...new Set(entries.map(e => e.store))];
  if (!names.length) return Promise.resolve();
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(names, 'readwrite');
    for (const e of entries) t.objectStore(e.store).put(e.value);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}
