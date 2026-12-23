// Mijoz sessiyasi va telefon normalizatsiyasi (Eskiz OTP oqimi uchun).
// Sessiya: imzolangan cookie (HMAC-SHA256), admin sessiyasidan alohida
// cookie va maxfiy kalit bilan (tk-cust). Cookie Doimiy (Max-Age = 180 kun):
// brauzer yopilsa ham sessiya saqlanadi, telefon faqat BIR MARta so'raladi
// (yangi qurilma yoki cookie tozalanganda yana so'raladi).
import crypto from 'crypto';
import { getPool } from './_db.js';

const SECRET =
  process.env.CUSTOMER_SESSION_SECRET ||
  process.env.ADMIN_SESSION_SECRET ||
  process.env.TELEGRAM_WEBHOOK_SECRET ||
  process.env.BOT_TOKEN ||
  '';

export const CUST_COOKIE = 'tk-cust';
/* 2: kodsiz berilgan eski sessiyalar (2026-12-23 gacha) bekor qilingan */
const TOKEN_V = 2;
const MAX_AGE = 180 * 24 * 3600; // token ichki muddati (zaxira); cookiening o'zi sessiya cookie

/* +998 90 123 45 67 / 998901234567 / 901234567 -> 998901234567.
   Noto'g'ri bo'lsa null. */
export function normPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('998')) d = d.slice(3);
  if (d.length !== 9 || !/^[2-9]\d{8}$/.test(d)) return null;
  return '998' + d;
}

function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}

export function custEnabled() { return !!SECRET; }

export function makeCustToken(phone) {
  const payload = Buffer.from(JSON.stringify({ v: TOKEN_V, ph: phone, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readCust(req) {
  if (!SECRET) return null;
  const raw = String(req.headers.cookie || '');
  const m = raw.match(new RegExp(`(?:^|;\\s*)${CUST_COOKIE}=([^;]+)`));
  if (!m) return null;
  const [payload, sig] = String(m[1]).split('.');
  if (!payload || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(payload));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (d?.v !== TOKEN_V || !d?.ph || !d?.exp || Date.now() / 1000 > Number(d.exp)) return null;
    return { phone: d.ph };
  } catch { return null; }
}

function cookieHeader(token, maxAge, secure) {
  const base = `${CUST_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${maxAge === undefined ? '' : `; Max-Age=${maxAge}`}`;
  return secure ? `${base}; Secure` : base;
}
/* Sessiya cookie doimiy: Max-Age = MAX_AGE (180 kun). Shu tufayli mijoz
   telefon raqamini faqat bir marta kiritadi (ro'yxatdan o'tishda),
   keyingi kirishlarda cookie o'zi sessiyani tiklaydi. */
export function custCookieHeader(token, secure = true) { return cookieHeader(token, MAX_AGE, secure); }
export function custClearHeader(secure = true) { return cookieHeader('', 0, secure); }

/* Kodni tekshirish uchun bir xil hash: sha256(kod:telefon:kalit) */
export function otpHash(code, phone) {
  return crypto.createHash('sha256').update(`${code}:${phone}:${SECRET || 'dev'}`).digest('hex');
}

/* Brauzer belgisi: SMS limitlari uchun tasodifiy id (shaxsiy ma'lumot emas).
   Ilova ochilishida (/api/me?type=customer) qo'yiladi. */
const DEV_COOKIE = 'tk-dev';
export function readDevice(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)tk-dev=([a-f0-9]{32})(?:;|$)/);
  return m ? m[1] : null;
}
export function newDeviceHeader() {
  return `${DEV_COOKIE}=${crypto.randomBytes(16).toString('hex')}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 24 * 3600}; Secure`;
}

/* 6 xonali tasodifiy kod (crypto.randomBytes asosida) */
export function genOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

let ensured;
export function ensureCustomerTables() {
  if (!ensured) {
    const pool = getPool();
    ensured = pool ? pool.query(
      `CREATE TABLE IF NOT EXISTS customers (
         id BIGSERIAL PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT, tg_id BIGINT,
         verified_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_at TIMESTAMPTZ DEFAULT now(),
         last_seen_at TIMESTAMPTZ DEFAULT now());
       CREATE INDEX IF NOT EXISTS customers_tg_id_idx ON customers (tg_id);
       CREATE TABLE IF NOT EXISTS otp_codes (
         phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
         attempts INT DEFAULT 0, requested_at TIMESTAMPTZ NOT NULL DEFAULT now());
       ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS sends INT NOT NULL DEFAULT 1;
       CREATE TABLE IF NOT EXISTS otp_devices (
         dev TEXT NOT NULL, phone TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (dev, phone));
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id BIGINT;
       ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;
       ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS logged_out_at TIMESTAMPTZ;
       CREATE TABLE IF NOT EXISTS customer_addresses (
         id BIGSERIAL PRIMARY KEY, customer_id BIGINT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
         addr TEXT NOT NULL, lat DOUBLE PRECISION, lon DOUBLE PRECISION,
         building TEXT, housing TEXT, entrance TEXT, floor TEXT, apartment TEXT,
         passcode TEXT, gate_passcode TEXT, note_driver TEXT, leave_on_door BOOLEAN DEFAULT FALSE,
         created_at TIMESTAMPTZ DEFAULT now());
       CREATE INDEX IF NOT EXISTS customer_addresses_cust_idx ON customer_addresses (customer_id);`
    ).then(() => true).catch(e => {
      console.error('customer ensure', e?.message);
      ensured = undefined;
      return false;
    }) : Promise.resolve(false);
  }
  return ensured;
}
