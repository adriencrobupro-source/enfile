// Cherche la photo officielle d'un vêtement et classe les résultats selon leur ressemblance avec la photo perso.
// Seuls des mots partent vers le relais ; la comparaison se fait sur le téléphone.
import { RELAIS } from './config.js';
import * as cut from './cutout.js';
import { G, detourer, decrire, distance } from './ressemblance.js';
export const AUTO = !!RELAIS;
const px = (c) => c.getContext('2d', { willReadFrequently: true });
const net = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export async function chercher(q, signal) {
  const r = await fetch(`${RELAIS}/photos?${new URLSearchParams({ q })}`, { signal });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erreur || 'panne'), { code: d.erreur || 'panne' });
  return d.photos || [];
}
async function telecharger(u, signal) {
  const r = await fetch(u, { signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : signal });
  if (!r.ok) throw new Error('image ' + r.status);
  return r.blob();
}
const description = (c) => { const p = cut.toile(G, G); px(p).drawImage(c, 0, 0, G, G); return decrire(px(p).getImageData(0, 0, G, G).data, c.width / c.height); };
function sujet(photo, cote) {
  const k = Math.min(1, cote / Math.max(photo.width, photo.height)), c = cut.toile(Math.round(photo.width * k), Math.round(photo.height * k));
  px(c).drawImage(photo, 0, 0, c.width, c.height);
  const d = px(c).getImageData(0, 0, c.width, c.height);
  let s = detourer(d.data, c.width, c.height);
  // Un vêtement clair sur fond clair se laisse grignoter : on recommence plus prudemment.
  if (s.uni > 0.9 && s.aire < 0.15) s = detourer(d.data, c.width, c.height, 2.5);
  const m = new ImageData(c.width, c.height);
  for (let i = 0; i < s.m.length; i++) { m.data[i * 4 + 3] = 255 * s.m[i]; if (!s.m[i]) d.data[i * 4 + 3] = 0; }
  px(c).putImageData(d, 0, 0);
  return { ...s, vetement: cut.rogner(c), masque: m };
}
// Seul, entier et sur fond uni : une photo de boutique. Une personne touche presque toujours un bord.
const seul = (s) => s.uni > 0.96 && s.haut < 0.05 && s.bas < 0.05 && s.cotes < 0.1 && s.aire > 0.08;

export async function classer(image, photos, marque, signal) {
  const moi = description(await cut.charger(image)), m = net(marque || '');
  const notes = await Promise.all(photos.map(async (p) => {
    try {
      const blob = await telecharger(p.vignette, signal), s = sujet(await cut.charger(blob), 200);
      if (!s.vetement) return null;
      const d = description(s.vetement);
      let note = distance(moi, d);
      if (!seul(s)) note += 0.25 + Math.min(0.1, Math.max(0, d.peau - moi.peau) * 0.3);
      if (m && !net(p.titre + p.source + p.site).includes(m)) note += 0.08;
      if (m && net(p.site.replace(/^www\./, '')).startsWith(m)) note -= 0.03;
      if (Math.max(p.largeur, p.hauteur) < 400) note += 0.1;
      return { ...p, note, blob };
    } catch (e) { if (signal.aborted) throw e; return null; }
  }));
  return notes.filter(Boolean).sort((a, b) => a.note - b.note);
}
// Certaines boutiques refusent de donner la grande image : on garde les premières qui s'ouvrent.
export async function ouvrables(liste, n, signal) {
  const bonnes = [];
  for (let i = 0; i < Math.min(liste.length, n * 3) && bonnes.length < n; i += n) {
    const l = await Promise.all(liste.slice(i, i + n).map(async (p) => {
      try { const blob = await telecharger(p.grande, signal), c = await cut.charger(blob); return Math.max(c.width, c.height) >= 300 ? { ...p, blob } : null; } catch (e) { if (signal.aborted) throw e; return null; }
    }));
    bonnes.push(...l.filter(Boolean));
  }
  return bonnes.slice(0, n);
}
export async function decouper(blob) {
  const photo = await cut.charger(blob), s = sujet(photo, cut.COTE);
  let masque = null;
  try { masque = await cut.masquer(photo); } catch (e) { if (!seul(s)) throw e; }
  // Fond uni : si l'outil a oublié une partie du vêtement, le contour simple est plus sûr.
  const d = masque && px(masque).getImageData(0, 0, masque.width, masque.height).data;
  let aire = 0; if (d) for (let i = 3; i < d.length; i += 4) aire += d[i] > 127;
  if (seul(s) && (!d || aire / (d.length / 4) < s.aire * 0.8)) { masque = cut.toile(photo.width, photo.height); px(masque).putImageData(s.masque, 0, 0); }
  const c = cut.rogner(cut.composer(photo, masque));
  if (!c) throw new Error('vide');
  return cut.enBlob(c);
}
