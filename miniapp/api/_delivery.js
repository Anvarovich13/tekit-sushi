import crypto from 'crypto';
import https from 'https';
import { getPool } from './_db.js';
import { safeEqual } from './_verify.js';
import { notifyAdmin } from './_notify.js';

/* Manzil tafsilotlaridan (orders.addr_details) haydovchi uchun bitta izoh satri.
   Buyurtma yaratishda ham, kechiktirilgan taksi chaqiruvida ham ishlatiladi. */
export function addrNoteFrom(d) {
  if (!d || typeof d !== 'object') return null;
  const parts = [
    d.building && `Bino: ${d.building}`,
    d.housing && `Korpus: ${d.housing}`,
    d.entrance && `Podyezd: ${d.entrance}`,
    d.floor && `Qavat: ${d.floor}`,
    d.apartment && `Kv: ${d.apartment}`,
    d.passcode && `Domofon: ${d.passcode}`,
    d.gate_passcode && `Darvoza: ${d.gate_passcode}`,
    d.leave_on_door && 'Eshik oldida qoldirish',
    d.note_driver,
  ].filter(Boolean);
  return parts.join('; ') || null;
}

// Yetkazib berish adapter qatlami: DELIVERY_PROVIDER = own | millennium | noor
//
// Millennium (Taxi-Master) CommonAPI (2026-12-08, Vladislav yo'riqnomasi):
//   MILLENNIUM_API_URL          — TMServer manzili, masalan https://millennium.tm.taxi:8089
//   MILLENNIUM_TOKEN            — TM "Открытое API (CommonAPI)" maxfiy kaliti (Signature uchun)
//   MILLENNIUM_USER_ID          — CommonAPI foydalanuvchi id (X-User-Id sarlavhasi)
//   MILLENNIUM_CLIENT_ID        — TM client_id (calc_order_cost2/create_order2 so'raydi)
//   MILLENNIUM_CREW_GROUP_TEST  — test buyurtmalar crew_group_id (standart 25)
//   MILLENNIUM_CREW_GROUP_REAL  — haqiqiy buyurtmalar crew_group_id (standart 4)
//   MILLENNIUM_TEST_MODE        — '1' bo'lsa test crew group ishlatiladi
//   MILLENNIUM_ALLOW_BAD_TLS    — '1' bo'lsa Millennium sertifikat zanjiri tekshirilmaydi
//                                 (ularning zanjiri buzilgan: unable to verify the first certificate)
//   DELIVERY_WEBHOOK_SECRET     — Millennium status webhookining Authorization qiymati
//
// Oqim (TM_API, help.taximaster.ru — CommonAPI yo'li common_api/1.0/<method>):
//   1) hisob-kitob:  calc_order_cost2     -> quoteDelivery
//   2) buyurtma:     create_order2        -> createDelivery
//   3) bekor qilish: change_order_state (new_state=34, FORM body) -> cancelDelivery
//   4) Millennium holatni /api/webhook/delivery ga yuboradi (xarita _webhook_delivery.js da).
// crew_group_id tarifni o'zi tanlaydi: summa va tarif maydonlari yuborilmaydi.

const TM_TIMEOUT = 8000;

// TM har doim HTTP 200 qaytaradi; natija { code, descr, data }.
// So'rov node:https orqali: Millennium TLS zanjiri buzilgan bo'lsa ham
// MILLENNIUM_ALLOW_BAD_TLS=1 bilan FAQAT shu so'rovlar uchun tekshiruv o'chadi
// (boshqa hostlarga ta'sir qilmaydi).
// Paramlar JSON body sifatida yuboriladi (test 2026-12-08: forma urlencode code 10 qaytaradi,
// JSON esa code 0). Signature = MD5(JSON string + maxfiy kalit).
async function tmCall(method, params = {}, opts = {}) {
  const base = (process.env.MILLENNIUM_API_URL || '').replace(/\/+$/, '');
  const key = process.env.MILLENNIUM_TOKEN || '';
  if (!base || !key) return { ok: false, unconfigured: true };
  /* TM metodi bo'yicha tanani ikki shaklda yuborish mumkin. Live test 2026-12-21:
     create_order2/calc_order_cost2 faqat JSON bilan ishlaydi (form -> code 10),
     change_order_state esa aksincha: JSON tana paramlarni o'qimaydi (code 8
     "Missing parameter order_id"), faqat application/x-www-form-urlencoded +
     "new_state" nomini o'qiydi (help.taximaster.ru TM_API bo'limidagi misol shakli). */
  /* GET shakli (docs: help.taximaster.ru TM_API bo'limi, get_order_state kabi
     GET so'rovlar parametrlarni URI'da yuboradi, Signature = MD5(query+key)).
     Live test 2026-12-22 (app container): get_order_state aynan shu shaklda
     code 0 qaytardi. POST JSON shakli create/calc uchun qoladi. */
  let bodyString;
  let contentType;
  let httpMethod = 'POST';
  let sigSource;
  if (opts.get) {
    httpMethod = 'GET';
    sigSource = new URLSearchParams(params).toString();
  } else if (opts.form) {
    bodyString = new URLSearchParams(params).toString();
    contentType = 'application/x-www-form-urlencoded';
    sigSource = bodyString;
  } else {
    bodyString = JSON.stringify(params);
    contentType = 'application/json';
    sigSource = bodyString;
  }
  const headers = {
    Signature: crypto.createHash('md5').update(`${sigSource}${key}`).digest('hex'),
  };
  if (contentType) headers['Content-Type'] = contentType;
  const uid = (process.env.MILLENNIUM_USER_ID || '').trim();
  if (uid) headers['X-User-Id'] = uid;
  const url = new URL(`${base}/common_api/1.0/${method}`);
  /* GET shaklda parametr URI query sifatida yuboriladi (docs: .../get_order_state?order_id=...)
     va Signature aynan shu query ustida hisoblanadi. Tuzatish 2026-12-22: oldin parametr
     URI'ga qo'shilmagan edi (bo'sh so'rov -> TM code 4), endi url.search orqali yuboriladi. */
  if (opts.get && sigSource) url.search = sigSource;
  try {
    const raw = await new Promise((resolve, reject) => {
      const req = https.request(url, {
        method: httpMethod,
        headers,
        rejectUnauthorized: process.env.MILLENNIUM_ALLOW_BAD_TLS !== '1',
        timeout: TM_TIMEOUT,
      }, (res) => {
        let chunks = '';
        res.on('data', (c) => { chunks += c; });
        res.on('end', () => resolve(chunks));
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      req.end(bodyString ?? undefined);
    });
    const j = JSON.parse(raw || '{}');
    return { ok: Number(j.code ?? -1) === 0, body: j };
  } catch (e) {
    console.error('tm api', method, e?.message);
    return { ok: false, body: {}, error: e?.message || 'network' };
  }
}

/* Buyurtma holatini olish (docs: TM_API -> get_order_state, GET, order_id
   majburiy; maxsus kodlar: 100 buyurtma topilmadi, 14 bu API user uchun
   metod berilmagan). Qaytadi: { ok, code, state } — state ichida
   state_id, state_kind, finish_time va boshqalar. Docs'dagi state_kind
   qiymatlari: new_order, driver_assigned, car_at_place, client_inside,
   finished (kuryer yetkazdi — "I have delivered"), aborted (bekor). */
export async function getDeliveryState(tmOrderId) {
  const r = await tmCall('get_order_state', { order_id: String(tmOrderId) }, { get: true });
  const data = r.body && r.body.data;
  if (!r.ok || !data) return { ok: false, code: (r.body && r.body.code) != null ? r.body.code : null, state: null };
  return { ok: true, code: 0, state: data };
}

// Filial pickup nuqtalari (kuryer olib ketadigan joy: manzil matni + kordinata)
const BRANCH_PICKUP = {
  sampi:   { address: 'Tekit Sushi, Sampi filiali',                lat: 41.355357, lon: 69.334227 },
  mirobod: { address: 'Tekit Sushi, Mirobod filiali — Parkwood',   lat: 41.28666,  lon: 69.27274 },
};

// Buyurtma bazasidan: filial pickup nuqtasi + mijoz kordinatalari (orders.lat/lon)
async function orderPoint(orderId) {
  try {
    const q = await getPool().query('SELECT branch, lat, lon FROM orders WHERE id=$1', [String(orderId)]);
    const bid = String(q.rows[0]?.branch || '').trim().toLowerCase();
    const branchId = bid === 'nukus' ? 'mirobod' : bid; // eski buyurtmalar uchun moslash
    const row = q.rows[0] || {};
    const dest = Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lon))
      ? { lat: Number(row.lat), lon: Number(row.lon) } : null;
    return { branch: BRANCH_PICKUP[branchId] || BRANCH_PICKUP.sampi, dest };
  } catch { return { branch: BRANCH_PICKUP.sampi, dest: null }; }
}

// crew_group_id: test (25) yoki haqiqiy (4) — tarifni o'zi tanlaydi
function crewGroupId() {
  // JSON body uchun raqam bo'lishi shart: TM string qabul qilmaydi (code 9).
  return Number(process.env.MILLENNIUM_TEST_MODE === '1'
    ? (process.env.MILLENNIUM_CREW_GROUP_TEST || '25')
    : (process.env.MILLENNIUM_CREW_GROUP_REAL || '4'));
}

function clientIdParam() {
  const c = (process.env.MILLENNIUM_CLIENT_ID || '').trim();
  return c ? { client_id: Number(c) } : {};
}

// TM source_time: YYYYMMDDHHMMSS (Toshkent vaqti)
function tmSourceTime() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const g = (t) => (p.find((x) => x.type === t) || {}).value || '';
  const hh = g('hour') === '24' ? '00' : g('hour');
  return `${g('year')}${g('month')}${g('day')}${hh}${g('minute')}${g('second')}`;
}

// TM javobidan ularning buyurtma ID si
function tmOrderId(j) {
  const d = j?.data || j || {};
  return d.id ?? d.order_id ?? d.orderId ?? null;
}

export async function createDelivery(order) {
  const provider = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
  if (provider === 'own' || !provider) {
    // o'z kuryer: admin panelda status qo'l bilan ko'chadi
    return { provider: 'own', status: 'manual' };
  }
  const APP_ORIGIN = process.env.APP_ORIGIN || '';
  try {
    if (provider === 'millennium') {
      // TM API "Создание нового заказа 2" (create_order2)
      const { branch, dest } = await orderPoint(order.id);
      const params = {
        crew_group_id: crewGroupId(),
        /* Faqat raqamlar: TM "+" belgisini rad etadi (code 9, name: phone; jonli sinov 2026-12-23) */
        phone: String(order.phone || '').replace(/\D/g, '').replace(/^(\d{9})$/, '998$1'),
        addresses: [
          { address: branch.address, lat: branch.lat, lon: branch.lon },
          { address: order.address || '', ...(dest ? { lat: dest.lat, lon: dest.lon } : {}) },
        ],
        source_time: tmSourceTime(),
        // Bizning buyurtma raqami comment'ning birinchi qismi: kuryer TM dagi o'z raqamiga qarab
        // bizning Buyurtma #N ga moslashtira oladi (o'z raqamimiz barcha tizimlarda bir xil).
        comment: [`Buyurtma #${order.id}`, order.note, order.addr_note, order.status_note].filter(Boolean).join('; ').slice(0, 500),
        check_duplicate: false,
        ...clientIdParam(),
        /* Millennium vebhuki (2026-12-22, Vladislav): order yaratishda shu belgi
           yuborilganda TM buyurtma holatini o'z webhuki orqali
           /api/webhook/delivery manzilimizga yubora boshlaydi.
           attribute id 337, bool_value: true — ular bergan aniq format. */
        attribute_values: [{ id: 337, bool_value: true }],
      };
      const r = await tmCall('create_order2', params);
      if (r.unconfigured) return { provider, status: 'unconfigured' };
      if (!r.ok) return { provider, status: 'error', raw: r.body, error: r.error };
      const oid = tmOrderId(r.body);
      if (oid == null) return { provider, status: 'error', raw: r.body, error: 'javobda buyurtma raqami yo\u2018q' };
      return { provider, status: 'dispatched', external_id: oid != null ? String(oid) : null, raw: r.body };
    }
    if (provider === 'noor') {
      if (!process.env.NOOR_API_URL || !process.env.NOOR_TOKEN)
        return { provider, status: 'unconfigured' };
      const payload = {
        external_id: String(order.id),
        address: order.address || '',
        phone: order.phone || '',
        name: order.name || '',
        note: [order.note, order.addr_note].filter(Boolean).join('; ') || '',
        comment: order.status_note || '',
        amount: order.total,
        callback_url: `${APP_ORIGIN}/api/webhook/delivery`,
      };
      const r = await fetch(process.env.NOOR_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.NOOR_TOKEN}` },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      return { provider, status: r.ok ? 'dispatched' : 'error', external_id: j.id || null, raw: j };
    }
  } catch (e) {
    console.error(`delivery ${provider}`, e?.message);
    return { provider, status: 'error', error: e?.message };
  }
  return { provider: 'own', status: 'manual' };
}

/* Taksi nega chaqirilmaganini odam o'qiydigan matnga aylantiradi.
   TM javobi: { code, descr }. Tarmoq xatosida descr bo'lmaydi. */
export function taxiErrorText(d) {
  if (d?.status === 'unconfigured') return 'Millennium sozlamalari kiritilmagan';
  const b = d?.raw && typeof d.raw === 'object' ? d.raw : {};
  const parts = [];
  if (b.code != null && Number(b.code) !== 0) parts.push(`kod ${b.code}`);
  if (b.descr && Number(b.code) !== 0) parts.push(String(b.descr));
  /* Kod 8/9: TM noto'g'ri parametr nomini data ichida qaytaradi */
  if (Number(b.code) !== 0 && b.data != null) {
    const extra = typeof b.data === 'string' ? b.data : JSON.stringify(b.data);
    if (extra && extra !== '{}' && extra !== '[]' && extra !== '""') parts.push(extra);
  }
  if (d?.error) parts.push(String(d.error));
  return (parts.join(': ') || 'Millennium sababini aytmadi').slice(0, 300);
}

/* Taksi chaqirilmadi: sabab bazaga yoziladi (admin panelda ko'rinadi).
   alert=true bo'lsa adminga Telegram xabari ham ketadi. */
export async function saveTaxiError(orderId, d, { alert = false } = {}) {
  const reason = taxiErrorText(d);
  console.error('taxi dispatch', orderId, d?.status, reason);
  await getPool().query(
    `UPDATE orders SET delivery_data = COALESCE(delivery_data,'{}'::jsonb) || $2::jsonb WHERE id = $1`,
    [orderId, JSON.stringify({ taxi_error: reason, taxi_error_at: new Date().toISOString() })],
  ).catch((e) => console.error('taxi error save', orderId, e?.message));
  if (alert) {
    await notifyAdmin(`\u{1F6AB}\u{1F695} Buyurtma #${orderId}: TAKSI CHAQIRILMADI.\nSabab: ${reason}\nTaksini qo'lda chaqiring.`).catch(() => {});
  }
  return reason;
}

// Millennium: taksi to'lovdan MILLENNIUM_DISPATCH_DELAY_MINUTES (default 7) daqiqa
// keyin chaqiriladi — oshxona buyurtmani tayyorlaganda kuryer yetib keladi.
// Navbat bazada saqlanadi (orders.dispatch_at), server qayta ishga tushsa ham
// yo'qolmaydi; server/index.js har 30 soniyada navbatni tekshiradi.
export async function scheduleDelivery(order) {
  const provider = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
  if (provider !== 'millennium') return createDelivery(order);
  const raw = Number(process.env.MILLENNIUM_DISPATCH_DELAY_MINUTES);
  const delayMin = Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 7;
  await getPool().query(
    `UPDATE orders SET dispatch_at = now() + make_interval(mins => $2), taxi_attempts = 0
     WHERE id=$1 AND dispatch_at IS NULL`,
    [String(order.id), delayMin]
  );
  return { provider, status: 'scheduled' };
}

// Buyurtmani bekor qilish: TM "change_order_state", state_id = 34 (Vladislav, 2026-12-08).
// order_id sifatida Millennium'ning o'z buyurtma ID si (delivery_external_id) yuboriladi.
export async function cancelDelivery(orderId, externalId) {
  const provider = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
  if (provider !== 'millennium') return { provider, status: 'skip' };
  let target = externalId || null;
  if (!target && orderId != null) {
    try {
      const q = await getPool().query('SELECT delivery_external_id FROM orders WHERE id=$1', [String(orderId)]);
      target = q.rows[0]?.delivery_external_id || null;
    } catch { target = null; }
  }
  if (!target) return { provider, status: 'error', error: 'external_id yo\u2018q' };
  /* new_state=34 = bekor qilish; TM bu metoddagi param nomi new_state (state_id emas) */
  const r = await tmCall('change_order_state', { order_id: Number(target), new_state: 34 }, { form: true });
  if (r.unconfigured) return { provider, status: 'unconfigured' };
  if (!r.ok) return { provider, status: 'error', raw: r.body };
  return { provider, status: 'cancelled', raw: r.body };
}

// Mijozga eng yaqin filial (kordinata bo'yicha); kordinata yo'q bo'lsa sampi
function nearestBranchId(lat, lon) {
  const coords = { sampi: [41.355357, 69.334227], mirobod: [41.28666, 69.27274] };
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return 'sampi';
  let best = 'sampi', bd = Infinity;
  for (const [id, [la, lo]] of Object.entries(coords)) {
    const d = (la - Number(lat)) ** 2 + (lo - Number(lon)) ** 2;
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

export function checkDeliveryWebhookSecret(secret) {
  const expected = process.env.DELIVERY_WEBHOOK_SECRET;
  return !!expected && safeEqual(secret, expected);
}

// Yetkazib berish narxi.
// Millennium: TM API "Расчет суммы заказа 2" (calc_order_cost2) — kordinata asosida,
// crew_group_id tarifni tanlaydi. Narx chiqmasa null qaytadi: narx noma'lum
// (UI "tasdiqlanganda hisoblanadi").
export async function quoteDelivery(payload) {
  const provider = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
  if (provider === 'millennium' && process.env.MILLENNIUM_API_URL && process.env.MILLENNIUM_TOKEN) {
    const destOk = Number.isFinite(Number(payload.lat)) && Number.isFinite(Number(payload.lon));
    if (!destOk) return { provider, price: null, source: 'none' }; // kordinatasiz hisob yo'q
    const branch = BRANCH_PICKUP[nearestBranchId(payload.lat, payload.lon)] || BRANCH_PICKUP.sampi;
    const params = {
      crew_group_id: crewGroupId(),
      source_time: tmSourceTime(),
      source_lat: branch.lat,
      source_lon: branch.lon,
      dest_lat: Number(payload.lat),
      dest_lon: Number(payload.lon),
      analyze_route: true,
      ...clientIdParam(),
    };
    const r = await tmCall('calc_order_cost2', params);
    if (r.ok) {
      const d = r.body?.data || r.body || {};
      const price = Number(d.price ?? d.sum ?? d.total_sum ?? d.total ?? d.amount ?? d.cost);
      if (price > 0) return { provider, price: Math.round(price), source: 'api' };
    } else if (r.body && Object.keys(r.body).length) {
      console.error('tm calc_order_cost2', JSON.stringify(r.body).slice(0, 300));
    }
    // Narx aniqlanmasa: null (UI "buyurtma tasdiqlanganda hisoblanadi" deb ko'rsatadi).
    return { provider, price: null, source: 'none' };
  }
  if (provider === 'noor') {
    const url = process.env.NOOR_API_URL;
    if (url) {
      try {
        const r = await fetch(String(url).replace(/\/$/, '') + '/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.NOOR_TOKEN}` },
          body: JSON.stringify(payload),
        });
        if (r.ok) {
          const j = await r.json().catch(() => ({}));
          const price = Number(j.price ?? j.fee ?? j.amount ?? j.cost);
          if (price > 0) return { provider, price, source: 'api' };
        }
      } catch (e) { console.error('delivery quote', e?.message); }
    }
  }
  // Narx manzili yo'q (own kuryer / API javob bermadi): narx noma'lum.
  return { provider, price: null, source: 'none' };
}

// Qamrov tekshiruvi: kordinata bo'yicha shaharni aniqlash (Nominatim).
// Shahar aniqlanmasa null — bu "tashqarida" degan hukm EMAS, UI halol
// 'unknown' holat ko'rsatadi.
export const GEO_HEADERS = {
  'User-Agent': 'TekitSushiMiniApp/1.0 (contact: gigand.group@gmail.com)',
  'Accept-Language': 'uz,ru,en',
};

export const TASHKENT_RE = /^(tosh|tash)kent/i;

export async function cityOf(lat, lon) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=14`,
      { headers: GEO_HEADERS, signal: AbortSignal.timeout(6000) },
    );
    if (!r.ok) return null;
    const j = await r.json();
    const a = j?.address || {};
    return a.city || a.town || a.municipality || a.county || a.state || null;
  } catch {
    return null;
  }
}
