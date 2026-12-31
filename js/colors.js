// Couleurs : nommage, détection sur la photo, neutres et couleurs fortes.
export const COULEURS = [
  ['noir', '#1E1D1F', true], ['anthracite', '#45474D', true], ['gris', '#85878C', true], ['blanc', '#F6F5F2', true],
  ['écru', '#E9E1D3', true], ['beige', '#C9B79C', true], ['camel', '#B58A5C', true], ['marron', '#6A4A38', true],
  ['marine', '#2A3550', true], ['bleu', '#3E6296', false], ['bleu ciel', '#9DB4C8', false], ['vert', '#4F7F58', false],
  ['kaki', '#5F6448', true], ['jaune', '#DDB645', false], ['orange', '#D0743A', false], ['rouge', '#B23A36', false],
  ['bordeaux', '#6B2F36', false], ['rose', '#D9A0A6', false], ['violet', '#77598C', false],
].map(([nom, hex, neutre]) => ({ nom, hex, neutre }));

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

export function lab(hex) {
  const [r, g, b] = rgb(hex).map(lin);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const LABS = COULEURS.map((c) => lab(c.hex));
export function nommer(hex) {
  const p = lab(hex);
  let best = 0, d = Infinity;
  LABS.forEach((q, i) => {
    // La teinte compte plus que la clarté : une ombre ne change pas le nom d'une couleur.
    const e = ((p[0] - q[0]) * 0.75) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (e < d) { d = e; best = i; }
  });
  return COULEURS[best].nom;
}
export const parNom = (nom) => COULEURS.find((c) => c.nom === nom) || COULEURS[2];

// data : pixels RGBA. Renvoie la couleur la plus présente parmi les pixels opaques.
export function dominante(data) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const k = (data[i] >> 5) << 6 | (data[i + 1] >> 5) << 3 | (data[i + 2] >> 5);
    let b = bins.get(k);
    if (!b) bins.set(k, (b = [0, 0, 0, 0]));
    b[0]++; b[1] += data[i]; b[2] += data[i + 1]; b[3] += data[i + 2];
  }
  if (!bins.size) return '#85878C';
  // Regroupe les cases par nom de couleur, puis fait la moyenne du groupe gagnant.
  const groupes = new Map();
  for (const [n, r, g, b] of bins.values()) {
    const nom = nommer(hexOf([r / n, g / n, b / n]));
    const q = groupes.get(nom) || [0, 0, 0, 0];
    q[0] += n; q[1] += r; q[2] += g; q[3] += b;
    groupes.set(nom, q);
  }
  const [n, r, g, b] = [...groupes.values()].sort((a, z) => z[0] - a[0])[0];
  return hexOf([r / n, g / n, b / n]);
}
const lum = (hex) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// Fond du fondu : la couleur de la tenue, un peu décalée pour que la pièce reste visible.
export function fondu(hex) {
  const c = rgb(hex);
  const clair = lum(hex) < 0.35;
  let out = hex;
  for (let t = 0.14; t < 0.5; t += 0.04) {
    out = hexOf(c.map((v) => (clair ? v + (255 - v) * t : v * (1 - t))));
    const encre = contraste(out, '#FFFFFF') >= contraste(out, '#2B1A16') ? '#FFFFFF' : '#2B1A16';
    if (contraste(out, encre) >= 4.6) return { fond: out, encre };
  }
  return { fond: hex, encre: contraste(hex, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#2B1A16' };
}
