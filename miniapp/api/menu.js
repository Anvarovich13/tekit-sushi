import { getPool } from './_db.js';
import { cors } from './_verify.js';
import { syncMenu } from './_iiko.js';
import { applyTranslations } from './_iiko_translate.js';
import { notifyUser } from './_notify.js';
import { rateLimit } from './_verify.js';
import { registerThumbs, warmThumbs } from './_thumbs.js';





function nutritionFor(it) {
  if (it.cat === 'sous') return null
  const s = `${it.t_en || ''} ${it.t_ru || ''} ${it.t_uz || ''} ${it.d_uz || ''}`.toLowerCase()
  const has = (...w) => w.some((x) => s.includes(x))
  let kcal = 160, prot = 7, fat = 6, carb = 19
  switch (it.cat) {
    case 'set': kcal = 160; prot = 8; fat = 6; carb = 19; break
    case 'sushi': kcal = 145; prot = 8; fat = 4; carb = 21; break
    case 'salat': kcal = 120; prot = 7; fat = 8; carb = 6; break
    case 'sup': kcal = 75; prot = 5; fat = 4; carb = 7; break
    case 'wok': kcal = 155; prot = 7; fat = 5; carb = 21; break
    case 'garnir': kcal = 135; prot = 3; fat = 3; carb = 26; break
    case 'issiq': kcal = 185; prot = 11; fat = 9; carb = 17; break
    case 'bola': kcal = 210; prot = 8; fat = 9; carb = 25; break
    case 'desert': kcal = 280; prot = 5; fat = 13; carb = 36; break
    case 'ichimlik': kcal = 42; prot = 1; fat = 0; carb = 10; break
  }
  if (has('tempura', 'klyar', 'paniro', 'fried', 'qovurilgan')) { kcal += 35; fat += 4; carb += 6 }
  if (has('gril', 'grill', 'yaki', 'pechen')) { kcal += 25; fat += 3 }
  if (has('spayci', 'spicy', 'mayonez', 'mayo')) { kcal += 20; fat += 3 }
  if (has('krem', 'pishloq', 'cheese', 'qaymoq', 'kaymok')) { kcal += 15; fat += 2 }
  if (has('mochi', 'cheesecake', 'chizkeik', 'shokolad', 'chocolate', 'tort')) { kcal += 40; fat += 4; carb += 8 }
  return { kcal: Math.round(kcal), protein: Math.round(prot), fat: Math.round(fat), carbs: Math.round(carb) }
}


let ensured;
function ensureSchema() {
  if (!ensured) {
    ensured = (async () => {
      const p = getPool();
      await p.query(`CREATE TABLE IF NOT EXISTS menu_categories (
        slug text PRIMARY KEY, sort int DEFAULT 0,
        title_uz text, title_ru text, title_en text, emoji text,
        active boolean DEFAULT true, sale_active boolean DEFAULT false, sale_percent int DEFAULT 0)`);
      await p.query(`CREATE TABLE IF NOT EXISTS menu_items (
        id text PRIMARY KEY, slug text, cat text, price int DEFAULT 0, img text,
        t_uz text, t_ru text, t_en text, d_uz text, d_ru text, d_en text,
        pcs int DEFAULT 0, weight text, hit boolean DEFAULT false, active boolean DEFAULT true, sort int DEFAULT 0,
        sale_active boolean DEFAULT false, sale_percent int DEFAULT 0, sale_price int)`);
      await p.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS hidden_by_admin boolean DEFAULT false`);
      for (const col of ['kcal', 'protein', 'fat', 'carbs'])
        await p.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS ${col} int`);
      await p.query(`CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL)`);
      await p.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS name_uz text`);
      await p.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS name_en text`);
      const need = await p.query(`SELECT id, cat, t_uz, t_ru, t_en, d_uz FROM menu_items WHERE kcal IS NULL AND cat <> 'sous'`);
      for (const it of need.rows) {
        const n = nutritionFor(it);
        if (n) await p.query('UPDATE menu_items SET kcal=$2, protein=$3, fat=$4, carbs=$5 WHERE id=$1', [it.id, n.kcal, n.protein, n.fat, n.carbs]);
      }
    })().catch(e => { console.error('menu ensureSchema', e); ensured = undefined; return false; }).then(r => r !== false);
  }
  return ensured;
}

// effective price with sale applied
export function effPrice(it, catPct) {
  if (it.sale_active && it.sale_price && it.sale_price > 0 && it.sale_price < it.price) {
    return { price: it.sale_price, old: it.price, pct: Math.round((1 - it.sale_price / it.price) * 100) };
  }
  if (it.sale_active && it.sale_percent > 0) {
    const p = Math.round(it.price * (100 - it.sale_percent) / 100 / 1000) * 1000;
    return { price: p, old: it.price, pct: it.sale_percent };
  }
  if (catPct > 0) {
    const p = Math.round(it.price * (100 - catPct) / 100 / 1000) * 1000;
    return { price: p, old: it.price, pct: catPct };
  }
  return { price: it.price, old: null, pct: 0 };
}

// Sinxron jadvali DB'da saqlanadi (iiko_last_sync): har bir yangi server
// nusxasi so'rov kelganda sinxronni qaytadan boshlamasin. Menyu 30 daqiqada
// bir marta iiko'dan yangilanadi (iiko cheklovlari uchun xavfsiz ritm);
// sinxron xato bo'lsa 5 daqiqadan keyin qayta urinadi. Paneldagi ⟳ iiko
// tugmasi istalgan vaqtda darhol sinxronlaydi. Parallel so'rovlar bir
// sinxronni kutadi (namuna ichidagi qulf).
let syncInFlight = null;
async function readLastSync(p) {
  try {
    const r = await p.query(`SELECT value FROM settings WHERE key = 'iiko_last_sync'`);
    return JSON.parse(r.rows[0]?.value || 'null');
  } catch { return null }
}
async function notifyAdmins(p, text) {
  try {
    const r = await p.query(`SELECT tg_id FROM bot_users WHERE role = 'admin' AND tg_id IS NOT NULL`);
    for (const row of r.rows) notifyUser(row.tg_id, text);
  } catch {}
}
async function runMenuSync(p) {
  const prev = await readLastSync(p);
  try {
    const results = await syncMenu(p);
    try {
      await p.query(
        `INSERT INTO settings (key, value) VALUES ('iiko_last_sync', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [JSON.stringify({ at: new Date().toISOString(), ok: true, results })]);
    } catch {}
    if (prev && prev.ok === false)
      notifyAdmins(p, `\u2705 iiko qayta ulandi, menyu avtomatik yangilandi.`);
    return results && results[0];
  } catch (e) {
    const msg = String((e && e.message) || e).slice(0, 200);
    try {
      await p.query(
        `INSERT INTO settings (key, value) VALUES ('iiko_last_sync', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [JSON.stringify({ at: new Date().toISOString(), ok: false, error: msg })]);
    } catch {}
    /* Faqat birinchi xatoda ogohlantiramiz, keyingi xatolarda takrorlamaymiz */
    if (!(prev && prev.ok === false))
      notifyAdmins(p, `\u26a0\ufe0f iiko bilan aloqa yo'q: ${msg}. Ilova hozircha eski menyuni ko'rsatmoqda, aloqa tiklanganda avtomatik yangilanadi.`);
    throw e;
  }
}

export default async (req, res) => {
  cors(res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'GET only' });
  if (!process.env.DATABASE_URL) return res.status(503).json({ ok: false, error: 'DB sozlanmagan' });
  try {
    const ok = await ensureSchema();
    if (!ok) return res.status(500).json({ ok: false, error: 'DB xato' });
    const p = getPool();
    // Menyu bo'sh bo'lsa: iikodan o'z-o'zidan sinxron (mijoz ilk ochilishida
    // ham menyuni ko'radi). Eski iiko qatorlari shu sinxda o'chiriladi.
    let syncInfo = null;
    const syncRow = await p.query(`SELECT value FROM settings WHERE key = 'iiko_last_sync'`);
    let lastSync = null;
    try { lastSync = JSON.parse(syncRow.rows[0]?.value || 'null'); } catch {}
    const lastAt = lastSync && lastSync.at ? (Date.parse(lastSync.at) || 0) : 0;
    // Rasmlar hali iiko'dan kelmagan bo'lsa sinxronni zichroq uramiz (10 daqika):
    // rasm kelgach avtomatik 30 daqiqaga qaytadi.
    let noImg = 0;
    try {
      noImg = (await p.query(`SELECT count(*)::int AS n FROM menu_items WHERE active = true AND source = 'iiko' AND (img IS NULL OR img = '')`)).rows[0].n;
    } catch {}
    const syncWindowMs = lastSync && lastSync.ok === false ? 5 * 60 * 1000 : noImg > 0 ? 10 * 60 * 1000 : 30 * 60 * 1000;
    const forceSync = (() => { try { return new URL(req.url, 'http://x').searchParams.get('sync') === '1' || !!req.headers['x-vercel-cron']; } catch { return false; } })();
    if (forceSync || Date.now() - lastAt > syncWindowMs) {
      if (forceSync && !(await rateLimit(req, 'menu-force', 4, 60 * 1000))) return res.status(429).json({ ok: false, error: 'rate' });
      // Tarjimalar iiko aloqasidan mustaqil qo'llanadi (ma'lum nomlar darhol o'zbekcha/inglizchaga o'tadi)
      if (forceSync) await applyTranslations();
      if (!syncInFlight) syncInFlight = runMenuSync(p).finally(() => { syncInFlight = null; });
      try {
        const s = await syncInFlight;
        if (s) syncInfo = s.items
          ? { text: `iiko: ${s.items} taom, ${s.withImg} rasm (${s.source}${s.imgFromNomenclature ? `, ${s.imgFromNomenclature} nomenklaturadan` : ''})`, debug: s.imgDebug || null }
          : `iiko: ${s.note || "katalog bo'sh"}`;
      } catch (se) {
        syncInfo = 'iiko sinxron xato: ' + String((se && se.message) || se).slice(0, 200);
      }
    }
    /* Rasmlar iiko sinxroni ishlamasa ham (token xatosi va h.k.) /api/img
       orqali xizmatlanishi kerak. Faqat raw http URL qolgan bo'lsa (arzon
       hisoblagich so'rovi) bir marta ro'yxatga olib, kichraytirilgan
       nusxalarni budjet bilan oldindan tayyorlaymiz. Keyingi so'rovlarda
       hisoblagich 0 bo'lgani uchun bu ish boshqadan qaytarilmaydi. */
    try {
      const rawImg = (await p.query(`SELECT count(*)::int AS n FROM menu_items WHERE active = true AND img LIKE 'http%'`)).rows[0].n;
      if (rawImg > 0) {
        await registerThumbs(p);
        const warm = await warmThumbs(p, { concurrency: 3, budgetMs: 5000 });
        console.log('menu img fallback:', rawImg, JSON.stringify(warm));
      }
    } catch (ie) { console.error('menu img fallback xato:', ie && ie.message); }
    const cats = (await p.query(
      `SELECT slug, sort, title_uz, title_ru, title_en, emoji, sale_active, sale_percent
       FROM menu_categories WHERE active = true ORDER BY sort`)).rows;
    const catPct = {};
    for (const c of cats) catPct[c.slug] = c.sale_active ? (c.sale_percent || 0) : 0;
    const rows = (await p.query(
      `SELECT id, slug, cat, price, img, name_uz, name_en, t_uz, t_ru, t_en, d_uz, d_ru, d_en, pcs, weight, hit, sort, kcal, protein, fat, carbs,
              sale_active, sale_percent, sale_price, spicy
       FROM menu_items WHERE active = true AND price > 0 ORDER BY sort`)).rows;
    let modsByItem = null;
    try {
      const m = (await p.query(
        `SELECT g.item_id, g.min_amount, g.max_amount, og.id AS group_id, og.title, og.min_qty, og.max_qty,
                o.id AS opt_id, o.name, o.price, o.iiko_product_id, o.is_default
         FROM menu_item_mod_groups g
         JOIN menu_mod_groups og ON og.id = g.group_id
         JOIN menu_mod_options o ON o.group_id = og.id
         ORDER BY g.sort, o.id`)).rows;
      if (m.length) {
        modsByItem = {};
        const gmap = {};
        for (const row of m) {
          const key = row.group_id + '|' + row.item_id;
          if (!gmap[key]) gmap[key] = {
            id: row.group_id, title: row.title,
            min: Number(row.min_qty ?? row.min_amount ?? 0),
            max: Number(row.max_qty ?? row.max_amount ?? 0),
            options: [],
          };
          gmap[key].options.push({ id: row.opt_id, name: row.name, price: Number(row.price) || 0, iiko_id: row.iiko_product_id, default: !!row.is_default });
        }
        for (const row of m) {
          const g = gmap[row.group_id + '|' + row.item_id];
          (modsByItem[row.item_id] = modsByItem[row.item_id] || []).push(g);
        }
        for (const id of Object.keys(modsByItem)) {
          const seen = new Set();
          modsByItem[id] = modsByItem[id].filter((g) => !seen.has(g.id) && seen.add(g.id));
        }
      }
    } catch (me) { console.error('menu mods', me && me.message); }
    const items = rows.map(r => {
      const e = effPrice(r, catPct[r.cat] || 0);
      const out = { ...r, price: e.price, old_price: e.old, sale_percent: e.pct, sale_active: e.old != null };
      if (modsByItem && modsByItem[r.id]) out.mods = modsByItem[r.id];
      return out;
    });
    // Bo'sh qolgan kategoriyalarni klientga yubormaymiz (masalan, faqat
    // ingredientlar bo'lgan guruhlar).
    const haveCats = new Set(items.map((r) => r.cat));
    const catsOut = cats.filter((c) => haveCats.has(c.slug));
    // Bepul yetkazish chegarasi: admin panel sozlamasi birinchi o'rinda,
    // DB yoki sozlama yo'q bo'lsa env yoki 200 000 so'm ishlaydi.
    let freeThreshold = Number(process.env.DELIVERY_FREE_THRESHOLD || 200000);
    try {
      const sr = await getPool().query("SELECT value FROM settings WHERE key = 'delivery_free_threshold'");
      const sv = Number(sr.rows[0] && sr.rows[0].value);
      if (Number.isFinite(sv) && sv > 0) freeThreshold = sv;
    } catch (se) { /* DB yo'q — env'dagi qiymat ishlaydi */ }
    /* Coin sozlamalari: admin panel "Sozlamalar" sahifasidagi qiymatlar
       (yig'im foizi, qulf balansi, buyurtmaga maksimum). Bo'sh bo'lsa standart. */
    let coinConf = { rate_percent: 1.5, min_balance: 20000, max_per_order: 500000 };
    try {
      const cr = await getPool().query('SELECT key, value FROM settings WHERE key = ANY($1)', ['coins_earn_percent', 'coins_min_balance', 'coins_max_per_order']);
      const cm = Object.fromEntries(cr.rows.map((x) => [x.key, x.value]));
      const cp = Number(cm.coins_earn_percent), cb = Number(cm.coins_min_balance), cx = Number(cm.coins_max_per_order);
      if (Number.isFinite(cp) && cp > 0) coinConf.rate_percent = cp;
      if (Number.isFinite(cb) && cb >= 0) coinConf.min_balance = Math.round(cb);
      if (Number.isFinite(cx) && cx > 0) coinConf.max_per_order = Math.round(cx);
    } catch (ce) { /* DB yo'q — standartlar qaytadi */ }
    return res.status(200).json({ ok: true, delivery: { fee: Number(process.env.DELIVERY_FEE ?? 0), threshold: freeThreshold }, coins: coinConf, ...(syncInfo ? { sync: syncInfo } : {}), cats: catsOut, items });
  } catch (e) {
    console.error('menu error', e);
    return res.status(500).json({ ok: false, error: 'Server xatosi' });
  }
};
