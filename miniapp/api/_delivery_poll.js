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
import { applyMillenniumState, mapMillenniumState, reorderAbortedTaxi } from './_webhook_delivery.js';
import { notifyAdmin } from './_notify.js';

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

/* Kuryer topilmadi kuzatuvi (no-driver watchdog).
   Taksi chaqirilgan, lekin holat hali 'new' (hech kim qabul qilmagan) bo'lib tursa:
   - MILLENNIUM_NO_DRIVER_NOTIFY_MIN (default 10) daqiqada adminga Telegram xabari
     ketadi (bir marta: delivery_data.no_driver_notified_at bilan belgilanadi) va
     admin panel "Kuryer kuzatuvi" sahifasida ko'rinadi;
   - MILLENNIUM_NO_DRIVER_REORDER_MIN (default 15) daqiqada taksi AVTOMATIK qayta
     chaqiriladi (reorderAbortedTaxi: reorders limiti MILLENNIUM_MAX_REORDERS,
     chaqirib bo'lmasa buyurtma bekor qilinadi).
   Vaqt: taksi yaratilgan vaqt delivery_data.taxi_at (dispatch va reorder yozadi);
   eski yozuvlar uchun status_at/dispatch_at/created_at zaxira. server/index.js
   holat pollingi bilan bir xil oraliqda (30 s) chaqiradi. */
export async function noDriverWatchdog() {
  const P = getPool();
  if (!P) return { checked: 0, out: [] };
  const notifyMin = Math.max(0, Number(process.env.MILLENNIUM_NO_DRIVER_NOTIFY_MIN ?? 10));
  const reorderMin = Math.max(0, Number(process.env.MILLENNIUM_NO_DRIVER_REORDER_MIN ?? 15));
  if (!notifyMin && !reorderMin) return { checked: 0, out: [] };
  /* DB'da oldindan eng erta chegara bilan filtrlanadi (har 30 sda arzon so'rov). */
  const earliest = Math.min(notifyMin || reorderMin, reorderMin || notifyMin);
  const q = await P.query(
    `SELECT id, status, delivery_status, delivery_external_id, delivery_data,
            status_at, dispatch_at, created_at FROM orders
      WHERE delivery_provider = 'millennium'
        AND delivery_external_id IS NOT NULL AND delivery_external_id <> ''
        AND delivery_status = 'new'
        AND status IN ('confirmed','cooking','delivering')
        AND created_at > now() - interval '24 hours'
        AND COALESCE(status_at, dispatch_at, created_at) < now() - make_interval(mins => $1::int)
      ORDER BY id LIMIT 10`, [earliest]);
  const out = [];
  for (const row of q.rows) {
    try {
      const data = (row.delivery_data && typeof row.delivery_data === 'object') ? row.delivery_data : {};
      const t = data.taxi_at ? new Date(data.taxi_at) : new Date(row.status_at || row.dispatch_at || row.created_at);
      if (isNaN(t.getTime())) continue;
      const ageMin = (Date.now() - t.getTime()) / 60000;
      /* Birinchi ko'rilishda taxi_at bazaga yoziladi — keyingi o'lchov barqaror bo'ladi
         (holat pollingi status_at'ni qayta yozmasligi uchun ham bu ishonchli manba). */
      if (!data.taxi_at) {
        await P.query(`UPDATE orders SET delivery_data = COALESCE(delivery_data,'{}'::jsonb) || $2::jsonb WHERE id = $1`,
          [row.id, JSON.stringify({ taxi_at: t.toISOString() })]).catch(() => {});
      }
      if (reorderMin > 0 && ageMin >= reorderMin) {
        /* 15 daqiqa: avtomatik qayta chaqirish. Race-qo'riq va limit reorderAbortedTaxi
           ichida (delivery_status='new' sharti bilan "egallanadi"). */
        const r = await reorderAbortedTaxi(P, row,
          { state_kind: 'no_driver_timeout', timeout_minutes: Math.round(ageMin) }, 'no_driver');
        out.push({ id: row.id, action: 'auto_reorder', ...r });
        continue;
      }
      if (notifyMin > 0 && ageMin >= notifyMin && !data.no_driver_notified_at) {
        await notifyAdmin(`\u23F0 Buyurtma #${row.id}: kuryer hali topilmadi (${Math.round(ageMin)} daqiqa).` +
          (reorderMin > 0
            ? ` ${reorderMin} daqiqadan keyin taksi avtomatik qayta chaqiriladi. Admin panel: Kuryer kuzatuvi.`
            : ' Admin panelda tekshiring.'));
        await P.query(`UPDATE orders SET delivery_data = COALESCE(delivery_data,'{}'::jsonb) || $2::jsonb WHERE id = $1`,
          [row.id, JSON.stringify({ no_driver_notified_at: new Date().toISOString() })]);
        out.push({ id: row.id, action: 'notified', age_min: Math.round(ageMin) });
      }
    } catch (e) {
      console.error('no-driver watchdog', row.id, e?.message);
    }
  }
  return { checked: q.rows.length, out };
}
