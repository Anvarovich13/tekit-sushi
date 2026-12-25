import { getPool } from './_db.js';
import { ensureCoinsSchema, setFeedbackState, clearFeedbackState, getFeedbackState } from './_coins.js';
import { safeEqual, rateLimitKey } from './_verify.js';
import { handleGroupConfirm } from './_order_group.js';
// Foydalanuvchi ismi HTML xabar ichiga qo'yiladi: maxsus belgilar zararsizlantiriladi
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TOKEN = process.env.BOT_TOKEN || '';
const WEBAPP_URL = process.env.WEBAPP_URL || 'https://tekit.uz/';


const T = {
  uz: {
    hello: (n) => `👋 Assalomu alaykum, <b>${esc(n)}</b>!\n\n🐳 <b>Tekit Sushi</b>ga xush kelibsiz!\n\nAvval tilni tanlang 👇`,
    askLang: 'Tilni tanlang 👇',
    askContact: (n) => `📱 <b>${esc(n)}</b>, buyurtmani tez rasmiylashtirish uchun raqamingizni ulashing.\n\nBosing — raqamingizni o'zimiz olamiz, hech narsa yozib qolmaysiz 👇`,
    skip: 'Keyinroq 👋',
    contactBtn: '📱 Raqamni ulashish',
    welcome: () =>
      `🐳 <b>TEKIT SUSHI</b>ga xush kelibsiz!\n\n` +
      `🥢 Menyuda yangi pishirilgan rollar, setlar va ichimliklar bor.\n` +
      `🛵 Yetkazish: 30–45 daqiqa ichida, issiq va toza.\n\n` +
      `Yoqimli ishtaha! 🍣`,
    menuBtn: '🍱 Menyuni ochish',
    revInvite: '🙏 Salom! Taom qanday chiqdi? Pastdagi tugma bilan bir daqiqada fikr qoldiring.',
    revBtn: '⭐ Fikr qoldirish',
    revOpen: '🌐 Brauzerda ochish',
    gotContact: (n, p) => `✅ Rahmat, <b>${esc(n)}</b>! Raqamingiz: <b>${p}</b>\n\nEndi eng qiziq qism — taom tanlash! 👇`,
    noContact: "Mayli, raqamsiz ham buyurtma berasiz 🙂 Menyu tayyor!",
    adminPrompt: '🔐 Admin parolini /admin <parol> shaklida yuboring. Parolni yozgan xabaringiz darhol o\u02bbchiriladi.',
    adminOk: '🔓 Siz admin sifatida kirdingiz! Pastdagi tugma orqali panelni oching.',
    adminErr: '❌ Parol xato.',
    adminBtn: '🔓 Admin panel',
    delAsk1: "⚠️ Hisobingizni o'chirishni xohlaysizmi? Bu amalni qaytarib bo'lmaydi.",
    delAsk2: "⚠️ 1/2 — telefon raqamingiz va shaxsiy ma'lumotlaringiz bazadan butunlay o'chiriladi.",
    delAsk3: "⚠️ Oxirgi ogohlantirish: bundan keyin hisobingizni tiklab bo'lmaydi. Rosdan o'chirasizmi?",
    delBtn: "🗑 Ha, o'chirish",
    delGone: "✅ Hisobingiz o'chirildi. Qayta boshlash uchun /start yuboring.",
    fbAskComment: 'Rahmat! Izoh ham yozmoqchimisiz? Fikringiz bizga juda muhim.',
    fbWrite: 'Izoh yozish',
    fbSkip: "O'tkazib yuborish",
    fbCommentHint: 'Izohingizni yozing — nima yoqdi yoki nima yaxshilanishi mumkin?',
    fbSaved: 'Fikringiz uchun katta rahmat! Keyingi buyurtmada yana kutamiz.',
    fbAlready: 'Bu buyurtma allaqachon baholangan.',
  },
  ru: {
    hello: (n) => `👋 Здравствуйте, <b>${esc(n)}</b>!\n\nДобро пожаловать в <b>Tekit Sushi</b>!\n\nСначала выберите язык 👇`,
    askLang: 'Выберите язык 👇',
    askContact: (n) => `📱 <b>${esc(n)}</b>, чтобы оформить заказ быстро, поделитесь номером телефона.\n\nНажмите кнопку — номер возьмём сами, писать ничего не нужно 👇`,
    skip: 'Позже 👋',
    contactBtn: '📱 Поделиться номером',
    welcome: () =>
      `🐳 Добро пожаловать в <b>TEKIT SUSHI</b>!\n\n` +
      `🥢 В меню — свежие роллы, сеты и напитки.\n` +
      `🛵 Доставка: 30–45 минут, горячей и аккуратно.\n\n` +
      `Приятного аппетита! 🍣`,
    menuBtn: '🍱 Открыть меню',
    revInvite: '🙏 Привет! Как вам заказ? Оставьте отзыв за минуту по кнопке ниже.',
    revBtn: '⭐ Оставить отзыв',
    revOpen: '🌐 Открыть в браузере',
    gotContact: (n, p) => `✅ Спасибо, <b>${esc(n)}</b>! Ваш номер: <b>${p}</b>\n\nТеперь самое вкусное — выбор блюд! 👇`,
    noContact: 'Хорошо, закажем и без номера 🙂 Меню готово!',
    adminPrompt: '🔐 Отправьте пароль админа в формате /admin <пароль>. Ваше сообщение с паролём сразу удалится.',
    adminOk: '🔓 Вы вошли как администратор! Откройте панель кнопкой ниже.',
    adminErr: '❌ Неверный пароль.',
    adminBtn: '🔓 Админ панель',
    delAsk1: '⚠️ Удалить ваш аккаунт? Это действие необратимо.',
    delAsk2: '⚠️ 1/2 — ваш номер телефона и личные данные будут полностью удалены из базы.',
    delAsk3: '⚠️ Последнее предупреждение: после этого восстановить аккаунт будет нельзя. Удаляем?',
    delBtn: '🗑 Да, удалить',
    delGone: '✅ Ваш аккаунт удалён. Чтобы начать заново, отправьте /start.',
    fbAskComment: 'Спасибо! Хотите оставить комментарий? Ваше мнение очень важно для нас.',
    fbWrite: 'Написать отзыв',
    fbSkip: 'Пропустить',
    fbCommentHint: 'Напишите отзыв — что понравилось или что можно улучшить?',
    fbSaved: 'Большое спасибо за отзыв! Ждём вас снова.',
    fbAlready: 'Этот заказ уже оценён.',
  },
  en: {
    hello: (n) => `👋 Hello, <b>${esc(n)}</b>!\n\nWelcome to <b>Tekit Sushi</b>!\n\nFirst, pick your language 👇`,
    askLang: 'Choose a language 👇',
    askContact: (n) => `📱 <b>${esc(n)}</b>, to make checkout quick, please share your phone number.\n\nOne tap — we'll grab the number ourselves, nothing to type 👇`,
    skip: 'Later 👋',
    contactBtn: '📱 Share number',
    welcome: () =>
      `🐳 Welcome to <b>TEKIT SUSHI</b>!\n\n` +
      `🥢 On the menu — freshly made rolls, sets and drinks.\n` +
      `🛵 Delivery: 30–45 minutes, hot and neat.\n\n` +
      `Enjoy! 🍣`,
    menuBtn: '🍱 Open the menu',
    revInvite: '🙏 Hi! How was your order? Leave a quick review with the button below.',
    revBtn: '⭐ Leave a review',
    revOpen: '🌐 Open in browser',
    gotContact: (n, p) => `✅ Thanks, <b>${esc(n)}</b>! Number: <b>${p}</b>\n\nNow the tasty part — picking dishes! 👇`,
    noContact: "No worries, you can order without a number 🙂 Menu's ready!",
    adminPrompt: '🔐 Send the admin password as /admin <password>. Your message with the password is deleted right away.',
    adminOk: '🔓 You are in as admin! Open the panel with the button below.',
    adminErr: '❌ Wrong password.',
    adminBtn: '🔓 Admin panel',
    delAsk1: '⚠️ Delete your account? This cannot be undone.',
    delAsk2: '⚠️ 1/2 — your phone number and personal data will be fully removed from the database.',
    delAsk3: '⚠️ Final warning: after this the account cannot be restored. Delete it?',
    delBtn: '🗑 Yes, delete',
    delGone: '✅ Your account has been deleted. Send /start to start over.',
    fbAskComment: 'Thanks! Want to leave a comment? Your feedback means a lot to us.',
    fbWrite: 'Write a review',
    fbSkip: 'Skip',
    fbCommentHint: 'Type your review — what you liked or what we can improve.',
    fbSaved: 'Thanks a lot for your feedback! See you next time.',
    fbAlready: 'This order has already been rated.',
  },
};
const t = (u) => T[u?.lang] || T.uz;

const langKeyboard = () => ({ inline_keyboard: [
  [{ text: "🇺🇿 O'zbekcha", callback_data: 'lang:uz' }],
  [{ text: '🇷🇺 Русский', callback_data: 'lang:ru' }],
  [{ text: '🇬🇧 English', callback_data: 'lang:en' }],
]});
const contactKeyboard = (u) => ({ keyboard: [[{ text: u.contactBtn, request_contact: true }], [{ text: u.skip }]], resize_keyboard: true, one_time_keyboard: true });
const menuKeyboard = (u) => ({ inline_keyboard: [[{ text: u.menuBtn, web_app: { url: WEBAPP_URL } }]] });

const ensureRoleCol = (() => { let p = null; return () => { if (!p && getPool()) { p = getPool().query('ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS role text').catch(() => {}); } return p; }; })();
const del = (chat_id, message_id, delay = 0) => {
  const run = () => api('deleteMessage', { chat_id, message_id }).catch(() => {});
  delay ? setTimeout(run, delay).unref?.() : run();
};

const api = async (method, body) => {
  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => null);
    /* Kutilgan holatlar (bloklangan bot, eskirgan tugma, o'chirilgan xabar) xato emas */
    if (j && !j.ok && j.error_code !== 403 && !/not modified|not found|query is too old|can't be (deleted|edited)/i.test(j.description || '')) console.error('telegram api', method, j.description);
    return j;
  } catch (e) { console.error('telegram api', method, e?.message); return null; }
};

const getUser = async (id) => {
  const p = getPool(); if (!p) return null;
  try { const r = await p.query('SELECT * FROM bot_users WHERE tg_id=$1', [id]); return r.rows[0] || null; } catch { return null; }
};
const upsertUser = async (id, name, username, fields = {}) => {
  const p = getPool(); if (!p) return;
  try {
    await p.query(
      `INSERT INTO bot_users (tg_id, name, username, lang, phone)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (tg_id) DO UPDATE SET
         name = COALESCE(EXCLUDED.name, bot_users.name),
         username = COALESCE(EXCLUDED.username, bot_users.username),
         lang = COALESCE(EXCLUDED.lang, bot_users.lang),
         phone = COALESCE(EXCLUDED.phone, bot_users.phone)`,
      [id, fields.name ?? name, fields.username ?? username, fields.lang ?? null, fields.phone ?? null]);
  } catch {}
};

async function handleUpdate(u) {
  if (u.message) {
    const m = u.message, from = m.from || {}, chat = m.chat || {};
    /* Buyruq kelsa 'izoh kutilmoqda' holati bekor qilinadi (foydalanuvchi
       boshqa narsa bilan band bo'ldi — keyingi matn izoh sifatida olinmaydi). */
    if (m.text && m.text.startsWith('/')) void clearFeedbackState(getPool(), from.id);
    if (m.text && (m.text === '/start' || m.text.startsWith('/start '))) {
      /* QR sharh havolasi: /start rev_XXXXXX → sharh ekranini ochadigan tugma */
      const pay = m.text.split(/\s+/).slice(1).join(' ').trim();
      if (pay && /^rev_[A-Za-z0-9]{4,16}$/.test(pay)) {
        await upsertUser(from.id, from.first_name || 'Siz', from.username);
        const tr = t(await getUser(from.id));
        const url = WEBAPP_URL.replace(/\/?$/, '/') + 'review?code=' + pay;
        return api('sendMessage', { chat_id: chat.id, text: tr.revInvite, reply_markup: { inline_keyboard: [[{ text: tr.revBtn, web_app: { url } }]] } });
      }
      /* Doimiy havola: /start review → sharh taklifi (kod yo'q, Telegram identity bilan) */
      if (pay === 'review') {
        await upsertUser(from.id, from.first_name || 'Siz', from.username);
        const tr = t(await getUser(from.id));
        const url = WEBAPP_URL.replace(/\/?$/, '/') + 'review';
        return api('sendMessage', { chat_id: chat.id, text: tr.revInvite, reply_markup: { inline_keyboard: [[{ text: tr.revBtn, web_app: { url } }]] } });
      }
      /* Ega qarori (2026-12-08): oddiy /start faqat welcome xabar + "Menyuni ochish"
         tugmasi. Boshqa savol yo'q: til SUKRAYLIK o'zbekcha (ilovada
         almashtiriladi), telefon ilovada OTP orqali olinadi. */
      const dbUser = await getUser(from.id);
      const lang = (dbUser && dbUser.lang) ? dbUser.lang : 'uz';
      if (!dbUser || !dbUser.lang) {
        await upsertUser(from.id, from.first_name || 'Siz', from.username, { lang: 'uz' }).catch(() => {});
      }
      const tr = T[lang] || T.uz;
      return api('sendMessage', { chat_id: chat.id, text: tr.welcome(), parse_mode: 'HTML', reply_markup: menuKeyboard(tr) });
    }
    if (m.text && m.text.startsWith('/admin')) {
      del(chat.id, m.message_id);
      const parts = m.text.trim().split(/\s+/);
      const pass = parts.slice(1).join(' ');
      if (!pass) {
        const tr = t(await getUser(from.id));
        const r = await api('sendMessage', { chat_id: chat.id, text: tr.adminPrompt });
        if (r?.result?.message_id) del(chat.id, r.result.message_id, 30000);
        return;
      }
      const tr = t(await getUser(from.id));
      // Parolni taxmin qilishga qarshi: bir foydalanuvchidan 15 daqiqada 5 urinish
      const mayTry = await rateLimitKey(`botadmin:${from.id}`, 5, 15 * 60 * 1000);
      if (mayTry && process.env.ADMIN_PASSWORD && safeEqual(pass, process.env.ADMIN_PASSWORD)) {
        await ensureRoleCol();
        await upsertUser(from.id, from.first_name || 'Siz', from.username);
        const p = getPool();
        if (p) { try { await p.query(`UPDATE bot_users SET role='admin' WHERE tg_id=$1`, [from.id]); } catch {} }
        const adminUrl = (process.env.WEBAPP_URL || 'https://tekit.uz/').replace(/\/?$/, '/') + 'admin';
        return api('sendMessage', { chat_id: chat.id, text: tr.adminOk, reply_markup: { inline_keyboard: [[{ text: tr.adminBtn, web_app: { url: adminUrl } }]] } });
      }
      const r = await api('sendMessage', { chat_id: chat.id, text: tr.adminErr });
      if (r?.result?.message_id) del(chat.id, r.result.message_id, 15000);
      return;
    }
    /* /devs — yashirin buyruq (hech qanday ro'yxatda ko'rinmaydi) */
    if (m.text && /^\/devs(@\w+)?$/i.test(m.text.trim().split(/\s+/)[0])) {
      return api('sendMessage', { chat_id: chat.id, text: '1. Nurmuhammad @nomexribon\n2. Muoziiy @muoziiy' });
    }
    /* /id — yashirin buyruq: guruh ID sini ko'rsatadi (buyurtmalar guruhini ulash uchun) */
    if (m.text && /^\/id(@\w+)?$/i.test(m.text.trim()) && /group$/.test(chat.type || '')) {
      return api('sendMessage', { chat_id: chat.id, text: String(chat.id) });
    }
    /* /delete — yashirin buyruq (hech qanday ro'yxatda ko'rinmaydi).
       Hisobni o'chirish: ketma-ket 3 marta inline tugma bilan tasdiqlanadi,
       3-bosishda bazadan o'chiriladi (buyurtmalar tarixi bizda qoladi). */
    if (m.text && m.text.split(/\s+/)[0] === '/delete') {
      const tr = t(await getUser(from.id));
      return api('sendMessage', { chat_id: chat.id, text: tr.delAsk1,
        reply_markup: { inline_keyboard: [[{ text: tr.delBtn, callback_data: 'delacc:1' }]] } });
    }
    /* Fikr-mulohaza izohi: bot baholash so'rab, izoh kutyaptir bo'lsa,
       keyingi oddiy matn xabari o'sha buyurtma izohi sifatida saqlanadi. */
    if (m.text && !m.text.startsWith('/')) {
      const p = getPool();
      if (p) {
        const st = await getFeedbackState(p, from.id);
        if (st && st.state === 'fb_comment') {
          const oid = Number(st.data && st.data.order_id);
          await clearFeedbackState(p, from.id);
          const tr = t(await getUser(from.id));
          if (oid) {
            try {
              await p.query(
                'UPDATE feedback SET comment = $2 WHERE order_id = $1 AND tg_user_id = $3 AND comment IS NULL',
                [oid, String(m.text).trim().slice(0, 500), from.id]);
            } catch (fe) { console.error('feedback comment', fe?.message); }
            return api('sendMessage', { chat_id: chat.id, text: tr.fbSaved });
          }
        }
      }
    }
    if (m.text) {
      const skips = Object.values(T).map((l) => l.skip);
      if (skips.includes(m.text)) {
        const tr = t(await getUser(from.id));
        return api('sendMessage', { chat_id: chat.id, text: tr.welcome(), parse_mode: 'HTML', reply_markup: menuKeyboard(tr) });
      }
    }
    if (m.contact && m.contact.phone_number && (!m.contact.user_id || m.contact.user_id === from.id)) {
      const c = m.contact;
      await upsertUser(c.user_id ?? from.id, from.first_name, from.username, { phone: c.phone_number });
      const tr = t(await getUser(from.id));
      return api('sendMessage', { chat_id: chat.id, text: tr.gotContact(from.first_name ?? 'Siz', c.phone_number), parse_mode: 'HTML', reply_markup: menuKeyboard(tr) });
    }
    if (m.web_app_data) {
      try {
        const d = JSON.parse(m.web_app_data.data || '{}');
        if (d.type === 'order') {
          const p = getPool();
          if (p) {
            /* Ega qarori (2026-11-19): summa MIJOZ yuborgan qiymatdan hisoblanmaydi.
               Narxlar bazadan o'qiladi — /api/order bilan bir xil mantiq,
               aks holda o'zgartirilgan so'rov yolg'on summa yozib qo'ya oladi. */
            const items = Array.isArray(d.items) ? d.items : [];
            const ids = [...new Set(items.map((i) => String((i && i.id) || '')))].filter(Boolean);
            const priceById = new Map();
            if (ids.length) {
              const pr = await p.query('SELECT id, price FROM menu_items WHERE id = ANY($1)', [ids]);
              for (const r of pr.rows) priceById.set(r.id, r.price || 0);
            }
            const total = items.reduce((s, i) => s + (priceById.get(String((i && i.id) || '')) || 0) * (Number(i && i.q) || 0), 0);
            await p.query(
              `INSERT INTO orders (tg_user_id, name, phone, address, branch, delivery_type, payment, items, total)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
              [from.id, d.name, d.phone, d.addr || '', d.mode === 'delivery' ? 'Yetkazish' : 'Olib ketish', d.pay, JSON.stringify(d.items), total]);
          }
          return api('sendMessage', { chat_id: chat.id, text: `✅ Buyurtmangiz qabul qilindi, ${d.name || ''}! Tez orada aloqaga chiqamiz. 🍣` });
        }
      } catch {}
    }
    return;
  }
  if (u.callback_query) {
    const cq = u.callback_query, from = cq.from || {};
    const data = cq.data || '';
    const chat = (cq.message && cq.message.chat) || {};
    /* Buyurtmalar guruhi: "Tasdiqlash" tugmasi (javobini o'zi beradi) */
    const grp = data.match(/^ord:ok:(\d+)$/);
    if (grp) return handleGroupConfirm(getPool(), cq, Number(grp[1]));
    await api('answerCallbackQuery', { callback_query_id: cq.id });
    if (/^lang:(uz|ru|en)$/.test(data)) {
      const lang = data.slice(5);
      await upsertUser(from.id, from.first_name, from.username, { lang });
      try { await api('editMessageReplyMarkup', { chat_id: chat.id, message_id: cq.message.message_id }); } catch {}
      const tr = T[lang];
      return api('sendMessage', { chat_id: chat.id, text: tr.welcome(), parse_mode: 'HTML', reply_markup: menuKeyboard(tr) });
    }
    if (/^delacc:[123]$/.test(data)) {
      const n = Number(data.slice(7));
      const tr = t(await getUser(from.id));
      if (n === 1 || n === 2) {
        const txt = n === 1 ? tr.delAsk2 : tr.delAsk3;
        const cb = n === 1 ? 'delacc:2' : 'delacc:3';
        try { await api('editMessageText', { chat_id: chat.id, message_id: cq.message?.message_id, text: txt, reply_markup: { inline_keyboard: [[{ text: tr.delBtn, callback_data: cb }]] } }); } catch {}
        return;
      }
      /* 3-bosish: hisobni bazadan o'chirish */
      const p = getPool();
      if (p) {
        try {
          const bu = await getUser(from.id);
          const ph = bu?.phone ? String(bu.phone).replace(/\D/g, '').slice(-9) : null;
          const cr = await p.query('SELECT id FROM customers WHERE tg_id = $1', [from.id]);
          const ids = cr.rows.map((r) => r.id);
          if (ph) {
            const cr2 = await p.query('SELECT id FROM customers WHERE phone = $1', ['998' + ph]);
            for (const r of cr2.rows) if (!ids.includes(r.id)) ids.push(r.id);
          }
          for (const id of ids) await p.query('UPDATE orders SET customer_id = NULL WHERE customer_id = $1', [id]);
          if (ph) {
            await p.query('DELETE FROM otp_codes WHERE phone = $1', ['998' + ph]);
            await p.query('DELETE FROM customers WHERE tg_id = $1 OR phone = $2', [from.id, '998' + ph]);
          } else {
            await p.query('DELETE FROM customers WHERE tg_id = $1', [from.id]);
          }
          await p.query('DELETE FROM bot_users WHERE tg_id = $1', [from.id]);
        } catch (e) { console.error('delete-account', e?.message); }
      }
      try { await api('editMessageText', { chat_id: chat.id, message_id: cq.message?.message_id, text: tr.delGone }); } catch {}
      return;
    }
    /* Fikr-mulohaza: yulduzcha baholash (1-5), keyin izoh so'raladi.
       Har buyurtmaga bir marta: feedback.order_id UNIQUE qo'riqlaydi. */
    const fbRate = data.match(/^fb:rate:(\d+):([1-5])$/);
    if (fbRate) {
      const oid = Number(fbRate[1]), n = Number(fbRate[2]);
      const p = getPool();
      const tr = t(await getUser(from.id));
      if (!p) return;
      try { await ensureCoinsSchema(); } catch {}
      const own = await p.query('SELECT 1 FROM orders WHERE id = $1 AND tg_user_id = $2', [oid, from.id]);
      if (!own.rows.length) return;
      try { await api('editMessageReplyMarkup', { chat_id: chat.id, message_id: cq.message && cq.message.message_id }); } catch {}
      const ins = await p.query(
        'INSERT INTO feedback (order_id, tg_user_id, rating) VALUES ($1, $2, $3) ON CONFLICT (order_id) DO NOTHING RETURNING id',
        [oid, from.id, n]);
      if (!ins.rows.length) return api('sendMessage', { chat_id: chat.id, text: tr.fbAlready });
      return api('sendMessage', {
        chat_id: chat.id, text: tr.fbAskComment,
        reply_markup: { inline_keyboard: [[
          { text: tr.fbWrite, callback_data: `fb:write:${oid}` },
          { text: tr.fbSkip, callback_data: `fb:skip:${oid}` },
        ]] },
      });
    }
    const fbStep = data.match(/^fb:(write|skip):(\d+)$/);
    if (fbStep) {
      const p = getPool();
      const tr = t(await getUser(from.id));
      if (fbStep[1] === 'write') {
        if (p) await setFeedbackState(p, from.id, 'fb_comment', { order_id: Number(fbStep[2]) });
        return api('sendMessage', { chat_id: chat.id, text: tr.fbCommentHint });
      }
      if (p) void clearFeedbackState(p, from.id);
      return api('sendMessage', { chat_id: chat.id, text: tr.fbSaved });
    }
    if (data === 'skip') {
      const tr = t(await getUser(from.id));
      return api('sendMessage', { chat_id: chat.id, text: tr.welcome(), parse_mode: 'HTML', reply_markup: menuKeyboard(tr) });
    }
  }
}

export default async function handler(req, res) {
  const st = req.headers['x-telegram-bot-api-secret-token'] || '';
  /* Ega qarori (2026-11-19): standart zaxira sir kodidan olib tashlandi —
     kod ochiq, shuning uchun zaxira qiymat hamma uchun "sir" bo'lib qolmaydi.
     TELEGRAM_WEBHOOK_SECRET o'rnatilmagan bo'lsa webhook QABUL QILINMAYDI (503):
     Vercel env'ga sirni qo'yib, setWebhook'ni xuddi shu secret_token bilan qayta chaqiring. */
  if (!process.env.TELEGRAM_WEBHOOK_SECRET) {
    console.error("TELEGRAM_WEBHOOK_SECRET o'rnatilmagan — webhook 503 bilan javob beradi. Vercel env'ga sirni qo'ying va setWebhook'ni xuddi shu secret_token bilan qayta chaqiring.");
    return res.status(503).json({ ok: false, error: 'Webhook sir sozlanmagan' });
  }
  if (!safeEqual(st, process.env.TELEGRAM_WEBHOOK_SECRET)) return res.status(401).json({ ok: false });
  if (req.method !== 'POST') { res.status(200).json({ ok: true, service: 'tekit-sushi-bot', token: !!TOKEN }); return; }
  try {
    const update = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    await handleUpdate(update);
  } catch (e) { console.error('telegram webhook:', e?.message); }
  res.status(200).json({ ok: true });
}
