// Météo gratuite et sans clé : Open-Meteo (CC BY 4.0).
export async function previsions({ lat, lon }) {
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({ latitude: lat.toFixed(2), longitude: lon.toFixed(2), daily: 'weather_code,temperature_2m_max,apparent_temperature_max,apparent_temperature_min,precipitation_sum', timezone: 'auto', forecast_days: 8 });
  const r = await fetch(u, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('météo ' + r.status);
  const d = (await r.json()).daily;
  return Object.fromEntries(d.time.map((j, i) => {
    const code = d.weather_code[i], pluie = d.precipitation_sum[i] ?? 0;
    return [j, { max: Math.round(d.temperature_2m_max[i]), temp: Math.round(d.apparent_temperature_max[i] * 0.6 + d.apparent_temperature_min[i] * 0.4), pluie, soleil: code <= 2, ciel: ciel(code, pluie) }];
  }));
}
const ciel = (c, p) => (c >= 95 ? 'orage' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'neige' : c >= 51 ? (p < 4 ? 'pluie légère' : 'pluie') : c >= 45 ? 'brouillard' : c === 3 ? 'nuageux' : c === 2 ? 'éclaircies' : 'soleil');
export async function chercherVille(nom) {
  const u = new URL('https://geocoding-api.open-meteo.com/v1/search');
  u.search = new URLSearchParams({ name: nom, count: 5, language: 'fr' });
  const r = await fetch(u, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('ville ' + r.status);
  return ((await r.json()).results || []).map((v) => ({ lat: v.latitude, lon: v.longitude, nom: v.name, detail: [v.admin1, v.country].filter(Boolean).join(', ') }));
}
export const maPosition = () => new Promise((ok, ko) => {
  if (!navigator.geolocation) return ko(new Error('indisponible'));
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, nom: 'Ma position' }), ko, { timeout: 12000, maximumAge: 36e5 });
});
