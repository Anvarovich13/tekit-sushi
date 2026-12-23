import crypto from 'crypto';
import { getPool } from './_db.js';import { createDelivery, cancelDelivery, addrNoteFrom, saveTaxiError } from './_delivery.js';
import { reorderAbortedTaxi } from './_webhook_delivery.js';
import { notifyUser } from './_notify.js';
import { tgUserFrom, cors, failGuard, recordFail, safeEqual, rateLimit } from './_verify.js';
import { readSession, makeSessionToken, sessionCookieHeader, sessionEnabled } from './_session.js';
import { handleAuth } from './_auth.js';
import { handleIikoStatus } from './_iiko-status.js';
import { handleBotWebhook } from './_bot-webhook.js';
import { ensureReviewTables, genReviewCodes } from './_reviews.js';
import { syncMenu } from './_iiko.js';
import { ensureCoinsSchema, onOrderDone, onOrderCancelled, earnOrderCoins, COIN_RATE } from './_coins.js';
const pwLoginEnabled = () => String(process.env.ADMIN_PASSWORD_LOGIN || '0').trim() !== '0';

async function check(req, res) {
  // Admin sessiyasi (Telegram Login orqali): cookie bazadagi roliga qarab tekshiriladi.
  // Sliding timeout: har faol so'rovda cookie 12 soatga yangilanadi.
  const sess = readSession(req);
  if (sess) {
    try {
      const r = await getPool().query('SELECT role FROM bot_users WHERE tg_id=$1', [sess.tg_id]);
      if (r.rows[0]?.role === 'admin') {
        if (res) res.setHeader('Set-Cookie', sessionCookieHeader(makeSessionToken(sess.tg_id, sess.tgv), req.headers['x-forwarded-proto'] === 'https'));
        return true;
      }
      return false;
    } catch { return false; }
  }
  // Parol bilan kirish: ADMIN_PASSWORD_LOGIN yoqilmaguncha o'chirilgan (kod qoladi).
  const key = req.headers['x-admin-key'] || '';
  if (key) {
    if (!pwLoginEnabled()) return false;
    if (await failGuard(req, 'pw')) return false;
    if (safeEqual(key, process.env.ADMIN_PASSWORD)) return true;
    await recordFail(req, 'pw');
    return false;
  }
  const u = tgUserFrom(req);
  if (!u) return false;
  try {
    const r = await getPool().query('SELECT role FROM bot_users WHERE tg_id=$1', [u.id]);
    return r.rows[0]?.role === 'admin';
  } catch { return false; }
}

let ensured;
function ensureSchema() {
  if (!ensured) {
    ensured = getPool().query(
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS note text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_time text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS status text DEFAULT 'new';
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_note text;
       CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_at timestamptz;
       CREATE TABLE IF NOT EXISTS menu_categories (
         slug text PRIMARY KEY, sort int DEFAULT 0,
         title_uz text, title_ru text, title_en text, emoji text,
         active boolean DEFAULT true, sale_active boolean DEFAULT false, sale_percent int DEFAULT 0);
       CREATE TABLE IF NOT EXISTS menu_items (
         id text PRIMARY KEY, slug text, cat text, price int DEFAULT 0, img text,
         t_uz text, t_ru text, t_en text, d_uz text, d_ru text, d_en text,
         pcs int DEFAULT 0, weight text, hit boolean DEFAULT false, active boolean DEFAULT true, sort int DEFAULT 0,
         sale_active boolean DEFAULT false, sale_percent int DEFAULT 0, sale_price int);
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS weight text;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS kcal int;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS protein int;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS fat int;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS carbs int;
      ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS name_uz text;
      ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS name_en text;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS spicy boolean;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS iiko_id text;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS iiko_prices jsonb;
       ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS source text;
       ALTER TABLE menu_categories ADD COLUMN IF NOT EXISTS iiko_id text;
       ALTER TABLE menu_categories ADD COLUMN IF NOT EXISTS source text;
       CREATE TABLE IF NOT EXISTS menu_mod_groups (
         id text PRIMARY KEY, title text, min_qty int DEFAULT 0, max_qty int DEFAULT 0);
       CREATE TABLE IF NOT EXISTS menu_mod_options (
         id text PRIMARY KEY, group_id text NOT NULL, iiko_product_id text,
         name text, price int DEFAULT 0, is_default boolean DEFAULT false);
       CREATE TABLE IF NOT EXISTS menu_item_mod_groups (
         item_id text NOT NULL, group_id text NOT NULL, min_amount real, max_amount real, sort int DEFAULT 0,
         PRIMARY KEY (item_id, group_id));`
    ).then(() => true).catch(e => { console.error('ensureSchema', e); ensured = undefined; return false; });
  }
  return ensured;
}

const ALLOWED_TRANSITIONS = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['delivering', 'cancelled'],
  delivering: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

function str(v, max = 500) { const s = String(v ?? '').trim(); return s.slice(0, max); }
function num(v, d = 0) { const n = Number(v); return Number.isFinite(n) ? n : d; }
const nOrNull = (v) => { const n = num(v, 0); return n > 0 ? Math.round(n) : null }
function bool(v) { return v === true || v === 'true' || v === 1; }
function slugify(s) {
  return str(s, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

async function buildStats(P, days) {
  const [dayRows, statusRows, periodRows, prevRows, hourRows, dowRows, topItems, deliveryRows, paymentRows, cancelRows, reasonRows, custRows, promoRows, today, pending, menuCount] = await Promise.all([
    P.query(`SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d,
                    count(*)::int AS n,
                    coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))
             GROUP BY 1 ORDER BY 1`, [Math.max(days, 2)]),
    P.query(`SELECT status, count(*)::int AS n
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))
             GROUP BY 1`, [days]),
    P.query(`SELECT count(*)::int AS n,
                    count(*) FILTER (WHERE status <> 'cancelled')::int AS nc,
                    coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))`, [days]),
    P.query(`SELECT count(*)::int AS n,
                    count(*) FILTER (WHERE status <> 'cancelled')::int AS nc,
                    coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue
             FROM orders
             WHERE created_at >= (now() - ($2::int * interval '1 day')) AND created_at < (now() - ($1::int * interval '1 day'))`, [days, days * 2]),
    P.query(`SELECT EXTRACT(HOUR FROM (created_at AT TIME ZONE 'Asia/Tashkent'))::int AS h, count(*)::int AS n
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))
             GROUP BY 1`, [days]),
    P.query(`SELECT EXTRACT(DOW FROM (created_at AT TIME ZONE 'Asia/Tashkent'))::int AS dow, count(*)::int AS n
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))
             GROUP BY 1`, [days]),
    P.query(`SELECT item->>'id' AS id, item->>'title' AS title,
                    sum((item->>'q')::int)::int AS qty,
                    sum((item->>'q')::int * (item->>'price')::int)::bigint AS revenue
             FROM orders, json_array_elements(items::json) AS item
             WHERE created_at >= (now() - ($1::int * interval '1 day')) AND status <> 'cancelled'
             GROUP BY 1, 2 ORDER BY qty DESC LIMIT 10`, [days]),
    P.query(`SELECT coalesce(delivery_type, 'delivery') AS k, count(*)::int AS n
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))
             GROUP BY 1`, [days]),
    P.query(`SELECT coalesce(payment, 'cash') AS k, count(*)::int AS n
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day'))
             GROUP BY 1`, [days]),
    P.query(`SELECT count(*)::int AS n,
                    coalesce(sum(total),0)::bigint AS revenue
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day')) AND status = 'cancelled'`, [days]),
    P.query(`SELECT coalesce(nullif(btrim(coalesce(status_note, '')), ''), '-') AS reason, count(*)::int AS n
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day')) AND status = 'cancelled'
             GROUP BY 1 ORDER BY 2 DESC LIMIT 5`, [days]),
    P.query(`SELECT max(name) AS name, phone, count(*)::int AS n,
                    coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day')) AND phone IS NOT NULL AND phone <> ''
             GROUP BY phone ORDER BY n DESC, revenue DESC LIMIT 5`, [days]),
    P.query(`SELECT promo_code AS code, count(*)::int AS n, coalesce(sum(discount),0)::bigint AS discount
             FROM orders
             WHERE created_at >= (now() - ($1::int * interval '1 day')) AND promo_code IS NOT NULL AND promo_code <> ''
             GROUP BY 1 ORDER BY n DESC LIMIT 5`, [days]),
    P.query(`SELECT count(*)::int AS n,
                    coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue
             FROM orders
             WHERE (created_at AT TIME ZONE 'Asia/Tashkent')::date = (now() AT TIME ZONE 'Asia/Tashkent')::date`),
    P.query(`SELECT count(*)::int AS n FROM orders WHERE status = 'new'`),
    P.query(`SELECT count(*)::int AS n FROM menu_items WHERE active = true`),
  ])
  const pr = periodRows.rows[0] || {}
  const pv = prevRows.rows[0] || {}
  const canc = cancelRows.rows[0] || {}
  return {
    today: { orders: today.rows[0]?.n || 0, revenue: Number(today.rows[0]?.revenue || 0) },
    pending: pending.rows[0]?.n || 0,
    period: { orders: pr.n || 0, revenue: Number(pr.revenue || 0), nonCancelled: pr.nc || 0, prevOrders: pv.n || 0, prevNonCancelled: pv.nc || 0, prevRevenue: Number(pv.revenue || 0) },
    byStatus: statusRows.rows,
    days: dayRows.rows.map(r => ({ d: r.d, n: r.n, revenue: Number(r.revenue) })),
    hours: hourRows.rows.map(r => ({ h: r.h, n: r.n })),
    dows: dowRows.rows.map(r => ({ dow: r.dow, n: r.n })),
    topItems: topItems.rows.map(r => ({ id: r.id, title: r.title, qty: r.qty, revenue: Number(r.revenue) })),
    delivery: deliveryRows.rows.map(r => ({ k: r.k, n: r.n })),
    payment: paymentRows.rows.map(r => ({ k: r.k, n: r.n })),
    cancels: { n: canc.n || 0, revenue: Number(canc.revenue || 0), reasons: reasonRows.rows.map(r => ({ reason: r.reason, n: r.n })) },
    customers: custRows.rows.map(r => ({ name: r.name, phone: r.phone, n: r.n, revenue: Number(r.revenue) })),
    promos: promoRows.rows.map(r => ({ code: r.code, n: r.n, discount: Number(r.discount) })),
    menuCount: menuCount.rows[0]?.n || 0,
  }
}


// Admin kirish: telefon raqam (login) + parol. Raqam bazadagi admin profilidan
// tekshiriladi (bot_users.role='admin', phone ustuni), parol ADMIN_PASSWORD bilan.
// Kod yuborilmaydi. Muvaffaqiyatda Telegram sessiyasi bilan bir xil admin sessiyasi ochiladi.
const phoneDigits = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  else if (d.length === 11 && d.startsWith('8')) d = '998' + d.slice(1);
  return /^998\d{9}$/.test(d) ? d : null;
};


async function adminByPhone(P, phone) {
  const r = await P.query(`SELECT tg_id, phone FROM bot_users WHERE role='admin' AND phone IS NOT NULL`);
  for (const row of r.rows) if (phoneDigits(row.phone) === phone) return row.tg_id;
  return null;
}

async function handlePhoneAuth(req, res) {
  cors(res, 'GET, POST, OPTIONS');
  const P = getPool();
  if (req.method === 'GET') {
    let ok = false;
    try { ok = !!(await P.query(`SELECT 1 FROM bot_users WHERE role='admin' AND phone IS NOT NULL LIMIT 1`)).rowCount; } catch { /* no-op */ }
    return res.status(200).json({ ok: true, phone_login: ok });
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!process.env.ADMIN_PASSWORD) return res.status(503).json({ ok: false, error: 'ADMIN_PASSWORD sozlanmagan' });
  if (!(await rateLimit(req, 'admin_phone_login', 5, 60 * 1000))) return res.status(429).json({ ok: false, error: 'wait' });
  const phone = phoneDigits(req.body?.phone);
  if (!phone) return res.status(400).json({ ok: false, error: 'bad phone' });
  // Ketma-ket xatolardan keyin 15 daqiqaga bloklanadi; javob bir xil — raqam
  // admin ro'yxatida bor-yo'qligi tashqaridan bilinmaydi.
  if (await failGuard(req, 'admin_phone_fail', 8)) return res.status(429).json({ ok: false, error: 'wait' });
  const tgId = await adminByPhone(P, phone);
  const passOk = safeEqual(String(req.body?.password || ''), process.env.ADMIN_PASSWORD);
  if (!tgId || !passOk) {
    await recordFail(req, 'admin_phone_fail');
    return res.status(401).json({ ok: false, error: 'bad credentials' });
  }
  if (!sessionEnabled()) return res.status(503).json({ ok: false, error: 'session secret missing' });
  res.setHeader('Set-Cookie', sessionCookieHeader(makeSessionToken(Number(tgId)), req.headers['x-forwarded-proto'] === 'https'));
  return res.status(200).json({ ok: true });
}

export const maxDuration = 60;

export default async (req, res) => {
  cors(res, 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  // Hobby rejada 12 funksiya limiti: auth va iiko-status alohida emas, shu yerda ichki yo'nalish
  if (req.query && req.query.type === 'auth') return handleAuth(req, res);
  if (req.query && req.query.type === 'phone-auth') return handlePhoneAuth(req, res);
  if (!process.env.ADMIN_PASSWORD) return res.status(503).json({ ok: false, error: 'ADMIN_PASSWORD sozlanmagan' });
  if (req.query && req.query.type === 'iiko-status') {
    if (!(await check(req, res))) return res.status(401).json({ ok: false, error: 'auth' });
    return handleIikoStatus(req, res);
  }
  if (req.query && req.query.type === 'bot-webhook') {
    if (!(await check(req, res))) return res.status(401).json({ ok: false, error: 'auth' });
    return handleBotWebhook(req, res, req.query.mode === 'fix' ? 'fix' : 'status');
  }

  const okSchema = await ensureSchema();
  if (!okSchema) return res.status(500).json({ ok: false, error: 'DB xato' });
  const P = getPool();
  await ensureCoinsSchema(); // coin_txs, feedback, bot_states va coin ustunlari
  /* QR sharh jadvallari (birinchi chaqiriqda yaratiladi, xatosi jim o'tadi) */
  await ensureReviewTables();

  if (req.method === 'GET') {
    if (!(await check(req, res))) return res.status(401).json({ ok: false, error: 'auth' });
    const action = str(req.query.action || 'orders', 20);
    try {
      if (action === 'bootstrap') {
        const [o, st, catsR, itemsR, promosR, riskR, syncR, revR, revCR, clickR] = await Promise.all([
          P.query(`SELECT id, created_at, name, phone, address, branch, delivery_type, payment, total, status, status_note,
                          items, note, delivery_time, promo_code, discount, iiko_order_id, iiko_error, to_jsonb(orders)->>'iiko_status' AS iiko_status,
                          delivery_provider, delivery_status, delivery_external_id, delivery_fee, delivery_data, payment_status, payment_url,
                          coins_used, coins_earned
                   FROM orders ORDER BY id DESC LIMIT 300`),
          buildStats(P, 7),
          P.query(`SELECT * FROM menu_categories ORDER BY sort`),
          P.query(`SELECT * FROM menu_items m WHERE NOT (m.cat = 'iiko-other' AND NOT EXISTS (SELECT 1 FROM menu_categories c WHERE c.slug = m.cat)) ORDER BY sort, cat`),
          P.query(`SELECT code, percent, active FROM promos ORDER BY code`),
          P.query(`SELECT phone, count(*)::int AS cancels FROM orders WHERE status = 'cancelled' GROUP BY phone`),
          P.query(`SELECT value FROM settings WHERE key = 'iiko_last_sync'`),
          P.query(`SELECT r.id, r.code, r.tg_id, r.name, r.rating, r.text, r.created_at, COALESCE(NULLIF(r.phone, ''), b.phone) AS phone FROM reviews r LEFT JOIN bot_users b ON b.tg_id::text = r.tg_id::text ORDER BY r.id DESC LIMIT 200`),
          P.query(`SELECT code, once, created_at, used_at FROM review_codes ORDER BY created_at DESC LIMIT 200`),
          P.query(`SELECT kind, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS today FROM review_clicks GROUP BY kind`),
        ]);
        return res.status(200).json({
          ok: true,
          orders: o.rows,
          stats: st,
          cats: catsR.rows,
          items: itemsR.rows,
          promos: promosR.rows,
          reviews: revR.rows,
          review_codes: revCR.rows,
          clicks: clickR.rows.reduce((m, r) => ((m[r.kind] = { total: r.total, today: r.today }), m), {}),
          risk: Object.fromEntries(riskR.rows.map(r => [r.phone, r.cancels])),
          iikoLastSync: (() => { try { return JSON.parse(syncR.rows[0]?.value || 'null'); } catch { return null; } })(),
        });
      }
      if (action === 'orders') {
        const r = await P.query(
          `SELECT id, created_at, name, phone, address, branch, delivery_type, payment, total, status, status_note,
                  items, note, delivery_time, promo_code, discount, iiko_order_id, iiko_error, to_jsonb(orders)->>'iiko_status' AS iiko_status,
                  delivery_provider, delivery_status, delivery_external_id, delivery_fee, delivery_data, payment_status, payment_url,
                  coins_used, coins_earned
           FROM orders ORDER BY id DESC LIMIT 300`);
        const riskR = await P.query(`SELECT phone, count(*)::int AS cancels FROM orders WHERE status = 'cancelled' GROUP BY phone`);
        return res.status(200).json({ ok: true, orders: r.rows, risk: Object.fromEntries(riskR.rows.map(r => [r.phone, r.cancels])) });
      }
      if (action === 'stats') {
        const days = [1, 7, 30].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
        return res.status(200).json({ ok: true, ...(await buildStats(P, days)) });
      }
      if (action === 'customers') {
        const days = [30, 90, 365, 0].includes(Number(req.query.days)) ? Number(req.query.days) : 90;
        const r = await P.query(
          `SELECT coalesce(nullif(trim(name),''), '') AS name, phone,
                  count(*)::int AS n,
                  coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue,
                  count(*) FILTER (WHERE status = 'cancelled')::int AS cancels,
                  max(created_at) AS last_at, min(created_at) AS first_at
           FROM orders
           WHERE phone IS NOT NULL AND phone <> ''
             AND ($1::int = 0 OR created_at >= now() - ($1::int * interval '1 day'))
           GROUP BY 1, 2
           ORDER BY revenue DESC, n DESC
           LIMIT 500`, [days]);
        return res.status(200).json({
          ok: true, days,
          customers: r.rows.map(x => ({ ...x, revenue: Number(x.revenue) })),
        });
      }
      if (action === 'customer_orders') {
        /* Mijozning umrbioy buyurtmalari: buyurtmalar + nimalar buyurtma qilgani */
        const phone = String(req.query.phone || '').trim();
        if (!phone) return res.status(400).json({ ok: false, error: 'phone' });
        const r = await P.query(`SELECT id, created_at, status, total, items FROM orders WHERE phone = $1 ORDER BY created_at DESC LIMIT 200`, [phone]);
        const st = await P.query(`SELECT count(*)::int AS n, coalesce(sum(CASE WHEN status <> 'cancelled' THEN total ELSE 0 END),0)::bigint AS revenue FROM orders WHERE phone = $1`, [phone]);
        const ids = new Set();
        for (const o of r.rows) for (const it of (Array.isArray(o.items) ? o.items : [])) if (it && it.id) ids.add(String(it.id));
        const names = new Map();
        if (ids.size) {
          const nr = await P.query(`SELECT id, coalesce(nullif(name_uz,''), t_uz) AS name FROM menu_items WHERE id = ANY($1)`, [[...ids]]);
          for (const x of nr.rows) names.set(String(x.id), x.name);
        }
        const orders = r.rows.map((o) => {
          const its = (Array.isArray(o.items) ? o.items : [])
            .map((it) => `${Number(it.qty) || 1}x ${names.get(String(it.id)) || String(it.id || '')}`)
            .filter((t) => !/^1x\s*$/.test(t));
          return { id: o.id, created_at: o.created_at, status: o.status, total: Number(o.total), items_text: its.join(', ') };
        });
        return res.status(200).json({ ok: true, n: st.rows[0]?.n || 0, revenue: Number(st.rows[0]?.revenue || 0), orders });
      }
      if (action === 'menu') {
        let cats = (await P.query(`SELECT * FROM menu_categories ORDER BY sort`)).rows;
        let items = (await P.query(`SELECT * FROM menu_items m WHERE NOT (m.cat = 'iiko-other' AND NOT EXISTS (SELECT 1 FROM menu_categories c WHERE c.slug = m.cat)) ORDER BY sort, cat`)).rows;
        if (!items.length) {
          // Menyu hali bo'sh: iikodan bir marta o'z-o'zidan sinxronlaymiz.
          try {
            const s = (await syncMenu(P))[0];
            if (s && s.items) {
              cats = (await P.query(`SELECT * FROM menu_categories ORDER BY sort`)).rows;
              items = (await P.query(`SELECT * FROM menu_items m WHERE NOT (m.cat = 'iiko-other' AND NOT EXISTS (SELECT 1 FROM menu_categories c WHERE c.slug = m.cat)) ORDER BY sort, cat`)).rows;
            }
          } catch (se) { console.error('auto sync menu', se && se.message); }
        }
        return res.status(200).json({ ok: true, cats, items });
      }
      if (action === 'settings') {
        const keys = ['pickup_prep_minutes', 'pickup_slot_minutes', 'pickup_days_ahead', 'delivery_eta_minutes', 'delivery_free_threshold', 'coins_earn_percent', 'coins_min_balance', 'coins_max_per_order'];
        const r = await P.query(`SELECT key, value FROM settings WHERE key = ANY($1)`, [keys]);
        const map = Object.fromEntries(r.rows.map(x => [x.key, x.value]));
        // To'lov konfiguratsiyasi faqat O'QISH uchun: kalitlar Coolify env'da yashaydi,
        // DB'da emas, shuning uchun panel ularni ko'rsatadi lekin o'zgartira olmaydi.
        // MULTICARD_SECRET hech qachon qaytarilmaydi — faqat "sozlangan / sozlanmagan" holati.
        const payOrigin = (process.env.APP_ORIGIN || process.env.WEBAPP_URL || '').replace(/\/+$/, '');
        const payment = {
          provider: (process.env.PAYMENT_PROVIDER || 'manual').trim().toLowerCase(),
          configured: !!(process.env.MULTICARD_APPLICATION_ID && process.env.MULTICARD_SECRET && process.env.MULTICARD_STORE_ID),
          api_host: (process.env.MULTICARD_API_URL || 'https://mesh.multicard.uz').replace(/\/+$/, ''),
          store_id: process.env.MULTICARD_STORE_ID || '',
          // Multicard kabinetida ro'yxatdan o'tkazish kerak bo'lgan manzillar
          callback_url: payOrigin ? `${payOrigin}/api/webhook/payment` : '',
          return_url: payOrigin ? `${payOrigin}/orders` : '',
        };
        return res.status(200).json({ ok: true, settings: Object.fromEntries(keys.map(k => [k, map[k] ?? null])), payment });
      }
      if (action === 'delivery_watch') {
        /* Kuryer topilmadi kuzatuvi: taksi chaqirilgan, lekin holat hali 'new'
           (hech kim qabul qilmagan). Vaqt delivery_data.taxi_at dan olinadi
           (yo'q bo'lsa status_at/dispatch_at/created_at zaxira). Chegaralar
           MILLENNIUM_NO_DRIVER_NOTIFY_MIN / _REORDER_MIN (default 10 / 15). */
        const r = await P.query(
          `SELECT id, name, phone, address, total, delivery_external_id, delivery_data,
                  created_at, dispatch_at, status_at
             FROM orders
            WHERE delivery_provider = 'millennium'
              AND delivery_external_id IS NOT NULL AND delivery_external_id <> ''
              AND delivery_status = 'new'
              AND status IN ('confirmed','cooking','delivering')
              AND created_at > now() - interval '24 hours'
            ORDER BY COALESCE(status_at, dispatch_at, created_at) ASC LIMIT 50`);
        const notifyMin = Math.max(0, Number(process.env.MILLENNIUM_NO_DRIVER_NOTIFY_MIN ?? 10));
        const reorderMin = Math.max(0, Number(process.env.MILLENNIUM_NO_DRIVER_REORDER_MIN ?? 15));
        const nowMs = Date.now();
        const pending = r.rows.map((o) => {
          const d = (o.delivery_data && typeof o.delivery_data === 'object') ? o.delivery_data : {};
          const t = d.taxi_at ? new Date(d.taxi_at) : new Date(o.status_at || o.dispatch_at || o.created_at);
          const ok = !isNaN(t.getTime());
          const ageMin = ok ? Math.max(0, Math.round((nowMs - t.getTime()) / 60000)) : 0;
          return {
            id: o.id, name: o.name, phone: o.phone, address: o.address, total: o.total,
            external_id: o.delivery_external_id,
            taxi_at: ok ? t.toISOString() : null,
            age_min: ageMin,
            reorders: Number(d.reorders || 0),
            notified: !!d.no_driver_notified_at,
            auto_in_min: reorderMin > 0 ? Math.max(0, reorderMin - ageMin) : null,
          };
        });
        return res.status(200).json({ ok: true, pending, notify_min: notifyMin, reorder_min: reorderMin });
      }
      if (action === 'promos') {
        const r = await P.query(`SELECT code, percent, active FROM promos ORDER BY code`);
        return res.status(200).json({ ok: true, promos: r.rows });
      }
      if (action === 'feedback') {
        const fb = await P.query(
          `SELECT f.id, f.order_id, f.rating, f.comment, f.created_at, f.tg_user_id,
                  o.name, o.phone, o.total, o.status
           FROM feedback f LEFT JOIN orders o ON o.id = f.order_id
           ORDER BY f.id DESC LIMIT 200`);
        const st = await P.query(
          `SELECT count(*)::int AS n,
                  coalesce(round(avg(rating)::numeric, 2), 0)::float AS avg,
                  coalesce(sum((rating = 5)::int), 0)::int AS fives,
                  coalesce(sum((rating <= 2)::int), 0)::int AS lows
           FROM feedback`);
        return res.status(200).json({ ok: true, feedback: fb.rows, stats: st.rows[0] });
      }
      if (action === 'coins') {
        const users = await P.query(
          `SELECT u.tg_id, u.name, u.username, u.coins_balance,
                  (SELECT count(*)::int FROM orders o WHERE o.tg_user_id = u.tg_id AND o.status = 'done') AS orders_done
           FROM bot_users u WHERE u.coins_balance <> 0
           ORDER BY u.coins_balance DESC LIMIT 300`);
        const txs = await P.query(
          `SELECT t.id, t.tg_user_id, t.order_id, t.amount, t.kind, t.balance_after, t.note, t.created_at, u.name
           FROM coin_txs t LEFT JOIN bot_users u ON u.tg_id = t.tg_user_id
           ORDER BY t.id DESC LIMIT 120`);
        const st = await P.query(
          `SELECT coalesce(sum(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0)::bigint AS earned,
                  coalesce(sum(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0)::bigint AS spent
           FROM coin_txs`);
        const out = await P.query('SELECT coalesce(sum(coins_balance), 0)::bigint AS outstanding FROM bot_users');
        return res.status(200).json({ ok: true, users: users.rows, txs: txs.rows, stats: { ...st.rows[0], outstanding: out.rows[0]?.outstanding || 0 } });
      }
      return res.status(400).json({ ok: false, error: 'action' });
    } catch (e) {
      console.error('admin get error', e);
      return res.status(500).json({ ok: false, error: 'Server xatosi' });
    }
  }

  if (req.method === 'POST') {
    if (!(await check(req, res))) return res.status(401).json({ ok: false, error: 'auth' });
    try {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const act = str(b.action, 24);

      // ---- sozlamalar (olib ketish jadvali, ETA, bepul yetkazish, coinlar) ----
      if (act === 'settings') {
        const keys = ['pickup_prep_minutes', 'pickup_slot_minutes', 'pickup_days_ahead', 'delivery_eta_minutes', 'delivery_free_threshold', 'coins_earn_percent', 'coins_min_balance', 'coins_max_per_order'];
        const val = b.settings || {};
        for (const k of keys) {
          if (!(k in val)) continue;
          if (val[k] === null || val[k] === '') {
            await P.query('DELETE FROM settings WHERE key = $1', [k]);
          } else {
            const n = Number(val[k]);
            if (!Number.isFinite(n) || n <= 0) return res.status(400).json({ ok: false, error: `noto'g'ri qiymat: ${k}` });
            // Yig'im foizi kasr bo'lishi mumkin (masalan 1.5) — shuning uchun
            // faqat u yaxlitlanmaydi; qolgan kalitlar yaxlitlangan butun son.
            const stored = k === 'coins_earn_percent' ? String(n) : String(Math.round(n));
            await P.query(
              'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
              [k, stored]);
          }
        }
        const r = await P.query(`SELECT key, value FROM settings WHERE key = ANY($1)`, [keys]);
        const map = Object.fromEntries(r.rows.map(x => [x.key, x.value]));
        return res.status(200).json({ ok: true, settings: Object.fromEntries(keys.map(k => [k, map[k] ?? null])) });
      }

      // ---- order status ----
      if (act === 'iiko_sync') {
        if (!(await rateLimit(req, 'iiko_sync', 4, 60 * 1000))) return res.status(429).json({ ok: false, error: 'rate' });
        let results;
        try {
          results = await syncMenu(P, { activate: b.activate === undefined ? true : !!b.activate });
        } catch (e) {
          console.error('iiko_sync', e && (e.stack || e.message || e));
          return res.status(200).json({ ok: false, error: String(e && e.message || e).slice(0, 400) });
        }
        await P.query(
          "INSERT INTO settings (key, value) VALUES ('iiko_last_sync', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
          [JSON.stringify({ at: new Date().toISOString(), results })]
        );
        return res.status(200).json({ ok: true, results });
      }
      if (act === 'status') {
        const id = num(b.id, 0);
        const st = str(b.status, 20);
        if (!ALLOWED_TRANSITIONS[st] && !['new', 'confirmed', 'delivering', 'done', 'cancelled'].includes(st))
          return res.status(400).json({ ok: false, error: 'status' });
        const cur = await P.query('SELECT status FROM orders WHERE id = $1', [id]);
        if (!cur.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        const from = cur.rows[0].status || 'new';
        if (st !== from && !(ALLOWED_TRANSITIONS[from] || []).includes(st))
          return res.status(400).json({ ok: false, error: `o'tish mumkin emas: ${from} → ${st}` });
        const note = b.note ? str(b.note, 300) : null;
        const r = await P.query(
          'UPDATE orders SET status = $1, status_note = $2, status_at = now() WHERE id = $3 RETURNING id, status, payment, change_amount, delivery_provider',
          [st, note, id]);
        const o = r.rows[0];
        // Yetkazib berish provideri: tashqi API ulangan bo'lsa tasdiqlangach kuryer so'raladi
        const prov = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
        if (st === 'confirmed' && prov !== 'own') {
          try {
            /* Faqat yetkazib berish va hali taksisi yo'q buyurtma: olib ketishga taksi
               kerak emas, chaqirilgani ustiga ikkinchisi ham chaqirilmasin. */
            const orow = (await P.query(
              `SELECT id, name, phone, address, note, total, status_note, to_jsonb(orders)->'addr_details' AS addr_details
                 FROM orders WHERE id=$1 AND delivery_type='delivery' AND COALESCE(delivery_external_id,'') = ''`, [id])).rows[0];
            if (orow) {
              orow.addr_note = addrNoteFrom(orow.addr_details);
              const d = await createDelivery(orow);
              if (d.external_id) {
                await P.query(
                  `UPDATE orders SET delivery_external_id=$1, delivery_status=$2,
                          delivery_data = (COALESCE(delivery_data,'{}'::jsonb) - 'taxi_error' - 'taxi_error_at') || $4::jsonb WHERE id=$3`,
                  [String(d.external_id), d.status, id, JSON.stringify({ taxi_at: new Date().toISOString() })]);
              } else if (d.provider === 'millennium') {
                /* Chaqirilmadi: navbat (server/index.js) yana 5 marta urinadi,
                   baribir bo'lmasa sababi bilan adminga xabar ketadi. */
                await saveTaxiError(id, d);
                await P.query(
                  `UPDATE orders SET delivery_status=NULL, taxi_attempts=0, dispatch_at=now() + interval '30 seconds' WHERE id=$1`, [id]);
              } else if (d.provider !== 'own') {
                await P.query('UPDATE orders SET delivery_status=$1 WHERE id=$2', [d.status, id]);
              }
            }
          } catch (de) { console.error('delivery dispatch', de?.message); }
        }
        // Bekor qilinsa: Millennium'ga ham bekor xabari (change_order_state, state 34)
        if (st === 'cancelled' && prov === 'millennium') {
          try { await cancelDelivery(id); } catch (ce) { console.error('delivery cancel', ce?.message); }
        }
        // Mijozga Telegram xabari (bepul)
        try {
          const u = (await P.query('SELECT tg_user_id, grand_total FROM orders WHERE id=$1', [id])).rows[0];
          /* Coin xabari: coinlar buyurtma tasdiqlanganda qo'shiladi — earnOrderCoins bilan
             bir xil formula, shuning uchun xabarda aynan shu summa ko'rinadi. */
          const earn = Math.max(0, Math.floor(Number(u?.grand_total || 0) * COIN_RATE));
          const coinMsg = earn > 0 ? `\n\n\uD83E\uDE99 Sizga <b>+${earn.toLocaleString('ru-RU')}</b> coin qo\u02bbshildi \u2014 keyingi buyurtmada ishlatasiz!` : '';
          const msgs = {
            confirmed: `<b>Buyurtma #${id} tayyorlanmoqda</b> \u2764\uFE0F\nSushichimiz ishga tushdi, taxminan 45-60 daqiqada yetib boradi.${coinMsg}`,
            delivering: `<b>Buyurtma #${id} yo\u02bblda</b> \ud83d\ude9a\nKuryer yetib borishiga oz qoldi.`,
            /* 'done' xabari onOrderDone ichida yuboriladi: yetkazildi + coin
               qo'shildi + baholash so'rovi bitta xabarda (faqat bir marta). */
            done: null,
            cancelled: note ? `Buyurtma #${id} bekor qilindi. Sabab: ${note}` : `Buyurtma #${id} bekor qilindi.`,
          };
          if (u?.tg_user_id && msgs[st]) void notifyUser(u.tg_user_id, msgs[st]).catch(() => {});
        } catch (ne) { console.error('notify', ne?.message); }
        // Coinlar va fikr-mulohaza: coinlar buyurtma TASDIQLANGANDA qo'shiladi
        // ('confirmed'/'delivering'), done — baholash so'rovi; cancelled —
        // ishlatilgan coinlar qaytariladi, yig'ilganlari yechiladi
        // (har biri bir marta bajariladi).
        try {
          if (st === 'done') void onOrderDone(P, id);
          if (st === 'confirmed' || st === 'delivering') void earnOrderCoins(P, id);
          if (st === 'cancelled') void onOrderCancelled(P, id);
        } catch (ce) { console.error('order lifecycle', ce?.message); }
        return res.status(200).json({ ok: true, order: r.rows[0] });
      }

      // ---- menu item ----
      // ---- kuryer kuzatuvi: admin paneldan qo'lda qayta chaqirish ----
      if (act === 'delivery_reorder') {
        const id = Number(b.id);
        if (!id) return res.status(400).json({ ok: false, error: 'id' });
        const r0 = await P.query(
          'SELECT id, status, delivery_status, delivery_provider, delivery_data FROM orders WHERE id = $1', [id]);
        const row = r0.rows[0];
        if (!row) return res.status(404).json({ ok: false, error: 'Buyurtma topilmadi' });
        if (String(row.delivery_provider || '') !== 'millennium' ||
            String(row.delivery_status || '') !== 'new' ||
            !['confirmed', 'cooking', 'delivering'].includes(String(row.status || ''))) {
          return res.status(400).json({ ok: false, error: 'Buyurtma kuryer kutish holatida emas' });
        }
        /* cause='no_driver': xabarlar "kuryer topilmadi" shaklida ketadi.
           Race-qo'riq va reorders limiti reorderAbortedTaxi ichida. */
        const r = await reorderAbortedTaxi(P, row,
          { state_kind: 'manual_reorder', source: 'admin_panel' }, 'no_driver');
        return res.status(200).json({ ok: true, ...r });
      }
      if (act === 'menu_toggle') {
        const id = str(b.id, 40);
        const r = await P.query('UPDATE menu_items SET active = NOT active, hidden_by_admin = active WHERE id = $1 RETURNING id, active', [id]);
        if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        return res.status(200).json({ ok: true, item: r.rows[0] });
      }

      if (act === 'menu_del') {
        const id = str(b.id, 40);
        const r = await P.query('DELETE FROM menu_items WHERE id = $1 RETURNING id', [id]);
        if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        return res.status(200).json({ ok: true });
      }

      // ---- iiko taomiga til nomlari (iiko maydonlariga tegilmaydi) ----
      if (act === 'menu_langs') {
        const id = str(b.id, 40);
        const clean = (v) => { const s = String(v ?? '').trim().slice(0, 120); return s || null; };
        const img = String(b.img ?? '').trim().slice(0, 600);
        const r = await P.query(
          `UPDATE menu_items SET name_uz = $2, name_en = $3,
             img = CASE WHEN $4 = '' THEN img ELSE $4 END
           WHERE id = $1 RETURNING id, name_uz, name_en, img`,
          [id, clean(b.name_uz), clean(b.name_en), img]);
        if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        return res.status(200).json({ ok: true, item: r.rows[0] });
      }

      // ---- aksiya: bir mahsulotga yoki butan kategoriyaga ----
      if (act === 'aksiya') {
        const mode = str(b.mode, 10); // 'item' | 'cat'
        const saleActive = bool(b.sale_active);
        const salePercent = Math.min(90, Math.max(0, num(b.sale_percent, 0)));
        const salePrice = num(b.sale_price, 0);
        if (saleActive && salePercent <= 0 && !(salePrice > 0))
          return res.status(400).json({ ok: false, error: 'foiz yoki narx' });
        if (mode === 'item') {
          const id = str(b.id, 40);
          const r = await P.query(
            'UPDATE menu_items SET sale_active=$2, sale_percent=$3, sale_price=$4 WHERE id=$1 RETURNING id',
            [id, saleActive, saleActive ? salePercent : 0, saleActive && salePrice > 0 ? Math.round(salePrice) : null]);
          if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        } else if (mode === 'cat') {
          const slug = str(b.slug, 20);
          const r = await P.query(
            'UPDATE menu_categories SET sale_active=$2, sale_percent=$3 WHERE slug=$1 RETURNING slug',
            [slug, saleActive, saleActive ? salePercent : 0]);
          if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        } else return res.status(400).json({ ok: false, error: 'mode' });
        return res.status(200).json({ ok: true });
      }

      // ---- category ----
      if (act === 'cat_add' || act === 'cat_save') {
        const slug = act === 'cat_add'
          ? (str(b.slug, 20) || slugify(b.title_uz).slice(0, 20))
          : str(b.slug, 20);
        if (!slug) return res.status(400).json({ ok: false, error: 'slug' });
        const title = str(b.title_uz, 60);
        if (!title) return res.status(400).json({ ok: false, error: 'nomi' });
        const emoji = str(b.emoji, 8) || '🍽';
        if (act === 'cat_add') {
          const ex = await P.query('SELECT 1 FROM menu_categories WHERE slug = $1', [slug]);
          if (ex.rows.length) return res.status(400).json({ ok: false, error: 'kategoriya bor' });
          const sortRow = await P.query('SELECT coalesce(max(sort),0)+1 AS s FROM menu_categories');
          await P.query(
            `INSERT INTO menu_categories (slug, sort, title_uz, title_ru, title_en, emoji)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [slug, sortRow.rows[0].s, title, str(b.title_ru, 60) || title, str(b.title_en, 60) || title, emoji]);
        } else {
          const r = await P.query(
            `UPDATE menu_categories SET title_uz=$2, title_ru=$3, title_en=$4, emoji=$5,
                    active = $6 WHERE slug=$1 RETURNING slug`,
            [slug, title, str(b.title_ru, 60) || title, str(b.title_en, 60) || title, emoji, b.active === undefined ? true : bool(b.active)]);
          if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        }
        return res.status(200).json({ ok: true, slug });
      }

      if (act === 'cat_del') {
        const slug = str(b.slug, 20);
        const moveTo = str(b.move_to, 20);
        const inCat = await P.query('SELECT count(*)::int AS n FROM menu_items WHERE cat = $1', [slug]);
        if (inCat.rows[0].n > 0) {
          if (!moveTo) return res.status(400).json({ ok: false, error: 'move-needed', items: inCat.rows[0].n });
          const tgt = await P.query('SELECT 1 FROM menu_categories WHERE slug = $1', [moveTo]);
          if (!tgt.rows.length) return res.status(400).json({ ok: false, error: 'maqsad kategoriya topilmadi' });
          await P.query('UPDATE menu_items SET cat = $2 WHERE cat = $1', [slug, moveTo]);
        }
        const r = await P.query('DELETE FROM menu_categories WHERE slug = $1 RETURNING slug', [slug]);
        if (!r.rows.length) return res.status(404).json({ ok: false, error: 'topilmadi' });
        return res.status(200).json({ ok: true });
      }

      if (act === 'cat_sort') {
        const slug = str(b.slug, 20);
        const dir = b.dir === 'up' ? 'up' : 'down';
        const rows = (await P.query('SELECT slug, sort FROM menu_categories ORDER BY sort, slug')).rows;
        const i = rows.findIndex(x => x.slug === slug);
        if (i < 0) return res.status(404).json({ ok: false, error: 'topilmadi' });
        const j = dir === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= rows.length) return res.status(200).json({ ok: true });
        const A = rows[i], B = rows[j];
        const newA = (B.sort === A.sort) ? (dir === 'up' ? A.sort - 1 : A.sort + 1) : B.sort;
        await P.query('UPDATE menu_categories SET sort = $2 WHERE slug = $1', [A.slug, newA]);
        await P.query('UPDATE menu_categories SET sort = $2 WHERE slug = $1', [B.slug, A.sort]);
        return res.status(200).json({ ok: true });
      }

      // ---- reviews (QR sharh) ----
      if (act === 'review_gen') {
        const count = Math.min(200, Math.max(1, Math.round(num(b.count, 0))));
        if (!count) return res.status(400).json({ ok: false, error: 'soni xato' });
        const codes = await genReviewCodes(count, b.once === true);
        if (!codes) return res.status(500).json({ ok: false, error: 'DB xato' });
        return res.status(200).json({ ok: true, codes });
      }

      if (act === 'review_delete') {
        const code = str(b.code, 32);
        if (!/^rev_[A-Za-z0-9]{1,16}$/.test(code)) return res.status(400).json({ ok: false, error: 'kod xato' });
        const p = getPool(); if (!p) return res.status(500).json({ ok: false, error: 'DB xato' });
        const r = await p.query('DELETE FROM review_codes WHERE code = $1', [code]);
        return res.status(200).json({ ok: true, deleted: r.rowCount });
      }

      // ---- promos ----
      // Promokodlar endi FAQQAT iikoWeb'da boshqariladi (iiko -> Chegirmalar):
      // sinxron ularni promos jadvaliga o'zi ko'chiradi (api/_iiko.js ->
      // syncPromosFromIiko). Bu yerdan qo'shish/yoqish/o'chirish ataylab
      // o'chirilgan, chunki promokodlarni boshqa joyda yaratish iiko bilan
      // ziddiyatga olib keladi.
      if (act === 'promo_add' || act === 'promo_toggle' || act === 'promo_del') {
        return res.status(400).json({ ok: false, error: 'Promokodlar iikoWeb da boshqariladi' });
      }

      // ---- coinlar: admin qo'l bilan berish/yechish ----
      if (act === 'coins_adjust') {
        const tgId = String(b.tg_id || '').replace(/\D/g, '').slice(0, 15);
        const amount = Math.round(num(b.amount, 0));
        if (!tgId || !amount || Math.abs(amount) > 1000000)
          return res.status(400).json({ ok: false, error: "tg_id yoki summa noto'g'ri" });
        const note = b.note ? str(b.note, 200) : null;
        const c = await P.connect();
        try {
          await c.query('BEGIN');
          await c.query('INSERT INTO bot_users (tg_id, coins_balance) VALUES ($1, 0) ON CONFLICT (tg_id) DO NOTHING', [tgId]);
          const r = await c.query('UPDATE bot_users SET coins_balance = coins_balance + $2 WHERE tg_id = $1 RETURNING coins_balance', [tgId, amount]);
          if (!r.rows.length) throw new Error('user missing');
          await c.query(
            `INSERT INTO coin_txs (tg_user_id, amount, kind, balance_after, note)
             VALUES ($1, $2, 'admin', $3, $4)`,
            [tgId, amount, Number(r.rows[0].coins_balance), note]);
          await c.query('COMMIT');
          return res.status(200).json({ ok: true, balance: Number(r.rows[0].coins_balance) });
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          throw e;
        } finally { c.release(); }
      }

      return res.status(400).json({ ok: false, error: 'action' });
    } catch (e) {
      console.error('admin post error', e);
      return res.status(500).json({ ok: false, error: 'Server xatosi' });
    }
  }

  return res.status(405).json({ ok: false });
};
