// Buyurtmalar guruhi: har bir buyurtma bitta Telegram guruhiga yuboriladi,
// xodim shu yerda "Tasdiqlash" tugmasini bosadi, xabar esa holatga qarab yangilanadi.
//
// Sozlama `settings` jadvalida:
//   orders_group_id    — guruh ID si (masalan -100...); bo'sh bo'lsa hech narsa yuborilmaydi
//   orders_group_since — shu vaqtdan keyingi buyurtmalar yuboriladi (eskilari emas)
//
// Holat admin panel, taksi yoki to'lov orqali ham o'zgaradi. Shuning uchun xabar
// har bir joydan alohida emas, bazadagi holat bilan solishtirib yangilanadi:
// orders.grp_key — guruhda ko'rinib turgan holat, KEY — hozirgi holat.
import { addrNoteFrom } from './_delivery.js';
import { BRANCHES } from './_fulfillment.js';
import { notifyAdmin } from './_notify.js';
import { changeOrderStatus } from './_order_status.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (s, n) => { const a = [...String(s ?? '')]; return a.length > n ? a.slice(0, n).join('') + '…' : a.join(''); };
const sum = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} so'm`;
const hhmm = (d) => new Date(d).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const KEY = `md5(concat_ws('|', COALESCE(o.status,'new'), COALESCE(o.status_note,'-'), COALESCE(o.payment_status,'-'),
  COALESCE(o.coins_used,0), COALESCE(o.confirmed_by,'-')))`;

let ensured;
const ensure = (P) => (ensured ||= P.query(
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmed_by text;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS coins_used int DEFAULT 0;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS grp_chat text;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS grp_msg_id bigint;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS grp_key text;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS grp_try_at timestamptz;
   CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);`
).catch((e) => { ensured = undefined; throw e; }));

async function readGroup(P) {
  const r = await P.query("SELECT key, value FROM settings WHERE key IN ('orders_group_id','orders_group_since')");
  const m = Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
  const id = String(m.orders_group_id || '').trim();
  return /^-\d+$/.test(id) ? { id, since: m.orders_group_since || null } : null;
}

async function tg(method, body) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    return (await r.json().catch(() => null)) || { ok: false, description: `HTTP ${r.status}` };
  } catch (e) { return { ok: false, description: e?.message || 'network' }; }
}

const HEAD = {
  new: '🆕 YANGI BUYURTMA', confirmed: '✅ TASDIQLANDI', cooking: '👨‍🍳 TAYYORLANMOQDA',
  delivering: "🚕 YO'LDA", done: '🏁 YAKUNLANDI', cancelled: '❌ BEKOR QILINDI',
};

/* Buyurtma matni. Taom nomi menyudan olinadi (mijoz yuborgan nomga ishonilmaydi). */
export function groupText(o, names = {}) {
  const st = o.status || 'new';
  const items = Array.isArray(o.items) ? o.items : [];
  const total = Number(o.grand_total ?? o.total) || 0;
  const coins = Number(o.coins_used) || 0;
  const pickup = o.delivery_type === 'pickup' || o.delivery_type === 'Olib ketish';
  const branch = BRANCHES.find((b) => b.id === o.branch)?.name.uz || o.branch;
  const L = [`<b>${HEAD[st] || esc(st)} · #${o.id}</b>`, `🕒 ${hhmm(o.created_at)}`, ''];
  L.push(`👤 ${esc(cut(o.name, 80))}`, `📞 ${esc(o.phone)}`);
  if (o.other_name || o.other_phone) L.push(`🎁 Oluvchi: ${esc(cut(o.other_name, 80))} ${esc(o.other_phone)}`);
  if (pickup) {
    L.push(`🏪 Olib ketish: ${esc(branch || '—')}`, `⏰ ${esc(o.delivery_time || 'imkon qadar tez')}`);
  } else {
    L.push(`🛵 Yetkazish: ${esc(cut(o.address || '—', 300))}`);
    const n = addrNoteFrom(o.addr_details);
    if (n) L.push(`   ${esc(cut(n, 500))}`);
    if (o.lat != null && o.lon != null) L.push(`📍 <a href="https://maps.google.com/?q=${Number(o.lat)},${Number(o.lon)}">Xaritada ochish</a>`);
    if (branch) L.push(`🏪 ${esc(branch)}`);
  }
  L.push('');
  /* Telegram xabari 4096 belgidan oshmasin: juda uzun ro'yxat qisqartiriladi */
  let used = 0, shown = 0;
  for (const i of items) {
    const mods = (Array.isArray(i.mods) ? i.mods : []).map((m) => `${names['mod:' + m.option_id] || '?'}${m.q > 1 ? ` ×${m.q}` : ''}`).join(', ');
    const line = `• ${cut(names[i.id] || i.title || i.id, 90)} × ${Number(i.q) || 1}${mods ? ` (${cut(mods, 120)})` : ''}`;
    if (used + line.length > 1800) break;
    used += line.length; shown += 1; L.push(esc(line));
  }
  if (shown < items.length) L.push(`… va yana ${items.length - shown} ta (admin panelda)`);
  if (o.note) L.push('', `💬 ${esc(cut(o.note, 500))}`);
  L.push('');
  if (Number(o.discount) > 0) L.push(`🏷 Chegirma: −${sum(o.discount)}${o.promo_code ? ` (${esc(o.promo_code)})` : ''}`);
  if (Number(o.delivery_fee) > 0) L.push(`🚕 Yetkazish narxi: ${sum(o.delivery_fee)}`);
  if (coins > 0) L.push(`🪙 Coin: −${sum(coins)}`);
  L.push(`💰 <b>To'lanadi: ${sum(Math.max(0, total - coins))}</b>`);
  const paid = { paid: "to'langan ✅", refunded: 'pul qaytarilgan', failed: "to'lov o'tmadi" }[o.payment_status] || "hali to'lanmagan";
  L.push(o.payment === 'online' ? `💳 Onlayn — ${paid}`
    : o.payment === 'cash' ? `💵 Naqd${Number(o.change_amount) > 0 ? `, qaytim: ${sum(o.change_amount)}` : ''}` : "💳 Kartaga o'tkazish");
  if (o.confirmed_by) L.push('', `✅ Tasdiqladi: ${esc(cut(o.confirmed_by, 80))}`);
  if (st === 'cancelled' && o.status_note) L.push('', `Sabab: ${esc(cut(o.status_note, 300))}`);
  return L.join('\n');
}

let lastAlert = 0;
function alertOnce(text) {
  console.error('order group:', text);
  if (Date.now() - lastAlert < 3600e3) return;
  lastAlert = Date.now();
  void notifyAdmin(`⚠️ Buyurtmalar guruhiga xabar yuborilmadi: ${text}`).catch(() => {});
}

/* onlyId berilsa faqat o'sha buyurtma yangilanadi (tugma bosilganda darhol). */
export async function syncOrderGroup(P, onlyId = null) {
  if (!P || !process.env.BOT_TOKEN) return;
  await ensure(P);
  const g = await readGroup(P);
  if (!g) return;
  /* To'lanmagan onlayn buyurtma oshxonaga ham ketmaydi — guruhga ham yuborilmaydi. */
  const due = await P.query(
    `SELECT o.*, ${KEY} AS now_key FROM orders o
      WHERE ($1::bigint IS NULL OR o.id = $1)
        AND o.created_at > now() - interval '3 days'
        AND (o.grp_try_at IS NULL OR o.grp_try_at < now() - interval '40 seconds')
        AND ((o.grp_msg_id IS NOT NULL AND o.grp_key IS DISTINCT FROM ${KEY})
          OR (o.grp_msg_id IS NULL AND o.created_at >= COALESCE($2::timestamptz, now())
              AND o.created_at < now() - interval '2 seconds'
              AND (o.payment IS DISTINCT FROM 'online' OR o.payment_status IN ('paid','refunded')
                   OR COALESCE(o.grand_total, o.total, 0) - COALESCE(o.coins_used, 0) <= 0
                   OR COALESCE(o.status,'new') NOT IN ('new','cancelled'))))
      ORDER BY o.id LIMIT 10`, [onlyId, g.since]);
  for (const o of due.rows) {
    /* Band qilish: deploy paytida ikki server birga ishlasa ham xabar bitta bo'ladi. */
    const claim = await P.query(
      `UPDATE orders SET grp_try_at = now() WHERE id = $1 AND grp_msg_id IS NOT DISTINCT FROM $2
          AND (grp_try_at IS NULL OR grp_try_at < now() - interval '40 seconds')`, [o.id, o.grp_msg_id]);
    if (!claim.rowCount) continue;
    const items = Array.isArray(o.items) ? o.items : [];
    const names = {};
    try {
      const a = await P.query('SELECT id, COALESCE(name_uz, t_uz, t_ru) AS n FROM menu_items WHERE id = ANY($1)', [items.map((i) => String(i.id))]);
      for (const r of a.rows) if (r.n) names[r.id] = r.n;
      const mods = items.flatMap((i) => (Array.isArray(i.mods) ? i.mods : []).map((m) => String(m.option_id)));
      if (mods.length) {
        const b = await P.query('SELECT id, name FROM menu_mod_options WHERE id = ANY($1)', [mods]);
        for (const r of b.rows) names['mod:' + r.id] = r.name;
      }
    } catch (e) { console.error('order group names', e?.message); }
    const msg = {
      chat_id: o.grp_chat || g.id, text: groupText(o, names), parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: (o.status || 'new') === 'new' ? [[{ text: '✅ Tasdiqlash', callback_data: `ord:ok:${o.id}` }]] : [] },
    };
    if (o.grp_msg_id) {
      const r = await tg('editMessageText', { ...msg, message_id: Number(o.grp_msg_id) });
      /* O'zgarmagan, o'chirilgan yoki eskirgan xabar: qayta urinishdan foyda yo'q */
      const gone = /not modified|message to edit not found|can't be edited|MESSAGE_ID_INVALID|upgraded to a supergroup/i.test(r.description || '');
      if (r.ok || gone) await P.query('UPDATE orders SET grp_key = $2, grp_try_at = NULL WHERE id = $1', [o.id, o.now_key]);
      else alertOnce(`#${o.id}: ${r.description}`);
      continue;
    }
    let r = await tg('sendMessage', msg);
    const moved = r.parameters?.migrate_to_chat_id;
    if (moved) {
      /* Guruh superguruhga aylansa Telegram ID ni almashtiradi — yangisi saqlanadi */
      g.id = String(moved);
      await P.query("UPDATE settings SET value = $1 WHERE key = 'orders_group_id'", [g.id]);
      r = await tg('sendMessage', { ...msg, chat_id: g.id });
    }
    if (r.ok && r.result?.message_id) {
      await P.query('UPDATE orders SET grp_chat = $2, grp_msg_id = $3, grp_key = $4, grp_try_at = NULL WHERE id = $1',
        [o.id, g.id, r.result.message_id, o.now_key]);
    } else alertOnce(`#${o.id}: ${r.description}`);
  }
}

/* "Tasdiqlash" tugmasi. Faqat sozlangan guruhdan qabul qilinadi: guruh a'zosi
   bo'lish — ruxsat; xabar boshqa chatga uzatilsa tugma ishlamaydi. */
export async function handleGroupConfirm(P, cq, id) {
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: cq.id, text });
  if (!P) return answer("Baza bilan aloqa yo'q");
  await ensure(P);
  const g = await readGroup(P);
  const chat = String(cq.message?.chat?.id ?? '');
  const o = (await P.query('SELECT status, grp_chat FROM orders WHERE id = $1', [id])).rows[0];
  if (!g || !o || !chat || (chat !== g.id && chat !== o.grp_chat)) return answer('Ruxsat yoʻq');
  if ((o.status || 'new') !== 'new') {
    await answer(o.status === 'cancelled' ? `#${id} bekor qilingan` : `#${id} allaqachon tasdiqlangan`);
    return syncOrderGroup(P, id);
  }
  const f = cq.from || {};
  const who = [f.first_name, f.last_name].filter(Boolean).join(' ') || String(f.id);
  void answer(`#${id} tasdiqlanmoqda…`);
  /* Taksi chaqirish bir necha soniya olishi mumkin — xabar uni kutmaydi (5 soniyalik yangilash) */
  const r = await changeOrderStatus(P, id, 'confirmed', { by: f.username ? `${who} (@${f.username})` : who });
  if (!r.ok) console.error('group confirm', id, r.error);
  return syncOrderGroup(P, id);
}
