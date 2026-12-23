import { adminKeyGet } from './adminkey'
import type { MyOrder } from './store'

/* Barcha API so'rovlari shu bazadan o'tadi.
   Vercel'da VITE_API_URL bo'sh (xuddi shu manzil) — hozirgi xatti-harakat saqlanadi.
   VPSda to'liq URL beriladi (masalan https://tekit.uz). */
export const API_BASE: string = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
import { tgUser, tgInitData } from './tg'

/* Server tekshiruvi uchun imzo sarlavhasi (mavjud bo'lsa) */
function authHeaders(): Record<string, string> {
  const d = tgInitData()
  return d ? { 'X-Init-Data': d } : {}
}

export async function postOrder(o: Omit<MyOrder, 'oid'> & { note?: string; when?: string }) {
  const u = tgUser()
  const body = {
    type: 'order', ...o, tg_user_id: u?.id ?? null,
    address: o.addr, delivery_type: o.mode, payment: o.pay, total: o.sum,
  }
  const r = await fetch(`${API_BASE}/api/order`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error('order failed')
  const j = await r.json()
  return j as { ok: boolean; order_id: number; created_at: string }
}

export type ServerOrder = {
  id: number; created_at: string; total: number; status: string; items: string; name: string; phone: string
}

export async function fetchMyOrders(tgId: number): Promise<ServerOrder[]> {
  const r = await fetch(`${API_BASE}/api/orders?tg_user_id=${tgId}`)
  if (!r.ok) throw new Error('orders failed')
  const j = await r.json()
  return (j.orders || []) as ServerOrder[]
}

// admin
const KEY = () => adminKeyGet()
export async function adminOrders() {
  const r = await fetch(`${API_BASE}/api/admin?action=orders`, { headers: { 'X-Admin-Key': KEY() } })
  if (r.status === 401) throw new Error('unauthorized')
  const j = await r.json()
  return (j.orders || []) as any[]
}
export async function adminSetStatus(id: number, status: string) {
  const r = await fetch(`${API_BASE}/api/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': KEY() }, body: JSON.stringify({ action: 'status', id, status }) })
  if (r.status === 401) throw new Error('unauthorized')
  const j = await r.json()
  return j.ok === true
}

/* Telegram orqali admin kirish (Telegram Login, OIDC) */
export async function adminSession(): Promise<boolean> {
  try {
    const r = await fetch(`${API_BASE}/api/auth?action=me`)
    if (!r.ok) return false
    return ((await r.json()) as any)?.ok === true
  } catch { return false }
}

export async function tgLogin(code: string, verifier: string, redirectUri: string, scope?: 'admin' | 'user'): Promise<{ ok: boolean; pending?: boolean; error?: string; role?: string; tg_id?: number; name?: string }> {
  const r = await fetch(`${API_BASE}/api/auth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'tg-login', code, code_verifier: verifier, redirect_uri: redirectUri, scope }),
  })
  return (await r.json().catch(() => ({ ok: false }))) as { ok: boolean; pending?: boolean; role?: string; tg_id?: number; name?: string }
}

/* Telegram Login Widget (rasmiy skript) natijasi bilan kirish */
export async function tgWidgetLogin(user: any, scope?: 'user'): Promise<{ ok: boolean; pending?: boolean; error?: string; role?: string; tg_id?: number; name?: string }> {
  const r = await fetch(`${API_BASE}/api/auth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'widget-login', user, scope }),
  })
  return (await r.json().catch(() => ({ ok: false }))) as { ok: boolean; pending?: boolean; role?: string; tg_id?: number; name?: string }
}

/* Ruxsatlar sahifasi: adminlar + tasdiqlanmagan so'rovlar */
export async function adminAccess(): Promise<{ admins: any[]; requests: any[] } | null> {
  const r = await fetch(`${API_BASE}/api/auth?action=access`, { headers: { 'X-Admin-Key': KEY() } })
  if (!r.ok) return null
  const j = await r.json()
  return { admins: j.admins || [], requests: j.requests || [] }
}

export async function adminAccessDecide(tgId: number, approve: boolean): Promise<boolean> {
  const r = await fetch(`${API_BASE}/api/auth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': KEY() },
    body: JSON.stringify({ action: 'access-decide', tg_id: tgId, approve }),
  })
  if (r.status === 401) throw new Error('unauthorized')
  const j = await r.json().catch(() => ({ ok: false }))
  return j.ok === true
}

/* ---------- Mijoz autentifikatsiyasi: telefon + SMS OTP ---------- */
export type Cust = { phone: string; name: string | null }

/* Cookie orqali joriy mijoz (yo'q bo'lsa null). Telefon bir marta
   tasdiqlangandan keyin 180 kun so'ralmaydi. */
export async function custMe(): Promise<Cust | null> {
  const r = await fetch(`${API_BASE}/api/me?type=customer`, { cache: 'no-store' })
  if (!r.ok) return null
  const j = await r.json().catch(() => ({} as any))
  return (j?.customer as Cust) || null
}

/* 9 ta raqam (901234567). {ok, wait, dev_code?} yoki {code} xato bilan throw. */
/* Chiqish: web cookie o'chadi, Telegramda serverga belgi yoziladi. Xatoda throw. */
export async function custLogout(): Promise<void> {
  const headers: Record<string, string> = tgInitData() ? { 'X-Init-Data': tgInitData() } : {}
  const r = await fetch(`${API_BASE}/api/me?type=logout`, { method: 'POST', headers })
  if (!r.ok) throw new Error('logout')
}

/* Mijozning saqlangan manzillari (faqat checkoutda so'raladi va saqlanadi) */
export type CustAddr = {
  id: number; addr: string; lat?: number | null; lon?: number | null;
  building?: string | null; housing?: string | null; entrance?: string | null; floor?: string | null
  apartment?: string | null; passcode?: string | null; gate_passcode?: string | null
  note_driver?: string | null; leave_on_door?: boolean | null
}
export async function custAddresses(): Promise<CustAddr[]> {
  const r = await fetch(`${API_BASE}/api/me?type=addresses`)
  const j = await r.json().catch(() => null)
  return (j?.addresses as CustAddr[]) || []
}
export async function custAddressDel(id: number): Promise<void> {
  await fetch(`${API_BASE}/api/me?type=addresses&id=${id}`, { method: 'DELETE' })
}
export async function custOtpRequest(phoneD: string): Promise<{ ok: boolean; wait?: number; dev_code?: string; verified?: boolean; customer?: Cust }> {
  const r = await fetch(`${API_BASE}/api/me?type=otp-request`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ phone: phoneD }),
  })
  const j = await r.json().catch(() => ({} as any))
  if (!r.ok || !j.ok) throw Object.assign(new Error(j?.error || 'fail'), { code: j?.error, retry: j?.retry })
  return j
}

export async function custOtpVerify(phoneD: string, code: string, name?: string): Promise<Cust> {
  const r = await fetch(`${API_BASE}/api/me?type=otp-verify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ phone: phoneD, code, name }),
  })
  const j = await r.json().catch(() => ({} as any))
  if (!r.ok || !j.ok) throw Object.assign(new Error(j?.error || 'fail'), { code: j?.error, retry: j?.retry })
  return j.customer as Cust
}

/* SMS kod xatosi: chegaraga yetilganda qancha kutish kerakligi ham aytiladi. */
export function otpErrText(t: Record<string, any>, e: any): string {
  const c = e?.code
  if (c === 'wrong_code') return t.otpWrong
  if (c === 'sms_rejected') return t.otpRejected
  if (c === 'expired' || c === 'no_code') return t.otpExpired
  if (c !== 'too_many' && c !== 'too_many_fail' && c !== 'too_many_numbers') return t.otpFail
  const min = Math.max(1, Math.ceil((Number(e?.retry) || 3600) / 60))
  const left = min < 60 ? t.durMin.replace('{n}', String(min)) : t.durHour.replace('{n}', String(Math.ceil(min / 60)))
  return (c === 'too_many_numbers' ? t.otpNumbers : t.otpLimit).replace('{x}', left)
}
/* 119 -> "1:59" */
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// QR sharh (reviews)
export async function checkReviewCode(code: string): Promise<{ found: boolean; once: boolean; used: boolean }> {
  const r = await fetch(`${API_BASE}/api/me?type=review-code&code=${encodeURIComponent(code)}`)
  if (!r.ok) throw new Error('review failed')
  const j = await r.json()
  return j as { found: boolean; once: boolean; used: boolean }
}

export async function submitReview(code: string, rating: number, text: string): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`${API_BASE}/api/me?type=review-submit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ type: 'review-submit', code, rating, text }),
  })
  const j = await r.json().catch(() => ({ ok: false, error: 'server' }))
  return j as { ok: boolean; error?: string }
}
