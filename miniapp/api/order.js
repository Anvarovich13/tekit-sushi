import { getPool } from './_db.js';import { cors, rateLimit, rateLimitKey, tgUserFrom } from './_verify.js';
import { readCust } from './_customer.js';
import { ensureCoinsSchema, spendOrderCoins, refundOrderCoins, coinsBalance, resolveCoinAccount, coinCfg } from './_coins.js';
import { createDelivery, quoteDelivery, scheduleDelivery, cityOf, TASHKENT_RE, addrNoteFrom } from './_delivery.js';
import { effPrice } from './menu.js';
import { createIikoOrder } from './_iiko.js';
import { createPayment } from './_payment.js';
import { notifyUser } from './_notify.js';
import { sendSms } from './_sms.js';
import { BRANCHES, BRANCH_IDS, pickupCfgFrom, readSettings, tkNow } from './_fulfillment.js';


let promoEnsured;
function ensurePromo() {
  if (!promoEnsured) {
    promoEnsured = getPool().query(
      `CREATE TABLE IF NOT EXISTS promos (code text PRIMARY KEY, percent int NOT NULL, active boolean NOT NULL DEFAULT true);
       INSERT INTO promos (code, percent) VALUES ('TEKIT10', 10) ON CONFLICT (code) DO NOTHING;`
    ).then(() => true).catch(e => { console.error('promo ensure', e); return false; });
  }
  return promoEnsured;
}

let ensured;
function ensureSchema() {
  if (!ensured) {
    ensured = getPool().query(
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS note text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_time text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS status text DEFAULT 'new';
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount int DEFAULT 0;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_note text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_at timestamptz;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'pending';
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS change_amount int;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_provider text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_external_id text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_status text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee int DEFAULT 0;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS iiko_order_id text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS iiko_error text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS grand_total int;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_ref text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS lat double precision;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS lon double precision;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_external_id text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_url text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_data jsonb;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS addr_details jsonb;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS other_name text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS other_phone text;
       ALTER TABLE orders ADD COLUMN IF NOT EXISTS iiko_order_id text;
       CREATE UNIQUE INDEX IF NOT EXISTS orders_client_ref_uidx ON orders (client_ref);`
    ).then(() => true).catch(e => { console.error('ensureSchema', e); return false; });
  }
  return ensured;
}

function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('998')) d = d.slice(3);
  d = d.slice(-9);
  return d.length === 9 ? `+998${d}` : null;
}

export default async (req, res) => {
  cors(res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  if (!(await rateLimit(req, 'order', 5, 10 * 60 * 1000))) return res.status(429).json({ ok: false, error: 'Juda ko\u02bbp urinish' });

  if (!process.env.DATABASE_URL) {
    return res.status(503).json({ ok: false, error: 'DB sozlanmagan' });
  }

  try {
    await ensureSchema();
    const o = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    // X-Init-Data kelsa tg_user_id faqat tekshirilgan Telegram ID dan olinadi
    // (so'rov tanasidagi ID ishonchsiz). Sarlavha yo'q bo'lsa eski xatti-harakat.
    /* Ega qarori (2026-11-19): bu yerda Telegram imzosi MAJBURIY qilinmaydi —
       sayt oddiy veb-sayt sifatida ham ishlaydi (kompyuter ko'rinishi, o'z domeni),
       imzosiz buyurtmalar ishlashi kerak. Xavfsizlik server tomonda:
       narx/promo/yetkazish bazadan qayta hisoblanadi + IP limit bor.
       Imzosi bo'lsa mijoz ID faqat tekshirilgan imzodan olinadi. Bu atayin. */
    const vu = tgUserFrom(req);
    // Telegram ID FAQAT tekshirilgan imzodan olinadi: tanadagi tg_user_id ishonchsiz
    // (birovning nomidan buyurtma berish yoki uning coinlarini sarflashga yo'l bermaydi).
    const tgId = vu ? String(vu.id) : null;
    if (!o || !o.items || !o.name || !o.phone) {
      return res.status(400).json({ ok: false, error: 'Kerakli maydonlar yetishmaydi' });
    }
    // klient maydon nomlarini moslash
    o.address = o.address || o.addr || null;
    o.payment = o.payment || o.pay || 'cash';
    // eski klientlar 'card' yuborsa ham: integratsiya yo'q bo'lsa faqat naqd (yoki kelajakdagi 'online')
    if (o.payment !== 'cash' && o.payment !== 'online') o.payment = 'cash';
    if (o.delivery_type !== 'delivery' && o.delivery_type !== 'pickup') {
      o.delivery_type = (o.mode === 'pickup') ? 'pickup' : 'delivery';
    }
    /* Manzil tafsilotlari (faqat yetkazib berishda so'raladi): bino, korpus,
       podyezd, qavat, kvartira, domofon, darvoza, haydovchi izohi, eshikda qoldirish.
       Taksi (Millennium/Noor) comment va iiko deliveryPoint'ga uzatiladi. */
    let addrDetails = null, addrNote = null;
    if (o.delivery_type === 'delivery' && o.addr_details && typeof o.addr_details === 'object') {
      const d = o.addr_details;
      const s = (v, n) => String(v || '').trim().slice(0, n) || null;
      addrDetails = {
        building: s(d.building, 40), housing: s(d.housing, 40), entrance: s(d.entrance, 40),
        floor: s(d.floor, 40), apartment: s(d.apartment, 40), passcode: s(d.passcode, 40),
        gate_passcode: s(d.gate_passcode, 40), note_driver: s(d.note_driver, 300),
        leave_on_door: !!d.leave_on_door,
      };
      addrNote = addrNoteFrom(addrDetails);
    }
    const saveAddr = !!(o.save_address && o.delivery_type === 'delivery' && o.address);
    const addrIdRaw = Number(String(o.address_id || '').replace(/\D/g, '')) || null;
    if (!Array.isArray(o.items) || o.items.length === 0 || o.items.length > 60) {
      return res.status(400).json({ ok: false, error: 'Buyurtma tarkibi noto\u02bbg\u02bbri' });
    }
    const cleanItems = o.items
      .filter(i => i && typeof i.id === 'string' && Number(i.q) > 0)
      .map(i => ({ id: String(i.id).slice(0, 80), q: Math.min(50, Math.round(Number(i.q))) }));
    if (!cleanItems.length) return res.status(400).json({ ok: false, error: 'Buyurtma tarkibi noto\u02bbg\u02bbri' });

    // Mijoz ma'lumotlari: ism va telefon formati server tomonda tekshiriladi
    const name = String(o.name).trim().slice(0, 80);
    if (name.length < 2) return res.status(422).json({ ok: false, error: 'name_required' });
    const phone = normPhone(o.phone);
    if (!phone) return res.status(422).json({ ok: false, error: 'phone_invalid' });
    /* "Boshqa odamga yuborish": buyurtma boshqa odam uchun bo'lsa, olib
       boruvchining ismi va raqami ham saqlanadi va o'sha raqamga SMS ketadi.
       Raqam xuddi mijoz raqami kabi normallashtiriladi (+998...). */
    let otherName = null, otherPhone = null;
    if (o.send_other) {
      otherName = o.other_name ? String(o.other_name).trim().slice(0, 120) : null;
      otherPhone = normPhone(o.other_phone);
      if (!otherName || !otherPhone) return res.status(422).json({ ok: false, error: 'other_invalid' });
    }

    // Idempotentlik: bir xil client_ref — bir xil buyurtma (qayta yuborish/dubl xavfsiz)
    const clientRef = String(o.client_ref || '').trim().slice(0, 64) || null;
    if (clientRef) {
      try {
        const ex = await getPool().query(
          'SELECT id, created_at, total, delivery_fee, grand_total, coins_used FROM orders WHERE client_ref = $1',
          [clientRef]);
        if (ex.rowCount > 0) {
          const r0 = ex.rows[0];
          return res.status(200).json({
            ok: true, duplicate: true, order_id: r0.id, created_at: r0.created_at,
            total: r0.grand_total != null ? r0.grand_total : Number(r0.total) + Number(r0.delivery_fee || 0),
            grand_total: r0.grand_total != null ? r0.grand_total : Number(r0.total) + Number(r0.delivery_fee || 0),
            payable: r0.grand_total != null ? Math.max(0, r0.grand_total - Number(r0.coins_used || 0)) : null,
            coins_used: Number(r0.coins_used || 0),
            delivery_fee: Number(r0.delivery_fee || 0),
          });
        }
      } catch (ie) { console.error('client_ref lookup', ie?.message); }
    }

    // Summani serverda menyudan hisoblaymiz; mavjudlik ham tekshiriladi
    const ids = cleanItems.map(i => i.id);
    let serverSum = null, unavailable = [], modByItem = {};
    try {
      // Narx menyuda mijozga ko'rsatilgani bilan bir xil hisoblanadi (aksiya narxi ham)
      const pr = await getPool().query(
        `SELECT m.id, m.price, m.active, m.sale_active, m.sale_percent, m.sale_price,
                CASE WHEN c.sale_active THEN COALESCE(c.sale_percent, 0) ELSE 0 END AS cat_pct
         FROM menu_items m LEFT JOIN menu_categories c ON c.slug = m.cat WHERE m.id = ANY($1)`, [ids]);
      const priceById = new Map(pr.rows.filter(r => r.active !== false)
        .map(r => [r.id, Number(effPrice({ ...r, price: Number(r.price) }, Number(r.cat_pct) || 0).price)]));
      unavailable = cleanItems.filter(i => !priceById.has(i.id)).map(i => i.id);
      if (unavailable.length) {
        return res.status(422).json({ ok: false, error: 'unavailable_items', items: unavailable });
      }
      // Modifikatorlar: server menyudan narx va qoidalarni tekshiradi (client ishonchsiz)
      try {
        const modIds = [];
        for (const src of o.items || []) for (const g of (src.mods || [])) for (const opt of (g.options || [])) if (opt && opt.id) modIds.push(String(opt.id).slice(0, 80));
        if (modIds.length) {
          const mr = await getPool().query('SELECT id, group_id, price FROM menu_mod_options WHERE id = ANY($1)', [...new Set(modIds)]);
          const optById = new Map(mr.rows.map(r => [r.id, r]));
          const linkRows = await getPool().query('SELECT item_id, group_id FROM menu_item_mod_groups');
          const allowed = new Set(linkRows.rows.map(r => r.item_id + '|' + r.group_id));
          for (const i of cleanItems) {
            const src = (o.items || []).find(x => x && x.id === i.id) || {};
            const picked = [];
            for (const g of (src.mods || [])) {
              if (!allowed.has(i.id + '|' + String(g.id || '').slice(0, 80))) continue;
              for (const opt of (g.options || [])) {
                const row = optById.get(String(opt.id || '').slice(0, 80));
                if (!row || row.group_id !== String(g.id || '').slice(0, 80)) continue;
                const qm = Math.max(0, Math.min(20, Math.round(Number(opt.q) || 0)));
                if (!qm) continue;
                picked.push({ group_id: row.group_id, option_id: row.id, q: qm, price: Number(row.price) || 0 });
              }
            }
            if (picked.length) modByItem[i.id] = picked;
          }
        }
      } catch (me) { console.error('mods check', me && me.message); }
      serverSum = cleanItems.reduce((s, i) => s + ((priceById.get(i.id) || 0) + (modByItem[i.id] || []).reduce((a, m) => a + m.price * m.q, 0)) * i.q, 0);
    } catch (e) { console.error('price lookup', e?.message); }
    if (serverSum == null) {
      return res.status(500).json({ ok: false, error: 'Server xatosi', stage: 'price_lookup' });
    }

    // promokodni server tomonda tekshiramiz (client total ishonchsiz)
    let promoCode = null, discount = 0;
    let total = serverSum;
    const code = String(o.promo || '').trim().toUpperCase();
    if (code && total > 0) {
      try {
        await ensurePromo();
        const pr = await getPool().query('SELECT percent FROM promos WHERE code=$1 AND active=true', [code]);
        if (pr.rowCount > 0) {
          promoCode = code;
          discount = Math.round(total * pr.rows[0].percent / 100);
        }
      } catch (pe) { console.error('promo check', pe); }
    }
    const finalTotal = Math.max(0, total - discount);

    // Fulfillment validatsiyasi: filial, vaqt va qamrov — haqiqiy qoidalar bo'yicha
    let pickupCfg = null;
    try {
      pickupCfg = pickupCfgFrom(await readSettings(getPool()));
    } catch { /* sozlanmagan */ }

    if (o.delivery_type === 'pickup') {
      const branch = String(o.branch || '').trim().toLowerCase();
      if (!BRANCH_IDS.includes(branch)) {
        return res.status(422).json({ ok: false, error: 'branch_invalid' });
      }
      o.branch = branch;
      o.address = null;
      o.lat = null; o.lon = null;
      const when = String(o.when || '').trim();
      if (when) {
        if (!pickupCfg) {
          return res.status(422).json({ ok: false, error: 'pickup_schedule_unconfigured' });
        }
        const m = String(when).trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
        if (!m) return res.status(422).json({ ok: false, error: 'when_invalid' });
        const [, Y, Mo, D, H, Mi] = m;
        const dt = new Date(Date.UTC(Number(Y), Number(Mo) - 1, Number(D), Number(H), Number(Mi)));
        if (dt.getUTCFullYear() !== Number(Y) || dt.getUTCMonth() !== Number(Mo) - 1 || dt.getUTCDate() !== Number(D)) {
          return res.status(422).json({ ok: false, error: 'when_invalid' });
        }
        /* Slot qadamiga tekshiruv bekor qilindi (ega qarori 2026-12-08):
           mijoz istalgan daqiqani tanlay oladi (14:27 kabi). Faqat muddat
           va kunlar chegarasi tekshiriladi. */
        const now = tkNow();
        const wDay = `${Y}-${Mo}-${D}`;
        const wm = Number(H) * 60 + Number(Mi);
        const lead = pickupCfg.prep_minutes || 0;
        if (wDay < now.ymd || (wDay === now.ymd && wm < now.minutes + lead + 1)) {
          return res.status(422).json({ ok: false, error: 'when_too_soon' });
        }
        const maxD = new Date(Date.UTC(Number(now.ymd.slice(0, 4)), Number(now.ymd.slice(5, 7)) - 1, Number(now.ymd.slice(8, 10)) + (pickupCfg.days_ahead || 7)));
        if (wDay > maxD.toISOString().slice(0, 10)) {
          return res.status(422).json({ ok: false, error: 'when_out_of_range' });
        }
        o.when = `${wDay} ${H}:${Mi}`;
      } else {
        o.when = null; // imkon qadar tezroq
      }
    } else {
      // Yetkazib berish: manzil majburiy; kordinata kelsa qamrov tekshiriladi
      o.branch = null;
      o.when = null;
      const addr = String(o.address || '').trim().slice(0, 300);
      if (addr.length < 6) {
        return res.status(422).json({ ok: false, error: 'address_required' });
      }
      o.address = addr;
      const lat = Number(o.lat), lon = Number(o.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        // Shahar nomi ishonchsiz: Nominatim Toshkent ko'chalari uchun ko'pincha
        // mahalla nomini qaytaradi ("Qashqar mahalla") va haqiqiy buyurtmalarni
        // rad qilardi. Chegara endi bbox + filial radiusi bilan tekshiriladi.
        if (lat < 41.10 || lat > 41.52 || lon < 69.00 || lon > 69.60) {
          return res.status(422).json({ ok: false, error: 'outside_coverage' });
        }
        o.lat = lat; o.lon = lon;
      } else {
        // Koordinata yo'q: manzilni geokodlaymiz va Toshkent chegarasini tekshiramiz
        let g = null;
        try {
          const gr = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=uz&q=${encodeURIComponent(addr)}`, {
            headers: { 'User-Agent': 'TekitSushiMiniApp/1.0 (contact: gigand.group@gmail.com)' },
            signal: AbortSignal.timeout(6000),
          });
          if (gr.ok) g = (await gr.json())[0] || null;
        } catch (ge) { console.error('geocode order', ge?.message); }
        if (g) {
          const glat = Number(g.lat), glon = Number(g.lon);
          if (glat < 41.10 || glat > 41.52 || glon < 69.00 || glon > 69.60) {
            return res.status(422).json({ ok: false, error: 'outside_coverage' });
          }
          o.lat = glat; o.lon = glon;
        } else {
          // Geokod javob bermadi: FAIL OPEN (xaridor bloklanmaydi)
          o.lat = null; o.lon = null;
        }
      }
    }

    // Yetkazib berish zonasi: kordinata bor bo'lsa eng yaqin filial tanlanadi,
    // u filial radiusidan tashqarida bo'lsa buyurtma qabul qilinmaydi (Toshkent chegarasi ustidan qo'shimcha qatlam).
    if (o.delivery_type === 'delivery' && Number.isFinite(Number(o.lat)) && Number.isFinite(Number(o.lon))) {
      const hav = (a, b, c, d) => {
        const R = 6371, r = Math.PI / 180;
        const dLat = (c - a) * r, dLon = (d - b) * r;
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
      };
      const scored = BRANCHES
        .filter((b) => Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lon)))
        .map((b) => ({ b, km: hav(Number(o.lat), Number(o.lon), Number(b.lat), Number(b.lon)) }))
        .sort((x, y) => x.km - y.km);
      const near = scored[0];
      if (near) {
        const maxKm = Number(near.b.delivery_radius_km) || 12;
        if (near.km > maxKm) {
          return res.status(422).json({ ok: false, error: 'outside_coverage', nearest_branch: near.b.id, distance_km: Math.round(near.km * 10) / 10 });
        }
        o.branch = near.b.id;
      }
    }

    // Yetkazib berish narxi: 200 000 so'mdan yuqorida bepul, pastida Millennium/Noor API (yoki standart narx)
    let deliveryFee = 0;
    if (o.delivery_type === 'delivery') {
      // Bepul yetkazish chegarasi: admin panel sozlamasi (settings jadvali)
      // birinchi o'rin oladi, bo'sh bo'lsa env yoki 200 000 so'm ishlaydi.
      let threshold = Number(process.env.DELIVERY_FREE_THRESHOLD || 200000);
      try {
        const sr = await getPool().query("SELECT value FROM settings WHERE key = 'delivery_free_threshold'");
        const sv = Number(sr.rows[0] && sr.rows[0].value);
        if (Number.isFinite(sv) && sv > 0) threshold = sv;
      } catch (se) { /* DB yo'q — env'dagi qiymat ishlaydi */ }
      if (finalTotal < threshold) {
        try {
          const q = await quoteDelivery({ address: o.address || '', subtotal: finalTotal, ...(o.lat != null ? { lat: o.lat, lon: o.lon } : {}) });
          deliveryFee = Math.max(0, Math.round(Number(q.price) || 0));
        } catch (qe) { console.error('delivery quote', qe?.message); deliveryFee = Math.max(0, Number(process.env.DELIVERY_FEE ?? 0)); }
      }
    }
    const grandTotal = finalTotal + deliveryFee;
    const pool = getPool();
    /* Coinlar: balans 20 000 dan oshsa, buyurtma paytida summadan yechiladi.
       Ega qarori (2026-12-08): 1,5% coin faqat bajarilgan buyurtmaga beriladi.
       Bu yerda mijoz so'ragan miqdor balans va summa bo'yicha tekshiriladi;
       yechish kiritishdan keyin, tranzaksiyada qayta tekshiriladi. */
    let coinsUsed = 0;
    /* Coin sozlamalari: qulf balansi va buyurtmaga maksimum admin panel
       "Sozlamalar" sahifasidan sozlanadi; o'qilmasa standartlar ishlaydi. */
    let cCfg = { percent: 1.5, rate: 0.015, minBalance: 20000, maxPerOrder: 500000 };
    try { cCfg = await coinCfg(pool); } catch (ce) { console.error('coins cfg', ce?.message); }
    const coinsWanted = Math.max(0, Math.min(cCfg.maxPerOrder, Math.round(Number(o.coins_to_use) || 0)));
    /* Coin hisobi: Telegram sessiyasida tasdiqlangan tg_id; web (OTP) sessiyasida
       telefon raqam bo'yicha topilgan hisob. Hisob topilmasa coinlar
       qo'llanmaydi (buyurtma coinlarsiz davom etadi). */
    let coinAcct = tgId ? String(tgId) : null;
    if (!coinAcct && phone) {
      try { coinAcct = await resolveCoinAccount(pool, { phone, create: false }); }
      catch (re) { console.error('coins resolve', re?.message); }
    }
    if (coinsWanted > 0) {
      if (!coinAcct) return res.status(422).json({ ok: false, error: 'coins_need_telegram' });
      try {
        await ensureCoinsSchema();
        const bal = await coinsBalance(pool, coinAcct);
        if (bal < cCfg.minBalance) return res.status(422).json({ ok: false, error: 'coins_locked' });
        if (coinsWanted > bal) return res.status(422).json({ ok: false, error: 'coins_exceed_balance' });
        coinsUsed = Math.min(coinsWanted, grandTotal);
      } catch (ce) { console.error('coins check', ce?.message); }
    }
    let payable = Math.max(0, grandTotal - coinsUsed);
    const custId = readCust(req)?.phone || null;
    const changeAmount = o.change_amount != null ? Math.max(0, Math.round(Number(o.change_amount) || 0)) : null;
    const storedItems = cleanItems.map(i => {
      const src = (o.items || []).find(x => x && x.id === i.id) || {};
      const mods = modByItem[i.id] || null;
      return { id: i.id, title: String(src.title || i.id).slice(0, 120), q: i.q, price: Number(src.price) || 0, mods, mods_price: mods ? mods.reduce((a, m) => a + m.price * m.q, 0) : 0 };
    });
    const result = await pool.query(
      `INSERT INTO orders (tg_user_id, name, phone, address, branch, delivery_type, payment, items, total, note, delivery_time, promo_code, discount, change_amount, payment_status, delivery_provider, delivery_fee, grand_total, client_ref, lat, lon, customer_id, addr_details, other_name, other_phone)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
       ON CONFLICT (client_ref) DO NOTHING
       RETURNING id, created_at`,
      [
        tgId,
        name,
        phone,
        o.address || null,
        o.branch || null,
        o.delivery_type,
        o.payment || 'cash',
        JSON.stringify(storedItems),
        finalTotal,
        o.note ? String(o.note).slice(0, 500) : null,
        o.when || null,
        promoCode,
        discount,
        changeAmount,
        'pending',
        (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase(),
        deliveryFee,
        grandTotal,
        clientRef,
        o.lat != null ? o.lat : null,
        o.lon != null ? o.lon : null,
        custId,
        addrDetails ? JSON.stringify(addrDetails) : null,
        otherName,
        otherPhone,
      ]
    );
    let row = result.rows[0];
    let duplicate = false;
    if (!row && clientRef) {
      // poyga: boshqa so'rov bir vaqtda kiritdi — mavjud buyurtmani qaytaramiz
      const ex = await pool.query('SELECT id, created_at FROM orders WHERE client_ref = $1', [clientRef]);
      row = ex.rows[0];
      duplicate = true;
    }
    if (!row) return res.status(500).json({ ok: false, error: 'Server xatosi' });
    // Mijoz manzilini saqlash: checkoutda tanlangan/qo'shilgan manzil bazaga yoziladi
    if (!duplicate && saveAddr && custId && addrDetails) {
      try {
        const cu = await pool.query('SELECT id FROM customers WHERE phone = $1', [custId]);
        const realCustId = cu.rows[0]?.id;
        if (realCustId) {
          const ex = addrIdRaw
            ? await pool.query('SELECT id FROM customer_addresses WHERE id = $1 AND customer_id = $2', [addrIdRaw, realCustId])
            : await pool.query(`SELECT id FROM customer_addresses WHERE customer_id = $1 AND lower(addr) = lower($2) AND COALESCE(apartment, '') = COALESCE($3, '') LIMIT 1`, [realCustId, o.address, addrDetails.apartment]);
          const exId = ex.rows[0]?.id;
          const vals = [o.address, o.lat != null ? o.lat : null, o.lon != null ? o.lon : null,
            addrDetails.building, addrDetails.housing, addrDetails.entrance, addrDetails.floor,
            addrDetails.apartment, addrDetails.passcode, addrDetails.gate_passcode,
            addrDetails.note_driver, addrDetails.leave_on_door];
          if (exId) {
            await pool.query(`UPDATE customer_addresses SET addr=$2, lat=$3, lon=$4, building=$5, housing=$6, entrance=$7, floor=$8, apartment=$9, passcode=$10, gate_passcode=$11, note_driver=$12, leave_on_door=$13 WHERE id=$1`, [exId, ...vals]);
          } else {
            await pool.query(`INSERT INTO customer_addresses (customer_id, addr, lat, lon, building, housing, entrance, floor, apartment, passcode, gate_passcode, note_driver, leave_on_door)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [realCustId, ...vals]);
          }
        }
      } catch (se) { console.error('save addr', se?.message); }
    }
    // Adapterlar: to'lov va yetkazib berish (mock rejimda no-op, shartnoma kelsa ishlaydi)
    let payInfo = null;
    if (!duplicate) {
      /* Coin yechish: to'lov va taksi chaqiruvidan OLDIN — invoys to'lanadigan
         summa bo'yicha ochiladi. Balans tranzaksiyada qayta tekshiriladi,
         yetmasa buyurtma coinsiz davom etadi (coinsUsed = 0). */
      if (coinsUsed > 0) {
        try {
          const sp = await spendOrderCoins(pool, coinAcct, row.id, coinsUsed);
          if (!sp.ok) coinsUsed = 0;
        } catch (se) { console.error('coins spend', se?.message); coinsUsed = 0; }
        payable = Math.max(0, grandTotal - coinsUsed);
      }
      // Onlayn to'lov (Multicard): invoys ochiladi; taksi faqat to'lov tasdiqlanganda chaqiriladi
      const onlinePay = o.payment === 'online' && payable > 0;
      if (onlinePay) {
        try {
          payInfo = await createPayment({ id: row.id, total: finalTotal, grand_total: payable, lang: o.lang });
          await pool.query(
            'UPDATE orders SET payment_external_id=$2, payment_url=$3 WHERE id=$1',
            [String(row.id), payInfo.external_id ? String(payInfo.external_id) : null, payInfo.pay_url || null]
          );
        } catch (pe) { console.error('payment invoice', pe?.message); payInfo = { provider: 'multicard', pay_url: null, status: 'error' }; }
        /* To'lov provayderi javob bermadi (invoys ochilmadi — API pastda yoki
           ERROR_NOT_ACTIVE): buyurtma UMUMYAN saqlanmaydi. Ishlatilgan coinlar
           qaytariladi, oshxonaga (iiko) hech narsa ketmaydi, mijozga
           "naqdga o'tish / qayta urinish" oynasi chiqadi (error:
           payment_unavailable). Yozuv o'chirilgani uchun client_ref bo'shaydi —
           "qayta urinish" dubl buyurtma yaratmaydi. */
        if (!payInfo || !payInfo.pay_url) {
          try { await refundOrderCoins(pool, row.id); } catch (re) { console.error('coins refund on payfail', re?.message); }
          try {
            const del = await pool.query("DELETE FROM orders WHERE id=$1 AND payment_status='pending'", [String(row.id)]);
            if (del.rowCount === 0) console.error('order NOT deleted on payfail (id=' + row.id + ') — operator tekshirishi kerak');
          } catch (de) { console.error('order delete on payfail', de?.message); }
          return res.status(502).json({ ok: false, error: 'payment_unavailable' });
        }
      }
      // Adapter: yetkazib berish (onlayn to'lovda to'lovdan keyin, webhook ichida)
      if (!onlinePay) {
        try {
          const delivery = await scheduleDelivery({ id: row.id, address: o.address, phone, name, note: o.note, total: finalTotal, addr_note: addrNote });
          if (delivery.provider !== 'own' && delivery.external_id) {
            await pool.query('UPDATE orders SET delivery_external_id=$1, delivery_status=$2 WHERE id=$3', [String(delivery.external_id), delivery.status, row.id]);
          }
        } catch (de) { console.error('delivery adapter', de?.message); }
      }
      /* iiko: buyurtma oshxonaga yuboriladi (xato bo'lsa ham buyurtma saqlanadi).
         ONLAYN TO'LOVDA istisno: oshxona faqat to'lov tasdiqlanganda yuboriladi —
         bu _webhook_payment.js (success) ichida chaqiriladi. To'lanmagan onlayn
         buyurtma oshxonaga tushmaydi (ega qarori, 2026-12-22). */
      if (!onlinePay) {
        try {
          const iiko = await createIikoOrder(pool, {
            id: row.id, address: o.address || null, branch: o.branch || null,
            phone, name, note: o.note || null, items: storedItems,
            total: finalTotal, grand_total: grandTotal, delivery_type: o.delivery_type,
            promo_code: promoCode, discount, addr_note: addrNote, addr_details: addrDetails,
          });
          if (iiko && iiko.iikoId) {
            await pool.query('UPDATE orders SET iiko_order_id=$1, iiko_error=NULL WHERE id=$2', [String(iiko.iikoId), row.id]);
          } else if (iiko && iiko.error) {
            console.error('iiko order', iiko.error);
            await pool.query('UPDATE orders SET iiko_error=$1 WHERE id=$2', [String(iiko.error).slice(0, 300), row.id]);
          }
        } catch (ie) { console.error('iiko order', ie?.message); }
      }
      // Mijozga Telegram xabari (bepul, SMS o'rniga)
      if (tgId) {
        const lines = cleanItems.map(i => `• ${(o.items || []).find(x => x && x.id === i.id)?.title || i.id} ×${i.q}`).join('\n');
        const payTxt = o.payment === 'cash'
          ? (changeAmount ? `Naqd pul, qaytim ${changeAmount.toLocaleString('ru-RU')} so'm` : 'Naqd pul')
          : o.payment === 'online' ? 'Onlayn toʻlov (havola yuboriladi)' : 'Kartaga oʻtkazish';
        const otherLine = otherName && otherPhone ? `\n\nBoshqa odamga: ${otherName}, ${otherPhone}` : '';
        const coinsLine = coinsUsed > 0 ? `\nCoinlar: −${coinsUsed.toLocaleString('ru-RU')} coin\nTo'lanadigan: ${payable.toLocaleString('ru-RU')} so'm` : '';
        void notifyUser(tgId, `<b>Buyurtma #${row.id} qabul qilindi</b>\n${lines}\n\nJami: ${grandTotal.toLocaleString('ru-RU')} so'm${deliveryFee ? `\nYetkazib berish: ${deliveryFee.toLocaleString('ru-RU')} so'm` : ''}${coinsLine}\nTo'lov: ${payTxt}${otherLine}\n\nTasdiqlash haqida alohida xabar beramiz. Rahmat! \u2764\uFE0F`).catch(() => {});
      }
      /* "Boshqa odamga yuborish": o'sha raqamga bir marta SMS ketadi.
         Pullik xabar — bir raqamga sutkada ko'pi bilan 5 marta (rcpt-sms),
         ortiqcha SMS yuborish orqali bezovta qilishning oldini oladi. */
      /* Mulkdor qarori (2026-12-22): buyurtma haqida SMS hozircha yuborilmaydi.
         Shablon Eskiz'da tasdiqlanmagani uchun ham yuborilsa rad etilardi.
         Limit + matn saqlanadi: shablon tasdiqlanganda quyidagini faqat
         sharhdan chiqarish kifoya.
         if (otherPhone) {
           try {
             if (await rateLimitKey(`rcpt-sms:${otherPhone}`, 5, 86400e3)) {
               const rcptText = `Tekit Sushi: sizga buyurtma (#${row.id}) yuborildi. Summa: ${grandTotal.toLocaleString('ru-RU')} so'm.`;
               void sendSms(otherPhone, rcptText).catch(() => {});
             }
           } catch (se) { console.error('recipient sms', se?.message); }
         } */
    }
    // pay_status: createPayment ning holati (pending/unconfigured/error) — frontend havola
// ochilmasa mijozga to'g'ri xabar ko'rsatish uchun.
return res.status(201).json({ ok: true, order_id: row.id, created_at: row.created_at, total: payable, grand_total: grandTotal, payable, coins_used: coinsUsed, delivery_fee: deliveryFee, duplicate , pay_url: (payInfo && payInfo.pay_url) || null, pay_status: (payInfo && payInfo.status) || null });
  } catch (e) {
    console.error('order insert error', e);
    return res.status(500).json({ ok: false, error: 'Server xatosi', stage: 'late' });
  }
};
