// Muammolar guruhi: ilovadagi HAR QANDAY xato bitta Telegram guruhiga yuboriladi.
//
// Manbalar: console.error (barcha api/*.js xatolari shu yerdan o'tadi), notifyAdmin
// xabarlari, 5xx javoblar, kutilmagan crash, mijoz telefonidagi xatolar (/api/client-error)
// va Telegram webhook holati. Guruh ID si settings.errors_group_id da
// (yoki ERRORS_GROUP_ID env). Sozlanmagan bo'lsa hech narsa yuborilmaydi.
//
// Qoidalar: bir xil xato 30 daqiqada bir marta yuboriladi (takrorlari sanaladi),
// maxfiy kalitlar, telefon raqamlar va kodlar xabarga TUSHMAYDI.
import { AsyncLocalStorage } from 'node:async_hooks';
import { getPool } from './_db.js';

const REPEAT_MS = Number(process.env.ALERT_REPEAT_MS || 30 * 60e3);
const FLUSH_MS = Number(process.env.ALERT_FLUSH_MS || 4000);
const MAX_QUEUE = 200;
export const reqCtx = new AsyncLocalStorage();

const rawError = console.error.bind(console);
let installed = false;
let queue = [];
const seen = new Map(); // imzo -> { at, n, e }

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (s, n) => { const a = [...String(s ?? '')]; return a.length > n ? a.slice(0, n).join('') + '…' : a.join(''); };
const now = (t = Date.now()) => new Date(t).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/* Maxfiy qiymatlar: env'dagi kalitlarning o'zi ham, umumiy ko'rinishlar ham yashiriladi */
let secrets = null;
export function redact(input) {
  let s = String(input ?? '');
  secrets ||= Object.entries(process.env)
    .filter(([k, v]) => /(TOKEN|SECRET|PASSWORD|PASS|KEY|LOGIN|EMAIL|DATABASE_URL|DATABASE_SSL_CA)/i.test(k) && String(v).length >= 6)
    .map(([, v]) => String(v)).sort((a, b) => b.length - a.length);
  for (const v of secrets) s = s.split(v).join('***');
  return s
    .replace(/(?<!\d)\d{6,}:[A-Za-z0-9_-]{25,}/g, '***')
    .replace(/\b(postgres(?:ql)?|https?):\/\/[^\s/@]+@/gi, '$1://***@')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '***')
    .replace(/\b(Bearer|Basic)\s+[\w.+/=-]{8,}/gi, '$1 ***')
    .replace(/([?&#"']?(?:token|secret|password|signature|sign|hash|api_?key|access_?token|kod|code_verifier)["']?\s*[=:]\s*["']?)[^\s"'&,}]{4,}/gi, '$1***')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '***@***')
    .replace(/(?:\+?998)[\s()-]*(\d{2})[\s()-]*\d{3}[\s()-]*\d{2}[\s()-]*(\d{2})(?!\d)/g, '+998 $1 *** ** $2')
    .replace(/(?<!\d)\d{16}(?!\d)/g, '****');
}

const AREAS = [
  [/iiko/i, '🍣 iiko (oshxona)'],
  [/sms|eskiz|otp/i, '📩 SMS'],
  [/multicard|payment|to'lov/i, "💳 To'lov"],
  [/taxi|taksi|millennium|delivery|tm api|tm calc|kuryer|driver/i, '🚕 Taksi / yetkazish'],
  [/\bpg\b|database|rate_limits|ECONNREFUSED.*5432|ensureSchema|relation |column /i, "🗄 Ma'lumotlar bazasi"],
  [/telegram|webhook|notifyUser|notifyAdmin|order group|guruh/i, '🤖 Telegram bot'],
  [/geocode|nominatim|photon/i, '🗺 Xarita / manzil'],
  [/order|buyurtma/i, '🧾 Buyurtma'],
];
const areaOf = (s) => AREAS.find(([re]) => re.test(s))?.[1] || '⚙️ Server';

const show = (a) => {
  if (a instanceof Error) return a.message || a.name;
  if (a && typeof a === 'object') { try { return JSON.stringify(a); } catch { return '[object]'; } }
  return String(a);
};

/* kind: error | alert (tayyor matn) | crash | client */
export function report({ kind = 'error', text, stack = null, area = null, where = null }) {
  if (!installed) return;
  try {
    const ctx = reqCtx.getStore();
    if (ctx) ctx.reported = true;
    const body = redact(cut(text, 1200)).trim();
    const e = { kind, body, area: area || areaOf(`${body} ${ctx?.route || ''}`), where: redact(where || ctx?.route || '') || null, device: ctx?.device || null,
      stack: stack ? redact(cut(String(stack).split('\n').filter((l) => /^\s*at |@/.test(l)).slice(0, 5).map((l) => l.trim().replace(/file:\/\/\/app\//g, '')).join('\n'), 700)) : null,
      at: Date.now() };
    /* Uzun raqam/uuid farqi yangi xato emas; qisqa raqamlar (buyurtma №) — farq qiladi */
    const sig = `${kind}|${e.where && kind !== 'alert' ? e.where : ''}|${body.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '#').replace(/\d{6,}/g, '#')}`;
    const s = seen.get(sig);
    if (s && Date.now() - s.at < REPEAT_MS) { s.n += 1; return; }
    seen.set(sig, { at: Date.now(), n: 0, e });
    push(e);
  } catch (x) { rawError('alerts report', x?.message); }
}
function push(e) { if (queue.length < MAX_QUEUE) queue.push(e); }

function render(e) {
  if (e.kind === 'alert') return `${esc(e.body)}\n🕒 ${now(e.at)}`;
  const icon = e.kind === 'crash' ? '🔴' : e.kind === 'client' ? '📱' : '⚠️';
  const L = [`${icon} <b>${esc(e.area)}</b>`, `<b>Nima:</b> ${esc(e.body)}`];
  if (e.where) L.push(`<b>Qayerda:</b> ${esc(e.where)}`);
  if (e.device) L.push(`<b>Qurilma:</b> ${esc(e.device)}`);
  L.push(`🕒 ${now(e.at)}`);
  if (e.again) L.push(`🔁 Oxirgi xabardan beri yana ${e.again} marta takrorlandi`);
  if (e.stack) L.push(`<pre>${esc(e.stack)}</pre>`);
  return L.join('\n');
}

/* ID oldindan o'qib qo'yiladi: baza to'xtab qolsa ham xabar yuboriladigan joy ma'lum.
   Bazaga so'rov 5 soniyadan ortiq kutilmaydi. */
let group = { id: process.env.ERRORS_GROUP_ID || '', known: false, next: 0 };
async function groupId() {
  if (Date.now() < group.next) return group.id;
  group.next = Date.now() + 15e3;
  try {
    const r = await Promise.race([
      getPool().query("SELECT value FROM settings WHERE key = 'errors_group_id'"),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000)),
    ]);
    group = { id: String(r.rows[0]?.value || process.env.ERRORS_GROUP_ID || '').trim(), known: true, next: Date.now() + 60e3 };
  } catch { /* baza ishlamayapti: oxirgi ma'lum ID bilan yuboriladi */ }
  return group.id;
}

let holdUntil = 0, busy = null;
const send = async (chat_id, text) => {
  try {
    const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
    });
    return (await r.json().catch(() => null)) || { ok: false, description: `HTTP ${r.status}` };
  } catch (e) { return { ok: false, description: e?.message || 'network' }; }
};

export function flushAlerts() { return (busy ||= flush().catch((e) => rawError('alerts flush', e?.message)).finally(() => { busy = null; })); }
async function flush() {
  /* Vaqti o'tgan takrorlar: necha marta bo'lgani haqida bitta yakuniy xabar */
  for (const [k, s] of seen) {
    if (Date.now() - s.at < REPEAT_MS) continue;
    if (s.n > 0) { push({ ...s.e, at: Date.now(), again: s.n, stack: null }); s.n = 0; s.at = Date.now(); } else seen.delete(k);
  }
  const id = await groupId();
  if (!queue.length || Date.now() < holdUntil || !process.env.BOT_TOKEN) return;
  if (!/^-\d+$/.test(id)) { if (group.known) queue = []; return; }
  /* Bir vaqtdagi xatolar bitta xabarga jamlanadi (Telegram: guruhga 20 xabar/daqiqa) */
  const take = [];
  let text = '';
  for (const e of queue) {
    const one = render(e);
    if (take.length && text.length + one.length > 3600) break;
    text += (take.length ? '\n\n— — —\n\n' : '') + one;
    take.push(e);
  }
  let r = await send(id, text);
  if (r.parameters?.migrate_to_chat_id) {
    group = { id: String(r.parameters.migrate_to_chat_id), known: true, next: Date.now() + 60e3 };
    await getPool().query("UPDATE settings SET value = $1 WHERE key = 'errors_group_id'", [group.id]).catch(() => {});
    r = await send(group.id, text);
  }
  if (r.ok) { queue.splice(0, take.length); return; }
  if (r.error_code === 400 && /parse|too long/i.test(r.description || '')) queue.splice(0, take.length); // bunday matn hech qachon o'tmaydi
  holdUntil = Date.now() + (Number(r.parameters?.retry_after) || 30) * 1000;
  rawError('alerts send', r.description);
}

/* Telegram botga xabar yetkaza olmayaptimi (webhook xatosi) — har 5 daqiqada */
let lastHookErr = Math.floor(Date.now() / 1000);
async function checkWebhook() {
  try {
    const j = await (await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/getWebhookInfo`, { signal: AbortSignal.timeout(10000) })).json();
    const w = j?.result;
    if (!w) return;
    if (!w.url) report({ text: "Bot webhook o'chib qolgan — bot xabarlarga javob bermaydi", area: '🤖 Telegram bot' });
    if (w.last_error_date > lastHookErr) {
      lastHookErr = w.last_error_date;
      report({ text: `Telegram botga xabar yetkaza olmadi: ${w.last_error_message}. Kutayotgan xabarlar: ${w.pending_update_count}`, area: '🤖 Telegram bot' });
    }
  } catch { /* tarmoq uzilishi: keyingi safar */ }
}

export function installAlerts() {
  if (installed) return;
  installed = true;
  console.error = (...a) => {
    rawError(...a);
    const err = a.find((x) => x instanceof Error);
    report({ text: a.map(show).join(' '), stack: err?.stack });
  };
  process.on('unhandledRejection', (e) => {
    rawError('unhandledRejection', e);
    report({ kind: 'crash', text: `Kutilmagan xato: ${show(e)}`, stack: e?.stack });
  });
  process.on('uncaughtException', async (e) => {
    rawError('uncaughtException', e);
    report({ kind: 'crash', text: `SERVER TO'XTADI va qayta ishga tushadi: ${show(e)}`, stack: e?.stack });
    setTimeout(() => process.exit(1), 6000);
    await busy; await flushAlerts();
    process.exit(1);
  });
  process.on('SIGTERM', async () => {
    setTimeout(() => process.exit(0), 4000);
    await busy; await flushAlerts();
    process.exit(0);
  });
  setInterval(flushAlerts, FLUSH_MS);
  setInterval(checkWebhook, 5 * 60e3);
  setTimeout(checkWebhook, 20e3);
}

const deviceOf = (req) => {
  const ua = String(req.headers['user-agent'] || '');
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null;
  return os ? `${os}${req.headers['x-init-data'] ? ', Telegram ichida' : ', brauzer'}` : null;
};

/* Har bir so'rov: xato qaysi so'rovda bo'lgani ma'lum bo'ladi, 5xx javob esa
   kod ichida hech narsa yozilmagan bo'lsa ham xabar qilinadi. */
export function alertRequests(req, res, next) {
  if (!/^\/(api|telegram)\//.test(req.path)) return next();
  const q = req.query || {};
  const sub = [q.type, q.action, typeof req.body?.action === 'string' ? req.body.action : null].filter((x) => typeof x === 'string' && /^[\w-]{1,30}$/.test(x)).join(', ');
  const ctx = { route: `${req.method} ${cut(req.path, 80)}${sub ? ` (${sub})` : ''}`, device: deviceOf(req), reported: false };
  const json = res.json.bind(res);
  let err = null;
  res.json = (b) => { if (res.statusCode >= 500) err = b?.error || b?.message; return json(b); };
  res.on('finish', () => {
    if (res.statusCode >= 500 && !ctx.reported) reqCtx.run(ctx, () => report({ text: `So'rov bajarilmadi: ${res.statusCode}${err ? ` — ${show(err)}` : ''}` }));
  });
  reqCtx.run(ctx, next);
}

/* Mijoz qurilmasidagi (brauzer / mini app) xato. Matn ishonchsiz: qisqartiriladi, tozalanadi. */
export function reportClient(b = {}) {
  const s = (v, n) => cut(String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' '), n);
  const msg = s(b.msg, 400).trim();
  if (!msg) return;
  report({ kind: 'client', area: 'Mijoz ekranidagi xato', text: msg, stack: s(b.stack, 1500),
    where: `${s(b.path, 80)} · ${s(b.platform, 20) || 'brauzer'}${b.tg ? ` Telegram ${s(b.tg, 8)}` : ''} · ${s(b.lang, 3)} · ${s(b.ver, 30)}` });
}
