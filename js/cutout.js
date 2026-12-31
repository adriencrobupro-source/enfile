// Découpage sur l'appareil : modèle U²-Netp (Apache 2.0) avec ONNX Runtime Web (MIT).
import { dominante } from './colors.js';
export const COTE = 760;
const N = 320;
let session;
export function moteur() {
  return session || (session = (async () => {
    const ort = await import('../vendor/ort.wasm.min.mjs');
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
    const s = await ort.InferenceSession.create(new URL('../models/u2netp.onnx', import.meta.url).href, { executionProviders: ['wasm'] });
    garderHorsLigne();
    return { ort, s };
  })().catch((e) => { session = null; throw e; }));
}
// Au tout premier usage, le service worker ne contrôle pas encore la page : on range les fichiers nous-mêmes.
async function garderHorsLigne() {
  try {
    const c = await caches.open('app-clothes-modele-v1');
    for (const f of ['vendor/ort.wasm.min.mjs', 'vendor/ort-wasm-simd-threaded.mjs', 'vendor/ort-wasm-simd-threaded.wasm', 'models/u2netp.onnx']) {
      const u = new URL('../' + f, import.meta.url).href;
      if (!await c.match(u)) await c.add(u);
    }
  } catch { /* pas de cache : le découpage demandera une connexion */ }
}
export const toile = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });

export async function charger(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, COTE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = toile(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
    ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// Renvoie un masque (canvas dont l'alpha dit ce qu'on garde), à la taille de la photo.
export async function masquer(photo) {
  const { ort, s } = await moteur();
  const p = toile(N, N);
  ctx2d(p).drawImage(photo, 0, 0, N, N);
  const px = ctx2d(p).getImageData(0, 0, N, N).data;
  let max = 1;
  for (let i = 0; i < px.length; i++) if (i % 4 !== 3 && px[i] > max) max = px[i];
  const x = new Float32Array(3 * N * N), m = [0.485, 0.456, 0.406], e = [0.229, 0.224, 0.225];
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (px[i * 4 + c] / max - m[c]) / e[c];
  const res = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) });
  const y = res[s.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity;
  for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const a = new Float32Array(N * N);
  for (let i = 0; i < a.length; i++) a[i] = (y[i] - lo) / (hi - lo || 1);
  nettoyer(a);
  const im = new ImageData(N, N);
  for (let i = 0; i < a.length; i++) { const t = Math.min(1, Math.max(0, (a[i] - 0.3) / 0.4)); im.data[i * 4 + 3] = 255 * t * t * (3 - 2 * t); }
  ctx2d(p).putImageData(im, 0, 0);
  const out = toile(photo.width, photo.height), o = ctx2d(out);
  o.imageSmoothingQuality = 'high';
  o.drawImage(p, 0, 0, out.width, out.height);
  return out;
}
// Efface les petits îlots, en gardant les paires (chaussures).
function nettoyer(a) {
  const vu = new Int32Array(a.length), pile = [], tailles = [0];
  for (let d = 0; d < a.length; d++) {
    if (vu[d] || a[d] < 0.4) continue;
    const id = tailles.length; let n = 0;
    pile.push(d); vu[d] = id;
    while (pile.length) {
      const i = pile.pop(), x = i % N; n++;
      for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < a.length && !vu[j] && a[j] >= 0.4) { vu[j] = id; pile.push(j); }
    }
    tailles.push(n);
  }
  const g = Math.max(...tailles);
  for (let i = 0; i < a.length; i++) if (vu[i] && tailles[vu[i]] < g * 0.12) a[i] = 0;
}
export const plein = (photo) => { const c = toile(photo.width, photo.height), x = ctx2d(c); x.fillRect(0, 0, c.width, c.height); return c; };
export function composer(photo, masque) {
  const c = toile(photo.width, photo.height), x = ctx2d(c);
  x.drawImage(photo, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(masque, 0, 0);
  return c;
}
// Rogne le vide autour. Renvoie null si rien n'est gardé.
export function rogner(c) {
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  const o = toile(x1 - x0 + 1, y1 - y0 + 1);
  ctx2d(o).drawImage(c, -x0, -y0);
  return o;
}
export const couleurDe = (c) => { const p = toile(90, 90); ctx2d(p).drawImage(c, 0, 0, 90, 90); return dominante(ctx2d(p).getImageData(0, 0, 90, 90).data); };
export const enBlob = (c) => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('image'))), 'image/png'));
