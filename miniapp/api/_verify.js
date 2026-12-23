import crypto from 'crypto';
import { getPool } from './_db.js';

// Telegram initData yoshi chegarasi. Foydalanuvchi ilovani soatlab ochiq
// saqlashi mumkinligi uchun 24 soat — ataylab qisqartirilmagan.
export const INIT_DATA_MAX_AGE_SECONDS = 86400;

// Telegram initData imzosini serverda tekshirish (HMAC-SHA256, BOT_TOKEN bilan)
export function verifyInitData(raw, maxAgeSeconds = INIT_DATA_MAX_AGE_SECONDS) {
  if (!raw || typeof raw !== 'string') return null;
  const token = process.env.BOT_TOKEN;
  if (!token) return null;
  try {
    const params = new URLSearchParams(raw);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');
    params.delete('sig');
    const dataCheck = [...params.entries()]
      .map(([k, v]) => `${k}=${v}`)
      .sort()
      .join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
    const h = crypto.createHmac('sha256', secret).update(dataCheck).digest();
    // solishtirish vaqt-hujumga chidamli usulda
    const given = Buffer.from(hash, 'hex');
    if (given.length !== h.length || !crypto.timingSafeEqual(given, h)) return null;
    const authDate = Number(params.get('auth_date') || 0);
    // initData INIT_DATA_MAX_AGE_SECONDS dan eskirsa qabul qilmaymiz
    if (!authDate || Date.now() / 1000 - authDate > maxAgeSeconds) return null;
    let user = null;
    try { user = JSON.parse(params.get('user') || 'null'); } catch {}
    if (!user || typeof user.id !== 'number') return null;
    return user;
  } catch {
    return null;
  }
}

export function tgUserFrom(req, maxAgeSeconds = INIT_DATA_MAX_AGE_SECONDS) {
  return verifyInitData(req.headers['x-init-data'], maxAgeSeconds);
}

// Sirlarni solishtirish: vaqt-hujumga chidamli (admin parol, webhook sirlari)
export function safeEqual(a, b) {
  const ba = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  if (ba.length !== bb.length) {
    // uzunlik oshkor bo'lmasin: baribir solishtiramiz, natija false
    try { crypto.timingSafeEqual(ba, ba); } catch {}
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

// ---------------------------------------------------------------------------
// IP-limitlar: serverless instansiyalar o'rtasida umumiy bo'lishi uchun
// Postgresda saqlanadi (mavjud DATABASE_URL, yangi xizmat yo'q).
// MUHIM: baza yetmasa yoki xato bersa — ZAXIRA xotira-limiter ishlaydi va
// xato loglanadi (FAIL OPEN): haqiqiy xaridor limiter xatosi tufayli
// buyurtma bera olmay qolmaydi.
// ---------------------------------------------------------------------------
const memHits = new Map(); // zaxira limiter (DB yetsa ishlatilmaydi)
const memFails = new Map();

let rateTableReady = null;
function ensureRateTable() {
  const p = getPool();
  if (!p) return Promise.resolve(false);
  if (!rateTableReady) {
    rateTableReady = p.query(
      `CREATE TABLE IF NOT EXISTS rate_limits (
         key text PRIMARY KEY,
         window_start timestamptz NOT NULL DEFAULT now(),
         count int NOT NULL DEFAULT 0)`
    ).then(() => true).catch((e) => {
      console.error('rate_limits jadvali', e?.message);
      rateTableReady = null; // keyingi so'rovda yana urinib ko'riladi
      return false;
    });
  }
  return rateTableReady;
}

// Mijoz IP: X-Forwarded-For'ning BIRINCHI qiymatini mijoz o'zi yozib yuborishi
// mumkin (limitni aylanib o'tish). Proksi (Traefik/Vercel) qo'ygan X-Real-Ip,
// bo'lmasa XFF'ning OXIRGI (proksi qo'shgan) qiymati ishlatiladi.
export function clientIp(req) {
  const real = String(req.headers['x-real-ip'] || '').trim();
  if (real) return real;
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] || req.socket?.remoteAddress || 'x';
}
const ipKey = clientIp;

const keyOf = (req, key) => `${key}:${ipKey(req)}`;

// Oynani bitta atomik upsert bilan yangilaydi; {count} qaytaradi.
// DB xatosida null qaytaradi (zaxiraga o'tish belgisi).
async function bump(key, windowMs) {
  const p = getPool();
  if (!p) return null;
  if (!await ensureRateTable()) return null;
  try {
    const r = await p.query(
      `INSERT INTO rate_limits (key, window_start, count) VALUES ($1, now(), 1)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start > now() - make_interval(secs => $2::double precision)
                      THEN rate_limits.count + 1 ELSE 1 END,
         window_start = CASE WHEN rate_limits.window_start > now() - make_interval(secs => $2::double precision)
                      THEN rate_limits.window_start ELSE now() END
       RETURNING count, extract(epoch FROM now() - window_start)::int AS age`,
      [key, windowMs / 1000]);
    // eskirgan qatorlarni ba'zan tozalaymiz (jadval kichik qoladi)
    if (Math.random() < 0.02) p.query(`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`).catch(() => {});
    return { count: r.rows[0]?.count ?? 1, age: r.rows[0]?.age ?? 0 };
  } catch (e) {
    console.error('rate limit db', e?.message);
    return null;
  }
}

// Xotira zaxirasi: eskirgan yozuvlarni tozalab, yangi hujumni hisoblaydi
function memBump(map, key, windowMs) {
  const now = Date.now();
  const arr = (map.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  map.set(key, arr);
  return arr;
}
function memCount(map, key, windowMs) {
  const now = Date.now();
  const arr = (map.get(key) || []).filter((t) => now - t < windowMs);
  map.set(key, arr);
  return arr.length;
}

// true = ruxsat (oynada max tadan ko'p bo'lmasa)
export async function rateLimit(req, key, max, windowMs) {
  const k = keyOf(req, key);
  const res = await bump(k, windowMs);
  if (res == null) return memCount(memHits, k, windowMs) < max; // FAIL OPEN: zaxira
  return res.count <= max;
}

// IP ga bog'liq bo'lmagan limit (masalan Telegram foydalanuvchi ID bo'yicha).
// true = ruxsat.
export async function rateLimitKey(key, max, windowMs) {
  const res = await bump(key, windowMs);
  if (res == null) return memBump(memHits, key, windowMs).length <= max;
  return res.count <= max;
}

// Xuddi rateLimitKey, lekin qancha kutish kerakligini ham aytadi (sekund).
export async function limitKey(key, max, windowMs) {
  const res = await bump(key, windowMs);
  const count = res ? res.count : memBump(memHits, key, windowMs).length;
  return { ok: count <= max, count, retry: Math.max(60, Math.ceil(windowMs / 1000) - (res?.age || 0)) };
}

// true = bloklangan (oynada kamida max marta xato bo'lgan)
export async function failGuard(req, key, max = 8, windowMs = 15 * 60 * 1000) {
  const k = keyOf(req, key);
  const p = getPool();
  if (p && await ensureRateTable()) {
    try {
      const r = await p.query(
        `SELECT count FROM rate_limits WHERE key = $1 AND window_start > now() - make_interval(secs => $2::double precision)`,
        [k, windowMs / 1000]);
      return (r.rows[0]?.count || 0) >= max;
    } catch (e) {
      console.error('failGuard db', e?.message);
    }
  }
  return memCount(memFails, k, windowMs) >= max; // zaxira
}

// Xatoni qayd etadi (DB yetsa bazada, aks holda xotirada)
export async function recordFail(req, key, windowMs = 15 * 60 * 1000) {
  const k = keyOf(req, key);
  const res = await bump(k, windowMs);
  if (res != null) return;
  memBump(memFails, k, windowMs); // zaxira
}

function originOf(u) { try { return new URL(u).origin; } catch { return ''; } }
export const APP_ORIGIN = process.env.WEBAPP_ORIGIN
  || originOf(process.env.APP_ORIGIN) || originOf(process.env.WEBAPP_URL) || 'https://app.tekit.uz';
export function cors(res, methods = 'GET, POST, OPTIONS') {
  res.setHeader('Access-Control-Allow-Origin', APP_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Key, X-Init-Data, X-Tg-Id');
  res.setHeader('Vary', 'Origin');
}
