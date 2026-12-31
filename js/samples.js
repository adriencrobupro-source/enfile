// Garde-robe d'exemple, pour essayer l'appli avant de prendre des photos.
import { SVG } from './samples-svg.js';
import { TYPES } from './outfit.js';
import { parNom } from './colors.js';
import { toile, enBlob } from './cutout.js';
const L = [
  ['blazer', 'marine'], ['veste', 'camel'], ['veste', 'kaki'], ['pull', 'écru'], ['pull', 'bordeaux'], ['sweat', 'gris'],
  ['tshirt', 'blanc'], ['tshirt', 'noir'], ['tshirt', 'bleu ciel'], ['tshirt', 'gris'],
  ['costume', 'marine'], ['pantalon', 'beige'], ['pantalon', 'anthracite'], ['jean', 'bleu'], ['jogging', 'gris'],
  ['baskets', 'blanc'], ['baskets', 'marron'], ['casquette', 'marine'],
];
export async function exemples() {
  return Promise.all(L.map(async ([type, couleur], n) => {
    const t = TYPES[type], hex = parNom(couleur).hex;
    const [dessin, vb] = SVG[t.slot === 'base' ? 'base' : t.slot];
    const [, , w, h] = vb.split(' ').map(Number), k = 2;
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * k}" height="${h * k}" viewBox="${vb}">${dessin.replaceAll('COLOR', hex)}</svg>`);
    await img.decode();
    const c = toile(w * k, h * k);
    c.getContext('2d').drawImage(img, 0, 0);
    return { id: 'ex-' + n, exemple: true, type, couleur, hex, marque: '', taille: '', style: t.style, travail: t.travail, propre: true, ports: 0, total: 0, refuse: 0, image: await enBlob(c), cree: Date.now() + n };
  }));
}
