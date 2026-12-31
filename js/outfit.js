// Moteur de tenues : règles pures, sans affichage ni stockage (testé par tests/outfit.test.mjs).
import { parNom, lab } from './colors.js';

// style : 0 sport/maison, 1 décontracté, 2 habillé. seuil : ports avant de conseiller un lavage.
export const TYPES = {
  tshirt: { nom: 'T-shirt', slot: 'base', style: 1, travail: true, seuil: 2 },
  chemise: { nom: 'Chemise', genre: 'f', slot: 'base', style: 2, travail: true, seuil: 3 },
  pull: { nom: 'Pull', slot: 'pull', style: 1, travail: true, seuil: 6 },
  sweat: { nom: 'Sweat à capuche', slot: 'pull', style: 1, travail: true, seuil: 6 },
  veste: { nom: 'Veste', genre: 'f', slot: 'veste', style: 1, travail: true, seuil: 0 },
  blazer: { nom: 'Veste de costume', genre: 'f', slot: 'veste', style: 2, travail: true, seuil: 4 },
  pantalon: { nom: 'Pantalon', slot: 'bas', style: 1, travail: true, seuil: 4 },
  costume: { nom: 'Pantalon de costume', slot: 'bas', style: 2, travail: true, seuil: 4 },
  jean: { nom: 'Jean', slot: 'bas', style: 1, travail: true, seuil: 8 },
  jogging: { nom: 'Jogging', slot: 'bas', style: 0, travail: false, seuil: 3 },
  short: { nom: 'Short', slot: 'bas', style: 1, travail: false, seuil: 4 },
  baskets: { nom: 'Baskets', genre: 'fp', slot: 'pieds', style: 1, travail: true, seuil: 0 },
  chaussures: { nom: 'Chaussures', genre: 'fp', slot: 'pieds', style: 2, travail: true, seuil: 0 },
  casquette: { nom: 'Casquette', genre: 'f', slot: 'tete', style: 1, travail: false, seuil: 0 },
};
const FEM = { noir: 'noire', gris: 'grise', blanc: 'blanche', 'écru': 'écrue', bleu: 'bleue', vert: 'verte', violet: 'violette' };
const PLURIEL = ['jaune', 'rouge', 'rose', 'beige'];
export function titre({ type, couleur }) {
  const { nom, genre = '' } = TYPES[type];
  let c = genre.includes('f') ? FEM[couleur] || couleur : couleur;
  if (genre.includes('p') && (FEM[couleur] || PLURIEL.includes(couleur))) c += 's';
  return `${nom} ${c}`;
}
export const SLOTS = ['tete', 'veste', 'pull', 'base', 'bas', 'pieds'];
export const slotDe = (it) => TYPES[it.type].slot;
export const seuilDe = (it, seuils = {}) => seuils[it.type] ?? TYPES[it.type].seuil;
export const aLaver = (it, seuils) => { const s = seuilDe(it, seuils); return !!s && it.propre && it.ports >= s + (it.sursis || 0); };

// Chaque piece visible compte : meme veste, meme haut, meme bas = meme association.
export const signature = (its) => ['veste', 'pull', 'base', 'bas'].map((s) => its.find((i) => slotDe(i) === s)?.id || '-').join('|');
const visible = (o) => o.pull || o.base;
const neutre = (i) => i.type === 'jean' || parNom(i.couleur).neutre;

export function noteCouleurs(its) {
  let n = 0;
  const forts = new Set(its.filter((i) => !neutre(i)).map((i) => i.couleur));
  n += forts.size === 1 ? 1.5 : forts.size > 1 ? -4 * (forts.size - 1) : 0;
  const haut = its.find((i) => slotDe(i) === 'pull') || its.find((i) => slotDe(i) === 'base');
  const bas = its.find((i) => slotDe(i) === 'bas');
  const veste = its.find((i) => slotDe(i) === 'veste');
  if (haut && bas) {
    const ecart = Math.abs(lab(haut.hex)[0] - lab(bas.hex)[0]);
    n += ecart > 25 ? 1.5 : ecart < 8 ? -1.5 : 0;
  }
  if (veste && bas && veste.type === 'blazer' && bas.type === 'costume') n += veste.couleur === bas.couleur ? 3 : -2;
  else if (veste && haut && veste.couleur === haut.couleur) n -= 1;
  const noms = its.map((i) => i.couleur);
  if (noms.includes('noir') && noms.includes('marron')) n -= 1.5;
  if (noms.includes('noir') && noms.includes('marine')) n -= 1;
  return n;
}
function noteStyle(its, mode) {
  const s = its.map((i) => i.style);
  const ecart = Math.max(...s) - Math.min(...s);
  let n = ecart === 0 ? 2 : ecart === 1 ? 1 : -7;
  const moy = s.reduce((a, b) => a + b, 0) / s.length;
  if (mode === 'maison') n -= moy + (its.find((i) => slotDe(i) === 'bas')?.style || 0) * 4;
  if (mode === 'sortie' && its.some((i) => i.style === 0)) n -= 4;
  return n;
}
const jours = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/* ctx : { date, mode: travail|sortie|maison, temp, pluie (mm), soleil }
   opt : { seuils, refus: Set de signatures, exclus: Set, usage: {id: n}, voisins: Set d'ids, hasard } */
export function generer(items, ctx, opt = {}) {
  const { seuils = {}, refus = new Set(), exclus = new Set(), usage = {}, voisins = new Set(), hasard = Math.random } = opt;
  const temp = ctx.temp ?? 15;
  const ok = items.filter((i) => i.propre && (ctx.mode !== 'travail' || i.travail));
  const par = Object.fromEntries(SLOTS.map((s) => [s, ok.filter((i) => slotDe(i) === s)]));
  if (temp < 12) par.bas = par.bas.filter((i) => i.type !== 'short').length ? par.bas.filter((i) => i.type !== 'short') : par.bas;

  const manque = [];
  if (!par.base.length && !par.pull.length) manque.push('un haut');
  if (!par.bas.length) manque.push('un bas');
  if (!par.pieds.length && ctx.mode !== 'maison') manque.push('des chaussures');
  if (manque.length) return { manque };

  const R = [null], ou = (l) => (l.length ? l : R);
  const notes = [];
  let bases, pulls, vestes;
  if (ctx.mode === 'maison') { bases = ou(par.base); pulls = temp < 19 ? ou(par.pull) : par.base.length ? R : ou(par.pull); vestes = R; }
  else if (temp < 12) {
    bases = ou(par.base); pulls = ou(par.pull); vestes = ou(par.veste);
    if (!par.veste.length) notes.push('Il fait froid et aucune veste n’est disponible.');
  } else if (temp < 20) { bases = ou(par.base); pulls = [null, ...par.pull]; vestes = ou(par.veste); }
  else { bases = ou(par.base); pulls = par.base.length ? R : ou(par.pull); vestes = R; }
  const pieds = ctx.mode === 'maison' ? R : ou(par.pieds);

  const listes = [bases, pulls, vestes, par.bas, pieds];
  const total = listes.reduce((a, l) => a * l.length, 1);
  const tirage = (n) => listes.map((l) => { const i = n % l.length; n = Math.floor(n / l.length); return l[i]; });
  const essais = Math.min(total, 6000);
  let best = null;
  for (let k = 0; k < essais; k++) {
    const [base, pull, veste, bas, pied] = tirage(total <= 6000 ? k : Math.floor(hasard() * total));
    const o = { base, pull, veste, bas, pied };
    if (!visible(o)) continue;
    const its = [veste, pull, base, bas, pied].filter(Boolean);
    const sig = signature(its);
    if (refus.has(sig) || exclus.has(sig)) continue;
    // La couche du dessous ne se voit pas : elle ne compte pas dans les couleurs.
    let n = noteCouleurs(its.filter((i) => !(pull && i === base))) * 1.2 + noteStyle(its, ctx.mode);
    for (const i of its) {
      const s = seuilDe(i, seuils);
      if (s && i.ports + (usage[i.id] || 0) + 1 > s + (i.sursis || 0)) n -= 5;
      if (slotDe(i) === 'pieds') continue;
      const fort = slotDe(i) === 'bas' || slotDe(i) === 'veste' ? 1 : 2;
      if (voisins.has(i.id)) n -= 1.6 * fort;
      n -= (usage[i.id] || 0) * 0.8 * fort;
      if (i.dernier) { const d = jours(ctx.date, i.dernier); if (d >= 0 && d < 5) n -= (5 - d) * 0.35 * fort; }
    }
    n += hasard() * 1.5;
    if (!best || n > best.n) best = { n, its };
  }
  if (!best) return { epuise: true };
  const its = [...best.its];
  const pluieLegere = (ctx.pluie || 0) > 0 && ctx.pluie < 4;
  if (ctx.mode === 'sortie' && par.tete.length && (ctx.soleil || pluieLegere) && its.every((i) => i.style <= 1)) {
    const c = par.tete.filter((t) => noteCouleurs([...its, t]) >= noteCouleurs(its) - 1);
    if (c.length) its.unshift(c[Math.floor(hasard() * c.length)]);
  }
  return { ids: its.map((i) => i.id), notes };
}

/* Remplit les jours travailles. existants : {date: plan}. Les tenues deja portees ne bougent pas. */
export function planifier(items, dates, meteo, existants = {}, opt = {}) {
  const parId = new Map(items.map((i) => [i.id, i]));
  const valide = (p) => p?.ids?.length && p.ids.every((id) => parId.get(id)?.propre);
  const out = {};
  for (const d of dates) { const p = existants[d]; if (p && (p.porte || (!opt.refaire && valide(p)))) out[d] = p; }
  dates.forEach((d, k) => {
    if (out[d]) return;
    const usage = {};
    for (const p of Object.values(out)) if (!p.porte) for (const id of p.ids || []) usage[id] = (usage[id] || 0) + 1;
    const voisins = new Set([dates[k - 1], dates[k + 1]].flatMap((v) => out[v]?.ids || []));
    const exclus = new Set(Object.values(out).filter((p) => p.ids).map((p) => signature(p.ids.map((i) => parId.get(i)).filter(Boolean))));
    const ctx = { date: d, mode: 'travail', ...(meteo[d] || {}) };
    let r = generer(items, ctx, { ...opt, usage, voisins, exclus });
    if (r.epuise) r = generer(items, ctx, { ...opt, usage, voisins });
    out[d] = { date: d, mode: 'travail', ...r };
  });
  return out;
}
