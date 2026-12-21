import { getPool } from './_db.js';import { tgUserFrom, cors } from './_verify.js';
export default async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  const u = tgUserFrom(req);
  if (!u) return res.status(401).json({ ok: false, error: 'auth' });
  const tg = String(u.id);
  const COLS = `id, created_at, total, grand_total, delivery_fee, discount, promo_code, status, items,
              name, phone, address, branch, delivery_type, delivery_time, payment, payment_status, status_note,
              coins_used, coins_earned,
              CASE WHEN o.payment = 'online' AND COALESCE(o.payment_status, 'pending') IN ('pending', 'failed') THEN o.payment_url END AS pay_url`;
  try {
    let rows;
    try {
      /* Fikr-mulohaza jadvali bor bo'lsa: buyurtma baholanganmi (1-5) ham qaytamiz */
      rows = (await getPool().query(
        `SELECT o.id, o.created_at, o.total, o.grand_total, o.delivery_fee, o.discount, o.promo_code, o.status, o.items,
                o.name, o.phone, o.address, o.branch, o.delivery_type, o.delivery_time, o.payment, o.payment_status, o.status_note,
                o.coins_used, o.coins_earned, (f.id IS NOT NULL) AS rated, f.rating AS feedback_rating,
                CASE WHEN o.payment = 'online' AND COALESCE(o.payment_status, 'pending') IN ('pending', 'failed') THEN o.payment_url END AS pay_url
         FROM orders o LEFT JOIN feedback f ON f.order_id = o.id
         WHERE o.tg_user_id = $1 ORDER BY o.id DESC LIMIT 30`, [tg])).rows;
    } catch (fe) {
      /* feedback jadvali hali yaratilmagan bo'lsa: oddiy so'rov bilan davom etamiz */
      console.error('orders feedback join', fe?.message);
      rows = (await getPool().query(`SELECT ${COLS} FROM orders o WHERE tg_user_id = $1 ORDER BY id DESC LIMIT 30`, [tg])).rows;
    }
    return res.status(200).json({ ok: true, orders: rows });
  } catch (e) {
    console.error('orders error', e);
    return res.status(500).json({ ok: false, error: 'Server xatosi' });
  }
};
