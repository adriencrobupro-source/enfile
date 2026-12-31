// Relais d'Enfile (Cloudflare Workers, offre gratuite).
// Il cache la clé SerpApi et rend les photos des boutiques lisibles par l'appli.
// Il ne reçoit que des mots (marque, type, couleur), jamais de photo, et n'enregistre rien.
const MAX = 40, POIDS = 12e6;
const TYPES = /^image\/(jpeg|png|webp|avif|gif)\b/i;
const enc = new TextEncoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Seules les adresses que le relais a lui-même données peuvent être demandées : il ne sert pas de proxy ouvert.
const cle = (env) => crypto.subtle.importKey('raw', enc.encode('enfile:' + env.CLE_SERPAPI), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const signer = async (k, u) => b64(await crypto.subtle.sign('HMAC', k, enc.encode(u))).slice(0, 27);

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origine = req.headers.get('origin') || '';
    const permis = (env.ORIGINES || '').split(',').map((s) => s.trim()).includes(origine);
    const tetes = { 'access-control-allow-origin': permis ? origine : 'null', vary: 'origin', 'x-content-type-options': 'nosniff' };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...tetes, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    if (req.method !== 'GET') return json({ erreur: 'methode' }, 405);
    if (url.pathname === '/') return json({ relais: 'enfile', pret: !!env.CLE_SERPAPI });
    if (!permis) return json({ erreur: 'origine' }, 403);
    if (!env.CLE_SERPAPI) return json({ erreur: 'cle' }, 500);
    try {
      if (url.pathname === '/photos') return await photos(url, env, json);
      if (url.pathname === '/image') return await image(url, env, tetes, json);
    } catch (e) {
      console.error(e.name); // pas de détail : l'adresse appelée contient la clé
      return json({ erreur: 'panne' }, 502);
    }
    return json({ erreur: 'inconnu' }, 404);
  },
};

async function photos(url, env, json) {
  const q = (url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim();
  if (q.length < 3 || q.length > 120) return json({ erreur: 'recherche' }, 400);
  const u = 'https://serpapi.com/search.json?' + new URLSearchParams({ engine: 'google_images', q, hl: 'fr', gl: 'fr', safe: 'active', api_key: env.CLE_SERPAPI });
  // La même recherche dans la journée ne compte qu'une fois.
  const r = await fetch(u, { signal: AbortSignal.timeout(20000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '300-599': 0 } } });
  if (r.status === 429) return json({ erreur: 'quota' }, 429);
  if (r.status === 401 || r.status === 403) return json({ erreur: 'cle' }, 500);
  if (!r.ok) return json({ erreur: 'panne' }, 502);
  const d = await r.json(), k = await cle(env), base = url.origin + '/image?';
  const lien = async (x) => base + new URLSearchParams({ u: x, s: await signer(k, x) });
  const web = (x) => typeof x === 'string' && /^https:\/\//.test(x);
  const l = (d.images_results || []).filter((i) => web(i.thumbnail) && web(i.original)).slice(0, MAX);
  return json({ photos: await Promise.all(l.map(async (i) => ({
    vignette: await lien(i.thumbnail), grande: await lien(i.original), largeur: i.original_width || 0, hauteur: i.original_height || 0,
    titre: String(i.title || '').slice(0, 160), source: String(i.source || '').slice(0, 60), site: web(i.link) ? new URL(i.link).hostname : '',
  }))) });
}

async function image(url, env, tetes, json) {
  const u = url.searchParams.get('u') || '', s = url.searchParams.get('s') || '';
  if (s !== await signer(await cle(env), u)) return json({ erreur: 'signature' }, 403);
  const r = await fetch(u, { headers: { accept: 'image/webp,image/jpeg,image/png,*/*;q=0.5' }, signal: AbortSignal.timeout(12000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '300-599': 0 } } });
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !TYPES.test(type) || +(r.headers.get('content-length') || 0) > POIDS) return json({ erreur: 'image' }, 502);
  return new Response(r.body, { headers: { ...tetes, 'content-type': type, 'cache-control': 'private, max-age=86400', 'content-security-policy': "default-src 'none'; sandbox" } });
}
