// Buyurtma holatini o'zgartirish: admin panel va Telegram guruhidagi tugma
// AYNAN shu funksiyadan foydalanadi (taksi, mijozga xabar, coinlar bir xil ishlaydi).
import { createDelivery, cancelDelivery, addrNoteFrom, saveTaxiError } from './_delivery.js';
import { notifyUser } from './_notify.js';
import { onOrderDone, onOrderCancelled, earnOrderCoins, COIN_RATE } from './_coins.js';

const ALLOWED_TRANSITIONS = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['delivering', 'cancelled'],
  delivering: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

let ensured;
const ensureCol = (P) => (ensured ||= P.query('ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_by text')
  .catch((e) => { ensured = undefined; throw e; }));

export async function changeOrderStatus(P, id, st, { note = null, by = null } = {}) {
  if (!ALLOWED_TRANSITIONS[st]) return { ok: false, code: 400, error: 'status' };
  await ensureCol(P);
  const cur = await P.query('SELECT status FROM orders WHERE id = $1', [id]);
  if (!cur.rows.length) return { ok: false, code: 404, error: 'topilmadi' };
  const from = cur.rows[0].status || 'new';
  if (st !== from && !(ALLOWED_TRANSITIONS[from] || []).includes(st))
    return { ok: false, code: 400, error: `o'tish mumkin emas: ${from} → ${st}` };
  /* Holat o'qilgandan beri o'zgargan bo'lsa yozilmaydi: ikki xodim bir vaqtda
     bossa taksi ham, mijozga xabar ham faqat bir marta ketadi. */
  const r = await P.query(
    `UPDATE orders SET status = $1, status_note = $2, status_at = now(),
            confirmed_by = CASE WHEN $1 = 'confirmed' AND $4 <> 'confirmed' THEN $5 ELSE confirmed_by END
      WHERE id = $3 AND COALESCE(status, 'new') = $4
      RETURNING id, status, payment, change_amount, delivery_provider`,
    [st, note, id, from, by]);
  if (!r.rows.length) return { ok: false, code: 409, error: "buyurtma holati hozirgina o'zgardi" };
  // Yetkazib berish provideri: tashqi API ulangan bo'lsa tasdiqlangach kuryer so'raladi
  const prov = (process.env.DELIVERY_PROVIDER || 'own').trim().toLowerCase();
  if (st === 'confirmed' && prov !== 'own') {
    try {
      /* Faqat yetkazib berish va hali taksisi yo'q buyurtma: olib ketishga taksi
         kerak emas, chaqirilgani ustiga ikkinchisi ham chaqirilmasin. */
      const orow = (await P.query(
        `SELECT id, name, phone, address, note, total, status_note, to_jsonb(orders)->'addr_details' AS addr_details
           FROM orders WHERE id=$1 AND delivery_type='delivery' AND COALESCE(delivery_external_id,'') = ''`, [id])).rows[0];
      if (orow) {
        orow.addr_note = addrNoteFrom(orow.addr_details);
        const d = await createDelivery(orow);
        if (d.external_id) {
          await P.query(
            `UPDATE orders SET delivery_external_id=$1, delivery_status=$2,
                    delivery_data = (COALESCE(delivery_data,'{}'::jsonb) - 'taxi_error' - 'taxi_error_at') || $4::jsonb WHERE id=$3`,
            [String(d.external_id), d.status, id, JSON.stringify({ taxi_at: new Date().toISOString() })]);
        } else if (d.provider === 'millennium') {
          /* Chaqirilmadi: navbat (server/index.js) yana 5 marta urinadi,
             baribir bo'lmasa sababi bilan adminga xabar ketadi. */
          await saveTaxiError(id, d);
          await P.query(
            `UPDATE orders SET delivery_status=NULL, taxi_attempts=0, dispatch_at=now() + interval '30 seconds' WHERE id=$1`, [id]);
        } else if (d.provider !== 'own') {
          await P.query('UPDATE orders SET delivery_status=$1 WHERE id=$2', [d.status, id]);
        }
      }
    } catch (de) { console.error('delivery dispatch', de?.message); }
  }
  // Bekor qilinsa: Millennium'ga ham bekor xabari (change_order_state, state 34)
  if (st === 'cancelled' && prov === 'millennium') {
    try { await cancelDelivery(id); } catch (ce) { console.error('delivery cancel', ce?.message); }
  }
  // Mijozga Telegram xabari (bepul)
  try {
    const u = (await P.query('SELECT tg_user_id, grand_total FROM orders WHERE id=$1', [id])).rows[0];
    /* Coin xabari: coinlar buyurtma tasdiqlanganda qo'shiladi — earnOrderCoins bilan
       bir xil formula, shuning uchun xabarda aynan shu summa ko'rinadi. */
    const earn = Math.max(0, Math.floor(Number(u?.grand_total || 0) * COIN_RATE));
    const coinMsg = earn > 0 ? `\n\n\uD83E\uDE99 Sizga <b>+${earn.toLocaleString('ru-RU')}</b> coin qo\u02bbshildi \u2014 keyingi buyurtmada ishlatasiz!` : '';
    const msgs = {
      confirmed: `<b>Buyurtma #${id} tayyorlanmoqda</b> \u2764\uFE0F\nSushichimiz ishga tushdi, taxminan 45-60 daqiqada yetib boradi.${coinMsg}`,
      delivering: `<b>Buyurtma #${id} yo\u02bblda</b> \ud83d\ude9a\nKuryer yetib borishiga oz qoldi.`,
      /* 'done' xabari onOrderDone ichida yuboriladi: yetkazildi + coin
         qo'shildi + baholash so'rovi bitta xabarda (faqat bir marta). */
      done: null,
      cancelled: note ? `Buyurtma #${id} bekor qilindi. Sabab: ${note}` : `Buyurtma #${id} bekor qilindi.`,
    };
    if (u?.tg_user_id && msgs[st]) void notifyUser(u.tg_user_id, msgs[st]).catch(() => {});
  } catch (ne) { console.error('notify', ne?.message); }
  // Coinlar va fikr-mulohaza: coinlar buyurtma TASDIQLANGANDA qo'shiladi
  // ('confirmed'/'delivering'), done — baholash so'rovi; cancelled —
  // ishlatilgan coinlar qaytariladi, yig'ilganlari yechiladi
  // (har biri bir marta bajariladi).
  try {
    if (st === 'done') void onOrderDone(P, id);
    if (st === 'confirmed' || st === 'delivering') void earnOrderCoins(P, id);
    if (st === 'cancelled') void onOrderCancelled(P, id);
  } catch (ce) { console.error('order lifecycle', ce?.message); }
  return { ok: true, order: r.rows[0] };
}
