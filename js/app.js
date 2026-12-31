import * as db from './db.js';
import { TYPES, slotDe, seuilDe, aLaver, generer, planifier, signature, titre } from './outfit.js';
import { COULEURS, nommer, parNom, fondu } from './colors.js';
import * as cut from './cutout.js';
import * as off from './officielle.js';
import { previsions, chercherVille, maPosition } from './weather.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const maj = (s) => s[0].toUpperCase() + s.slice(1);
// Aperçu dans une page claude.ai : ni localisation, ni météo, ni export n'y sont possibles.
const APERCU = document.documentElement.hasAttribute('data-apercu');
const vue = $('#vue'), feuille = $('#feuille');
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateDe = (s) => { const [a, m, j] = s.split('-').map(Number); return new Date(a, m - 1, j); };
const plus = (s, n) => { const d = dateDe(s); d.setDate(d.getDate() + n); return iso(d); };
const auj = () => iso(new Date());
const nomJour = (s) => JOURS[dateDe(s).getDay()];
const accord = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

const ICO = {
  tenue: 'M9 4 L4 7 L6 11 L8 10 V20 H16 V10 L18 11 L20 7 L15 4 Q12 7 9 4 Z', semaine: 'M4 6 H20 V20 H4 Z M4 10 H20 M8 3 V7 M16 3 V7',
  dressing: 'M12 9 V7.5 A2.2 2.2 0 1 0 9.8 5.3 M12 9 L21.5 17 H2.5 Z', ajouter: 'M4 8 H8 L10 5 H14 L16 8 H20 V19 H4 Z M12 10 A3.2 3.2 0 1 0 12.01 10',
  reglages: 'M4 7 H13 M17 7 H20 M4 17 H7 M11 17 H20 M15 5 V9 M9 15 V19',
  non: 'M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zM17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17', fermer: 'M5 5 L19 19 M19 5 L5 19',
};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[n]}"/></svg>`;

/* ---------- État ---------- */
const E = { items: [], plans: {}, refus: new Set(), r: null, meteo: {}, onglet: 'tenue', filtre: { slot: '', couleur: '', marque: '', etat: '' }, tri: 'type', ajout: null };
const DEFAUT = { travail: [2, 3, 4, 5, 6], seuils: {}, lieu: null, sauvegarde: null };
const urls = new Map();
const img = (it) => { let u = urls.get(it.id); if (!u || u.b !== it.image) { if (u) URL.revokeObjectURL(u.u); u = { b: it.image, u: URL.createObjectURL(it.image) }; urls.set(it.id, u); } return u.u; };
const item = (id) => E.items.find((i) => i.id === id);
const pieces = (p) => (p?.ids || []).map(item).filter(Boolean);
const garde = async (...its) => { await db.poser('vetements', ...its); };
const estTravail = (d) => E.r.travail.includes(dateDe(d).getDay());
const opt = () => ({ seuils: E.r.seuils, refus: E.refus });

let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; try { t.hidePopover(); } catch { /* fermé */ } t.showPopover?.(); requestAnimationFrame(() => t.classList.add('on')); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }
const rate = (e, m = 'Une erreur est survenue. Réessaie.') => { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Le téléphone n’a plus assez de place.' : m); };

/* ---------- Semaine et tenue ---------- */
const joursTravail = () => Array.from({ length: 7 }, (_, i) => plus(auj(), i)).filter(estTravail);
async function majSemaine(refaire = false) {
  const ds = joursTravail(), avant = {};
  for (const d of ds) if (E.plans[d]?.mode === 'travail' || E.plans[d]?.porte || (E.plans[d] && !refaire)) avant[d] = E.plans[d];
  const p = planifier(E.items, ds, E.meteo, avant, { ...opt(), refaire });
  const neufs = Object.values(p).filter((x) => x !== E.plans[x.date]);
  Object.assign(E.plans, p);
  if (neufs.length) await db.poser('plans', ...neufs);
}
async function proposer(date, mode, eviter = false) {
  const autres = Object.values(E.plans).filter((p) => p.date !== date && p.date >= auj() && !p.porte);
  const usage = {};
  autres.forEach((p) => (p.ids || []).forEach((id) => (usage[id] = (usage[id] || 0) + 1)));
  const vus = E.vus?.date === date && E.vus.mode === mode ? E.vus : (E.vus = { date, mode, sigs: new Set() });
  if (eviter && E.plans[date]?.ids) vus.sigs.add(signature(pieces(E.plans[date])));
  const ctx = { date, mode, ...(E.meteo[date] || {}) };
  const base = { ...opt(), usage, voisins: new Set([plus(date, -1), plus(date, 1)].flatMap((d) => E.plans[d]?.ids || [])) };
  let r = generer(E.items, ctx, { ...base, exclus: vus.sigs });
  if (r.epuise && vus.sigs.size) { vus.sigs.clear(); const s = signature(pieces(E.plans[date])); r = generer(E.items, ctx, { ...base, exclus: new Set([s]) }); if (r.epuise) { r = generer(E.items, ctx, base); if (r.ids) toast('C’est la seule tenue possible avec tes vêtements propres.'); } else toast('Tu as tout vu, on reprend du début.'); }
  E.plans[date] = { date, mode, ...r };
  await db.poser('plans', E.plans[date]);
}
async function porter(date) {
  const p = E.plans[date], its = pieces(p);
  p.avant = its.map((i) => ({ id: i.id, dernier: i.dernier || null }));
  its.forEach((i) => { i.ports++; i.total++; i.refuse = 0; i.dernier = date; });
  p.porte = true;
  await garde(...its); await db.poser('plans', p);
}
async function annuler(date) {
  const p = E.plans[date];
  const its = (p.avant || []).map((a) => { const i = item(a.id); if (i) { i.ports = Math.max(0, i.ports - 1); i.total = Math.max(0, i.total - 1); i.dernier = a.dernier; } return i; }).filter(Boolean);
  p.porte = false; delete p.avant;
  await garde(...its); await db.poser('plans', p);
}
async function compterRefus(date) {
  const its = pieces(E.plans[date]).filter((i) => ['veste', 'pull', 'base', 'bas'].includes(slotDe(i)));
  its.forEach((i) => (i.refuse = (i.refuse || 0) + 1));
  await garde(...its);
}
const SEUIL_VENTE = 8;
const aVendre = (i) => !i.exemple && !i.garder && i.total === 0 && (i.refuse || 0) >= SEUIL_VENTE;

/* ---------- Figure empilée ---------- */
// Boîtes en % d'une silhouette 300 x 560. Avec une veste, le haut glisse à gauche pour rester visible.
const BOITES = { bas: [25, 41.5, 50, 48], pieds: [21, 89.5, 58, 10], base: [15, 5, 70, 42], pull: [11, 4, 78, 43], veste: [11, 3, 78, 45], tete: [33, 0, 34, 8.5] };
function figure(its, cliquable) {
  const s = Object.fromEntries(its.map((i) => [slotDe(i), i]));
  const b = structuredClone(BOITES);
  const casq = !!s.tete;
  if (s.veste && (s.pull || s.base)) { b.veste[0] += 11; b.pull[0] -= 13; b.pull[1] += 1.5; b.base[0] -= s.pull ? 0 : 13; b.base[1] += 1.5; }
  if (s.pull && s.base) { b.base[0] = s.veste ? -9 : 2; b.base[1] = s.veste ? 10 : 9; b.base[2] = 62; b.pull[0] += s.veste ? 3 : 5; }
  if (casq) for (const k of ['veste', 'pull', 'base']) b[k][1] += 6, b[k][3] -= 3;
  const long = s.bas && s.bas.type === 'short';
  if (long) b.bas[3] = 27;
  const ordre = ['pieds', 'bas', 'base', 'pull', 'veste', 'tete'].filter((k) => s[k]);
  return `<div class="fig">${ordre.map((k, n) => {
    const [x, y, w, h] = b[k], i = s[k], t = cliquable ? 'button' : 'span';
    return `<${t} ${cliquable ? `type="button" data-a="fiche" data-id="${esc(i.id)}" aria-label="${esc(titre(i))}"` : ''} style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;animation-delay:${n * 70}ms${k === 'pieds' ? ';--pos:50% 100%' : ''}"><img src="${img(i)}" alt="${cliquable ? '' : esc(titre(i))}"></${t}>`;
  }).join('')}</div>`;
}
const liste = (its) => maj(its.map((i) => titre(i).toLowerCase()).join(', '));
const cielTxt = (d) => { const m = E.meteo[d]; return m ? `${m.max}°, ${m.ciel}` : ''; };

/* ---------- Vues ---------- */
const VUES = {
  tenue() {
    const d = E.vueJour || auj(), p = E.plans[d], its = pieces(p), dj = dateDe(d);
    const j = nomJour(d), ent = `<div class="entre"><span>${dj.getDate()} ${dj.toLocaleDateString('fr-FR', { month: 'long' })}</span>${cielTxt(d) ? `<span>${esc(cielTxt(d))}</span>` : APERCU ? '' : `<button class="lien" data-a="reglages" style="margin:-12px -6px">Activer la météo</button>`}</div>`;
    if (!E.items.length) return bienvenue();
    const h1 = `<h1 class="jour${j.length > 6 ? ' long' : ''}">${j}</h1>`;
    const retour = d !== auj() ? `<button class="lien" data-a="jour" data-d="${auj()}">Revenir à aujourd’hui</button>` : '';
    if (!p) return `<section class="tenue">${ent}${h1}<div class="vide" style="margin:auto 0"><h2>Jour off</h2><p>Rien d’obligatoire. Tu veux quand même une tenue ?</p><button class="btn plein" data-a="mode" data-m="sortie">Pour sortir</button><button class="btn" data-a="mode" data-m="maison">Pour rester à la maison</button></div>${retour}</section>`;
    if (p.manque || p.epuise || !its.length) return `<section class="tenue">${ent}${h1}<div class="vide" style="margin:auto 0"><h2>Pas de tenue possible</h2><p>${p.manque ? `Il manque ${esc(p.manque.join(', '))} propre${p.manque.length > 1 ? 's' : ''}${p.mode === 'travail' ? ' pour le travail' : ''}.` : 'Tu as refusé toutes les associations possibles.'}</p><button class="btn plein" data-a="onglet" data-o="ajouter">Ajouter un vêtement</button>${E.items.some((i) => !i.propre) ? '<button class="btn" data-a="sale">Voir le linge sale</button>' : ''}${p.epuise ? '<button class="btn" data-a="oublier">Oublier mes refus</button>' : ''}</div>${modes(p.mode)}${retour}</section>`;
    return `<section class="tenue">${ent}${h1}<div class="scene">${figure(its, true)}</div>
      <p class="centre">${esc(liste(its))}</p>${(p.notes || []).map((n) => `<p class="centre doux">${esc(n)}</p>`).join('')}
      ${p.porte ? `<div class="centre pile" style="align-items:center;gap:10px"><h2>Bonne journée</h2><button class="btn" data-a="annuler">Annuler</button></div>`
      : `${modes(p.mode)}<div class="rang"><button class="btn icone" data-a="nul" aria-label="Je n’aime pas">${ico('non')}</button><button class="btn long" data-a="autre">Une autre</button>${d <= auj() ? '<button class="btn plein long" data-a="porter">Je la porte</button>' : ''}</div>`}${retour}</section>`;
  },
  semaine() {
    if (!E.items.length) return bienvenue();
    const ds = Array.from({ length: 7 }, (_, i) => plus(auj(), i));
    const laver = E.items.filter((i) => aLaver(i, E.r.seuils));
    return `<section class="pile" style="gap:20px"><div class="entre"><h1>Ma semaine</h1><button class="btn petit" data-a="refaire">Tout changer</button></div>
      ${laver.map((i) => `<div class="avis pile" style="gap:10px"><div class="rang"><img src="${img(i)}" alt=""><p><strong>${esc(titre(i))}</strong><br>${accord(i.ports, 'port')}. On le met au sale ?</p></div><div class="rang"><button class="btn petit long" data-a="sursis" data-id="${esc(i.id)}">Encore une fois</button><button class="btn petit plein long" data-a="salir" data-id="${esc(i.id)}">Au sale</button></div></div>`).join('')}
      <ul class="semaine">${ds.map((d) => { const p = E.plans[d], its = pieces(p), ok = p && !p.manque && its.length;
        return `<li class="${ok ? '' : p ? 'manque' : 'off'}"><button data-a="jour" data-d="${d}"><span class="mini">${ok ? figure(its) : p ? `Il manque ${esc((p.manque || ['une tenue']).join(', '))}` : 'Jour off'}</span><b>${nomJour(d)}</b><span class="doux">${p?.porte ? 'Portée' : esc(E.meteo[d] ? E.meteo[d].max + '°' : dateDe(d).getDate() + '/' + (dateDe(d).getMonth() + 1))}</span></button></li>`; }).join('')}</ul></section>`;
  },
  dressing() {
    if (!E.items.length) return bienvenue();
    const f = E.filtre, sale = E.items.filter((i) => !i.propre).length;
    const groupes = [['', 'Tout'], ['haut', 'Hauts'], ['veste', 'Vestes'], ['bas', 'Bas'], ['pieds', 'Chaussures'], ['tete', 'Casquettes']];
    const marques = [...new Set(E.items.map((i) => i.marque).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const couleurs = COULEURS.map((c) => c.nom).filter((n) => E.items.some((i) => i.couleur === n));
    const ordre = Object.keys(TYPES), rangC = (i) => COULEURS.findIndex((c) => c.nom === i.couleur);
    const g = (i) => (['pull', 'base'].includes(slotDe(i)) ? 'haut' : slotDe(i));
    const l = E.items.filter((i) => (!f.slot || g(i) === f.slot) && (!f.couleur || i.couleur === f.couleur) && (!f.marque || i.marque === f.marque) && (!f.etat || (f.etat === 'sale') === !i.propre))
      .sort({ type: (a, b) => ordre.indexOf(a.type) - ordre.indexOf(b.type) || rangC(a) - rangC(b), couleur: (a, b) => rangC(a) - rangC(b), marque: (a, b) => (a.marque || '\uffff').localeCompare(b.marque || '\uffff', 'fr'), recent: (a, b) => b.cree - a.cree }[E.tri]);
    const sel = (n, nom, vals, val) => `<select class="select" data-f="${n}" aria-label="${nom}"><option value="">${nom}</option>${vals.map((v) => `<option ${v === val ? 'selected' : ''} value="${esc(v)}">${esc(maj(v))}</option>`).join('')}</select>`;
    const vendre = E.items.filter(aVendre);
    return `<section class="pile"><div class="entre"><h1>Dressing</h1><button class="btn icone" style="border:0" data-a="reglages" aria-label="Réglages">${ico('reglages')}</button></div>
      ${E.items.some((i) => i.exemple) ? `<div class="avis entre"><p>Ce sont des vêtements d’exemple.</p><button class="btn petit" data-a="sansexemples">Les retirer</button></div>` : ''}
      ${vendre.map((i) => `<div class="avis rang"><img src="${img(i)}" alt=""><p class="long">${esc(titre(i))} : proposé ${i.refuse} fois, jamais porté.</p><button class="btn petit" data-a="vendre" data-id="${esc(i.id)}">Vendre ?</button></div>`).join('')}
      <div class="puces">${groupes.map(([k, n]) => `<button class="puce" aria-pressed="${f.slot === k}" data-a="slot" data-s="${k}">${n}</button>`).join('')}</div>
      <div class="rang" style="flex-wrap:wrap">${sel('couleur', 'Couleur', couleurs, f.couleur)}${marques.length ? sel('marque', 'Marque', marques, f.marque) : ''}<select class="select" data-f="tri" aria-label="Trier">${[['type', 'Tri par type'], ['couleur', 'Tri par couleur'], ['marque', 'Tri par marque'], ['recent', 'Plus récents']].map(([k, n]) => `<option value="${k}" ${E.tri === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="segments">${[['', 'Tous'], ['propre', 'Propres'], ['sale', `Au sale (${sale})`]].map(([k, n]) => `<button aria-pressed="${f.etat === k}" data-a="etat" data-e="${k}">${n}</button>`).join('')}</div>
      ${f.etat === 'sale' && sale ? `<button class="btn plein" data-a="laver">Tout est lavé</button>` : ''}
      ${l.length ? `<div class="grille">${l.map((i) => `<button class="carte${i.propre ? '' : ' sale'}" data-a="fiche" data-id="${esc(i.id)}"><img src="${img(i)}" alt="" loading="lazy"><span>${esc(titre(i))}</span><span class="etat">${i.propre ? (i.ports ? accord(i.ports, 'port') : esc(i.marque) || 'Propre') : 'Au sale'}</span></button>`).join('')}</div>` : `<p class="centre doux" style="padding:30px 0">Aucun vêtement ici.</p>`}</section>`;
  },
  ajouter() {
    const a = E.ajout;
    if (!a) return `<section class="pile"><h1>Ajouter</h1><div class="vide"><h2>Prends-le de face</h2><p>À plat ou sur un cintre, sur un fond uni qui contraste. Le vêtement est ensuite découpé tout seul, sur ton téléphone.</p><button class="btn plein" data-a="photo">Photo ou image</button><p class="doux">La première fois, l’outil de découpage se télécharge (environ 20 Mo). Mieux vaut être en Wi-Fi.</p></div></section>`;
    if (a.corrige) return `<section class="pile"><h1>Corriger</h1><div class="photo damier"><canvas class="trace" id="trace" aria-label="Photo à corriger au doigt"></canvas></div><div class="segments"><button data-a="pinceau" data-p="efface" aria-pressed="${a.pinceau === 'efface'}">Effacer</button><button data-a="pinceau" data-p="remet" aria-pressed="${a.pinceau === 'remet'}">Remettre</button></div><label class="l" for="taille-p" style="margin:0">Taille du pinceau</label><input id="taille-p" type="range" min="8" max="90" value="${a.rayon}" style="accent-color:var(--encre);min-height:44px"><div class="rang"><button class="btn long" data-a="defaire">Annuler le trait</button><button class="btn plein long" data-a="corrige-ok">C’est bon</button></div></section>`;
    const t = TYPES[a.type];
    return `<section class="pile" style="gap:20px"><div class="entre"><h1>${a.id ? 'Modifier' : 'Nouveau'}</h1><button class="btn icone" style="border:0" data-a="ajout-non" aria-label="Fermer">${ico('fermer')}</button></div>
      <div class="photo damier">${a.apercu ? `<img src="${a.apercu}" alt="Vêtement découpé">` : a.brut ? `<img src="${a.brut}" alt="Ta photo">` : ''}${a.travail ? `<p class="attente" role="status">Découpage en cours…</p>` : ''}</div>
      ${a.photo && !a.travail ? `<div class="rang"><button class="btn petit long" data-a="corriger">Corriger</button>${a.entier ? `<button class="btn petit long" data-a="decouper">Découper</button>` : `<button class="btn petit long" data-a="entier">Photo entière</button>`}<button class="btn petit long" data-a="photo">Reprendre</button></div>` : ''}
      ${a.id && !a.photo && !a.travail ? '<button class="btn petit" data-a="photo">Refaire la photo</button>' : ''}
      ${a.probleme ? `<p class="avis">${esc(a.probleme)}</p>` : ''}
      <fieldset><legend>Type</legend><div class="puces large">${Object.entries(TYPES).map(([k, v]) => `<button class="puce" type="button" aria-pressed="${a.type === k}" data-a="type" data-t="${k}">${v.nom}</button>`).join('')}</div></fieldset>
      <fieldset><legend>Couleur : ${esc(a.couleur || 'à détecter')}</legend><div class="nuancier">${COULEURS.map((c) => `<button type="button" aria-label="${c.nom}" aria-pressed="${a.couleur === c.nom}" data-a="couleur" data-c="${c.nom}"><span style="background:${c.hex}"></span></button>`).join('')}</div></fieldset>
      <div class="duo"><div><label class="l" for="marque">Marque</label><input class="champ" id="marque" list="marques" value="${esc(a.marque)}" autocomplete="off" maxlength="40"><datalist id="marques">${[...new Set(E.items.map((i) => i.marque).filter(Boolean))].map((m) => `<option value="${esc(m)}">`).join('')}</datalist></div><div><label class="l" for="taille">Taille</label><input class="champ" id="taille" value="${esc(a.taille)}" autocomplete="off" maxlength="12"></div></div>
      ${t ? `<fieldset><legend>Style</legend><div class="segments">${['Maison', 'Décontracté', 'Habillé'].map((n, k) => `<button type="button" aria-pressed="${a.style === k}" data-a="style" data-s="${k}">${n}</button>`).join('')}</div></fieldset><label class="bascule"><span>Je peux le mettre au travail</span><input type="checkbox" id="travail" ${a.auTravail ? 'checked' : ''}></label>` : ''}
      <button class="btn plein" data-a="enregistrer" ${a.travail ? 'disabled' : ''}>Enregistrer</button></section>`;
  },
};
const modes = (m) => `<div class="segments" role="group" aria-label="Pour quoi faire">${[['travail', 'Travail'], ['sortie', 'Sortie'], ['maison', 'Maison']].map(([k, n]) => `<button aria-pressed="${m === k}" data-a="mode" data-m="${k}">${n}</button>`).join('')}</div>`;
const bienvenue = () => `<section class="pile" style="min-height:100%;justify-content:center;gap:22px"><h1 style="font-size:52px">Demain matin, tu n’as plus à réfléchir</h1><p>Prends tes vêtements en photo. L’appli prépare tes tenues de la semaine avec ce qui est propre, selon la météo.</p><button class="btn plein" data-a="onglet" data-o="ajouter">Ajouter mon premier vêtement</button><button class="btn" data-a="exemples">Essayer avec des exemples</button></section>`;

function dessiner(garderScroll = false) {
  const y = vue.scrollTop, foc = document.activeElement?.closest?.('#vue') && document.activeElement.dataset;
  vue.innerHTML = VUES[E.onglet]();
  vue.scrollTop = garderScroll ? y : 0;
  if (foc?.a) $$(`[data-a="${foc.a}"]`, vue).find((b) => Object.entries(foc).every(([k, v]) => b.dataset[k] === v))?.focus({ preventScroll: true });
  $('#nav').innerHTML = [['tenue', 'Tenue'], ['semaine', 'Semaine'], ['dressing', 'Dressing'], ['ajouter', 'Ajouter']].map(([k, n]) => `<button data-a="onglet" data-o="${k}" ${E.onglet === k ? 'aria-current="page"' : ''}>${ico(k)}${n}</button>`).join('');
  teinter();
  if (E.ajout?.corrige && E.onglet === 'ajouter') preparerTrace();
}
function teinter() {
  const p = E.plans[E.vueJour || auj()], on = E.onglet === 'tenue' && !!p?.porte && pieces(p).length > 0;
  if (on) {
    const its = pieces(p), i = its.find((x) => slotDe(x) === 'veste') || its.find((x) => slotDe(x) === 'pull') || its.find((x) => slotDe(x) === 'base') || its[0], f = fondu(i.hex);
    $('#fondu').style.background = f.fond; document.body.style.setProperty('--sur', f.encre);
    $('meta[name=theme-color]').content = f.fond;
  } else $('meta[name=theme-color]').content = '#F5EAE8';
  document.body.classList.toggle('portee', on);
}

/* ---------- Feuilles ---------- */
function ouvrir(html) { feuille.innerHTML = html; if (!feuille.open) feuille.showModal(); feuille.scrollTop = 0; }
const fermer = () => feuille.open && feuille.close();
const tete = (t) => `<div class="entre" style="margin-bottom:14px"><h2>${esc(t)}</h2><button class="btn icone" style="border:0" data-a="fermer" aria-label="Fermer">${ico('fermer')}</button></div>`;
function fiche(i) {
  const s = seuilDe(i, E.r.seuils);
  ouvrir(`${tete(titre(i))}<div class="pile"><div class="grand"><img src="${img(i)}" alt="${esc(titre(i))}"></div>
    <p class="doux">${esc([['Maison', 'Décontracté', 'Habillé'][i.style], i.marque, i.taille && 'taille ' + i.taille].filter(Boolean).join(', '))}</p>
    <p>${i.propre ? (i.ports ? `${accord(i.ports, 'port')} depuis le dernier lavage.` : 'Propre.') : 'Au linge sale.'} ${s ? `Lavage conseillé après ${accord(s, 'port')}.` : ''}</p>
    ${i.propre ? `<button class="btn plein" data-a="salir" data-id="${esc(i.id)}">Mettre au sale</button>` : `<button class="btn plein" data-a="propre" data-id="${esc(i.id)}">Il est propre</button>`}
    <button class="btn" data-a="officielle" data-id="${esc(i.id)}">${i.officielle ? 'Changer la photo officielle' : 'Trouver la photo officielle'}</button>
    ${i.perso ? `<button class="btn" data-a="remettre" data-id="${esc(i.id)}">Remettre ma photo</button>` : ''}
    <div class="rang"><button class="btn long" data-a="modifier" data-id="${esc(i.id)}">Modifier</button><button class="btn long" data-a="vendre" data-id="${esc(i.id)}">Vendre</button></div>
    <button class="lien" data-a="supprimer" data-id="${esc(i.id)}">Supprimer</button></div>`);
}
const recherche = (q) => 'https://www.google.com/search?' + new URLSearchParams({ udm: 2, q });
const motsDe = (i) => [i.marque, titre(i).toLowerCase(), i.detail].filter(Boolean).join(' ');
/* Recherche automatique : l'appli compare les photos trouvées à celle du vêtement et propose la plus proche. */
const PANNES = { quota: 'Les recherches gratuites du mois sont épuisées.', cle: 'La recherche automatique est en panne.', panne: 'La recherche automatique ne répond pas.' };
async function chercherSeul(i) {
  E.off?.stop.abort();
  const o = E.off = { id: i.id, stop: new AbortController(), liste: null, choix: 0 }, sg = o.stop.signal, la = () => E.off === o && !sg.aborted;
  dessinerOff();
  try {
    const trouve = await off.chercher(motsDe(i), sg);
    if (!la()) return;
    o.etape = 'Je compare avec ta photo…'; dessinerOff();
    const l = await off.ouvrables(await off.classer(i.perso || i.image, trouve, i.marque, sg), 5, sg);
    if (!la()) return;
    o.liste = l.map((p) => ({ ...p, url: URL.createObjectURL(p.blob) }));
    dessinerOff();
  } catch (e) {
    if (!la()) return;
    console.error(e); fermerOff(); officielle(i, PANNES[e.code] || 'La recherche automatique demande une connexion.');
  }
}
function fermerOff() { const o = E.off; if (!o) return; E.off = null; o.stop.abort(); o.liste?.forEach((p) => URL.revokeObjectURL(p.url)); }
function dessinerOff() {
  const o = E.off, i = item(o.id), l = o.liste, p = l?.[o.choix];
  const precise = `<form class="rang" data-precise><input class="champ long" name="d" value="${esc(i.detail)}" placeholder="Modèle, logo, motif" aria-label="Préciser le modèle, le logo ou le motif" autocomplete="off" maxlength="60" enterkeyhint="search"><button class="btn petit">Rechercher</button></form>`;
  const perso = `<figure><div class="cadre"><img src="${img(i)}" alt=""></div><figcaption>Ta photo</figcaption></figure>`;
  const y = feuille.scrollTop;
  ouvrir(tete(!l ? 'Je cherche…' : !p ? 'Rien trouvé' : p.note < 0.35 ? 'C’est bien lui ?' : 'Peut-être lui ?') + (!l
    ? `<div class="pile"><div class="compare">${perso}<figure><div class="cadre"><p class="centre" role="status">${o.etape || 'Je cherche la photo officielle…'}</p></div></figure></div><button class="btn" data-a="fermer">Garder ma photo</button></div>`
    : !p ? `<div class="pile"><p>Aucune photo utilisable pour « ${esc(motsDe(i))} ». Ajoute une précision.</p>${precise}<button class="lien" data-a="alamain" data-id="${esc(i.id)}">Chercher moi-même</button><button class="btn" data-a="fermer">Garder ma photo</button></div>`
    : `<div class="pile"><div class="compare">${perso}<figure><div class="cadre"><img src="${p.url}" alt="${esc(p.titre)}"></div><figcaption>${esc(p.source || p.site)}</figcaption></figure></div>
      ${l.length > 1 ? `<div class="autres">${l.map((x, n) => `<button data-a="offchoix" data-n="${n}" aria-pressed="${n === o.choix}" aria-label="Photo ${n + 1}, ${esc(x.source || x.site)}"><img src="${x.url}" alt=""></button>`).join('')}</div>` : ''}
      <button class="btn plein" data-a="offoui">Utiliser cette photo</button><button class="btn" data-a="fermer">Garder ma photo</button>
      <p class="doux">Ce n’est pas le bon modèle ? Précise-le.</p>${precise}<button class="lien" data-a="alamain" data-id="${esc(i.id)}">Chercher moi-même</button></div>`));
  if (l) feuille.scrollTop = y;
}
function officielle(i, note = '') {
  const q = motsDe(i);
  ouvrir(`${tete('Photo officielle')}<div class="pile">${note ? `<p class="avis">${esc(note)} Tu peux la chercher toi-même.</p>` : ''}
    <div><label class="l" for="recherche">Que chercher ?</label><input class="champ" id="recherche" value="${esc(q)}" autocomplete="off" maxlength="120" enterkeyhint="done"></div>
    <p class="doux">Ajoute ce qui le rend unique : nom du modèle, logo, motif.${i.marque ? '' : ' La marque aide beaucoup.'}</p>
    <a class="btn plein" id="chercher" href="${esc(recherche(q))}" target="_blank" rel="noopener noreferrer">Chercher sur Google Images</a>
    <p>Choisis une photo du vêtement seul, de face. Ouvre-la en grand, garde le doigt dessus et enregistre-la. Puis reviens ici.</p>
    <button class="btn" data-a="choisirofficielle" data-id="${esc(i.id)}">Choisir la photo enregistrée</button>
    <p class="doux">Seuls les mots de la recherche sont envoyés à Google. Ta photo actuelle reste en place tant que tu n’as pas enregistré la nouvelle.</p></div>`);
}
function reglages() {
  const r = E.r;
  ouvrir(`${tete('Réglages')}<div class="pile" style="gap:24px">
    <fieldset><legend>Jours travaillés</legend><div class="carre">${[1, 2, 3, 4, 5, 6, 0].map((j) => `<button aria-pressed="${r.travail.includes(j)}" aria-label="${JOURS[j]}" data-a="jourtravail" data-j="${j}">${JOURS[j][0].toUpperCase()}</button>`).join('')}</div></fieldset>
    ${APERCU ? '<p class="avis">Dans cet aperçu, la météo et la sauvegarde sont coupées. Elles marchent dans la version installée.</p>' : `<fieldset><legend>Météo${r.lieu ? ' : ' + esc(r.lieu.nom) : ''}</legend><div class="pile" style="gap:10px"><button class="btn" data-a="position">Utiliser ma position</button><form class="rang" data-ville><input class="champ long" name="v" placeholder="Ou une ville" aria-label="Ville" autocomplete="off"><button class="btn petit">Chercher</button></form><div id="villes" class="pile" style="gap:6px"></div>${r.lieu ? '<button class="lien" data-a="sanslieu">Ne plus utiliser la météo</button>' : ''}<p class="doux">Ta position, arrondie à un kilomètre environ, est envoyée à Open-Meteo pour obtenir la météo. Tes photos ne quittent jamais ton téléphone.</p></div></fieldset>`}
    <fieldset><legend>Conseiller un lavage après</legend>${Object.entries(TYPES).filter(([, t]) => t.seuil).map(([k, t]) => `<div class="pas"><span>${t.nom}</span><button data-a="seuil" data-t="${k}" data-n="-1" aria-label="Moins, ${t.nom}">−</button><span>${r.seuils[k] ?? t.seuil}</span><button data-a="seuil" data-t="${k}" data-n="1" aria-label="Plus, ${t.nom}">+</button></div>`).join('')}</fieldset>
    ${APERCU ? '' : `<fieldset><legend>Sauvegarde</legend><div class="rang"><button class="btn long" data-a="exporter">Exporter</button><button class="btn long" data-a="importer">Importer</button></div><p class="doux" style="margin-top:8px">${r.sauvegarde ? 'Dernière sauvegarde : ' + dateDe(r.sauvegarde).toLocaleDateString('fr-FR') + '.' : 'Aucune sauvegarde pour l’instant.'} Tes vêtements ne sont que sur ce téléphone.</p></fieldset>`}
    ${E.refus.size ? `<button class="btn" data-a="oublier">Oublier mes ${accord(E.refus.size, 'refus').replace(/refuss/, 'refus')}</button>` : ''}
    <p class="doux">Météo : <a href="https://open-meteo.com/" style="color:inherit">Open-Meteo.com</a> (CC BY 4.0). Découpage : U²-Net, ONNX Runtime.${off.AUTO ? ' Photos officielles : seuls les mots de la recherche (marque, type, couleur) sont envoyés, à SerpApi.' : ''} Polices : Grandstander et Outfit.</p></div>`);
}
const confirmer = (t, txt, bouton) => new Promise((ok) => {
  ouvrir(`${tete(t)}<div class="pile"><p>${esc(txt)}</p><button class="btn plein" data-c>${esc(bouton)}</button><button class="btn" data-a="fermer">Annuler</button></div>`);
  let oui = false;
  $('[data-c]', feuille).onclick = () => { oui = true; fermer(); };
  feuille.addEventListener('close', () => ok(oui), { once: true });
});

/* ---------- Ajout ---------- */
const libere = (a) => { if (a?.apercu) URL.revokeObjectURL(a.apercu); if (a?.brut) URL.revokeObjectURL(a.brut); };
const lireChamps = () => { const a = E.ajout; if (!a || E.onglet !== 'ajouter' || !$('#marque')) return; a.marque = $('#marque').value.trim(); a.taille = $('#taille').value.trim(); if ($('#travail')) a.auTravail = $('#travail').checked; };
async function nouvellePhoto(f, officielle = !!(E.ajout?.photo && E.ajout.officielle)) {
  lireChamps();
  const av = E.ajout;
  const a = E.ajout = { type: '', couleur: '', marque: '', taille: '', style: 1, auTravail: true, ...(av || {}), photo: null, masque: null, apercu: null, brut: null, officielle, entier: false, probleme: '', travail: true, choisie: av?.id ? av.choisie : false, pinceau: 'efface', rayon: 34 };
  libere(av);
  E.onglet = 'ajouter';
  try { a.photo = await cut.charger(f); } catch (e) { E.ajout = null; dessiner(); return rate(e, 'Cette image ne s’ouvre pas. Essaie une autre photo.'); }
  a.brut = URL.createObjectURL(f);
  dessiner();
  await decouper(a);
}
async function decouper(a) {
  a.travail = true; a.probleme = ''; a.entier = false; lireChamps(); dessiner(true);
  await new Promise((r) => setTimeout(r, 60));
  try {
    a.masque = await cut.masquer(a.photo);
    if (!cut.rogner(cut.composer(a.photo, a.masque))) throw new Error('vide');
  } catch (e) {
    console.error(e);
    a.masque = cut.plein(a.photo); a.entier = true;
    a.probleme = e.message === 'vide' ? 'Je n’ai pas trouvé le vêtement. La photo est gardée entière : tu peux effacer le fond avec « Corriger ».' : 'Le découpage n’a pas pu démarrer. Vérifie ta connexion, puis appuie sur « Découper ».';
  }
  await apercu(a);
}
async function apercu(a) {
  const c = cut.rogner(cut.composer(a.photo, a.masque));
  if (!c) { a.probleme = 'Il ne reste rien du vêtement. Corrige le découpage.'; a.image = null; }
  else {
    a.image = await cut.enBlob(c);
    if (a.apercu) URL.revokeObjectURL(a.apercu);
    a.apercu = URL.createObjectURL(a.image);
    const hex = cut.couleurDe(c);
    if (!a.choisie) { a.hex = hex; a.couleur = nommer(hex); }
  }
  a.travail = false;
  if (E.ajout === a) { lireChamps(); if (E.onglet === 'ajouter') dessiner(true); }
}
function preparerTrace() {
  const a = E.ajout, c = $('#trace'), x = c.getContext('2d');
  c.width = a.photo.width; c.height = a.photo.height;
  const rendre = () => { x.clearRect(0, 0, c.width, c.height); x.globalAlpha = 0.22; x.drawImage(a.photo, 0, 0); x.globalAlpha = 1; x.drawImage(cut.composer(a.photo, a.masque), 0, 0); };
  a.rendre = rendre; rendre();
  let der = null;
  const pt = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height, c.width / r.width]; };
  const trait = (e) => {
    const [px, py, k] = pt(e), m = a.masque.getContext('2d');
    m.globalCompositeOperation = a.pinceau === 'efface' ? 'destination-out' : 'source-over';
    m.lineCap = 'round'; m.lineWidth = a.rayon * k; m.strokeStyle = '#000';
    m.beginPath(); m.moveTo(...(der || [px, py])); m.lineTo(px + 0.01, py); m.stroke();
    m.globalCompositeOperation = 'source-over';
    der = [px, py]; rendre();
  };
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); const s = cut.toile(c.width, c.height); s.getContext('2d').drawImage(a.masque, 0, 0); (a.histo ||= []).push(s); if (a.histo.length > 8) a.histo.shift(); der = null; trait(e); };
  c.onpointermove = (e) => { if (der) trait(e); };
  c.onpointerup = c.onpointercancel = () => { der = null; };
  $('#taille-p').oninput = (e) => { a.rayon = +e.target.value; };
}

/* ---------- Sauvegarde ---------- */
const en64 = (b) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(b); });
async function exporter() {
  const vetements = await Promise.all(E.items.map(async (i) => ({ ...i, image: await en64(i.image), ...(i.perso ? { perso: await en64(i.perso) } : {}) })));
  const f = new File([JSON.stringify({ appli: 'enfile', version: 1, date: auj(), vetements, plans: Object.values(E.plans), refus: [...E.refus], reglages: E.r })], `enfile-${auj()}.json`, { type: 'application/json' });
  await livrer(f);
  E.r.sauvegarde = auj(); await db.ecrire('reglages', E.r);
}
async function livrer(f, texte) {
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) return navigator.share({ files: [f], ...(texte ? { text: texte } : {}) });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
const IMAGE = /^data:image\/(png|jpeg|webp);base64,/;
async function importer(f) {
  let d;
  try {
    d = JSON.parse(await f.text());
    if (!['enfile', 'app-clothes'].includes(d.appli) || !Array.isArray(d.vetements)) throw new Error('format');
    d.vetements = await Promise.all(d.vetements.map(async (v) => {
      if (!v.id || !TYPES[v.type] || !IMAGE.test(v.image)) throw new Error('vêtement');
      const n = (x) => Math.max(0, Number(x) || 0);
      const perso = IMAGE.test(v.perso) ? await (await fetch(v.perso)).blob() : undefined;
      return { ...v, perso, id: String(v.id), couleur: parNom(v.couleur).nom, hex: /^#[0-9a-f]{6}$/i.test(v.hex) ? v.hex : parNom(v.couleur).hex, style: [0, 1, 2].includes(v.style) ? v.style : 1, ports: n(v.ports), total: n(v.total), refuse: n(v.refuse), propre: v.propre !== false, image: await (await fetch(v.image)).blob() };
    }));
  } catch (e) { return rate(e, 'Ce fichier n’est pas une sauvegarde Enfile.'); }
  if (!await confirmer('Importer la sauvegarde ?', `Elle contient ${accord(d.vetements.length, 'vêtement')} et remplace tout ce qui est sur ce téléphone.`, 'Remplacer')) return;
  const plans = (d.plans || []).filter((p) => /^\d{4}-\d\d-\d\d$/.test(p?.date));
  await db.remplacer({ vetements: d.vetements, plans, divers: { reglages: { ...DEFAUT, ...d.reglages }, refus: d.refus || [] } });
  await charger(); E.onglet = 'dressing'; dessiner(); toast('Sauvegarde importée.');
}

/* ---------- Actions ---------- */
const apres = async (scroll = true) => { await majSemaine(); dessiner(scroll); };
const A = {
  async onglet(b) { lireChamps(); if (E.onglet === b.o) return void vue.scrollTo({ top: 0, behavior: 'smooth' }); E.onglet = b.o; E.vueJour = null; dessiner(); vue.focus({ preventScroll: true }); if (b.o === 'ajouter') cut.moteur().catch(() => {}); },
  jour(b) { E.vueJour = b.d === auj() ? null : b.d; E.onglet = 'tenue'; dessiner(); },
  async exemples() { const { exemples } = await import('./samples.js'); E.items = await exemples(); await garde(...E.items); E.onglet = 'tenue'; await apres(false); },
  async sansexemples() { const ids = E.items.filter((i) => i.exemple).map((i) => i.id); E.items = E.items.filter((i) => !i.exemple); await db.oter('vetements', ...ids); await purger(ids); await apres(false); },
  async mode(b) { await proposer(E.vueJour || auj(), b.m); dessiner(true); },
  async autre() { const d = E.vueJour || auj(); await compterRefus(d); await proposer(d, E.plans[d].mode, true); dessiner(true); },
  async nul() { const d = E.vueJour || auj(), p = E.plans[d]; await compterRefus(d); E.refus.add(signature(pieces(p))); await db.ecrire('refus', [...E.refus]); await proposer(d, p.mode, true); dessiner(true); toast('Noté, cette association ne reviendra pas.'); },
  async porter() { await porter(E.vueJour || auj()); dessiner(true); },
  async annuler() { await annuler(E.vueJour || auj()); dessiner(true); },
  async refaire() { await majSemaine(true); dessiner(true); toast('Nouvelle semaine prête.'); },
  async salir(b) { const i = item(b.id); i.propre = false; await garde(i); fermer(); await apres(); toast(`${titre(i)} : au sale.`); },
  async sursis(b) { const i = item(b.id); i.sursis = (i.sursis || 0) + 1 + Math.max(0, i.ports - seuilDe(i, E.r.seuils) - (i.sursis || 0)); await garde(i); dessiner(true); },
  async propre(b) { const i = item(b.id); Object.assign(i, { propre: true, ports: 0, sursis: 0 }); await garde(i); fermer(); await apres(); },
  async laver() { const l = E.items.filter((i) => !i.propre); l.forEach((i) => Object.assign(i, { propre: true, ports: 0, sursis: 0 })); await garde(...l); E.filtre.etat = ''; await apres(false); toast(`${accord(l.length, 'vêtement')} de retour au propre.`); },
  sale() { E.onglet = 'dressing'; E.filtre = { slot: '', couleur: '', marque: '', etat: 'sale' }; dessiner(); },
  slot(b) { E.filtre.slot = b.s; dessiner(true); }, etat(b) { E.filtre.etat = b.e; dessiner(true); },
  fiche(b) { fiche(item(b.id)); }, fermer, reglages,
  async supprimer(b) { const i = item(b.id); if (!await confirmer('Supprimer ce vêtement ?', `${titre(i)} sera effacé de ton téléphone.`, 'Supprimer')) return; E.items = E.items.filter((x) => x !== i); await db.oter('vetements', i.id); await purger([i.id]); await apres(); },
  officielle(b) { const i = item(b.id); if (off.AUTO) chercherSeul(i); else officielle(i); },
  alamain(b) { fermerOff(); officielle(item(b.id)); },
  offchoix(b) { E.off.choix = +b.n; dessinerOff(); },
  async offoui() {
    const o = E.off, i = item(o.id), b = $('[data-a=offoui]');
    b.disabled = true; b.textContent = 'Découpage en cours…';
    await new Promise((r) => setTimeout(r, 60));
    let image;
    try { image = await off.decouper(o.liste[o.choix].blob); } catch (e) { b.disabled = false; b.textContent = 'Utiliser cette photo'; return rate(e, 'Cette photo ne se découpe pas. Essaie-en une autre.'); }
    const n = { ...i, perso: i.perso || (i.officielle ? undefined : i.image), image, officielle: true };
    delete n.exemple;
    await garde(n); E.items = E.items.map((x) => (x.id === n.id ? n : x));
    if (E.off === o) fermer();
    dessiner(true); toast('Photo officielle enregistrée.');
  },
  async remettre(b) { const i = item(b.id); i.image = i.perso; i.officielle = false; delete i.perso; await garde(i); fermer(); dessiner(true); toast('Ta photo est de retour.'); },
  choisirofficielle(b) { E.officiellePour = b.id; $('#photo').value = ''; $('#photo').click(); },
  modifier(b) { const i = item(b.id); fermer(); libere(E.ajout); E.ajout = { ...i, auTravail: i.travail, travail: false, choisie: true, photo: null, brut: null, apercu: URL.createObjectURL(i.image), pinceau: 'efface', rayon: 34 }; E.onglet = 'ajouter'; dessiner(); },
  async vendre(b) {
    const i = item(b.id), txt = `${titre(i)}${i.marque ? ' ' + i.marque : ''}${i.taille ? ', taille ' + i.taille : ''}. ${i.total ? 'Porté ' + accord(i.total, 'fois').replace('foiss', 'fois') + '.' : 'Jamais porté.'} Très bon état.`;
    ouvrir(`${tete('Préparer l’annonce')}<div class="pile"><p>Relis le texte, copie-le, puis colle-le dans Vinted ou ailleurs.</p><textarea class="champ" id="annonce" aria-label="Texte de l’annonce" rows="4" style="padding:12px 14px;height:auto">${esc(txt)}</textarea><div class="rang"><button class="btn plein long" data-a="copier">Copier le texte</button>${i.officielle && !i.perso ? '' : `<button class="btn long" data-a="partager" data-id="${esc(i.id)}">Enregistrer la photo</button>`}</div>${i.officielle && i.perso ? '<p class="doux">C’est ta propre photo qui sera enregistrée, pas celle de la marque.</p>' : i.officielle ? '<p class="doux">La photo d’Enfile appartient à la marque. Pour l’annonce, prends une vraie photo de ton vêtement.</p>' : ''}${aVendre(i) ? `<button class="lien" data-a="garder" data-id="${esc(i.id)}">Je le garde</button>` : ''}</div>`);
  },
  async copier() { const t = $('#annonce'); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand('copy'); } fermer(); toast('Texte copié.'); },
  async partager(b) { const i = item(b.id); await livrer(new File([i.perso || i.image], `${i.type}-${i.couleur}.png`.replace(/ /g, '-'), { type: 'image/png' })); },
  async garder(b) { const i = item(b.id); i.garder = true; await garde(i); fermer(); dessiner(true); },
  photo() { E.officiellePour = null; $('#photo').value = ''; $('#photo').click(); },
  type(b) { lireChamps(); const a = E.ajout; a.type = b.t; a.style = TYPES[b.t].style; a.auTravail = TYPES[b.t].travail; dessiner(true); },
  couleur(b) { lireChamps(); Object.assign(E.ajout, { couleur: b.c, hex: parNom(b.c).hex, choisie: true }); dessiner(true); },
  style(b) { lireChamps(); E.ajout.style = +b.s; dessiner(true); },
  async decouper() { await decouper(E.ajout); },
  async entier() { const a = E.ajout; lireChamps(); a.entier = true; a.masque = cut.plein(a.photo); await apercu(a); },
  corriger() { lireChamps(); E.ajout.corrige = true; E.ajout.histo = []; dessiner(); },
  pinceau(b) { E.ajout.pinceau = b.p; $$('[data-a=pinceau]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.p === b.p)); },
  defaire() { const a = E.ajout, m = a.histo.pop(); if (m) { a.masque = m; a.rendre(); } },
  async 'corrige-ok'() { const a = E.ajout; a.corrige = false; a.histo = null; a.probleme = ''; a.entier = false; await apercu(a); vue.scrollTop = 0; },
  'ajout-non'() { const m = E.ajout?.id; libere(E.ajout); E.ajout = null; if (m) E.onglet = 'dressing'; dessiner(); },
  async enregistrer() {
    lireChamps(); const a = E.ajout;
    if (!a.image) return toast('Il faut une image du vêtement.');
    if (!a.type) { toast('Choisis le type du vêtement.'); return $('[data-a=type]').scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    const vieux = a.id && item(a.id);
    const i = { ports: 0, total: 0, refuse: 0, propre: true, cree: Date.now(), ...(vieux || {}), id: a.id || crypto.randomUUID(), type: a.type, couleur: a.couleur, hex: a.hex, marque: a.marque, taille: a.taille, style: a.style, travail: a.auTravail, officielle: !!a.officielle, image: a.image };
    delete i.exemple;
    if (!i.officielle) delete i.perso; else if (vieux && !vieux.officielle) i.perso = vieux.image;
    await garde(i);
    E.items = vieux ? E.items.map((x) => (x === vieux ? i : x)) : [...E.items, i];
    libere(a); E.ajout = null; navigator.storage?.persist?.().catch(() => {});
    if (vieux) E.onglet = 'dressing';
    await apres(false); toast(vieux ? 'Modifié.' : `${titre(i)} ajouté.`);
    // Avec une marque, la recherche a de quoi trouver le bon modèle : on propose tout de suite.
    if (!vieux && off.AUTO && i.marque) chercherSeul(i);
  },
  async jourtravail(b) { const j = +b.j, t = E.r.travail; E.r.travail = t.includes(j) ? t.filter((x) => x !== j) : [...t, j]; await db.ecrire('reglages', E.r); const off = Object.values(E.plans).filter((p) => p.date >= auj() && p.mode === 'travail' && !p.porte && !estTravail(p.date)).map((p) => p.date); off.forEach((d) => delete E.plans[d]); if (off.length) await db.oter('plans', ...off); await apres(); const y = feuille.scrollTop; reglages(); feuille.scrollTop = y; },
  async seuil(b) { E.r.seuils[b.t] = Math.min(60, Math.max(1, (E.r.seuils[b.t] ?? TYPES[b.t].seuil) + +b.n)); await db.ecrire('reglages', E.r); const y = feuille.scrollTop; reglages(); feuille.scrollTop = y; $(`[data-a=seuil][data-t="${b.t}"][data-n="${b.n}"]`).focus({ preventScroll: true }); dessiner(true); },
  async position() { toast('Recherche de ta position…'); let l; try { l = await maPosition(); } catch (e) { return rate(e, 'Position refusée ou introuvable. Tu peux choisir une ville.'); } await lieu({ ...l, suivre: true }); },
  async ville(b) { await lieu({ lat: +b.lat, lon: +b.lon, nom: b.n }); },
  async sanslieu() { E.r.lieu = null; E.meteo = {}; await db.ecrire('reglages', E.r); await db.ecrire('meteo', null); reglages(); dessiner(true); },
  exporter, importer() { $('#import').value = ''; $('#import').click(); },
  async oublier() { E.refus.clear(); await db.ecrire('refus', []); fermer(); const d = E.vueJour || auj(); if (E.plans[d]?.epuise) await proposer(d, E.plans[d].mode); await apres(); toast('Refus oubliés.'); },
};
async function purger(ids) { const s = new Set(ids), l = Object.values(E.plans).filter((p) => p.ids?.some((i) => s.has(i)) && p.date >= auj() && !p.porte).map((p) => p.date); l.forEach((d) => delete E.plans[d]); if (l.length) await db.oter('plans', ...l); }
async function lieu(l) { E.r.lieu = l; await db.ecrire('reglages', E.r); const ok = await majMeteo(true); fermer(); if (ok) { await majSemaine(true); toast('Météo activée, semaine ajustée.'); } dessiner(true); }
async function majMeteo(force) {
  if (!E.r.lieu) return false;
  const m = await db.lire('meteo');
  if (m) E.meteo = m.jours;
  if (!force && m && Date.now() - m.quand < 3 * 36e5) return true;
  try {
    if (E.r.lieu.suivre && !force) { try { E.r.lieu = { ...(await maPosition()), suivre: true }; await db.ecrire('reglages', E.r); } catch { /* on garde la dernière position */ } }
    E.meteo = await previsions(E.r.lieu); await db.ecrire('meteo', { quand: Date.now(), jours: E.meteo }); return true;
  } catch (e) { rate(e, 'Météo indisponible pour le moment.'); return false; }
}

// Une seule action à la fois : un double appui ne compte pas deux ports.
let occupe = false;
feuille.addEventListener('close', () => { if (!feuille.open) fermerOff(); });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) { if (e.target === feuille) fermer(); return; }
  if (occupe) return;
  const longue = ['supprimer', 'decouper', 'enregistrer'].includes(b.dataset.a) ? b.dataset.a : '';
  if (longue !== 'supprimer') occupe = true;
  try { await A[b.dataset.a]?.({ ...b.dataset }); } catch (err) { if (err?.name !== 'AbortError') rate(err); } finally { occupe = false; }
});
document.addEventListener('change', (e) => {
  const f = e.target.dataset?.f;
  if (f) { if (f === 'tri') E.tri = e.target.value; else E.filtre[f] = e.target.value; dessiner(true); }
  if (e.target.id === 'photo' && e.target.files[0]) {
    const i = item(E.officiellePour); E.officiellePour = null;
    if (i) A.modifier({ id: i.id });
    nouvellePhoto(e.target.files[0], i ? true : undefined).catch(rate);
  }
  if (e.target.id === 'import' && e.target.files[0]) importer(e.target.files[0]).catch(rate);
});
document.addEventListener('input', (e) => { if (e.target.id === 'recherche') $('#chercher').href = recherche(e.target.value.trim()); });
document.addEventListener('submit', async (e) => {
  if (e.target.matches('[data-precise]')) {
    e.preventDefault(); const i = item(E.off?.id); if (!i || occupe) return;
    i.detail = e.target.d.value.trim(); document.activeElement?.blur();
    try { await garde(i); } catch (err) { rate(err); }
    fermerOff(); return void chercherSeul(i);
  }
  if (!e.target.matches('[data-ville]')) return;
  e.preventDefault();
  const q = e.target.v.value.trim(); if (!q) return;
  try { const l = await chercherVille(q); $('#villes').innerHTML = l.length ? l.map((v) => `<button class="btn petit" data-a="ville" data-lat="${v.lat}" data-lon="${v.lon}" data-n="${esc(v.nom)}">${esc(v.nom)}, ${esc(v.detail)}</button>`).join('') : '<p>Aucune ville trouvée.</p>'; } catch (err) { rate(err, 'Recherche impossible sans connexion.'); }
});

/* ---------- Démarrage ---------- */
async function charger() {
  const [items, plans, r, refus] = await Promise.all([db.tout('vetements'), db.tout('plans'), db.lire('reglages'), db.lire('refus')]);
  E.items = items; E.plans = Object.fromEntries(plans.map((p) => [p.date, p])); E.r = { ...structuredClone(DEFAUT), ...(r || {}) }; E.refus = new Set(refus || []);
  E.meteo = (await db.lire('meteo'))?.jours || {};
  if (items.length) await majSemaine();
}
let jourCourant = auj();
async function reveil() {
  if (document.visibilityState !== 'visible' || !E.r) return;
  const change = jourCourant !== auj(); jourCourant = auj();
  if (change) { E.vueJour = null; if (E.items.length) await majSemaine(); if (E.onglet !== 'ajouter') dessiner(); }
  const avant = JSON.stringify(E.meteo); await majMeteo(false);
  if (avant !== JSON.stringify(E.meteo)) { if (E.items.length) await majSemaine(); if (E.onglet !== 'ajouter') dessiner(true); }
}
document.addEventListener('visibilitychange', () => reveil().catch(console.error));
try { await charger(); dessiner(); reveil().catch(console.error); } catch (e) { console.error(e); vue.innerHTML = '<section class="vide"><h2>Stockage indisponible</h2><p>L’appli ne peut pas enregistrer ici. Ouvre-la dans Safari, hors navigation privée.</p></section>'; }
// Nouvelle version installée : on recharge, sauf si une saisie est en cours (elle s'appliquera à la prochaine ouverture).
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!E.ajout && !feuille.open && !occupe) location.reload(); });
if ('serviceWorker' in navigator && location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname)) navigator.serviceWorker?.register('./sw.js').catch(console.error);
