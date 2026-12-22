import crypto from 'crypto';
import { getPool } from './_db.js';
import { cors } from './_verify.js';
import { ensureThumb } from './_thumbs.js';

// Ikkilamchi jadval: menyu rasmlarining original manzillari (t_ kalitlari).
let ensuredSrc;
async function ensureSrcSchema() {
  if (!ensuredSrc) {
    ensuredSrc = getPool().query(`CREATE TABLE IF NOT EXISTS menu_img_src (
      id text PRIMARY KEY, url text NOT NULL, created_at timestamptz DEFAULT now())`)
      .then(() => true).catch(() => false);
  }
  return ensuredSrc;
}

let ensured;
async function ensureSchema() {
  if (!ensured) {
    ensured = getPool().query(`CREATE TABLE IF NOT EXISTS menu_imgs (
      id text PRIMARY KEY, mime text NOT NULL, data bytea NOT NULL, created_at timestamptz DEFAULT now())`)
      .then(() => true).catch(() => false);
  }
  return ensured;
}

function serve(res, row) {
  res.setHeader('Content-Type', row.mime || 'image/jpeg');
  /* s-maxage: Vercel CDN ham keshlaydi -> takroriy ko'rishlar funksiyasiz, bir zarda. */
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  return res.status(200).send(Buffer.from(row.data));
}

export default async function handler(req, res) {
  cors(res, 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const id = String(req.query.id || '').slice(0, 60);
  const isUp = /^up_[a-z0-9-]+$/i.test(id);
  const isThumb = /^t_[a-f0-9]{20}$/.test(id);
  // Banner thumbnail: ?b=<cdn url>. Faqat cdn.delever.uz domeni (ochiq proksi
  // bo'lib qolmasin), 960px webp qilib bazada keshlaymiz (menu_imgs, b_ prefiksi).
  const bUrl = String(req.query.b || '');
  if (bUrl) {
    let u; try { u = new URL(bUrl) } catch { return res.status(400).json({ ok: false }) }
    if (u.host !== 'cdn.delever.uz') return res.status(400).json({ ok: false });
    const bKey = 'b_' + crypto.createHash('sha1').update(bUrl).digest('hex').slice(0, 20);
    const poolB = getPool();
    const cached = await poolB.query('SELECT mime, data FROM menu_imgs WHERE id=$1', [bKey]).catch(() => ({ rowCount: 0 }));
    if (cached.rowCount) return serve(res, cached.rows[0]);
    try {
      return serve(res, await ensureThumb(poolB, bKey, bUrl, { width: 960 }));
    } catch (e) {
      console.error('banner thumb error', e && e.message);
      return res.redirect(302, bUrl); // Kichraytirish imkonsiz bo'lsa originalga
    }
  }
  if (!isUp && !isThumb) return res.status(400).json({ ok: false });
  try {
    if (isUp) {
      if (!(await ensureSchema())) return res.status(500).json({ ok: false });
      const r = await getPool().query('SELECT mime, data FROM menu_imgs WHERE id=$1', [id]);
      if (!r.rowCount) return res.status(404).json({ ok: false });
      return serve(res, r.rows[0]);
    }
    // t_: menyu sinxronida ro'yxatga olingan iiko rasmi.
    if (!(await ensureSchema()) || !(await ensureSrcSchema())) return res.status(500).json({ ok: false });
    const pool = getPool();
    const s = await pool.query('SELECT url FROM menu_img_src WHERE id=$1', [id]);
    if (!s.rowCount) return res.status(404).json({ ok: false });
    const url = s.rows[0].url;
    const c = await pool.query('SELECT mime, data FROM menu_imgs WHERE id=$1', [id]);
    if (c.rowCount) return serve(res, c.rows[0]);
    // Birinchi ko'rish: originalni bir marta yuklab, 640px webp qilib keshlaymiz.
    try {
      return serve(res, await ensureThumb(pool, id, url));
    } catch (e) {
      console.error('thumb gen error', e && e.message);
      // Kichraytirish imkonsiz bo'lsa originalga yo'naltiramiz: rasm baribir ko'rinadi.
      return res.redirect(302, url);
    }
  } catch (e) {
    console.error('img error', e && e.message);
    return res.status(500).json({ ok: false, error: 'Server xatosi' });
  }
}
