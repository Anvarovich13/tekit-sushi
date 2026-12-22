// GET  /api/me            → Telegram foydalanuvchi: mavjudlik, rol, profil
// POST /api/me            → profilni saqlash (manzil, telefon...)
// GET  /api/me?type=customer → cookie bo'yicha mijoz (web)
// POST /api/me?type=otp-request → kod yuborish {phone}
// POST /api/me?type=otp-verify  → kodni tekshirish {phone, code, name?}
// POST /api/me?type=logout      → mijoz cookie'sini o'chirish
// Mijoz autentifikatsiyasi: telefon + SMS OTP; sessiya cookie (brauzer yopilganda tugaydi, yangi sessiyada OTP qayta so'raladi).
// SMS_PROVIDER=mock + SMS_MOCK_ECHO=1 bo'lgagina kod javobda qaytadi (dev_code) — faqat test uchun.
import { getPool } from './_db.js';
import { ensureCoinsSchema, resolveCoinAccount, coinCfg, phoneDigits } from './_coins.js';
import { tgUserFrom, cors, rateLimit, failGuard, recordFail } from './_verify.js';
import { sendSms } from './_sms.js';
import {
  normPhone, custEnabled, makeCustToken, readCust, custCookieHeader, custClearHeader,
  otpHash, genOtp, ensureCustomerTables,
} from './_customer.js';
import { ensureReviewTables, recordReviewClick } from './_reviews.js';

const CODE_TTL = 3 * 60;        // kod 3 daqiqa yashaydi
const RESEND_COOLDOWN = 60;     // qayta yuborish oralig'i, sekund
const MAX_VERIFY_ATTEMPTS = 5;  // bitta kodga urinishlar
/* Eskiz faqat kabinetda TASDIQLANGAN shablonga harfma-harf mos matnni yuboradi.
   Tasdiqlangan shablon (#105809): "Tekit Sushi saytida ro'yxatdan o'tish uchun tasdiqlash kodi: #code#".
   OTP faqat yangi raqamlarga ketadi (avval ro'yxatdan o'tgan raqam SMS'siz tizimga kiradi),
   shuning uchun shu ro'yxatdan o'tish shabloni ishlatiladi. Kod o'rniga #code# ga kod qo'yiladi. */
const OTP_TEXT = (code) => `Tekit Sushi saytida ro'yxatdan o'tish uchun tasdiqlash kodi: ${code}`;

function ipOf(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
}

/* QR sharh: kodni tekshirish (QR havolasi ochilganda) va sharh yuborish */
const REV_RE = /^rev_[A-Za-z0-9]{4,16}$/;
async function handleReviewCode(req, res) {
  const code = String(req.query?.code || '').trim().slice(0, 32);
  if (!REV_RE.test(code)) return res.status(200).json({ ok: true, found: false });
  const p = getPool(); if (!p) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  if (!(await ensureReviewTables())) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  try {
    const r = await p.query('SELECT code, once, used_at FROM review_codes WHERE code = $1', [code]);
    const row = r.rows[0];
    if (!row) return res.status(200).json({ ok: true, found: false });
    return res.status(200).json({ ok: true, found: true, once: !!row.once, used: !!row.used_at });
  } catch (e) {
    console.error('review-code', e?.message);
    return res.status(500).json({ ok: false, error: 'server' });
  }
}

async function handleReviewClick(req, res) {
  /* Havola ochildi: doimiy TG/WEB havolalar uchun hisob */
  const q = req.query || {};
  const kind = String(q.kind || '') === 'tg' ? 'tg' : 'web';
  if (!(await rateLimit(req, `rev-click:${ipOf(req) || 'anon'}`, 60, 3600e3))) return res.status(429).json({ ok: false, error: 'too_many' });
  const ok = await recordReviewClick(kind);
  return res.status(200).json({ ok: !!ok });
}

async function handleReviewSubmit(req, res) {
  /* Telegram identity bo'lsa yoziladi (bot/orayli), bo'lmasa anonim (brauzer QR) */
  const u = tgUserFrom(req);
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const code = String(b.code || '').trim().slice(0, 32);
  const rating = Math.round(Number(b.rating));
  const text = String(b.text || '').trim().slice(0, 800) || null;
  const wname = String(b.name || '').trim().slice(0, 60) || null;
  const wphone = String(b.phone || '').replace(/\D/g, '').slice(0, 15) || null;
  if (code && !REV_RE.test(code)) return res.status(400).json({ ok: false, error: 'bad_code' });
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ ok: false, error: 'bad_rating' });
  if (!(await rateLimit(req, `rev-sub:${u?.id || ipOf(req) || 'anon'}`, 10, 3600e3))) return res.status(429).json({ ok: false, error: 'too_many' });
  const p = getPool(); if (!p) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  if (!(await ensureReviewTables())) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  try {
    if (code) {
      const row = (await p.query('SELECT once, used_at FROM review_codes WHERE code = $1', [code])).rows[0];
      if (!row) return res.status(400).json({ ok: false, error: 'bad_code' });
      if (row.once && row.used_at) return res.status(400).json({ ok: false, error: 'code_used' });
      if (row.once) await p.query('UPDATE review_codes SET used_at = now() WHERE code = $1 AND used_at IS NULL', [code]);
    }
    await p.query('INSERT INTO reviews (code, tg_id, name, rating, text, phone) VALUES ($1,$2,$3,$4,$5,$6)',
      [code || null, u?.id ?? null, wname || u?.first_name || null, rating, text, wphone]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('review-submit', e?.message);
    return res.status(500).json({ ok: false, error: 'server' });
  }
}

/* Ilova ichidan buyurtmani baholash: botdagi baholash bilan bir xil feedback
   jadvaliga yoziladi (order_id UNIQUE — har buyurtmaga bir marta). Faqat o'z
   buyurtmasini baholash mumkin; izoh ixtiyoriy. */
async function handleFeedbackSubmit(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });
  const u = tgUserFrom(req);
  /* Web (OTP cookie) mijoz ham baholay oladi: Telegram imzosi bo'lmasa cookie
     sessiyadagi telefon qaraladi. Mulkdorlik: Telegram buyurtmasida tg_user_id,
     web buyurtmasida customer_id (telefon) saqlangan bo'ladi. */
  const cust = u ? null : readCust(req);
  if (!u && !cust?.phone) return res.status(401).json({ ok: false, error: 'auth' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const oid = Math.round(Number(b.order_id));
  const rating = Math.round(Number(b.rating));
  const text = String(b.text || '').trim().slice(0, 800) || null;
  if (!Number.isFinite(oid) || oid <= 0) return res.status(400).json({ ok: false, error: 'bad_order' });
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ ok: false, error: 'bad_rating' });
  if (!(await rateLimit(req, u ? `fb-sub:${u.id}` : `fb-sub:web:${cust.phone}`, 10, 3600e3))) return res.status(429).json({ ok: false, error: 'too_many' });
  const p = getPool(); if (!p) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  try { await ensureCoinsSchema(); } catch (se) { console.error('fb schema', se?.message); }
  try {
    const own = u
      ? await p.query('SELECT 1 FROM orders WHERE id = $1 AND tg_user_id = $2', [oid, String(u.id)])
      : await p.query('SELECT 1 FROM orders WHERE id = $1 AND customer_id = $2', [oid, cust.phone]);
    if (!own.rows.length) return res.status(403).json({ ok: false, error: 'not_owner' });
    const ins = await p.query(
      'INSERT INTO feedback (order_id, tg_user_id, rating, comment) VALUES ($1, $2, $3, $4) ON CONFLICT (order_id) DO NOTHING RETURNING id',
      [oid, u ? u.id : phoneDigits(cust.phone), rating, text]);
    return res.status(200).json({ ok: true, already: ins.rows.length === 0 });
  } catch (e) {
    console.error('feedback-submit', e?.message);
    return res.status(500).json({ ok: false, error: 'server' });
  }
}

/* Mijoz autentifikatsiyasi (web: telefon + OTP, cookie session) */
async function handleCustomer(req, res, type) {
  if (type === 'customer') {
    const c = readCust(req);
    if (!c) return res.status(200).json({ ok: true, customer: null });
    const p = getPool();
    if (p) {
      try {
        const r = await p.query('SELECT name FROM customers WHERE phone = $1', [c.phone]);
        if (!r.rows[0]) {
          /* Hisob o'chirilgan (masalan, botda /delete): sessiyani tugatamiz */
          res.setHeader('Set-Cookie', custClearHeader());
          return res.status(200).json({ ok: true, customer: null });
        }
        await p.query('UPDATE customers SET last_seen_at = now() WHERE phone = $1', [c.phone]);
        /* Coin balansi (telefon sessiyasi): hisob telefon raqam bo'yicha topiladi.
           Telegram sessiyasidagi bilan bir xil hisob, shuning uchun web'da ham
           ko'rinadi. Hisob topilmasa coins=null — UI coin blokini ko'rsatmaydi. */
        let coins = null;
        try {
          if (await ensureCoinsSchema()) {
            const acct = await resolveCoinAccount(p, { phone: c.phone, create: false });
            if (acct) {
              const cb = await p.query('SELECT coins_balance FROM bot_users WHERE tg_id = $1', [acct]);
              const bal = Number(cb.rows[0]?.coins_balance || 0);
              const hist = await p.query(
                'SELECT amount, kind, order_id, created_at FROM coin_txs WHERE tg_user_id = $1 ORDER BY id DESC LIMIT 10',
                [acct]);
              const wCfg = await coinCfg(p);
              coins = {
                balance: bal, can_spend: bal >= wCfg.minBalance,
                rate_percent: wCfg.percent, min_balance: wCfg.minBalance,
                history: hist.rows.map((x) => ({ amount: Number(x.amount), kind: x.kind, order_id: x.order_id, at: x.created_at })),
              };
            }
          }
        } catch (ce) { console.error('cust coins', ce?.message); }
        return res.status(200).json({ ok: true, customer: { phone: c.phone, name: r.rows[0].name || null }, coins });
      } catch (e) { console.error('cust me', e?.message); }
    }
    return res.status(200).json({ ok: true, customer: { phone: c.phone, name: null } });
  }

  if (type === 'logout') {
    res.setHeader('Set-Cookie', custClearHeader());
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });
  if (!custEnabled()) return res.status(503).json({ ok: false, error: 'session_secret_missing' });
  const okTables = await ensureCustomerTables();
  if (!okTables) return res.status(503).json({ ok: false, error: 'db_unavailable' });

  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const phone = normPhone(b.phone);

  if (type === 'otp-request') {
    if (!phone) return res.status(400).json({ ok: false, error: 'bad_phone' });
    /* Ega qarori (2026-12-22, hammasi test foydalanuvchilar): telefon raqami
       faqat BIR MARta so'raladi. Avval ro'yxatdan o'tgan raqam (customers
       jadvalida bor) SMS/OTP o'tkazilmasdan darhol tizimga kiritiladi —
       sessiya cookie shu yerda beriladi. Yangi raqam uchun oddiy
       ro'yxatdan o'tish (SMS kod) bir marta ishlaydi va u ham keyin
       qayta so'ralmaydi. Kod tekshiruvi faqat yangi raqamlarda qoladi. */
    try {
      /* Belgilangan raqam: (1) web ro'yxatidan o'tgan (customers) yoki
         (2) bot_users'da telefon tasdiqlangan (phone_verified_at). Telefon
         bazada xil formatda turishi mumkin (+998..., 998..., 9 xona),
         shuning uchun faqat raqamlarni solishtiramiz (oxirgi 9 xona). */
      const known = await getPool().query(
        `SELECT 1 FROM customers WHERE phone = $1
         UNION ALL
         SELECT 1 FROM bot_users
          WHERE phone IS NOT NULL AND phone_verified_at IS NOT NULL
            AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 9) = right($1, 9)
         LIMIT 1`, [phone]);
      if (known.rows[0]) {
        res.setHeader('Set-Cookie', custCookieHeader(makeCustToken(phone)));
        await getPool().query('UPDATE customers SET last_seen_at = now() WHERE phone = $1', [phone]);
        return res.status(200).json({ ok: true, verified: true, customer: { phone } });
      }
    } catch (ke) { /* DB xatosi — oddiy OTP oqimiga o'tamiz */ }
    /* Spimga qarshi: har bir yo'nalish o'z chegarasi bilan. Hujumchi brauzerda
       raqamni almashtirib SMS yig'ishi mumkinligi uchun IP limiti birinchi
       tekshiriladi va soatlik (6) + kunlik (20) ikkala oynada hisoblanadi;
       bir xil raqamga esa soatiga 3 va sutkada 6 SMS. Shu tartibda IP bloki
       raqamning oqilona limitini yemaydi. */
    if (!(await rateLimit(req, `otp-req-ip:${ipOf(req)}`, 6, 3600e3))) return res.status(429).json({ ok: false, error: 'too_many', retry: 3600 });
    if (!(await rateLimit(req, `otp-req-ip-day:${ipOf(req)}`, 20, 86400e3))) return res.status(429).json({ ok: false, error: 'too_many', retry: 86400 });
    if (!(await rateLimit(req, `otp-req:${phone}`, 3, 3600e3))) return res.status(429).json({ ok: false, error: 'too_many', retry: 3600 });
    if (!(await rateLimit(req, `otp-req-day:${phone}`, 6, 86400e3))) return res.status(429).json({ ok: false, error: 'too_many', retry: 86400 });
    const p = getPool();
    try {
      const prev = await p.query('SELECT requested_at FROM otp_codes WHERE phone = $1', [phone]);
      const last = prev.rows[0]?.requested_at ? new Date(prev.rows[0].requested_at).getTime() : 0;
      const wait = Math.ceil((last + RESEND_COOLDOWN * 1000 - Date.now()) / 1000);
      if (wait > 0) return res.status(200).json({ ok: true, wait }); // kod allaqachon jo'natilgan
      const code = genOtp();
      const sent = await sendSms(phone, OTP_TEXT(code));
      if (!sent?.sent) return res.status(502).json({ ok: false, error: 'sms_failed', reason: sent?.reason || null, detail: sent?.detail || null });
      await p.query(
        `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, requested_at)
         VALUES ($1,$2, now() + make_interval(secs => $3), 0, now())
         ON CONFLICT (phone) DO UPDATE SET code_hash = EXCLUDED.code_hash,
           expires_at = EXCLUDED.expires_at, attempts = 0, requested_at = now()`,
        [phone, otpHash(code, phone), CODE_TTL]
      );
      const out = { ok: true, wait: RESEND_COOLDOWN };
      /* mock rejimida kod javobda QAYTMAYDI: jonli muhitda mock bo'lsa ham hujumchi
         raqamga kod yuborib javobdan o'qiy olmasin. Test uchun ataylab
         SMS_MOCK_ECHO=1 qo'yiladi. */
      if (String(process.env.SMS_PROVIDER || 'mock').toLowerCase() === 'mock' && process.env.SMS_MOCK_ECHO === '1') out.dev_code = code;
      return res.status(200).json(out);
    } catch (e) {
      console.error('otp-request', e?.message);
      return res.status(500).json({ ok: false, error: 'server' });
    }
  }

  if (type === 'otp-verify') {
    if (!phone) return res.status(400).json({ ok: false, error: 'bad_phone' });
    if (await failGuard(req, `otp-fail:${phone}`, 10, 15 * 60e3)) return res.status(429).json({ ok: false, error: 'too_many_fail' });
    const code = String(b.code || '').replace(/\D/g, '');
    if (code.length !== 6) return res.status(400).json({ ok: false, error: 'bad_code' });
    const p = getPool();
    try {
      const r = await p.query('SELECT code_hash, expires_at, attempts FROM otp_codes WHERE phone = $1', [phone]);
      const row = r.rows[0];
      if (!row) return res.status(400).json({ ok: false, error: 'no_code' });
      if (Number(row.attempts) >= MAX_VERIFY_ATTEMPTS) {
        await p.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
        return res.status(400).json({ ok: false, error: 'no_code' });
      }
      const expired = new Date(row.expires_at).getTime() < Date.now();
      if (!expired && row.code_hash === otpHash(code, phone)) {
        await p.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
        // Mijozni yaratish/topish; Telegram initData bo'lsa tg_id bog'lanadi
        const u = tgUserFrom(req);
        const name = String(b.name || '').trim().slice(0, 80) || null;
        const up = await p.query(
          `INSERT INTO customers (phone, name, tg_id) VALUES ($1,$2,$3)
           ON CONFLICT (phone) DO UPDATE SET
             name = COALESCE(NULLIF(EXCLUDED.name, ''), customers.name),
             tg_id = COALESCE(EXCLUDED.tg_id, customers.tg_id),
             verified_at = now(), last_seen_at = now()
           RETURNING id, phone, name`,
          [phone, name, u?.id ?? null]
        );
        if (u?.id) {
          await p.query(
            `UPDATE bot_users SET phone = $2, phone_verified_at = now() WHERE tg_id = $1`,
            [u.id, phone]
          ).catch(e => console.error('bot_users phone', e?.message));
        }
        res.setHeader('Set-Cookie', custCookieHeader(makeCustToken(phone)));
        return res.status(200).json({ ok: true, customer: { phone: up.rows[0]?.phone || phone, name: up.rows[0]?.name || name } });
      }
      // xato kod: urinishlar sanaladi
      await p.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1', [phone]);
      await recordFail(req, `otp-fail:${phone}`);
      return res.status(400).json({ ok: false, error: expired ? 'expired' : 'wrong_code' });
    } catch (e) {
      console.error('otp-verify', e?.message);
      return res.status(500).json({ ok: false, error: 'server' });
    }
  }

  return res.status(400).json({ ok: false, error: 'type' });
}

/* Mijozning saqlangan manzillari: checkout'da tanlanadi/qo'shiladi. Chegarasi 12 ta. */
const ADDR_FIELDS = ['building', 'housing', 'entrance', 'floor', 'apartment', 'passcode', 'gate_passcode'];
const ADDR_SELECT = 'SELECT id, addr, lat, lon, building, housing, entrance, floor, apartment, passcode, gate_passcode, note_driver, leave_on_door FROM customer_addresses';
async function handleAddresses(req, res) {
  if (!custEnabled()) return res.status(503).json({ ok: false, error: 'session_secret_missing' });
  if (!(await ensureCustomerTables())) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const c = readCust(req);
  if (!c) return res.status(401).json({ ok: false, error: 'unauthorized' });
  const p = getPool();
  try {
    const cr = await p.query('SELECT id FROM customers WHERE phone = $1', [c.phone]);
    const custId = cr.rows[0]?.id;
    if (!custId) return res.status(401).json({ ok: false, error: 'unauthorized' });
    if (req.method === 'GET') {
      const r = await p.query(`${ADDR_SELECT} WHERE customer_id = $1 ORDER BY created_at DESC, id DESC LIMIT 12`, [custId]);
      return res.status(200).json({ ok: true, addresses: r.rows });
    }
    if (req.method === 'DELETE') {
      const id = Number(String(req.query.id || '').replace(/\D/g, ''));
      if (!id) return res.status(400).json({ ok: false, error: 'bad_id' });
      await p.query('DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2', [id, custId]);
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const addr = String(b.addr || '').trim().slice(0, 300);
    if (addr.length < 6) return res.status(400).json({ ok: false, error: 'bad_addr' });
    const vals = {};
    for (const f of ADDR_FIELDS) vals[f] = String(b[f] || '').trim().slice(0, 60) || null;
    vals.note_driver = String(b.note_driver || '').trim().slice(0, 300) || null;
    vals.leave_on_door = !!b.leave_on_door;
    const lat = Number.isFinite(Number(b.lat)) ? Number(b.lat) : null;
    const lon = Number.isFinite(Number(b.lon)) ? Number(b.lon) : null;
    /* 12 tadan oshsa eng eskisi o'chiriladi; bir xil manzil+kvartira yangilanadi */
    const cnt = await p.query('SELECT count(*)::int AS n FROM customer_addresses WHERE customer_id = $1', [custId]);
    if (Number(cnt.rows[0]?.n) >= 12) {
      await p.query(`DELETE FROM customer_addresses WHERE id = (SELECT id FROM customer_addresses WHERE customer_id = $1 ORDER BY created_at ASC, id ASC LIMIT 1)`, [custId]);
    }
    const dup = await p.query(`SELECT id FROM customer_addresses WHERE customer_id = $1 AND lower(addr) = lower($2) AND COALESCE(apartment, '') = COALESCE($3, '') LIMIT 1`, [custId, addr, vals.apartment]);
    let id;
    if (dup.rows[0]) {
      await p.query(`UPDATE customer_addresses SET addr=$2, lat=$3, lon=$4, building=$5, housing=$6, entrance=$7, floor=$8, apartment=$9, passcode=$10, gate_passcode=$11, note_driver=$12, leave_on_door=$13 WHERE id=$1`,
        [dup.rows[0].id, addr, lat, lon, vals.building, vals.housing, vals.entrance, vals.floor, vals.apartment, vals.passcode, vals.gate_passcode, vals.note_driver, vals.leave_on_door]);
      id = dup.rows[0].id;
    } else {
      const ins = await p.query(`INSERT INTO customer_addresses (customer_id, addr, lat, lon, building, housing, entrance, floor, apartment, passcode, gate_passcode, note_driver, leave_on_door)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [custId, addr, lat, lon, vals.building, vals.housing, vals.entrance, vals.floor, vals.apartment, vals.passcode, vals.gate_passcode, vals.note_driver, vals.leave_on_door]);
      id = ins.rows[0]?.id;
    }
    const r = await p.query(`${ADDR_SELECT} WHERE customer_id = $1 ORDER BY created_at DESC, id DESC LIMIT 12`, [custId]);
    return res.status(200).json({ ok: true, id, addresses: r.rows });
  } catch (e) {
    console.error('cust addresses', e?.message);
    return res.status(500).json({ ok: false, error: 'server' });
  }
}

export default async (req, res) => {
  cors(res, 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const t = String(req.query?.type || '');
  if (t === 'otp-request' || t === 'otp-verify' || t === 'customer' || t === 'logout') {
    return handleCustomer(req, res, t);
  }
  if (t === 'addresses') return handleAddresses(req, res);
  if (t === 'review-code') return handleReviewCode(req, res);
  if (t === 'review-submit') return handleReviewSubmit(req, res);
  if (t === 'review-click') return handleReviewClick(req, res);
  if (t === 'feedback-submit') return handleFeedbackSubmit(req, res);
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false });
  const u = tgUserFrom(req);
  if (!u) return res.status(401).json({ ok: false });
  const id = u.id;
  const p = getPool();
  if (!p) return res.status(503).json({ ok: false });
  try {
    await p.query('ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS addr text, ADD COLUMN IF NOT EXISTS lat double precision, ADD COLUMN IF NOT EXISTS lon double precision');
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const name = String(b.name || '').trim().slice(0, 80) || (u.first_name || '');
      const phone = String(b.phone || '').trim().slice(0, 24) || null;
      const addr = String(b.addr || '').trim().slice(0, 300) || null;
      const lat = b.lat != null && Number.isFinite(Number(b.lat)) ? Number(b.lat) : null;
      const lon = b.lon != null && Number.isFinite(Number(b.lon)) ? Number(b.lon) : null;
      await p.query(
        `INSERT INTO bot_users (tg_id, name, username, lang, phone, addr, lat, lon)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (tg_id) DO UPDATE SET
           name = COALESCE(NULLIF(EXCLUDED.name, ''), bot_users.name),
           username = COALESCE(EXCLUDED.username, bot_users.username),
           lang = COALESCE(EXCLUDED.lang, bot_users.lang),
           phone = COALESCE(EXCLUDED.phone, bot_users.phone),
           addr = COALESCE(EXCLUDED.addr, bot_users.addr),
           lat = COALESCE(EXCLUDED.lat, bot_users.lat),
           lon = COALESCE(EXCLUDED.lon, bot_users.lon)`,
        [id, name, u.username || null, u.language_code || null, phone, addr, lat, lon]);
      return res.status(200).json({ ok: true });
    }
    /* GET: bot_users dan profil; bo'liq maydonlar oxirgi buyurtmadan to'ldiriladi */
    const r = await p.query('SELECT role, name, phone, addr, lat, lon FROM bot_users WHERE tg_id=$1', [id]);
    const row = r.rows[0] || null;
    let name = row?.name || u.first_name || '';
    let phone = row?.phone || '';
    let addr = row?.addr || '';
    let lat = row?.lat ?? null;
    let lon = row?.lon ?? null;
    if (!phone || !addr) {
      try {
        const o = await p.query('SELECT name, phone, address, lat, lon FROM orders WHERE tg_user_id=$1 ORDER BY id DESC LIMIT 1', [id]);
        const ord = o.rows[0];
        if (ord) {
          if (!phone && ord.phone) phone = ord.phone;
          if (!name && ord.name) name = ord.name;
          if (!addr && ord.address) { addr = ord.address; lat = ord.lat ?? lat; lon = ord.lon ?? lon; }
        }
      } catch { /* orders jadvali bo'lmasa jim o'tadi */ }
    }
    /* "mavjud" = ishlatiladigan profil bor (telefon yoki manzil); aks holda onboarding */
    const exists = !!(phone || addr);
    /* Coin balansi (faqat Telegram sessiyasida): har buyurtmadan 1,5% yig'iladi,
       20 000 dan oshsa buyurtmada ishlatiladi. */
    let coins = null;
    try {
      if (await ensureCoinsSchema()) {
        const cb = await p.query('SELECT coins_balance FROM bot_users WHERE tg_id = $1', [id]);
        const bal = Number(cb.rows[0]?.coins_balance || 0);
        const hist = await p.query(
          `SELECT amount, kind, order_id, created_at FROM coin_txs WHERE tg_user_id = $1 ORDER BY id DESC LIMIT 10`,
          [id]);
        const tCfg = await coinCfg(p);
        coins = {
          balance: bal, can_spend: bal >= tCfg.minBalance,
          rate_percent: tCfg.percent, min_balance: tCfg.minBalance,
          history: hist.rows.map((x) => ({ amount: Number(x.amount), kind: x.kind, order_id: x.order_id, at: x.created_at })),
        };
      }
    } catch (ce) { console.error('me coins', ce?.message); }
    return res.status(200).json({ ok: true, exists, role: row?.role || null, user: { name, phone, addr, lat, lon }, coins });
  } catch (e) {
    console.error('me error', e?.message);
    return res.status(500).json({ ok: false });
  }
};
