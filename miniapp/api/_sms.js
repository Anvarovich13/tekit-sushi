// SMS adapter: SMS_PROVIDER = mock | eskiz
// Eskiz: shartnoma bitgach ESKIZ_EMAIL + ESKIZ_PASSWORD env qo'yiladi, token avtomatik olinadi.
// Eskiz talabi: mobile_phone = 998XXXXXXXXX (12 raqam), from = tasdiqlangan sender nomi.
import { limitKey } from './_verify.js';
import { notifyAdmin } from './_notify.js';

/* Balans himoyasi: butun ilova bo'yicha sutkalik SMS chegarasi. */
const DAILY_MAX = Math.max(1, Number(process.env.SMS_DAILY_MAX) || 300);
async function dailyCapReached() {
  const l = await limitKey('sms-all-day', DAILY_MAX, 86400e3);
  if (l.count === DAILY_MAX + 1) {
    void notifyAdmin(`\u26A0\uFE0F Kunlik SMS chegarasi (${DAILY_MAX}) tugadi. Yangi kodlar ${Math.ceil(l.retry / 3600)} soatdan keyin yuboriladi. Kimdir SMS'ni suiiste'mol qilayotgan bo'lishi mumkin. Chegara: SMS_DAILY_MAX.`).catch(() => {});
  }
  return !l.ok;
}

let eskizToken = null;
let eskizTokenAt = 0;
const TOKEN_TTL_MS = 25 * 24 * 3600 * 1000; // token 30 kun yashaydi, 25 kundan keyin yangilaymiz

function normUzPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;          // 901234567
  else if (d.length === 11 && d.startsWith('8')) d = '998' + d.slice(1); // 8901234567
  else if (d.length === 12 && !d.startsWith('998')) return null;
  if (!/^998\d{9}$/.test(d)) return null;
  return d;
}

async function getEskizToken() {
  if (eskizToken && Date.now() - eskizTokenAt < TOKEN_TTL_MS) return eskizToken;
  const r = await fetch('https://notify.eskiz.uz/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.ESKIZ_EMAIL, password: process.env.ESKIZ_PASSWORD }),
  });
  const body = await r.text().catch(() => '');
  let j = {};
  try { j = JSON.parse(body); } catch { /* no-op */ }
  eskizToken = j?.data?.token || null;
  eskizTokenAt = Date.now();
  if (!eskizToken) {
    eskizTokenAt = 0;
    console.error('[sms eskiz] login failed', r.status, body.slice(0, 300));
  }
  return eskizToken;
}

async function eskizSend(token, to, text) {
  return fetch('https://notify.eskiz.uz/api/message/sms/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ mobile_phone: to, message: text, from: (process.env.ESKIZ_FROM || '4546') }),
  });
}

/* Eskiz xabarni qabul qiladi (200), lekin operator uni 1 soniyada rad etishi mumkin
   (REJECTED). Shuning uchun holat qisqa kutib tekshiriladi: mijozga "yuborildi"
   deb yolg'on aytilmasin. Holat o'qilmasa yoki hali noma'lum bo'lsa: false. */
async function eskizRejected(token, id) {
  if (!id) return false;
  for (const ms of [1300, 1300]) {
    await new Promise((r) => setTimeout(r, ms));
    try {
      const r = await fetch(`https://notify.eskiz.uz/api/message/sms/status_by_id/${encodeURIComponent(id)}`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3000) });
      const st = String((await r.json())?.data?.status || '').toUpperCase();
      if (/REJECT|UNDELIV|FAIL/.test(st)) return true;
      if (st === 'DELIVERED') return false;
    } catch { return false; }
  }
  return false;
}

/* Operator rad etdi: adminga xabar, har operator (kod) uchun soatiga ko'pi bilan bitta */
async function alertRejected(to) {
  const op = to.slice(3, 5);
  console.error('[sms eskiz] rejected by operator', op);
  if (!(await limitKey(`sms-rejected:${op}`, 1, 3600e3)).ok) return;
  await notifyAdmin(`\u26A0\uFE0F SMS YETIB BORMADI: operator rad etdi (REJECTED).\nRaqam: +998 ${op} *** ** ${to.slice(-2)}\nEskiz qo'llab-quvvatlash xizmatiga murojaat qiling: ${op} kodli raqamlarga 4546 dan SMS o'tmayapti.`);
}

export async function sendSms(phone, text) {
  const provider = (process.env.SMS_PROVIDER || 'mock').trim().toLowerCase();
  if (await dailyCapReached()) return { provider, sent: false, reason: 'daily_cap' };
  if (provider === 'mock' || !provider) {
    console.log('[sms mock]', phone, text);
    return { provider: 'mock', sent: true };
  }
  if (provider === 'eskiz') {
    if (!process.env.ESKIZ_EMAIL || !process.env.ESKIZ_PASSWORD) return { provider, sent: false, reason: 'unconfigured' };
    const to = normUzPhone(phone);
    if (!to) {
      console.error('[sms eskiz] bad phone format, digits:', String(phone || '').replace(/\D/g, '').length);
      return { provider, sent: false, reason: 'bad_phone' };
    }
    try {
      let token = await getEskizToken();
      if (!token) return { provider, sent: false, reason: 'no_token' };
      let r = await eskizSend(token, to, text);
      // 401/403: token eskirgan yoki bekor — yangilab BIR marta qayta urinamiz (2xx da hech qachon qayta yuborilmaydi)
      if (r.status === 401 || r.status === 403) {
        eskizToken = null;
        token = await getEskizToken();
        if (!token) return { provider, sent: false, reason: 'no_token' };
        r = await eskizSend(token, to, text);
      }
      const body = await r.text().catch(() => '');
      let j = {};
      try { j = JSON.parse(body); } catch { /* no-op */ }
      if (j?.error && /token/i.test(String(j.error))) eskizToken = null; // token_expired: keyingi chaqiruvda yangilanadi
      if (!r.ok) {
        console.error('[sms eskiz] send failed', r.status, body.slice(0, 300));
        return { provider, sent: false, reason: 'send_failed', status: r.status, detail: body.slice(0, 180) };
      }
      if (await eskizRejected(token, j?.id)) {
        void alertRejected(to).catch(() => {});
        return { provider, sent: false, reason: 'rejected' };
      }
      return { provider, sent: true, id: j?.id ?? null, status: j?.status ?? null };
    } catch (e) {
      console.error('[sms eskiz] send error', e?.message);
      return { provider, sent: false, reason: 'network' };
    }
  }
  return { provider, sent: false };
}
