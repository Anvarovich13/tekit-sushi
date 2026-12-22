import { getPool } from './_db.js';
import { cors } from './_verify.js';
import { checkMulticardSign, checkPaymentWebhookSecret, multicardEnabled } from './_payment.js';
import { createDelivery, scheduleDelivery, addrNoteFrom } from './_delivery.js';
import { createIikoOrder } from './_iiko.js';

// Multicard holatlari: draft | progress | hold | success | error | revert
const LEGACY = {
  paid: 'success', success: 'success', completed: 'success',
  failed: 'error', error: 'error',
  revert: 'revert', refunded: 'revert',
};

// Faqat qat'iy JSON: tashqi so'rov tanasi hech qachon kod sifatida bajarilmaydi.
function safeParse(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

export const paymentHandler = async (req, res) => {
  cors(res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });

  const raw = typeof req.body === 'string' ? req.body : null;
  const b = raw ? safeParse(raw) : (req.body || {});
  if (!b || typeof b !== 'object') return res.status(400).json({ success: false, message: 'bad body' });

  // Multicard imzosi faqat provayder haqiqatan yoqilganda qabul qilinadi
  const mcConfigured = multicardEnabled();
  let verified = false;
  if (mcConfigured && checkMulticardSign(b)) verified = true;
  else if (checkPaymentWebhookSecret(req.headers['x-webhook-secret'] || req.body?.secret)) verified = true;
  if (!verified) {
    console.error('payment webhook rejected', JSON.stringify({ uuid: b.uuid, invoice_id: b.invoice_id, status: b.status }).slice(0, 200));
    return res.status(403).json({ success: false, message: 'Bad sign' });
  }

  const st = b.status == null ? 'success' : (LEGACY[String(b.status)] || String(b.status));
  // draft/progress: hali to'lov yakunlanmadi, success qaytaramiz va webhook holatini kutamiz
  // hold: pul kartada band qilingan, hali yechilmagan — to'langan deb belgilanmaydi
  if (st === 'draft' || st === 'progress' || st === 'hold') return res.status(200).json({ success: true });

  // buyurtma: invoice_id = bizning order id, uuid = Multicard tranzaksiya id
  const orderId = b.invoice_id || b.order_id || b.external_id || null;
  let order = null;
  if (orderId) {
    const q = await getPool().query(
      `SELECT id, total, grand_total, delivery_type, delivery_status, payment_status, address, name, phone, note, branch, items, promo_code, discount, addr_details, iiko_order_id
       FROM orders WHERE id=$1`, [String(orderId)]
    );
    if (q.rows.length) order = q.rows[0];
  }
  if (!order && b.uuid) {
    const q = await getPool().query(
      `SELECT id, total, grand_total, delivery_type, delivery_status, payment_status, address, name, phone, note, branch, items, promo_code, discount, addr_details, iiko_order_id
       FROM orders WHERE payment_external_id=$1`, [String(b.uuid)]
    );
    if (q.rows.length) order = q.rows[0];
  }
  if (!order) {
    // invoys bizda yo'q: pul mijozga qaytishi uchun success:false
    console.error('payment webhook: order not found', { invoice_id: b.invoice_id, uuid: b.uuid });
    return res.status(200).json({ success: false, message: 'Invoice topilmadi' });
  }

  const amt = Number(b.amount) || 0;
  const total = Number(order.grand_total ?? order.total) || 0;

  if (st === 'success') {
    // summa tekshiruvi: mos kelmasa pul mijozga qaytariladi
    // Multicard amount tiyin yuboradi (ba'zan so'm): so'm yoki tiyin/100 mosligini qabul qilamiz
    const amtOk = !total || Math.abs(amt - total) <= 1 || Math.abs(amt - total * 100) <= 100;
    if (!amtOk) {
      console.error('payment webhook amount mismatch', { orderId: order.id, amt, total });
      return res.status(200).json({ success: false, message: 'Summa mos emas' });
    }
    // idempotentlik: allaqachon to'langan bo'lsa ham success qaytaramiz
    if (order.payment_status === 'paid') return res.status(200).json({ success: true, message: 'already paid' });
    await getPool().query(
      `UPDATE orders SET payment_status='paid', paid_at=now(),
              payment_external_id=COALESCE(payment_external_id,$2),
              payment_url=COALESCE(payment_url,$3)
       WHERE id=$1 AND payment_status <> 'paid'`,
      [String(order.id), b.uuid ? String(b.uuid) : null, b.receipt_url ? String(b.receipt_url) : null]
    );
    // To'lovdan keyin taksi avtomatik chaqiriladi (onlayn to'lovda buyurtma paytdan keyin yuboriladi)
    if (order.delivery_type === 'delivery' && !order.delivery_status) {
      try {
        const d = await scheduleDelivery({
          id: order.id, address: order.address, phone: order.phone,
          name: order.name, note: order.note, total,
        });
        if (d.provider !== 'own' && d.external_id) {
          await getPool().query('UPDATE orders SET delivery_external_id=$1, delivery_status=$2 WHERE id=$3', [String(d.external_id), d.status, order.id]);
        }
      } catch (de) { console.error('delivery after payment', de?.message); }
    }
    /* Oshxona (iiko): onlayn to'lovda buyurtma faqat to'lov tasdiqlanganda
       oshxonaga yuboriladi — order.js onlaynda iiko'ni ataylab kutib turadi
       (to'lanmagan buyurtma oshxonaga tushmaydi). iiko_order_id bilan
       qo'riqlanadi: webhook ikki marta kelsa ikkinchi marta yuborilmaydi. */
    if (!order.iiko_order_id) {
      try {
        let items = [];
        try { items = typeof order.items === 'string' ? JSON.parse(order.items) : (order.items || []); } catch { items = []; }
        let addrDetails = null;
        try { addrDetails = order.addr_details ? (typeof order.addr_details === 'string' ? JSON.parse(order.addr_details) : order.addr_details) : null; } catch { addrDetails = null; }
        const iiko = await createIikoOrder(getPool(), {
          id: order.id, address: order.address || null, branch: order.branch || null,
          phone: order.phone, name: order.name, note: order.note || null, items,
          total: Number(order.total) || 0, grand_total: total, delivery_type: order.delivery_type,
          promo_code: order.promo_code || null, discount: order.discount || null,
          addr_note: addrNoteFrom(addrDetails), addr_details: addrDetails,
        });
        if (iiko && iiko.iikoId) {
          await getPool().query('UPDATE orders SET iiko_order_id=$1, iiko_error=NULL WHERE id=$2', [String(iiko.iikoId), String(order.id)]);
        } else if (iiko && iiko.error) {
          console.error('iiko after payment', iiko.error);
          await getPool().query('UPDATE orders SET iiko_error=$1 WHERE id=$2', [String(iiko.error).slice(0, 300), String(order.id)]);
        }
      } catch (ie) { console.error('iiko after payment', ie?.message); }
    }
    return res.status(200).json({ success: true, message: 'ok' });
  }

  if (st === 'error') {
    if (order.payment_status !== 'paid') {
      await getPool().query(`UPDATE orders SET payment_status='failed' WHERE id=$1 AND payment_status <> 'paid'`, [String(order.id)]);
    }
    return res.status(200).json({ success: true });
  }

  if (st === 'revert') {
    // pul mijozga qaytarildi
    await getPool().query(`UPDATE orders SET payment_status='refunded' WHERE id=$1`, [String(order.id)]);
    return res.status(200).json({ success: true });
  }

  return res.status(200).json({ success: true });
};
