import { cors, rateLimit } from './_verify.js';
const HEADERS = {
  'User-Agent': 'TekitSushiMiniApp/1.0 (contact: gigand.group@gmail.com)',
  'Accept-Language': 'uz,ru,en',
}
/* Toshkent manzillari uchun kesh: bir xil so'rov 10 daqiqada tashqi
   xizmatdan qayta so'ralmaydi (takliflarni tezlashtiradi). */
const geoCache = new Map()
const GEO_TTL = 10 * 60 * 1000

/* Qidiruv: Photon (photon.komoot.io, OpenStreetMap ma'lumoti) — yozayotganda
   taklif berish uchun mo'ljallangan, tez. Band bo'lsa yoki topmasa Nominatim
   ishlatiladi. PHOTON_URL bilan o'z serverimizdagi Photon'ga o'tkazish mumkin. */
const PHOTON = (process.env.PHOTON_URL || 'https://photon.komoot.io').replace(/\/+$/, '')
const TASHKENT = { w: 69.05, s: 41.15, e: 69.55, n: 41.48 }
const MAX_RESULTS = 6

/* Bitta taklif: title — joy nomi yoki ko'cha+uy, sub — qolgan manzil,
   label — buyurtmaga yoziladigan to'liq manzil matni. */
function photonItem(f) {
  const p = f?.properties || {}
  const [lon, lat] = f?.geometry?.coordinates || []
  if (!isFinite(lat) || !isFinite(lon)) return null
  const street = [p.street, p.housenumber].filter(Boolean).join(' ')
  const title = p.name || street
  if (!title) return null
  const uniq = (list) => list.filter((x, i) => x && list.indexOf(x) === i)
  const rest = uniq([p.name ? street : '', p.district || p.locality, p.city || p.county]).filter((x) => x !== title)
  return { title, sub: rest.join(', '), label: [title, ...rest].join(', '), lat: Number(lat), lon: Number(lon), kind: p.osm_value }
}

async function searchPhoton(q) {
  const u = new URL(`${PHOTON}/api/`)
  u.search = new URLSearchParams({
    q, limit: '15', lat: '41.311', lon: '69.279',
    bbox: `${TASHKENT.w},${TASHKENT.s},${TASHKENT.e},${TASHKENT.n}`,
  }).toString()
  const r = await fetch(u, { headers: { 'User-Agent': 'TekitSushiMiniApp/1.0' }, signal: AbortSignal.timeout(4000) })
  if (!r.ok) throw new Error(`photon ${r.status}`)
  const j = await r.json()
  const seen = new Set()
  const out = []
  for (const f of j?.features || []) {
    const x = photonItem(f)
    /* Metro kirishlari bir xil nom bilan 4-6 marta keladi: bittasi yetadi */
    if (!x || x.kind === 'subway_entrance' || seen.has(x.label.toLowerCase())) continue
    seen.add(x.label.toLowerCase())
    delete x.kind
    out.push(x)
    if (out.length >= MAX_RESULTS) break
  }
  return out
}

async function searchNominatim(q) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${MAX_RESULTS}&countrycodes=uz&accept-language=uz,ru,en&viewbox=${TASHKENT.w},${TASHKENT.n},${TASHKENT.e},${TASHKENT.s}&bounded=1&q=${encodeURIComponent(q)}`
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(7000) })
  if (!r.ok) throw new Error(`nominatim ${r.status}`)
  const j = await r.json()
  return (Array.isArray(j) ? j : []).map((x) => {
    const label = String(x.display_name || '')
    const [title, ...rest] = label.split(', ')
    return { title, sub: rest.slice(0, 3).join(', '), label, lat: Number(x.lat), lon: Number(x.lon) }
  }).filter((x) => x.label && isFinite(x.lat))
}

export default async function handler(req, res) {
  // Spimga qarshi: IP bo'yicha daqiqada 60 so'rov (yozayotganda takliflar uchun yetarli)
  if (!(await rateLimit(req, 'geo', 60, 60 * 1000))) return res.status(429).json({ ok: false, error: 'too_many' });
  const q = String(req.query.q || '').trim().slice(0, 120)
  if (q.length >= 3) {
    cors(res, 'GET, OPTIONS')
    const key = 's:' + q.toLowerCase()
    const hit = geoCache.get(key)
    if (hit && Date.now() - hit.t < GEO_TTL) return res.status(200).json({ ok: true, results: hit.r })
    let results = []
    let answered = false
    for (const search of [searchPhoton, searchNominatim]) {
      try { results = await search(q); answered = true } catch (e) { console.error('geocode', e?.message) }
      if (results.length) break
    }
    /* Ikkala xizmat ham javob bermagan bo'lsa bo'sh natijani eslab qolmaymiz */
    if (answered) {
      if (geoCache.size > 500) geoCache.delete(geoCache.keys().next().value)
      geoCache.set(key, { t: Date.now(), r: results })
    }
    return res.status(200).json({ ok: true, results })
  }
  const lat = Number(req.query.lat)
  const lon = Number(req.query.lon)
  if (!isFinite(lat) || !isFinite(lon)) return res.status(400).json({ ok: false })
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18`,
      { headers: HEADERS, signal: AbortSignal.timeout(7000) }
    )
    if (!r.ok) return res.status(200).json({ ok: false })
    const j = await r.json()
    const a = j?.address || {}
    const road = a.house_number ? `${a.road || a.pedestrian || ''} ${a.house_number}`.trim() : (a.road || a.pedestrian || '')
    const area = a.city_district || a.suburb || a.neighbourhood || a.quarter || ''
    const city = a.city || a.town || a.village || a.municipality || ''
    const parts = [area, road, city].filter(Boolean)
    cors(res, 'GET, OPTIONS')
    res.setHeader('Cache-Control', 'public, max-age=600')
    return res.status(200).json({ ok: parts.length > 0, addr: parts.join(', ') })
  } catch {
    return res.status(200).json({ ok: false })
  }
}
