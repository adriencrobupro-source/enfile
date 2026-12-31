import test from 'node:test';
import assert from 'node:assert/strict';
import relais from '../relais/src/index.js';
const SITE = 'https://site.test', env = { CLE_SERPAPI: 'secret-123', ORIGINES: SITE };
const appel = (p, o = SITE, e = env) => relais.fetch(new Request('https://r.test' + p, { headers: o ? { origin: o } : {} }), e);
const avec = async (faux, fn) => { const f = globalThis.fetch; globalThis.fetch = faux; try { return await fn(); } finally { globalThis.fetch = f; } };
const serp = { images_results: [
  { thumbnail: 'https://t.test/1.jpg', original: 'https://shop.test/1.jpg', title: 'Carhartt WIP Heart', source: 'Carhartt', link: 'https://www.carhartt-wip.com/x', original_width: 900, original_height: 1100 },
  { thumbnail: 'http://t.test/2.jpg', original: 'https://shop.test/2.jpg' },
] };
const ok = async () => Response.json(serp);

test('refuse les autres sites et les recherches vides', async () => {
  assert.equal((await appel('/photos?q=pull', 'https://ailleurs.test')).status, 403);
  assert.equal((await appel('/photos?q=pull', '')).status, 403);
  assert.equal((await appel('/photos?q=a')).status, 400);
});
test('la clé ne sort jamais', async () => {
  const r = await avec(ok, () => appel('/photos?q=carhartt+noir')), t = await r.text();
  assert.equal(r.status, 200); assert.ok(!t.includes('secret-123'));
  const p = JSON.parse(t).photos; assert.equal(p.length, 1); assert.equal(p[0].site, 'www.carhartt-wip.com');
  const bad = await avec(async (u) => { throw new Error(u); }, () => appel('/photos?q=carhartt+noir'));
  assert.equal(bad.status, 502); assert.ok(!(await bad.text()).includes('secret'));
});
test('ne sert que les images signées, et seulement des images', async () => {
  const [p] = (await (await avec(ok, () => appel('/photos?q=carhartt+noir'))).json()).photos, g = new URL(p.grande);
  const img = async () => new Response('x', { headers: { 'content-type': 'image/jpeg' } });
  const r = await avec(img, () => appel(g.pathname + g.search));
  assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), SITE);
  g.searchParams.set('u', 'https://autre.test/'); assert.equal((await avec(img, () => appel(g.pathname + g.search))).status, 403);
  const v = new URL(p.vignette);
  for (const type of ['text/html', 'image/svg+xml']) assert.equal((await avec(async () => new Response('x', { headers: { 'content-type': type } }), () => appel(v.pathname + v.search))).status, 502);
});
test('dit quand le quota ou la clé pose problème', async () => {
  for (const [s, e] of [[429, 'quota'], [401, 'cle'], [500, 'panne']]) assert.equal((await (await avec(async () => new Response('{}', { status: s }), () => appel('/photos?q=pull+noir'))).json()).erreur, e);
});
