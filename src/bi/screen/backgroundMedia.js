// Large uploaded backgrounds live outside the screen JSON so localStorage stays small.
// IndexedDB also keeps the asset available after a refresh in the same browser.

const DB_NAME = "bi-screen-media";
const STORE_NAME = "backgrounds";
const DB_VERSION = 1;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开本地媒体库"));
  });
}

function transaction(store, mode, work) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const request = work(database.transaction(store, mode).objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("本地媒体库操作失败"));
  }));
}

export async function saveBackgroundMedia(file) {
  const id = `bg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await transaction(STORE_NAME, "readwrite", (store) => store.put({ id, file, name: file.name, updatedAt: Date.now() }));
  return id;
}

export function loadBackgroundMedia(id) {
  if (!id) return Promise.resolve(null);
  return transaction(STORE_NAME, "readonly", (store) => store.get(id)).then((record) => record?.file ?? null);
}

