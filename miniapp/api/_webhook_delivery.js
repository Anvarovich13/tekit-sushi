import { getPool } from './_db.js';
import { cors } from './_verify.js';
import { checkDeliveryWebhookSecret } from './_delivery.js';
import { notifyUser } from './_notify.js';
import { onOrderDone, onOrderCancelled, earnOrderCoins } from './_coins.js';

// Millennium (Taxi-Master) holat webhooki.
// Shartnoma (2026-12-05, Millenniumning postman namunasi):
//   POST https://APP_ORIGIN/api/webhook/delivery
//   Authorization: <maxfiy kalit>  — DELIVERY_WEBHOOK_SECRET bilan solishtiriladi
//   { order_id, state_id, state_kind, car_model, car_mark, car_color, car_gosnomer,
//     driver_name, driver_phone, driver_id, client_name, total_sum,
//     crew_coords: { lat, lon } }
// Holatlar (shartnoma): kuryer qabul qildi, manzilda, mashinada (yetkazilmoqda),
//   mijozga topshirildi, bajarildi. Xarita: mapMillenniumState.
// Eslatma: Millennium namunasidagi JSON toza emas (ba'zi qiymatlar qo'shtirnoqsiz),
// shuning uchun avval oddiy JSON.parse, keyin yumshoq tuzatish bilan o'qiladi.

function parseLoose(raw) {
  if (raw && typeof raw === 'object') return raw;
  const s = String(raw || '');
  if (!s.trim()) return {};
  try { return JSON.parse(s); } catch { /* keyingi: qiymatlarni qo'shtirnoqlaymiz */ }
  try {
    return JSON.parse(s.replace(/:\s*([^",{}\[\]\n][^,}\]\n]*)/g, (m, v) => {
      const t = v.trim();
      if (/^-?\d+(\.\d+)?$/.test(t)) return `: ${t}`; // butun raqam qo'shtirnoqsiz qoladi
      return `: "${t.replace(/"/g, '')}"`;
    }));
  } catch { return {}; }
}

// TM state_kind -> bizning delivery_status (+ buyurtma statusi o'zgarishi)
export function mapMillenniumState(kind, stateId) {
  const k = String(kind || '').toLowerCase();
  const has = (...ws) => ws.some((s) => k.includes(s));
  if (has('aborted', 'cancel', 'отмен', 'отказ')) return { delivery: 'cancelled', order: 'cancelled' };
  /* 'finished' va 'client_inside' — hujjatdagi state_kind qiymatlari
     (help.taximaster.ru TM_API, get_order_state): finished = bajarildi
     (kuryer yetkazdi), client_inside = buyurtma kuryer bilan/yo'lda. */
  if (has('done', 'finished', 'executed', 'выполнен')) return { delivery: 'done', order: 'done' };
  if (has('handed', 'передан', 'расчет')) return { delivery: 'handed', order: null }; // mijozga topshirildi
  if (has('arriv', 'at_place', 'на месте', 'на адресе')) return { delivery: 'at_place', order: 'delivering' };
  if (has('in_car', 'in car', 'client_inside', 'машине', 'delivering', 'пути')) return { delivery: 'delivering', order: 'delivering' };
  if (has('assign', 'courier', 'принял', 'driver_confirmed')) return { delivery: 'assigned', order: 'delivering' };
  if (has('new', 'created')) return { delivery: 'new', order: null };
  return { delivery: k || (stateId != null ? `state_${stateId}` : null), order: null };
}

/* Holatni buyurtmaga qo'llash: webhook (_webhook/delivery) va holat pollingi
   (_delivery_poll.js, get_order_state) ikkalasi ham shu funksiyani ishlatadi —
   mantiq bir xil qoladi. Qo'riqlar: yakunlangan buyurtmani qayta ochmaymiz;
   coinlar/fikr-mulohaza bir martalik qo'riq bilan (_coins.js ichida).
   Mijozga Telegram xabari: admin panel o'tkazmalaridagi kabi matn.
   'done' xabari onOrderDone ichida yuboriladi (yetkazildi + coin + baholash
   so'rovi bitta xabarda), shuning uchun bu yerda yana yubormaymiz. */
export async function applyMillenniumState(pool, row, mapped, payload) {
  if (TERMINAL.includes(row.status) && mapped.order !== row.status) return { ok: true, already: true };
  if (TERMINAL.includes(String(row.delivery_status || '')) && !TERMINAL.includes(mapped.delivery)) return { ok: true, already: true };
  await pool.query(
    `UPDATE orders SET delivery_status = $2, status = COALESCE($3, status),
            status_at = now(), delivery_data = $4::jsonb
       WHERE id = $1`,
    [row.id, mapped.delivery, mapped.order, JSON.stringify(payload || {})]);
  try {
    const u = (await pool.query('SELECT tg_user_id FROM orders WHERE id = $1', [row.id])).rows[0];
    const msgs = {
      delivering: `<b>Buyurtma #${row.id} yo\u02bblda</b> \ud83d\ude9a\nKuryer yetib borishiga oz qoldi.`,
      cancelled: `Buyurtma #${row.id} bekor qilindi.`,
    };
    if (u?.tg_user_id && msgs[mapped.order]) void notifyUser(u.tg_user_id, msgs[mapped.order]).catch(() => {});
  } catch (ne) { console.error('delivery notify', ne?.message); }
  try {
    if (mapped.order === 'done') void onOrderDone(pool, row.id).catch((ce) => console.error('order lifecycle', ce?.message));
    if (mapped.order === 'delivering') void earnOrderCoins(pool, row.id).catch((ce) => console.error('order lifecycle', ce?.message));
    if (mapped.order === 'cancelled') void onOrderCancelled(pool, row.id).catch((ce) => console.error('order lifecycle', ce?.message));
  } catch {}
  return { ok: true, delivery: mapped.delivery, order: mapped.order };
}


const TERMINAL = ['done', 'cancelled'];

export const deliveryHandler = async (req, res) => {
  cors(res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  // Millennium: Authorization sarlavhasi (Bearer prefiksiz ham, bilan ham o'qiladi);
  // eski shakl (x-webhook-secret / body.secret) ham qoladi.
  const auth = String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();
  const b = parseLoose(req.body);
  const secret = auth || req.headers['x-webhook-secret'] || b.secret;
  if (!checkDeliveryWebhookSecret(secret)) return res.status(401).json({ ok: false, error: 'Bad secret' });

  try {
    const extId = String(b.order_id ?? b.external_id ?? '').trim();
    if (!extId) return res.status(400).json({ ok: false, error: "order_id yo'q" });
    const m = mapMillenniumState(b.state_kind, b.state_id);
    if (!m.delivery) return res.status(200).json({ ok: true, ignored: true });

    const P = getPool();
    if (!P) return res.status(503).json({ ok: false, error: "DB yo'q" });
    // order_id bizning id ham, Millennium ID si ham bo'lishi mumkin — ikkalasi bilan qidiriladi
    const q = await P.query(
      `SELECT id, status, delivery_status FROM orders WHERE id::text = $1 OR delivery_external_id = $1 LIMIT 1`,
      [extId]);
    if (!q.rows.length) return res.status(404).json({ ok: false, error: 'Buyurtma topilmadi' });
    const row = q.rows[0];
    await applyMillenniumState(P, row, m, b);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('delivery webhook', e?.message);
    return res.status(500).json({ ok: false });
  }
};
