import { adminKeyGet } from './adminkey';
/* Barcha API so'rovlari shu bazadan o'tadi.
   Vercel'da VITE_API_URL bo'sh (xuddi shu manzil) — hozirgi xatti-harakat saqlanadi.
   VPSda to'liq URL beriladi (masalan https://tekit.uz). */
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
import { tgUser, tgInitData } from './tg';
/* Server tekshiruvi uchun imzo sarlavhasi (mavjud bo'lsa) */
function authHeaders() {
    const d = tgInitData();
    return d ? { 'X-Init-Data': d } : {};
}
export async function postOrder(o) {
    const u = tgUser();
    const body = {
        type: 'order', ...o, tg_user_id: u?.id ?? null,
        address: o.addr, delivery_type: o.mode, payment: o.pay, total: o.sum,
    };
    const r = await fetch(`${API_BASE}/api/order`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
    if (!r.ok)
        throw new Error('order failed');
    const j = await r.json();
    return j;
}
export async function fetchMyOrders(tgId) {
    const r = await fetch(`${API_BASE}/api/orders?tg_user_id=${tgId}`);
    if (!r.ok)
        throw new Error('orders failed');
    const j = await r.json();
    return (j.orders || []);
}
// admin
const KEY = () => adminKeyGet();
export async function adminOrders() {
    const r = await fetch(`${API_BASE}/api/admin?action=orders`, { headers: { 'X-Admin-Key': KEY() } });
    if (r.status === 401)
        throw new Error('unauthorized');
    const j = await r.json();
    return (j.orders || []);
}
export async function adminSetStatus(id, status) {
    const r = await fetch(`${API_BASE}/api/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': KEY() }, body: JSON.stringify({ action: 'status', id, status }) });
    if (r.status === 401)
        throw new Error('unauthorized');
    const j = await r.json();
    return j.ok === true;
}
/* Telegram orqali admin kirish (Telegram Login, OIDC) */
export async function adminSession() {
    try {
        const r = await fetch(`${API_BASE}/api/auth?action=me`);
        if (!r.ok)
            return false;
        return (await r.json())?.ok === true;
    }
    catch {
        return false;
    }
}
export async function tgLogin(code, verifier, redirectUri, scope) {
    const r = await fetch(`${API_BASE}/api/auth`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tg-login', code, code_verifier: verifier, redirect_uri: redirectUri, scope }),
    });
    return (await r.json().catch(() => ({ ok: false })));
}
/* Telegram Login Widget (rasmiy skript) natijasi bilan kirish */
export async function tgWidgetLogin(user, scope) {
    const r = await fetch(`${API_BASE}/api/auth`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'widget-login', user, scope }),
    });
    return (await r.json().catch(() => ({ ok: false })));
}
/* Ruxsatlar sahifasi: adminlar + tasdiqlanmagan so'rovlar */
export async function adminAccess() {
    const r = await fetch(`${API_BASE}/api/auth?action=access`, { headers: { 'X-Admin-Key': KEY() } });
    if (!r.ok)
        return null;
    const j = await r.json();
    return { admins: j.admins || [], requests: j.requests || [] };
}
export async function adminAccessDecide(tgId, approve) {
    const r = await fetch(`${API_BASE}/api/auth`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': KEY() },
        body: JSON.stringify({ action: 'access-decide', tg_id: tgId, approve }),
    });
    if (r.status === 401)
        throw new Error('unauthorized');
    const j = await r.json().catch(() => ({ ok: false }));
    return j.ok === true;
}
/* Cookie orqali joriy mijoz (yo'q bo'lsa null). Telefon bir marta
   tasdiqlangandan keyin 180 kun so'ralmaydi. */
export async function custMe() {
    const r = await fetch(`${API_BASE}/api/me?type=customer`);
    if (!r.ok)
        return null;
    const j = await r.json().catch(() => ({}));
    return j?.customer || null;
}
/* 9 ta raqam (901234567). {ok, wait, dev_code?} yoki {code} xato bilan throw. */
/* Web sessiyadan chiqish: mijoz cookie'sini o'chiradi */
export async function custLogout() {
    try {
        await fetch(`${API_BASE}/api/me?type=logout`, { method: 'POST' });
    }
    catch { }
}
export async function custAddresses() {
    const r = await fetch(`${API_BASE}/api/me?type=addresses`);
    const j = await r.json().catch(() => null);
    return j?.addresses || [];
}
export async function custAddressDel(id) {
    await fetch(`${API_BASE}/api/me?type=addresses&id=${id}`, { method: 'DELETE' });
}
export async function custOtpRequest(phoneD) {
    const r = await fetch(`${API_BASE}/api/me?type=otp-request`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ phone: phoneD }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok)
        throw Object.assign(new Error(j?.error || 'fail'), { code: j?.error, retry: j?.retry });
    return j;
}
export async function custOtpVerify(phoneD, code, name) {
    const r = await fetch(`${API_BASE}/api/me?type=otp-verify`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ phone: phoneD, code, name }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok)
        throw Object.assign(new Error(j?.error || 'fail'), { code: j?.error });
    return j.customer;
}
// QR sharh (reviews)
export async function checkReviewCode(code) {
    const r = await fetch(`${API_BASE}/api/me?type=review-code&code=${encodeURIComponent(code)}`);
    if (!r.ok)
        throw new Error('review failed');
    const j = await r.json();
    return j;
}
export async function submitReview(code, rating, text) {
    const r = await fetch(`${API_BASE}/api/me?type=review-submit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ type: 'review-submit', code, rating, text }),
    });
    const j = await r.json().catch(() => ({ ok: false, error: 'server' }));
    return j;
}
