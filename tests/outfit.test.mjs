import test from 'node:test';
import assert from 'node:assert/strict';
import { generer, planifier, TYPES, slotDe, aLaver, signature, titre } from '../js/outfit.js';
import { nommer, COULEURS, parNom, fondu, contraste, dominante } from '../js/colors.js';
let n = 0;
const v = (type, couleur, x = {}) => ({ id: type + '-' + couleur + '-' + n++, type, couleur, hex: parNom(couleur).hex, style: TYPES[type].style, travail: TYPES[type].travail, propre: true, ports: 0, total: 0, ...x });
const dressing = () => [v('blazer', 'marine'), v('veste', 'camel'), v('pull', 'écru'), v('pull', 'bordeaux'), v('sweat', 'gris'), v('tshirt', 'blanc'), v('tshirt', 'noir'), v('tshirt', 'gris'), v('pantalon', 'beige'), v('pantalon', 'anthracite'), v('jean', 'bleu'), v('jogging', 'gris'), v('baskets', 'blanc'), v('casquette', 'marine')];
const D = '2027-01-05';
const pieces = (d, r) => r.ids.map((id) => d.find((i) => i.id === id));
const slots = (d, r) => pieces(d, r).map(slotDe).sort().join();

test('au travail : ni jogging ni casquette, et trois couches par temps froid', () => {
  const d = dressing();
  for (let k = 0; k < 60; k++) {
    const r = generer(d, { date: D, mode: 'travail', temp: 5, soleil: true });
    assert.equal(slots(d, r), 'bas,base,pieds,pull,veste');
    assert.ok(pieces(d, r).every((i) => i.travail));
  }
});
test('chaud : ni pull ni veste', () => { const d = dressing(); assert.equal(slots(d, generer(d, { date: D, mode: 'travail', temp: 26 })), 'bas,base,pieds'); });
test('le linge sale n’est jamais proposé', () => {
  const d = dressing(); d.forEach((i) => { if (i.couleur === 'blanc' && i.type === 'tshirt') i.propre = false; });
  for (let k = 0; k < 40; k++) assert.ok(pieces(d, generer(d, { date: D, mode: 'sortie', temp: 25 })).every((i) => i.propre));
});
test('casquette : en sortie au soleil, pas par forte pluie', () => {
  const d = dressing();
  assert.ok(slots(d, generer(d, { date: D, mode: 'sortie', temp: 24, soleil: true })).includes('tete'));
  assert.ok(!slots(d, generer(d, { date: D, mode: 'sortie', temp: 24, soleil: false, pluie: 12 })).includes('tete'));
});
test('maison : jogging préféré, sans chaussures ni veste', () => {
  const d = dressing(), r = generer(d, { date: D, mode: 'maison', temp: 8 });
  assert.ok(pieces(d, r).some((i) => i.type === 'jogging')); assert.ok(!slots(d, r).match(/pieds|veste/));
});
test('dit ce qui manque', () => {
  assert.deepEqual(generer([], { date: D, mode: 'travail' }).manque, ['un haut', 'un bas', 'des chaussures']);
  assert.deepEqual(generer([v('tshirt', 'blanc'), v('baskets', 'blanc')], { date: D, mode: 'travail' }).manque, ['un bas']);
});
test('une association refusée ne revient pas', () => {
  const d = [v('tshirt', 'blanc'), v('tshirt', 'noir'), v('jean', 'bleu'), v('baskets', 'blanc')], refus = new Set();
  const c = { date: D, mode: 'travail', temp: 25 };
  const a = generer(d, c, { refus }); refus.add(signature(pieces(d, a)));
  const b = generer(d, c, { refus }); assert.notDeepEqual(a.ids, b.ids); refus.add(signature(pieces(d, b)));
  assert.equal(generer(d, c, { refus }).epuise, true);
});
test('jamais deux couleurs fortes si un neutre existe', () => {
  const d = [v('tshirt', 'rouge'), v('tshirt', 'blanc'), v('pantalon', 'vert'), v('baskets', 'blanc')];
  for (let k = 0; k < 30; k++) assert.ok(!pieces(d, generer(d, { date: D, mode: 'travail', temp: 25 })).some((i) => i.couleur === 'rouge'));
});
test('semaine : cinq tenues différentes, jamais le même pull deux jours de suite', () => {
  const j = [5, 6, 7, 8, 9].map((x) => `2027-01-0${x}`);
  for (let k = 0; k < 20; k++) {
    const d = dressing(), p = planifier(d, j, Object.fromEntries(j.map((x) => [x, { temp: 6 }])));
    assert.equal(new Set(j.map((x) => signature(pieces(d, p[x])))).size, 5);
    const pull = j.map((x) => pieces(d, p[x]).find((i) => slotDe(i) === 'pull').id);
    pull.slice(1).forEach((x, i) => assert.notEqual(x, pull[i]));
  }
});
test('semaine : garde la tenue portée, remplace celle devenue sale', () => {
  const d = dressing(), j = ['2027-01-05', '2027-01-06'], p = planifier(d, j, {});
  p[j[0]].porte = true; d.find((i) => i.id === p[j[1]].ids.find((x) => x.includes('tshirt'))).propre = false;
  const q = planifier(d, j, {}, p);
  assert.equal(q[j[0]], p[j[0]]); assert.notDeepEqual(q[j[1]].ids, p[j[1]].ids);
});
test('lavage conseillé au seuil, réglable, avec sursis', () => {
  const j = v('jean', 'bleu', { ports: 8 });
  assert.ok(aLaver(j)); assert.ok(!aLaver(j, { jean: 10 })); assert.ok(!aLaver({ ...j, sursis: 2 })); assert.ok(!aLaver(v('baskets', 'blanc', { ports: 99 })));
});
test('couleurs : noms stables, dominante et fondu lisible', () => {
  COULEURS.forEach((c) => { assert.equal(nommer(c.hex), c.nom); const f = fondu(c.hex); assert.ok(contraste(f.fond, f.encre) >= 4.5, c.nom); });
  assert.equal(nommer(dominante(new Uint8ClampedArray([107, 47, 54, 255, 110, 50, 56, 255, 255, 255, 255, 0]))), 'bordeaux');
});
test('accords', () => { assert.equal(titre(v('baskets', 'blanc')), 'Baskets blanches'); assert.equal(titre(v('chemise', 'bleu ciel')), 'Chemise bleu ciel'); assert.equal(titre(v('veste', 'noir')), 'Veste noire'); assert.equal(titre(v('jean', 'noir')), 'Jean noir'); });
