/* Tekit Sushi — oddiy Node serveri (VPS uchun).
 *
 * Maqsad: Vercel serverless funksiyalari (miniapp/api/*.js) va qurilgan
 * frontend (dist/) BITTAServerda ishlasin, kodni qayta yozmasdan.
 * Vercel'da hech narsa o'zgarmaydi — bu server faqat VPSda ishlatiladi.
 *
 * Ishga tushirish:  npm run start:server   (PORT orqali port tanlanadi)
 * Qayta yozmalar (vercel.json dagilari bir xil qayta yaratiladi):
 *   /telegram/webhook          -> /api/telegram
 *   /api/webhook/delivery      -> /api/webhook?type=delivery
 *   /api/webhook/payment       -> /api/webhook?type=payment
 *   /api/delivery-quote        -> /api/branches?type=quote
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { recordReviewClick } from '../api/_reviews.js';
import { getPool } from '../api/_db.js';
import { createDelivery, addrNoteFrom, saveTaxiError } from '../api/_delivery.js';
import { checkIikoOrders } from '../api/_iiko.js';
import { syncOrderGroup } from '../api/_order_group.js';
import { installAlerts, alertRequests, reportClient } from '../api/_alerts.js';
import { rateLimit, rateLimitKey } from '../api/_verify.js';
import { pollDeliveryStates, noDriverWatchdog } from '../api/_delivery_poll.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(__dirname, '..', 'api');
const distDir = path.join(__dirname, '..', 'dist');

// Barcha xatolar muammolar guruhiga (api/_alerts.js)
installAlerts();

const app = express();
app.disable('x-powered-by');

// vercel.json bilan bir xil xavfsizlik sarlavhalari
/* CSP Report-Only: hozircha faqat HISOBOT beradi, hech narsani bloklamaydi.
   Bir hafta brauzer konsolida ogohlantirmasiz chiqsa, Report-Only so'zini
   olib tashlab majburiy qilamiz. */
const CSP_REPORT_ONLY = "default-src 'self'; script-src 'self' 'unsafe-inline' https://telegram.org https://*.telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src https://oauth.telegram.org https://telegram.org; frame-ancestors 'self' https://*.telegram.org https://telegram.org; object-src 'none'; base-uri 'self'";
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy-Report-Only', CSP_REPORT_ONLY);
  next();
});

/* Yagona manzil: www. va app. orqali ochilgan SAHIFA asosiy domenga (APP_ORIGIN,
   https://tekit.uz) o'tkaziladi. Savat, sevimlilar va kirish sessiyasi har bir
   manzilda ALOHIDA saqlanadi — ikki manzil bo'lsa ma'lumot "yo'qolgandek" ko'rinardi.
   Faqat sahifalar: /api, bot webhooki va fayllar (eski ochiq oynalar uchun)
   avvalgidek ishlayveradi. */
let mainOrigin = '', mainHost = '';
try { const u = new URL(process.env.APP_ORIGIN || process.env.WEBAPP_URL || ''); mainOrigin = u.origin; mainHost = u.hostname; } catch {}
app.use((req, res, next) => {
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  if (!mainHost || (host !== `www.${mainHost}` && host !== `app.${mainHost}`)) return next();
  if ((req.method !== 'GET' && req.method !== 'HEAD') || /^\/(api|telegram|assets)(\/|$)/.test(req.path) || path.extname(req.path)) return next();
  res.setHeader('Cache-Control', 'no-cache');
  res.redirect(302, mainOrigin + '/' + req.originalUrl.replace(/^\/+/, ''));
});

// Vercel JSON tanani o'zi parse qiladi — shu yerda ham xuddi shunday
app.use(express.json({ limit: '2mb' }));
app.use(alertRequests);

// api/*.js dagi barcha handlerlar (faqat _ bilan boshlanmaganlari)
const handlers = {};
for (const f of fs.readdirSync(apiDir).filter((f) => f.endsWith('.js') && !f.startsWith('_'))) {
  const name = f.slice(0, -3);
  const mod = await import(path.join(apiDir, f));
  if (typeof mod.default === 'function') handlers[name] = mod.default;
}

// Handlerlar Vercel shaklida (req, res): req.url to'liq bo'lishi kerak
const call = (name, req, res, urlOverride) => {
  const h = handlers[name];
  if (!h) return res.status(404).json({ ok: false, error: 'no handler' });
  if (urlOverride) req.url = urlOverride;
  return Promise.resolve(h(req, res)).catch((e) => {
    console.error(`api ${name}:`, e?.message || e);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'Server xatosi' });
  });
};

// vercel.json rewrites — birma-bir
// Express 5 da req.query faqat getter (ESM strict rejimda yozish xato beradi) —
// merge qilib own property sifatida yozamiz
const setQuery = (req, extra) => {
  const merged = Object.assign({}, req.query, extra);
  Object.defineProperty(req, 'query', { value: merged, configurable: true, enumerable: true, writable: true });
};

app.all('/telegram/webhook', (req, res) => call('telegram', req, res, '/api/telegram'));
app.all('/api/webhook/delivery', (req, res) => call('webhook', req, res, '/api/webhook?type=delivery'));
app.all('/api/webhook/payment', (req, res) => call('webhook', req, res, '/api/webhook?type=payment'));
app.all('/api/delivery-quote', (req, res) => {
  setQuery(req, { type: 'quote' });
  return call('branches', req, res, '/api/branches?type=quote');
});
app.all('/api/auth', (req, res) => {
  setQuery(req, { type: 'auth' });
  return call('admin', req, res, '/api/admin?type=auth');
});
app.all('/api/iiko-status', (req, res) => {
  setQuery(req, { type: 'iiko-status' });
  return call('admin', req, res, '/api/admin?type=iiko-status');
});
// Mijoz ekranidagi xatolar: bitta IP 10 daqiqada 10 ta, jami soatiga 100 ta
app.post('/api/client-error', async (req, res) => {
  res.status(204).end();
  try {
    if (await rateLimit(req, 'client-error', 10, 10 * 60e3) && await rateLimitKey('client-error:all', 100, 3600e3)) reportClient(req.body);
  } catch {}
});
app.all('/api/:name', (req, res) => {
  const name = String(req.params.name);
  if (!handlers[name]) return res.status(404).json({ ok: false, error: 'not found' });
  req.url = req.originalUrl; // webhook.js 'type=delivery' ni req.url dan o'qiydi
  return call(name, req, res);
});

// Doimiy Telegram sharh havolasi: QR qutilarga chop etiladi, hech qachon o'zgarmaydi
app.get('/review_telegram', async (req, res) => {
  try { await recordReviewClick('tg') } catch {}
  res.redirect(302, 'https://t.me/tekitsushi_bot?start=review');
});

// qurilgan frontend: vercel.json bilan bir xil kesh sarlavhalari
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, {
    index: false,
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      }
    },
  }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Millennium taksi navbati: dispatch_at vaqti kelgan buyurtmalarni chaqirish.
// To'lovdan MILLENNIUM_DISPATCH_DELAY_MINUTES (default 7) daqiqa o'tgach, kuryer
// oshxona tayyorlaganda yetib keladi. Bazada saqlanadi — server qayta ishga
// tushsa ham navbat yo'qolmaydi. 5 martadan keyin to'xtaydi (admin panelda qo'lda).
const TAXI_POLL_MS = 30000;
const TAXI_MAX_TRIES = 5;
let taxiBusy = false;
setInterval(async () => {
  if (taxiBusy) return;
  taxiBusy = true;
  try {
    const provider = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
    if (provider === 'millennium') {
      const due = await getPool().query(
        `SELECT id, address, phone, name, note, status_note, total,
                to_jsonb(orders)->'addr_details' AS addr_details, taxi_attempts FROM orders
         WHERE delivery_type='delivery' AND delivery_status IS NULL
           AND COALESCE(status,'new') NOT IN ('cancelled','done')
           AND delivery_external_id IS NULL
           AND dispatch_at IS NOT NULL AND dispatch_at <= now()
           AND taxi_attempts < ${TAXI_MAX_TRIES}
         ORDER BY dispatch_at LIMIT 5`);
      for (const o of due.rows) {
        try {
          o.addr_note = addrNoteFrom(o.addr_details);
          const d = await createDelivery(o);
          if (d.external_id) {
            /* taxi_at: kuryer kuzatuvi (no-driver watchdog) shu vaqtdan hisoblaydi. */
            await getPool().query(
              `UPDATE orders SET delivery_external_id=$1, delivery_status=$2, status_at=now(),
                      delivery_data = (COALESCE(delivery_data,'{}'::jsonb) - 'taxi_error' - 'taxi_error_at') || $3::jsonb
                 WHERE id=$4`,
              [String(d.external_id), d.status, JSON.stringify({ taxi_at: new Date().toISOString() }), o.id]);
          } else {
            await getPool().query('UPDATE orders SET taxi_attempts = taxi_attempts + 1 WHERE id=$1', [o.id]);
            /* Oxirgi urinish ham o'tmasa adminga xabar: avval jim to'xtab qolardi. */
            await saveTaxiError(o.id, d, { alert: Number(o.taxi_attempts || 0) + 1 >= TAXI_MAX_TRIES });
          }
        } catch (e) {
          await getPool().query('UPDATE orders SET taxi_attempts = taxi_attempts + 1 WHERE id=$1', [o.id]).catch(() => {});
          await saveTaxiError(o.id, { status: 'error', error: e?.message }, { alert: Number(o.taxi_attempts || 0) + 1 >= TAXI_MAX_TRIES });
        }
      }
    }
  } catch (e) {
    console.error('taxi poll:', e?.message || e);
  } finally {
    taxiBusy = false;
  }
}, TAXI_POLL_MS);

// Millennium buyurtma holati pollingi. Docs'da (help.taximaster.ru, TM_API)
// CommonAPI webhook/callback yo'q — holatni bilishning yagona hujjatlashtirilgan
// yo'li get_order_state'ni takrorlash (live test 2026-12-22: bu API user uchun
// code 0). Kuryer "yetkazdim" deganda state_kind 'finished' bo'ladi — shunda
// buyurtma 'done'ga o'tadi va mijozga yetkazildi xabari ketadi (onOrderDone).
// 30 soniyada bir marta, faol buyurtmalargina; webhook zaxira sifatida qoladi.
let stateBusy = false;
setInterval(async () => {
  if (stateBusy) return;
  stateBusy = true;
  try {
    const provider = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
    if (provider === 'millennium') {
      const r = await pollDeliveryStates();
      const hits = (r.out || []).filter((x) => x.delivery);
      if (hits.length) console.log('delivery state poll:', JSON.stringify(hits));
      /* Kuryer topilmadi kuzatuvi: 10 daq — adminga xabar, 15 daq — avtomatik qayta chaqirish. */
      const w = await noDriverWatchdog();
      const wh = (w?.out || []).filter((x) => x.action);
      if (wh.length) console.log('no-driver watchdog:', JSON.stringify(wh));
    }
  } catch (e) {
    console.error('delivery state poll:', e?.message || e);
  } finally {
    stateBusy = false;
  }
}, TAXI_POLL_MS);

// iiko: yuborilgan buyurtma kassada haqiqatan yaratildimi (har 15 soniyada)
let iikoBusy = false;
setInterval(async () => {
  if (iikoBusy) return;
  iikoBusy = true;
  try { await checkIikoOrders(getPool()); }
  catch (e) { console.error('iiko check:', e?.message || e); }
  finally { iikoBusy = false; }
}, 15000);

// Buyurtmalar guruhi: yangi buyurtmani yuborish va holati o'zgargan xabarni yangilash
let groupBusy = false;
setInterval(async () => {
  if (groupBusy) return;
  groupBusy = true;
  try { await syncOrderGroup(getPool()); }
  catch (e) { console.error('order group:', e?.message || e); }
  finally { groupBusy = false; }
}, 5000);

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => console.log(`Tekit Sushi serveri ${PORT} portda ishlaydi`));
