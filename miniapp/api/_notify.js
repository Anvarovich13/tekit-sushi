import { report } from './_alerts.js';

// Mijozga Telegram xabari (bepul, SMS o'rniga asosiy kanal)
export async function notifyUser(tgUserId, text) {
  const token = process.env.BOT_TOKEN;
  if (!token || !tgUserId) return { sent: false };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: tgUserId, text, parse_mode: 'HTML' }),
    });
    /* Mijoz botni bloklagan yoki hech ochmagan bo'lsa — bu xato emas */
    if (!r.ok && r.status !== 403) {
      const d = (await r.json().catch(() => null))?.description || `HTTP ${r.status}`;
      if (!/chat not found/i.test(d)) console.error('notifyUser telegram:', d);
    }
    return { sent: r.ok };
  } catch (e) {
    console.error('notifyUser', e?.message);
    return { sent: false };
  }
}

// Adminga Telegram xabari. ADMIN_TELEGRAM_CHAT_ID: vergul bilan bir nechta chat id
// berilishi mumkin (masalan, egalarga). O'zgaruvchi yo'q bo'lsa xabar JIM yo'qolmasin
// deb server logiga ham yoziladi — keyin admin panelda bildirishnoma qo'shish uchun
// asos bo'lib turadi.
export async function notifyAdmin(text) {
  report({ kind: 'alert', text }); // muammolar guruhiga ham
  const token = process.env.BOT_TOKEN;
  const ids = String(process.env.ADMIN_TELEGRAM_CHAT_ID || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!token || !ids.length) {
    console.error('notifyAdmin (ADMIN_TELEGRAM_CHAT_ID yo\u2018q):', text);
    return { sent: false };
  }
  let sent = false;
  for (const chat_id of ids) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id, text }),
      });
      sent = sent || r.ok;
    } catch (e) { console.error('notifyAdmin', chat_id, e?.message); }
  }
  return { sent };
}
