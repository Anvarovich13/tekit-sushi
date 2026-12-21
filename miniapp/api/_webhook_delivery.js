import { getPool } from './_db.js';
import { cors } from './_verify.js';
import { checkDeliveryWebhookSecret } from './_delivery.js';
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
function mapMillenniumState(kind, stateId) {
  const k = String(kind || '').toLowerCase();
  const has = (...ws) => ws.some((s) => k.includes(s));
  if (has('aborted', 'cancel', 'отмен', 'отказ')) return { delivery: 'cancelled', order: 'cancelled' };
  if (has('done', 'executed', 'выполнен')) return { delivery: 'done', order: 'done' };
  if (has('handed', 'передан', 'расчет')) return { delivery: 'handed', order: null }; // mijozga topshirildi
  if (has('arriv', 'at_place', 'на месте', 'на адресе')) return { delivery: 'at_place', order: 'delivering' };
  if (has('in_car', 'in car', 'машине', 'delivering', 'пути')) return { delivery: 'delivering', order: 'delivering' };
  if (has('assign', 'courier', 'принял', 'driver_confirmed')) return { delivery: 'assigned', order: 'delivering' };
  if (has('new', 'created')) return { delivery: 'new', order: null };
  return { delivery: k || (stateId != null ? `state_${stateId}` : null), order: null };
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
    // yakunlangan buyurtmani eskirgan callback bilan qayta ochmaymiz
    if (TERMINAL.includes(row.status) && m.order !== row.status)
      return res.status(200).json({ ok: true, already: true });
    if (TERMINAL.includes(String(row.delivery_status || '')) && !TERMINAL.includes(m.delivery))
      return res.status(200).json({ ok: true, already: true });

    await P.query(
      `UPDATE orders SET delivery_status = $2, status = COALESCE($3, status),
              status_at = now(), delivery_data = $4::jsonb
         WHERE id = $1`,
      [row.id, m.delivery, m.order, JSON.stringify(b)]);
    // Coinlar va fikr-mulohaza: coinlar tasdiqlangach qo'shiladi ('delivering'
    // ham hisobga oladi), done — baholash so'rovi; cancelled — ishlatilgan
    // coinlar qaytariladi, yig'ilganlari yechiladi (bir martalik qo'riq).
    try {
      if (m.order === 'done') void onOrderDone(P, row.id).catch((ce) => console.error('order lifecycle', ce?.message));
      if (m.order === 'delivering') void earnOrderCoins(P, row.id).catch((ce) => console.error('order lifecycle', ce?.message));
      if (m.order === 'cancelled') void onOrderCancelled(P, row.id).catch((ce) => console.error('order lifecycle', ce?.message));
    } catch {}
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('delivery webhook', e?.message);
    return res.status(500).json({ ok: false });
  }
};
