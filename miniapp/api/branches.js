// GET /api/branches — filiallar va fulfillment sozlamalari (ochiq endpoint:
// faqat tasdiqlangan biznes faktlari, shaxsiy ma'lumot yo'q).
// GET|POST /api/branches?type=quote — yetkazib berish narxi va qamrovi.
// Hobby rejada bir deploymentga eng ko'pi bilan 12 ta serverless funksiya
// ruxsat etilgani uchun delivery-quote shu faylga birlashtirildi; eski
// /api/delivery-quote yo'li vercel.json rewrite orqali shu yerga keladi.
import { getPool } from './_db.js'
import { cors, rateLimit } from './_verify.js'
import { BRANCHES, pickupCfgFrom, deliveryCfgFrom, readSettings } from './_fulfillment.js'
import { quoteDelivery } from './_delivery.js'


export default async (req, res) => {
  cors(res)
  const type = (req.query && req.query.type) || ''
  if (type === 'quote') return quoteHandler(req, res)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ ok: false })
  let pickup_cfg = null
  let delivery = deliveryCfgFrom({}, process.env)
  try {
    const P = getPool()
    if (P) {
      const s = await readSettings(P)
      pickup_cfg = pickupCfgFrom(s)
      delivery = deliveryCfgFrom(s, process.env)
    }
  } catch { /* DB yo'q: tasdiqlangan faktlar qoladi */ }
  return res.status(200).json({ ok: true, branches: BRANCHES, pickup_cfg, delivery })
}

// Yetkazib berish narxi va qamrov so'rovi.
// Narx: DELIVERY_FREE_THRESHOLD (200 000) dan yuqorida bepul; pastida
// Millennium/Noor API (env to'ldirilgach) yoki standart narx (DELIVERY_FEE).
// Qamrov: lat/lon berilsa shahar tekshiriladi — Toshkent bo'lmasa 'outside';
// aniqlab bo'lmasa 'unknown' (buyurtma bloklanmaydi, UI halol holat ko'rsatadi).
// ETA: settingsda delivery_eta_minutes kiritilmaguncha null qaytadi
// (0 yoki "darhol" sifatida ko'rsatilmaydi).
async function quoteHandler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!(await rateLimit(req, 'dq', 30, 60 * 1000))) return res.status(429).json({ ok: false });

  const b = req.method === 'POST' ? (req.body || {}) : req.query;
  const subtotal = Math.max(0, Math.round(Number(b.subtotal) || 0));
  const address = String(b.address || '').slice(0, 300);
  const lat = Number(b.lat), lon = Number(b.lon);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

  let eta_minutes = null;
  let threshold = Number(process.env.DELIVERY_FREE_THRESHOLD || 200000);
  try {
    const qpool = getPool();
    if (qpool) {
      const cfg = deliveryCfgFrom(await readSettings(qpool), process.env);
      eta_minutes = cfg.eta_minutes;
      // Bepul yetkazish chegarasi admin panel'dan o'qiladi (env faqat zaxira).
      threshold = cfg.threshold;
    }
  } catch { /* DB yo'q — eta null, chegara env'dan qoladi */ }
  if (subtotal >= threshold) {
    return res.status(200).json({ ok: true, free: true, fee: 0, threshold, coverage: hasCoords ? 'ok' : 'unknown', eta_minutes });
  }

  // Qamrov: shahar nomi ishonchsiz (Nominatim mahalla nomini qaytaradi),
  // shuning uchun Toshkent bbox bo'yicha tekshiramiz.
  let coverage = 'unknown';
  if (hasCoords) coverage = (lat >= 41.10 && lat <= 41.52 && lon >= 69.00 && lon <= 69.60) ? 'ok' : 'outside';

  const q = await quoteDelivery({ address, subtotal, ...(hasCoords ? { lat, lon } : {}) });
  // Narx noma'lum bo'lsa fee: null — mijozga "buyurtma tasdiqlanganda
  // hisoblanadi" deb ko'rsatiladi, taxminiy summa ko'rsatilmaydi.
  const fee = q.price == null || !Number.isFinite(Number(q.price))
    ? null
    : Math.max(0, Math.round(Number(q.price)));
  return res.status(200).json({ ok: true, free: false, fee, provider: q.provider, source: q.source, threshold, coverage, eta_minutes });
}
