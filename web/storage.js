// One atomic snapshot. Read and write transactions use a single connection so
// a queued delete follows any previous write, including after a large search.
let connection;
function open() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open('roleboard-device', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('workspace');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
  return connection;
}
export async function device(action, value, key = 'personal') {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', action === 'read' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('workspace');
    let req;
    if (action === 'read') req = store.get(key);
    else if (action === 'save') req = store.put(value, key);
    else if (action === 'remove') req = store.delete(key);
    else throw Error('Unknown device action');
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
export async function saveFiles(entries) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readwrite'),
      store = tx.objectStore('workspace');
    for (const [key, value] of entries) {
      if (value === null) store.delete(key);
      else store.put(value, key);
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
