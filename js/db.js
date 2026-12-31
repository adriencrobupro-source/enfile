// Stockage local (IndexedDB) : rien ne quitte le téléphone.
let base;
const ouvrir = () => base || (base = new Promise((ok, ko) => {
  const r = indexedDB.open('app-clothes', 1) /* premier nom de l'appli, gardé pour ne pas perdre les données */;
  r.onupgradeneeded = () => { r.result.createObjectStore('vetements', { keyPath: 'id' }); r.result.createObjectStore('plans', { keyPath: 'date' }); r.result.createObjectStore('divers'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { base = null; ko(r.error); };
}));
async function tx(stores, mode, fn) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const t = db.transaction(stores, mode);
    let res;
    t.oncomplete = () => ok(res?.result ?? undefined);
    t.onerror = t.onabort = () => ko(t.error);
    res = fn(t);
  });
}
export const tout = (s) => tx(s, 'readonly', (t) => t.objectStore(s).getAll());
export const lire = (k) => tx('divers', 'readonly', (t) => t.objectStore('divers').get(k));
export const ecrire = (k, v) => tx('divers', 'readwrite', (t) => { t.objectStore('divers').put(v, k); });
export const poser = (s, ...objs) => tx(s, 'readwrite', (t) => { objs.forEach((o) => t.objectStore(s).put(o)); });
export const oter = (s, ...ids) => tx(s, 'readwrite', (t) => { ids.forEach((i) => t.objectStore(s).delete(i)); });
// Remplace tout en une seule transaction : si l'import échoue, l'ancien contenu reste.
export const remplacer = (d) => tx(['vetements', 'plans', 'divers'], 'readwrite', (t) => {
  for (const s of ['vetements', 'plans', 'divers']) t.objectStore(s).clear();
  d.vetements.forEach((v) => t.objectStore('vetements').put(v));
  d.plans.forEach((p) => t.objectStore('plans').put(p));
  Object.entries(d.divers).forEach(([k, v]) => t.objectStore('divers').put(v, k));
});
