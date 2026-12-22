/* Millennium (Taxi-Master) buyurtma holati pollingi.
   Docs (help.taximaster.ru, TM_API bo'limi): CommonAPI'da webhook/callback
   YO'Q — holat o'zgarishini bilishning yagona hujjatlashtirilgan yo'li
   get_order_state so'rovini takrorlash. Live test 2026-12-22 (app container):
   get_order_state bizning API user uchun ishlaydi (code 0), get_order_states_list
   va get_current_orders esa code 14 "Request is unavailable for user".
   Docs'dagi state_kind qiymatlari: new_order, driver_assigned, car_at_place,
   client_inside (kuryerda/yo'lda), finished (kuryer yetkazdi — "I have
   delivered"), aborted (bekor qilingan). 'finished' bo'lganda buyurtma
   'done'ga o'tadi va mijozga yetkazildi xabari + coin + baholash so'rovi
   ketadi (onOrderDone); 'aborted' bo'lsa bekor qilinadi (coinlar qaytariladi).
   Webhook (api/_webhook_delivery.js) ham shu mantiqda ishlaydi — polling
   webhook kelmagan holatlar uchun zaxira. */
import { getPool } from './_db.js';
import { getDeliveryState } from './_delivery.js';
import { applyMillenniumState, mapMillenniumState } from './_webhook_delivery.js';

export async function pollDeliveryStates() {
  const P = getPool();
  if (!P) return { polled: 0, out: [] };
  /* Faqat faol taksi buyurtmalari: yakunlangan/bekor qilinganlarga tegmaymiz.
     24 soat chegarasi — server uxlab qolganda eskirgan yozuvlarni chimchilamaslik
     uchun (masalan, uzoq kutgan bekor holatlari). */
  const q = await P.query(
    `SELECT id, status, delivery_status, delivery_external_id, delivery_provider, delivery_data FROM orders
      WHERE delivery_provider = 'millennium'
        AND delivery_external_id IS NOT NULL AND delivery_external_id <> ''
        AND COALESCE(delivery_status,'') NOT IN ('done','cancelled')
        AND status IN ('confirmed','cooking','delivering')
        AND created_at > now() - interval '24 hours'
      ORDER BY id LIMIT 20`);
  const out = [];
  for (const row of q.rows) {
    try {
      const r = await getDeliveryState(row.delivery_external_id);
      if (!r.ok || !r.state) {
        /* 100 = hujjatdagi "buyurtma topilmadi": TM tomonida yopilgan, lekin
           bizda hali yakunlanmagan — qo'lda tegmaymiz, logga yozamiz. */
        console.error('delivery state poll', row.id, 'code', r.code);
        out.push({ id: row.id, code: r.code, skipped: true });
        continue;
      }
      const m = mapMillenniumState(r.state.state_kind, r.state.state_id);
      if (!m.delivery) continue;
      // Holat o'zgarmagan bo'lsa DB'ni bekorga yangilamaymiz (keraksiz churn)
      if (m.delivery === String(row.delivery_status || '')) {
        out.push({ id: row.id, kind: r.state.state_kind, same: true });
        continue;
      }
      const res = await applyMillenniumState(P, row, m, r.state);
      out.push({ id: row.id, kind: r.state.state_kind, ...res });
    } catch (e) {
      console.error('delivery state poll', row.id, e?.message);
    }
  }
  return { polled: q.rows.length, out };
}
