// Compare la photo d'un vêtement (déjà découpée) à des photos de boutique. Tout se passe sur le téléphone.
export const G = 96; // côté des images comparées, vêtement recadré et étiré
const C = 8, P = G / C; // grille de C x C cases

const L = new Float32Array(256).map((_, v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function lab(r, g, b) {
  r = L[r]; g = L[g]; b = L[b];
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const med = (l) => l.sort((a, b) => a - b)[l.length >> 1] ?? 0;
const ecart = (p, q) => Math.hypot((p[0] - q[0]) * 0.6, p[1] - q[1], p[2] - q[2]);

// Photo de boutique : le fond est-il uni ? Si oui, renvoie le masque du sujet (1 = sujet) et ce qu'il touche.
export function detourer(d, w, h, tolerance = 5) {
  const n = w * h, bord = [];
  for (let x = 0; x < w; x++) bord.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) bord.push(y * w, y * w + w - 1);
  // Les côtés et le haut disent la couleur du fond, même si le sujet déborde en bas.
  const px = (i) => lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const ref = [0, 1, 2].map((k) => med(bord.map((i) => (d[i * 4 + 3] < 40 ? [100, 0, 0] : px(i))[k])));
  const fond = (i) => d[i * 4 + 3] < 40 || ecart(px(i), ref) < tolerance;
  const uni = bord.filter(fond).length / bord.length;
  const m = new Uint8Array(n).fill(1), pile = [];
  for (const i of bord) if (m[i] && fond(i)) { m[i] = 0; pile.push(i); }
  while (pile.length) {
    const i = pile.pop(), x = i % w;
    for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && m[j] && fond(j)) { m[j] = 0; pile.push(j); }
  }
  let bas = 0, haut = 0, cotes = 0, aire = 0;
  for (let x = 0; x < w; x++) { bas += m[(h - 2) * w + x]; haut += m[w + x]; }
  for (let y = 0; y < h; y++) cotes += m[y * w + 1] + m[y * w + w - 2];
  for (let i = 0; i < n; i++) aire += m[i];
  return { m, uni, bas: bas / w, haut: haut / w, cotes: cotes / (2 * h), aire: aire / n };
}

// data : RGBA en G x G, transparent hors du vêtement. forme : largeur / hauteur réelles du vêtement.
export function decrire(data, forme) {
  const n = G * G, labs = new Array(n), op = [];
  let peau = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] > 127) {
    const c = labs[i] = lab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); op.push(c);
    const h = Math.atan2(c[2], c[1]) * 57.3, s = Math.hypot(c[1], c[2]);
    if (c[0] > 35 && c[0] < 88 && h > 25 && h < 75 && s > 12 && s < 42) peau++;
  }
  // Couleur de base : la case la plus remplie d'un histogramme Lab grossier, puis la moyenne autour.
  const hist = new Map();
  for (const c of op) { const k = Math.round(c[0] / 14) * 10000 + Math.round(c[1] / 14) * 100 + Math.round(c[2] / 14); hist.set(k, (hist.get(k) || 0) + 1); }
  const [k] = [...hist].sort((a, b) => b[1] - a[1])[0] || [0];
  const k0 = [Math.round(k / 10000) * 14]; { const r = k - Math.round(k / 10000) * 10000, a = Math.round(r / 100); k0.push(a * 14, (r - a * 100) * 14); }
  const pres = op.filter((c) => ecart(c, k0) < 16);
  const base = [0, 1, 2].map((j) => (pres.length ? pres.reduce((s, c) => s + c[j], 0) / pres.length : k0[j]));
  const grille = [], plein = [], accent = [];
  for (let v = 0; v < C; v++) for (let u = 0; u < C; u++) {
    const s = [0, 0, 0], a = [0, 0, 0]; let q = 0, qa = 0;
    for (let y = v * P; y < (v + 1) * P; y++) for (let x = u * P; x < (u + 1) * P; x++) {
      const c = labs[y * G + x]; if (!c) continue;
      q++; for (let j = 0; j < 3; j++) s[j] += c[j];
      // Un pli change la clarté, un logo change la teinte ou tranche nettement.
      const t = Math.hypot(c[1] - base[1], c[2] - base[2]), l = Math.abs(c[0] - base[0]);
      if (t > 22 || l > 42) { qa++; for (let j = 0; j < 3; j++) a[j] += c[j]; }
    }
    plein.push(q / (P * P)); grille.push(q ? s.map((z) => z / q) : null);
    accent.push(qa > 1 ? { p: Math.sqrt(qa / (P * P)), c: a.map((z) => z / qa) } : null);
  }
  return { base, grille, plein, accent, forme, peau: op.length ? peau / op.length : 0 };
}

// Distance entre deux descriptions : 0 = identiques.
export function distance(a, b) {
  const couleur = Math.min(1, ecart(a.base, b.base) / 45);
  // La lumière de la photo change tout d'un bloc : on compare les cases à la couleur de base.
  let g = 0, w = 0, forme = 0, acc = 0, wa = 0;
  for (let i = 0; i < C * C; i++) {
    forme += Math.abs(a.plein[i] - b.plein[i]);
    const p = Math.min(a.plein[i], b.plein[i]);
    if (p > 0.3) { const x = a.grille[i], y = b.grille[i]; g += p * Math.min(1, Math.hypot(((x[0] - a.base[0]) - (y[0] - b.base[0])) * 0.6, (x[1] - a.base[1]) - (y[1] - b.base[1]), (x[2] - a.base[2]) - (y[2] - b.base[2])) / 45); w += p; }
  }
  // Logos et motifs : chaque accent doit retrouver le sien dans une case voisine.
  const cherche = (s, t) => s.forEach((q, i) => {
    if (!q || a.plein[i] < 0.3 && b.plein[i] < 0.3) return;
    let m = 1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = i % C + dx, y = (i / C | 0) + dy, r = x >= 0 && x < C && y >= 0 && y < C && t[y * C + x];
      if (r) m = Math.min(m, Math.min(1, ecart(q.c, r.c) / 50) * 0.7 + Math.abs(q.p - r.p) * 0.3 + (dx || dy ? 0.08 : 0));
    }
    acc += q.p * m; wa += q.p;
  });
  cherche(a.accent, b.accent); cherche(b.accent, a.accent);
  const logo = acc / (wa + 1.2);
  const allure = Math.min(1, Math.abs(Math.log(a.forme / b.forme)) / 0.9);
  return 0.3 * couleur + 0.2 * (w ? g / w : 1) + 0.15 * Math.min(1, forme / (C * C) * 2.2) + 0.25 * logo + 0.1 * allure;
}
