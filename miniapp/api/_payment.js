import crypto from 'crypto';
import { safeEqual } from './_verify.js';

// To'lov adapter qatlami: PAYMENT_PROVIDER = manual | multicard
// Multicard (docs.multicard.uz): POST /auth -> Bearer token (24 soat),
// POST /payment/invoice -> checkout_url (to'lov sahifasi).
// Callback sign: success uchun md5("{store_id}{invoice_id}{amount}{secret}"),
// webhook holati uchun md5("{uuid}{amount}{secret}").
// return_url va callback_url shu manzildan quriladi; .env.example shartnomasiga ko'ra
// APP_ORIGIN bo'sh bo'lsa WEBAPP_URL (bot xabarlaridagi mini app manzili) ishlatiladi.
const APP_ORIGIN = (process.env.APP_ORIGIN || process.env.WEBAPP_URL || '').replace(/\/+$/, '');
const MC_API = (process.env.MULTICARD_API_URL || 'https://mesh.multicard.uz').replace(/\/+$/, '');
const MC_LANG = process.env.MULTICARD_LANG || 'ru';

let mcToken = null;
let mcTokenAt = 0;

async function mcAuth(force = false) {
  if (!force && mcToken && Date.now() - mcTokenAt < 20 * 3600 * 1000) return mcToken;
  const r = await fetch(`${MC_API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      application_id: process.env.MULTICARD_APPLICATION_ID || '',
      secret: process.env.MULTICARD_SECRET || '',
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error(`multicard auth ${r.status}`);
  mcToken = String(j.token);
  mcTokenAt = Date.now();
  return mcToken;
}

async function mcCall(path, payload, retry = true) {
  const token = await mcAuth();
  const r = await fetch(`${MC_API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  // token eskirsa bir marta yangilab qaytatamiz
  if (r.status === 401 && retry) {
    await mcAuth(true);
    return mcCall(path, payload, false);
  }
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body: j };
}

// Multicard to'lovi haqiqatan yoqilganmi (provayder tanlangan va kalitlar bor)
export function multicardEnabled() {
  return (process.env.PAYMENT_PROVIDER || 'manual').trim().toLowerCase() === 'multicard'
    && !!(process.env.MULTICARD_APPLICATION_ID && process.env.MULTICARD_SECRET && process.env.MULTICARD_STORE_ID);
}

// Fiskal chek (ofd): Multicard hujjatida majburiy deb ko'rsatilgan. MXIK (soliq
// tasnif kodi) va o'ram kodi do'konga xos bo'lgani uchun env orqali beriladi:
// MULTICARD_MXIK + MULTICARD_PACKAGE_CODE berilsa, buyurtma bitta qator bilan yuboriladi.
function ofdFor(order, amount) {
  const mxik = (process.env.MULTICARD_MXIK || '').trim();
  const pkg = (process.env.MULTICARD_PACKAGE_CODE || '').trim();
  if (!mxik || !pkg) return {};
  const vat = Number(process.env.MULTICARD_VAT_PERCENT);
  return { ofd: [{
    qty: 1, price: amount, total: amount, mxik, package_code: pkg,
    name: `Tekit Sushi #${order.id}`,
    ...(Number.isFinite(vat) && process.env.MULTICARD_VAT_PERCENT ? { vat } : {}),
  }] };
}

export async function createPayment(order) {
  const provider = (process.env.PAYMENT_PROVIDER || 'manual').trim().toLowerCase();
  if (provider !== 'multicard') {
    // naqd pul / boshqa provayder: tashqi API kerak emas
    return { provider: provider || 'manual', status: 'pending', pay_url: null };
  }
  if (!process.env.MULTICARD_APPLICATION_ID || !process.env.MULTICARD_SECRET || !process.env.MULTICARD_STORE_ID) {
    return { provider: 'multicard', status: 'unconfigured', pay_url: null };
  }
  // Multicard amount tiyinda (1 so'm = 100 tiyin): jonli testda 107 000 so'mlik
  // buyurtma 107 000 kiritilganda sahifada "1 070 sum" chiqdi
  const amount = Math.round((Number(order.grand_total ?? order.total) || 0) * 100);
  if (amount <= 0) return { provider: 'multicard', status: 'error', pay_url: null };
  try {
    const r = await mcCall('/payment/invoice', {
      store_id: Number(process.env.MULTICARD_STORE_ID),
      amount,
      invoice_id: String(order.id),
      lang: MC_LANG,
      return_url: `${APP_ORIGIN}/orders`,
      return_error_url: `${APP_ORIGIN}/orders`,
      callback_url: `${APP_ORIGIN}/api/webhook/payment`,
      ...ofdFor(order, amount),
    });
    const d = r.ok && r.body && r.body.success ? (r.body.data || {}) : null;
    if (!d || !d.checkout_url) {
      console.error('multicard invoice', r.status, JSON.stringify(r.body || {}).slice(0, 300));
      return { provider: 'multicard', status: 'error', pay_url: null, raw: r.body };
    }
    return { provider: 'multicard', status: 'pending', pay_url: d.checkout_url, external_id: d.uuid || null, raw: d };
  } catch (e) {
    console.error('multicard createPayment', e?.message);
    return { provider: 'multicard', status: 'error', pay_url: null };
  }
}

// Multicard callback imzosini tekshirish
export function checkMulticardSign(body) {
  const secret = process.env.MULTICARD_SECRET;
  if (!secret || !body) return false;
  const s = String(body.sign || '');
  if (!s) return false;
  const a = Number(body.amount) || 0;
  let expected;
  if (body.status != null) {
    // webhook (holat o'zgarishi), docs 2026-09: md5("{uuid}{amount}{secret}")
    const w = crypto.createHash('md5').update(`${body.uuid}${a}${secret}`).digest('hex');
    if (safeEqual(s, w)) return true;
    // eski shakl ham qabul qilamiz: sha1("{uuid}{invoice_id}{amount}{secret}")
    const inv = body.invoice_id == null ? '' : body.invoice_id;
    expected = crypto.createHash('sha1').update(`${body.uuid}${inv}${a}${secret}`).digest('hex');
  } else {
    // success callback: {store_id}{invoice_id}{amount}{secret}
    expected = crypto.createHash('md5').update(`${body.store_id}${body.invoice_id}${a}${secret}`).digest('hex');
  }
  return safeEqual(s, expected);
}

// Boshqa provayderlar uchun eski maxfiy so'z tekshiruvi
export function checkPaymentWebhookSecret(secret) {
  const expected = process.env.PAYMENT_WEBHOOK_SECRET;
  return !!expected && safeEqual(secret, expected);
}
