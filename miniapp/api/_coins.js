// Coinlar tizimi va fikr-mulohaza (otziv) — yagona server tomoni mantiq.
// Ega qarori (2026-12-08):
//  * Coin = buyurtma summasining 1,5% (1 coin = 1 so'm), YAXLITLANGAN holda
//    buyurtma TASDIQLANGANDA ('confirmed') beriladi; yetkazib berilmasdan
//    bekor qilinsa yig'ilgan coinlar yana yechib olinadi (ega qarori 2026-12-08).
//  * Balans 20 000 coin dan oshsa, buyurtma berish paytida coinlar summadan
//    yechiladi; buyurtma bekor qilinganda ishlatilgan coinlar qaytadi.
//  * Buyurtma 'done' bo'lgach bot mijozdan 1-5 yulduzcha va izoh so'raydi
//    (har buyurtmaga bir marta).
// Barcha o'zgarishlar tranzaksiyada va bir marta bajariladi (idempotent):
// earn — orders.coins_earned_at bilan qo'riqlanadi; refund — 'refund' yozuv
// mavjudligi bilan qo'riqlanadi. Ikkala yo'l (admin panel va Millennium
// webhooki) shu modulni ishlatadi, shuning uchun ikki marta hisob bo'lmaydi.
import { getPool } from './_db.js';

export const COIN_RATE = 0.015;          // 1,5% coin
export const COIN_MIN_BALANCE = 20000;   // ishlatish uchun zarur balans (standart, admin panel'dan o'zgartiriladi)

/* Coin sozlamalari: admin panel "Sozlamalar" sahifasida o'rnatiladi
   (settings jadvali: coins_earn_percent, coins_min_balance, coins_max_per_order).
   DB'da qiymat yo'q yoki DB ochilmagan bo'lsa standartlar ishlaydi:
   1,5% yig'im, 20 000 coin qulfi, buyurtmaga maksimum 500 000 coin. */
const COIN_SETTING_KEYS = ['coins_earn_percent', 'coins_min_balance', 'coins_max_per_order'];
const COIN_DEFAULT_MAX = 500000;         // buyurtmaga maksimum coin (standart)
export async function coinCfg(pool) {
  try {
    const r = await pool.query('SELECT key, value FROM settings WHERE key = ANY($1)', [COIN_SETTING_KEYS]);
    const map = Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
    const pct = Number(map.coins_earn_percent);
    const minB = Number(map.coins_min_balance);
    const maxO = Number(map.coins_max_per_order);
    const percent = Number.isFinite(pct) && pct > 0 ? pct : Number(COIN_RATE * 100);
    return {
      percent,                              // foiz (masalan 1.5)
      rate: percent / 100,                  // kasr ko'rinishi (0.015)
      minBalance: Number.isFinite(minB) && minB >= 0 ? Math.round(minB) : COIN_MIN_BALANCE,
      maxPerOrder: Number.isFinite(maxO) && maxO > 0 ? Math.round(maxO) : COIN_DEFAULT_MAX,
    };
  } catch {
    return { percent: Number(COIN_RATE * 100), rate: COIN_RATE, minBalance: COIN_MIN_BALANCE, maxPerOrder: COIN_DEFAULT_MAX };
  }
}

/* Coin qo'shiladigan holatlar: tasdiqlanganda beriladi; 'delivering' va 'done'
   ham qabul qilinadi, lekin coins_earned_at bir marta qo'riqlaydi. */
const EARN_STATUSES = ['confirmed', 'delivering', 'done'];

const BOT_TOKEN = process.env.BOT_TOKEN || '';

/* Bot orqali inline tugmali xabar (baholash so'rovi). */
async function sendMessage(tgUserId, text, replyMarkup) {
  if (!BOT_TOKEN || !tgUserId) return { sent: false };
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: tgUserId, text, parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    return { sent: r.ok };
  } catch (e) { console.error('coins sendMessage', e?.message); return { sent: false }; }
}

/* Skema: mavjud bazaga bir marta qo'shiladi (kod ham o'zi yaratadi). */
let ensured;
export function ensureCoinsSchema() {
  if (ensured) return ensured;
  const p = getPool();
  if (!p) return Promise.resolve(false);
  ensured = p.query(
    `ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS coins_balance int NOT NULL DEFAULT 0;
     ALTER TABLE orders ADD COLUMN IF NOT EXISTS coins_used int NOT NULL DEFAULT 0;
     ALTER TABLE orders ADD COLUMN IF NOT EXISTS coins_earned int NOT NULL DEFAULT 0;
     ALTER TABLE orders ADD COLUMN IF NOT EXISTS coins_earned_at timestamptz;
     CREATE TABLE IF NOT EXISTS coin_txs (
       id BIGSERIAL PRIMARY KEY,
       tg_user_id BIGINT NOT NULL,
       order_id BIGINT,
       amount int NOT NULL,
       kind text NOT NULL,
       balance_after int NOT NULL,
       note text,
       created_at timestamptz DEFAULT now()
     );
     CREATE INDEX IF NOT EXISTS coin_txs_user_idx ON coin_txs (tg_user_id, id DESC);
     CREATE INDEX IF NOT EXISTS coin_txs_order_idx ON coin_txs (order_id);
     CREATE TABLE IF NOT EXISTS feedback (
       id BIGSERIAL PRIMARY KEY,
       order_id BIGINT UNIQUE NOT NULL,
       tg_user_id BIGINT NOT NULL,
       rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
       comment text,
       created_at timestamptz DEFAULT now()
     );
     CREATE INDEX IF NOT EXISTS feedback_tg_idx ON feedback (tg_user_id);
     CREATE TABLE IF NOT EXISTS bot_states (
       tg_id BIGINT PRIMARY KEY,
       state text NOT NULL,
       data jsonb,
       updated_at timestamptz DEFAULT now()
     );`
  ).then(() => true).catch((e) => {
    console.error('coins schema', e?.message);
    ensured = undefined; // keyingi chaqiruvda qayta urinadi
    return false;
  });
  return ensured;
}

/* ---- Telefon bo'yicha coin hisobi (web/OTP sessiyalari uchun) ----
   Web mijoz Telegramsiz kirsadi (telefon + SMS kod). Coinlar esa bot_users
   jadvalida tg_id kalitida saqlanadi. Yechim: telefon raqamning raqamlari
   (998XXXXXXXXX, 12 xona) hisob kaliti sifatida ishlatiladi. Bu xavfsiz:
   real Telegram ID'lar hozircha 10 xonadan oshmaydi (10 mlrd gacha),
   telefon kaliti esa 998 mlrd dan boshlanadi, to'qnashuv amaliy imkonsiz.
   earn/spend/refund funksiyalari kalitni faqat qator kaliti sifatida
   ishlatgani uchun o'zgarishsiz ishlaydi. */
const PHONE_TG_MIN = 998000000000; // undan katta tg_id = telefon-kalitli sun'iy hisob

/* Telefonni kanonik raqamlarga keltirish: '+998 90 123 45 67' -> '998901234567'. */
export function phoneDigits(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('998')) return d;
  if (d.length === 9) return '998' + d;                                  // 901234567
  if (d.length === 10 && d.startsWith('8')) return '998' + d.slice(1);   // lokal 8...
  return d || null;
}

/* bot_users.phone erkin matn (foydalanuvchi qanday yozgan bo'lsa shunday),
   shuning uchun solishtirish uchun barcha keng yozuv shakllari. */
function phoneVariants(dig) {
  if (!dig) return [];
  const t9 = dig.length === 12 && dig.startsWith('998') ? dig.slice(3) : dig;
  const v = [dig, t9];
  if (t9.length === 9) v.push('8' + t9);
  return [...new Set(v)];
}

/* Coin hisobini topish: tg_id borsa o'sha qator; aks holda telefon bo'yicha —
   1) sun'iy telefon-kalitli qator, 2) phone ustuni mos keladigan qatorlar.
   Bir nechta mos bo'lsa eng katta balansli (coinlar aslida shu yerda),
   keyin haqiqiy Telegram qatori, keyin eng yangisi tanlanadi.
   create=true: hech qanday hisob topilmasa telefon-kalitli yangi qator
   yaratiladi (faqat earn/refund yo'llarida kerak). */
export async function resolveCoinAccount(pool, { tgId, phone, create = false } = {}) {
  if (tgId) return String(tgId);
  const dig = phoneDigits(phone);
  if (!dig) return null;
  const r = await pool.query(
    `SELECT tg_id FROM bot_users
      WHERE tg_id = $1
         OR (phone IS NOT NULL AND phone <> '' AND regexp_replace(phone, '[^0-9]', '', 'g') = ANY($2))
      ORDER BY coins_balance DESC, (tg_id < $3) DESC, created_at DESC
      LIMIT 1`,
    [dig, phoneVariants(dig), PHONE_TG_MIN]);
  if (r.rows[0]) return String(r.rows[0].tg_id);
  if (!create) return null;
  const ins = await pool.query(
    `INSERT INTO bot_users (tg_id, phone, coins_balance) VALUES ($1, $2, 0)
     ON CONFLICT (tg_id) DO NOTHING`,
    [dig, '+' + dig]);
  if (ins.rowCount) return dig;
  const again = await pool.query('SELECT tg_id FROM bot_users WHERE tg_id = $1', [dig]);
  return again.rows[0] ? String(again.rows[0].tg_id) : null;
}

export async function coinsBalance(pool, tgId) {
  const r = await pool.query('SELECT coins_balance FROM bot_users WHERE tg_id = $1', [String(tgId)]);
  return Number(r.rows[0]?.coins_balance || 0);
}

/* Tasdiqlangan buyurtmaga coin yig'ish. Bir marta: orders.coins_earned_at
   qo'riqlaydi (earn = 0 bo'lsa ham belgilanadi, qayta hisob bo'lmaydi). */
export async function earnOrderCoins(pool, orderId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const o = await c.query(
      'SELECT id, tg_user_id, phone, grand_total, status, coins_earned_at FROM orders WHERE id = $1 FOR UPDATE',
      [orderId]);
    const row = o.rows[0];
    /* Hisob kaliti: Telegram buyurtmasida tg_user_id; web (OTP) buyurtmasida
       telefon raqam bo'yicha topiladi, topilmasa yaratiladi. */
    let acct = row && row.tg_user_id ? String(row.tg_user_id) : null;
    if (row && !acct && row.phone) {
      try { acct = await resolveCoinAccount(c, { phone: row.phone, create: true }); }
      catch (re) { console.error('coins resolve', re?.message); }
    }
    if (!row || !acct || !EARN_STATUSES.includes(row.status) || row.coins_earned_at) {
      await c.query('COMMIT');
      return { earned: 0, skipped: true };
    }
    /* Yig'im foizi: admin panel sozlamasi (coinCfg) — standart 1,5%. */
    const cfg = await coinCfg(c);
    const earn = Math.max(0, Math.floor(Number(row.grand_total || 0) * cfg.rate));
    /* Qator birinchi marta yaratilsa telefon ham yoziladi — keyinchalik
       telefon bo'yicha topilishi uchun. Mavjud qatorda faqat balans oshadi. */
    const u = await c.query(
      `INSERT INTO bot_users (tg_id, phone, coins_balance) VALUES ($1, $2, $3)
       ON CONFLICT (tg_id) DO UPDATE SET coins_balance = bot_users.coins_balance + $3
       RETURNING coins_balance`,
      [acct, row.phone || null, earn]);
    const bal = Number(u.rows[0]?.coins_balance || 0);
    if (earn > 0) {
      await c.query(
        `INSERT INTO coin_txs (tg_user_id, order_id, amount, kind, balance_after, note)
         VALUES ($1, $2, $3, 'earn', $4, $5)`,
        [acct, orderId, earn, bal, `Buyurtma #${orderId}`]);
    }
    await c.query('UPDATE orders SET coins_earned = $2, coins_earned_at = now() WHERE id = $1',
      [orderId, earn]);
    await c.query('COMMIT');
    return { earned: earn, balance: bal };
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally { c.release(); }
}

/* Buyurtma paytida coin yechish. Tranzaksiya ichida balans qayta tekshiriladi;
   yetmasa { ok: false } — buyurtma coinsiz davom etadi. */
export async function spendOrderCoins(pool, tgId, orderId, amount) {
  const a = Math.max(0, Math.round(Number(amount) || 0));
  if (!a) return { ok: false };
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const u = await c.query(
      'UPDATE bot_users SET coins_balance = coins_balance - $2 WHERE tg_id = $1 AND coins_balance >= $2 RETURNING coins_balance',
      [String(tgId), a]);
    if (!u.rows.length) {
      await c.query('ROLLBACK');
      return { ok: false };
    }
    await c.query(
      `INSERT INTO coin_txs (tg_user_id, order_id, amount, kind, balance_after, note)
       VALUES ($1, $2, $3, 'spend', $4, $5)`,
      [String(tgId), orderId, -a, Number(u.rows[0].coins_balance), `Buyurtma #${orderId}`]);
    await c.query('UPDATE orders SET coins_used = $2 WHERE id = $1', [orderId, a]);
    await c.query('COMMIT');
    return { ok: true, balance: Number(u.rows[0].coins_balance) };
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally { c.release(); }
}

/* Bekor qilingan buyurtmadan ishlatilgan coinlarni qaytarish.
   Bir marta: 'refund' yozuvi mavjudligi bilan qo'riqlanadi. */
export async function refundOrderCoins(pool, orderId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const o = await c.query('SELECT id, tg_user_id, phone, coins_used FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const row = o.rows[0];
    /* Hisob: tg_user_id bo'lmasa telefon bo'yicha (create=true — ishlatilgan
       coinlarning qaytishi kafolatlangan bo'lishi kerak). */
    let acct = row && row.tg_user_id ? String(row.tg_user_id) : null;
    if (row && !acct && row.phone) {
      try { acct = await resolveCoinAccount(c, { phone: row.phone, create: true }); }
      catch (re) { console.error('coins resolve', re?.message); }
    }
    if (!row || !acct || !Number(row.coins_used)) {
      await c.query('COMMIT');
      return { refunded: 0 };
    }
    const dupe = await c.query("SELECT 1 FROM coin_txs WHERE order_id = $1 AND kind = 'refund' LIMIT 1", [orderId]);
    if (dupe.rows.length) {
      await c.query('COMMIT');
      return { refunded: 0, already: true };
    }
    const amount = Math.round(Number(row.coins_used));
    const u = await c.query(
      `UPDATE bot_users SET coins_balance = coins_balance + $2 WHERE tg_id = $1 RETURNING coins_balance`,
      [acct, amount]);
    if (!u.rows.length) throw new Error('bot_users row missing');
    await c.query(
      `INSERT INTO coin_txs (tg_user_id, order_id, amount, kind, balance_after, note)
       VALUES ($1, $2, $3, 'refund', $4, $5)`,
      [acct, orderId, amount, Number(u.rows[0].coins_balance), `Buyurtma #${orderId} bekor qilindi`]);
    await c.query('COMMIT');
    return { refunded: amount };
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally { c.release(); }
}

/* Yetkazib berilmasdan bekor qilingan buyurtmadan yig'ilgan coinlarni
   yechib olish. Bir marta: 'earn_rev' yozuvi mavjudligi bilan qo'riqlanadi. */
export async function revokeEarnedCoins(pool, orderId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const o = await c.query('SELECT id, tg_user_id, phone, coins_earned FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const row = o.rows[0];
    /* Hisob: tg_user_id bo'lmasa telefon bo'yicha (create=false — hisob
       yaratilmagan bo'lsa yechib olinadigan coin ham bo'lmaydi). */
    let acct = row && row.tg_user_id ? String(row.tg_user_id) : null;
    if (row && !acct && row.phone) {
      try { acct = await resolveCoinAccount(c, { phone: row.phone, create: false }); }
      catch (re) { console.error('coins resolve', re?.message); }
    }
    if (!row || !acct || !Number(row.coins_earned)) {
      await c.query('COMMIT');
      return { revoked: 0 };
    }
    const dupe = await c.query("SELECT 1 FROM coin_txs WHERE order_id = $1 AND kind = 'earn_rev' LIMIT 1", [orderId]);
    if (dupe.rows.length) {
      await c.query('COMMIT');
      return { revoked: 0, already: true };
    }
    const amount = Math.round(Number(row.coins_earned));
    const u = await c.query(
      'UPDATE bot_users SET coins_balance = coins_balance - $2 WHERE tg_id = $1 RETURNING coins_balance',
      [acct, amount]);
    if (!u.rows.length) throw new Error('bot_users row missing');
    await c.query(
      `INSERT INTO coin_txs (tg_user_id, order_id, amount, kind, balance_after, note)
       VALUES ($1, $2, $3, 'earn_rev', $4, $5)`,
      [acct, orderId, -amount, Number(u.rows[0].coins_balance), `Buyurtma #${orderId} bekor qilindi`]);
    await c.query('UPDATE orders SET coins_earned = 0 WHERE id = $1', [orderId]);
    await c.query('COMMIT');
    return { revoked: amount };
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally { c.release(); }
}

/* Buyurtma holati o'zgarganda ishga tushadigan umumiy nuqtalar.
   admin.js va _webhook_delivery.js ikkalasi shularni chaqiradi. */
export async function onOrderDone(pool, orderId) {
  let res = { earned: 0 };
  try {
    if (!(await ensureCoinsSchema())) return res;
    res = await earnOrderCoins(pool, orderId) || res;
  } catch (e) { console.error('coins earn', e?.message); }
  try { await askFeedback(pool, orderId, res.earned || 0); } catch (e) { console.error('feedback ask', e?.message); }
  return res;
}

export async function onOrderCancelled(pool, orderId) {
  try {
    if (!(await ensureCoinsSchema())) return { refunded: 0 };
    const a = await refundOrderCoins(pool, orderId);
    let b = { revoked: 0 };
    try { b = await revokeEarnedCoins(pool, orderId); } catch (e) { console.error('coins revoke', e?.message); }
    return { ...a, ...b };
  } catch (e) { console.error('coins refund', e?.message); return { refunded: 0 }; }
}

/* Baholash so'rovi: har buyurtmaga bir marta (feedback.order_id UNIQUE). */
const FB = {
  uz: {
    done: (id, coin) => `<b>Buyurtma #${id} yetkazildi</b> 🍣${coin ? `\nSizga <b>+${coin.toLocaleString('ru-RU')} coin</b> qo'shildi. Keyingi buyurtmada ishlatasiz.` : ''}\n\nYoqdimi? Xizmatimizni baholang 👇`,
    askComment: 'Rahmat! Izoh ham yozmoqchimisiz? Fikringiz bizga juda muhim.',
    write: 'Izoh yozish',
    skip: "O'tkazib yuborish",
    commentHint: 'Izohingizni yozing — nima yoqdi yoki nima yaxshilanishi mumkin?',
    saved: 'Fikringiz uchun katta rahmat! Keyingi buyurtmada yana kutamiz.',
    already: 'Bu buyurtma allaqachon baholangan.',
  },
  ru: {
    done: (id, coin) => `<b>Заказ #${id} доставлен</b> 🍣${coin ? `\nВам начислено <b>+${coin.toLocaleString('ru-RU')} коинов</b> — используете в следующем заказе.` : ''}\n\nПонравилось? Оцените наш сервис 👇`,
    askComment: 'Спасибо! Хотите оставить комментарий? Ваше мнение очень важно для нас.',
    write: 'Написать отзыв',
    skip: 'Пропустить',
    commentHint: 'Напишите отзыв — что понравилось или что можно улучшить?',
    saved: 'Большое спасибо за отзыв! Ждём вас снова.',
    already: 'Этот заказ уже оценён.',
  },
  en: {
    done: (id, coin) => `<b>Order #${id} delivered</b> 🍣${coin ? `\nYou earned <b>+${coin.toLocaleString('en-US')} coins</b> — use them on your next order.` : ''}\n\nEnjoyed it? Rate our service 👇`,
    askComment: 'Thanks! Want to leave a comment? Your feedback means a lot to us.',
    write: 'Write a review',
    skip: 'Skip',
    commentHint: 'Type your review — what you liked or what we can improve.',
    saved: 'Thanks a lot for your feedback! See you next time.',
    already: 'This order has already been rated.',
  },
};

export async function askFeedback(pool, orderId, earned) {
  const p = pool || getPool();
  if (!p) return;
  const o = await p.query('SELECT tg_user_id FROM orders WHERE id = $1', [orderId]);
  const tgId = o.rows[0]?.tg_user_id;
  if (!tgId) return;
  const has = await p.query('SELECT 1 FROM feedback WHERE order_id = $1 LIMIT 1', [orderId]);
  if (has.rows.length) return;
  const u = await p.query('SELECT lang FROM bot_users WHERE tg_id = $1', [String(tgId)]);
  const tr = FB[u.rows[0]?.lang] || FB.uz;
  const kb = { inline_keyboard: [[1, 2, 3, 4, 5].map((n) => ({ text: '★'.repeat(n), callback_data: `fb:rate:${orderId}:${n}` }))] };
  await sendMessage(tgId, tr.done(orderId, earned > 0 ? earned : 0), kb);
}

/* Baholash holati (izoh kutilmoqda): bot matn xabarlarini ushlab turadi. */
export async function setFeedbackState(pool, tgId, state, data) {
  const p = pool || getPool();
  if (!p) return;
  try {
    await p.query(
      `INSERT INTO bot_states (tg_id, state, data) VALUES ($1, $2, $3)
       ON CONFLICT (tg_id) DO UPDATE SET state = $2, data = $3, updated_at = now()`,
      [String(tgId), state, data ? JSON.stringify(data) : null]);
  } catch (e) { console.error('bot_states set', e?.message); }
}

export async function clearFeedbackState(pool, tgId) {
  const p = pool || getPool();
  if (!p) return;
  try { await p.query('DELETE FROM bot_states WHERE tg_id = $1', [String(tgId)]); } catch {}
}

export async function getFeedbackState(pool, tgId) {
  const p = pool || getPool();
  if (!p) return null;
  try {
    const r = await p.query('SELECT state, data FROM bot_states WHERE tg_id = $1', [String(tgId)]);
    return r.rows[0] || null;
  } catch { return null; }
}
