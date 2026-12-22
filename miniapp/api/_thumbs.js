// Menyu rasmlarini avtomatik kichraytirish (thumbnail) infratuzilmasi.
// Sinxron faqat rasm manzilini xesh kalit bilan ro'yxatga oladi (tez, yuklab
// olmasdan). Rasmni yuklab olish va 640px webp qilib kichraytirish /api/img
// birinchi ko'rishda bajaradi va bazada keshlanadi. iiko rasmni yangilasa
// yangi URL keladi -> yangi xesh -> eski kesh o'zi chetlab o'tiladi.
// Sinxron oxirida warmThumbs() hali tayyorlanmagan rasmlarni OLDINDAN
// yuklab-kichraytiradi, shunda mijoz menyuni ochganda rasmlar bir zarda
// chiqadi (2026-12-08: rasmlar sekin ochilishiga qarshi, ega talabi).
import crypto from 'crypto';
import sharp from 'sharp';

let ensuredImgs;
async function ensureImgsSchema(pool) {
  if (!ensuredImgs) {
    ensuredImgs = pool.query(`CREATE TABLE IF NOT EXISTS menu_imgs (
      id text PRIMARY KEY, mime text NOT NULL, data bytea NOT NULL, created_at timestamptz DEFAULT now())`)
      .then(() => true).catch(() => false);
  }
  return ensuredImgs;
}

// Bir rasmni iikodan yuklab, 640px webp qilib bazaga keshlaydi.
// /api/img birinchi ko'rishda shu funksiyani ishlatadi (bitta mantiq).
export async function ensureThumb(pool, id, url, opts = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 12000);
  let up;
  try {
    up = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
  } finally {
    clearTimeout(timer);
  }
  if (!up.ok) throw new Error('upstream ' + up.status);
  const buf = Buffer.from(await up.arrayBuffer());
  const webp = await sharp(buf).rotate()
    .resize({ width: opts.width || 640, height: opts.width || 640, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  await pool.query(
    `INSERT INTO menu_imgs (id, mime, data) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, created_at = now()`,
    [id, 'image/webp', webp]);
  return { mime: 'image/webp', data: webp };
}

// Hali keshlanmagan rasmlarni bir nechtasini parallel tayyorlaydi.
// Vaqt budjeti bilan chegaralangan: sinxron javobi uzoq kutmaydi.
export async function warmThumbs(pool, opts = {}) {
  const concurrency = Math.max(1, Math.min(opts.concurrency || 3, 8));
  const budgetMs = Math.max(0, opts.budgetMs || 15000);
  const started = Date.now();
  try {
    if (!(await ensureImgsSchema(pool))) return { done: 0, error: 'no_db' };
    const { rows } = await pool.query(
      `SELECT s.id, s.url FROM menu_img_src s
       LEFT JOIN menu_imgs m ON m.id = s.id
       WHERE m.id IS NULL`);
    if (!rows.length) return { done: 0, left: 0, ms: 0 };
    let done = 0, failed = 0, idx = 0;
    const worker = async () => {
      while (idx < rows.length) {
        if (Date.now() - started > budgetMs) return;
        const row = rows[idx++];
        try { await ensureThumb(pool, row.id, row.url); done++; } catch (e) { failed++; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
    return { done, failed, left: Math.max(0, rows.length - done - failed), ms: Date.now() - started };
  } catch (e) {
    console.error('warmThumbs error', e && e.message);
    return { done: 0, error: String((e && e.message) || e).slice(0, 200) };
  }
}

let ensured;
async function ensureSchema(pool) {
  if (!ensured) {
    ensured = pool.query(`CREATE TABLE IF NOT EXISTS menu_img_src (
      id text PRIMARY KEY, url text NOT NULL, created_at timestamptz DEFAULT now())`)
      .then(() => true).catch(() => false);
  }
  return ensured;
}

// URL barqaror qisqa kalit: manzil o'zgarmasa kalit ham o'zgarmaydi.
export function thumbIdFor(url) {
  return 't_' + crypto.createHash('sha1').update(url).digest('hex').slice(0, 20);
}

// syncMenu oxirida chaqiriladi. Idempotent: ayni URL uchun bir marta yozadi.
export async function registerThumbs(pool) {
  try {
    if (!(await ensureSchema(pool))) return 0;
    const { rows } = await pool.query(`SELECT id, img FROM menu_items WHERE img LIKE 'http%'`);
    for (const row of rows) {
      const tid = thumbIdFor(row.img);
      await pool.query(`INSERT INTO menu_img_src (id, url) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [tid, row.img]);
      await pool.query(`UPDATE menu_items SET img = $2 WHERE id = $1 AND img = $3`, [row.id, `/api/img?id=${tid}`, row.img]);
    }
    return rows.length;
  } catch (e) {
    console.error('registerThumbs error', e && e.message);
    return 0;
  }
}
