// QR sharhlar (reviews) uchun umumiy yordamchi.
// review_codes: admin yaratgan kodlar (QR paketga chop etiladi; once=true bo'lsa bir marta ishlatiladi).
// reviews: mijozlar qoldirgan sharhlar.
import crypto from 'crypto';
import { getPool } from './_db.js';

let ok = false;
export async function ensureReviewTables() {
  const p = getPool(); if (!p) return false;
  if (ok) return true;
  try {
    await p.query(`CREATE TABLE IF NOT EXISTS review_codes (
      code text PRIMARY KEY,
      once boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      used_at timestamptz
    )`);
    await p.query(`CREATE TABLE IF NOT EXISTS reviews (
      id bigserial PRIMARY KEY,
      code text NOT NULL,
      tg_id bigint,
      name text,
      rating int NOT NULL CHECK (rating >= 1 AND rating <= 5),
      text text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await p.query(`CREATE TABLE IF NOT EXISTS review_clicks (
      kind text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await p.query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS phone TEXT`);
    await p.query(`ALTER TABLE reviews ALTER COLUMN code DROP NOT NULL`);
    ok = true;
  } catch (e) { console.error('review_tables', e?.message); }
  return ok;
}

/* Havola ochildi hisobi: kind = 'web' | 'tg' */
export async function recordReviewClick(kind) {
  const p = getPool(); if (!p) return false;
  if (!(await ensureReviewTables())) return false;
  if (kind !== 'web' && kind !== 'tg') return false;
  await p.query('INSERT INTO review_clicks (kind) VALUES ($1)', [kind]);
  return true;
}

/* O'qishga qulay alfavit (0/O, 1/I yo'q) */
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newReviewCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPH[crypto.randomInt(0, ALPH.length)];
  return 'rev_' + s;
}

export async function genReviewCodes(n, once) {
  const p = getPool(); if (!p) return null;
  if (!(await ensureReviewTables())) return null;
  const out = [];
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 5; tries++) {
      const code = newReviewCode();
      try {
        const r = await p.query('INSERT INTO review_codes (code, once) VALUES ($1,$2) ON CONFLICT (code) DO NOTHING RETURNING code', [code, !!once]);
        if (r.rows[0]) { out.push(code); break; }
      } catch {}
    }
  }
  return out;
}
