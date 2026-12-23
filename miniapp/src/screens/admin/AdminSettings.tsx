/* Admin "Sozlamalar" sahifasi — barcha sozlamalar bir joyda:
   1) Fulfillment: olib ketish jadvali, yetkazib berish ETA, bepul yetkazish chegarasi
   2) Coinlar: yig'im foizi, ishlatish qulfi va buyurtmaga maksimum
   3) To'lov: Multicard holati (faqat o'qish — kalitlar Coolify env'da yashaydi)
   Bo'sh maydon = sozlanmagan; ilova standart qiymatida ishlaydi
   (bepul yetkazish 200 000, coin: 1,5% yig'im, 20 000 qulf, 500 000 maks). */
import React from 'react'
import { useStore } from '../../lib/store'
import { AdminLogout, AdminTopBar, useAdmin } from './common'

export default function AdminSettings() {
  const { t } = useStore()
  return (
    <div className="pb-28">
      <AdminTopBar title={t.aTabSet} />
      <EditSection title="aFulTitle" hint="aFulHint" keys={FF_KEYS} />
      <EditSection title="aCoinTitle" hint="aCoinSetHint" keys={COIN_KEYS} />
      <PaymentSection />
      <div className="px-4 mt-3 adm:hidden">
        <AdminLogout className="bg-[var(--panel)] border border-navy-line rounded-[20px] px-4 py-4" />
      </div>
    </div>
  )
}

/* Sozlamalar kalitlari: server /api/admin?action=settings bilan bir xil ro'yxat.
   Bo'sh qiymat DB'dan o'chiriladi — standart qaytadi. */
const FF_KEYS = [
  { k: 'pickup_prep_minutes', label: 'aFulPrep' },
  { k: 'pickup_slot_minutes', label: 'aFulSlot' },
  { k: 'pickup_days_ahead', label: 'aFulDays' },
  { k: 'delivery_eta_minutes', label: 'aFulEta' },
  { k: 'delivery_free_threshold', label: 'aFulFreeSum' },
] as const

const COIN_KEYS = [
  { k: 'coins_earn_percent', label: 'aCoinRate', dec: true },
  { k: 'coins_min_balance', label: 'aCoinMin' },
  { k: 'coins_max_per_order', label: 'aCoinMax' },
] as const

/* Tahrirlanadigan sozlamalar bo'limi (fulfillment va coinlar uchun umumiy).
   Har bir bo'lim o'zi o'qiydi va "Saqlash" bilan yozadi. */
function EditSection({ title, hint, keys }: { title: string; hint: string; keys: readonly { k: string; label: string; dec?: boolean }[] }) {
  const { t } = useStore()
  const a = useAdmin()
  const [vals, setVals] = React.useState<Record<string, string> | null>(null)
  const [msg, setMsg] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!a.ready) return
    let dead = false
    fetch('/api/admin?action=settings', { headers: a.h() })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (!dead && j?.ok) setVals(j.settings) })
      .catch(() => {})
    return () => { dead = true }
  }, [a.ready])

  async function save() {
    if (!vals || busy) return
    setBusy(true); setMsg('')
    try {
      const r = await fetch('/api/admin', {
        method: 'POST', headers: { ...a.h(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'settings', settings: vals }),
      })
      const j = await r.json()
      if (j?.ok) { setVals(j.settings); setMsg(t.aFulSaved) } else setMsg('')
    } catch { setMsg('') }
    setBusy(false)
  }

  return (
    <div className="px-4 mt-3">
      <div className="bg-[var(--panel)] border border-navy-line rounded-[20px] p-4">
        <div className="text-[13.5px] font-extrabold">{(t as any)[title]}</div>
        <div className="mt-1.5 text-[12px] font-medium text-[var(--mut)] leading-snug">{(t as any)[hint]}</div>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {vals && keys.map(({ k, label, dec }) => (
            <label key={k} className="block">
              <span className="block text-[11.5px] font-bold text-[var(--mut)] mb-1">{(t as any)[label]}</span>
              <input
                inputMode="decimal"
                value={vals[k] ?? ''}
                onChange={e => setVals(v => {
                  /* Faqat raqamlar; foiz maydonida bitta nuqta ham qoladi (masalan 1.5) */
                  let raw = e.target.value.replace(/[^0-9.]/g, '')
                  if (raw.indexOf('.') !== raw.lastIndexOf('.')) raw = raw.slice(0, raw.lastIndexOf('.'))
                  if (!dec) raw = raw.replace(/\./g, '')
                  return { ...v, [k]: raw }
                })}
                className="w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3 py-2.5 text-[14px] font-semibold outline-none focus:border-[var(--btn)]"
                placeholder="—"
              />
            </label>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button onClick={save} disabled={!vals || busy}
            className="press px-5 py-2.5 rounded-xl bg-[var(--btn)] text-[var(--btn-ink)] text-[13px] font-bold disabled:opacity-40">
            {busy ? t.aFulSaving : t.aFulSave}
          </button>
          {msg && <span className="text-[12.5px] font-bold a-ok-text">{msg}</span>}
        </div>
      </div>
    </div>
  )
}

/* To'lov holati: Multicard konfiguratsiyasi faqat O'QISH uchun ko'rsatiladi.
   Kalitlar Coolify env'da saqlanadi (panel ularni o'zgartira olmaydi), sir qaytmaydi.
   Admin bu yerdan Multicard kabinetiga ro'yxatdan o'tkazish kerak bo'lgan
   callback/return URL'larni nusxalaydi. */
function PaymentSection() {
  const { t } = useStore()
  const a = useAdmin()
  const [p, setP] = React.useState<any>(null)

  React.useEffect(() => {
    if (!a.ready) return
    let dead = false
    fetch('/api/admin?action=settings', { headers: a.h() })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (!dead && j?.ok) setP(j.payment || null) })
      .catch(() => {})
    return () => { dead = true }
  }, [a.ready])

  // Qatorlar: matnli qiymat + url bo'lsa nusxalash tugmasi
  const rows: { label: string; v: string; url?: boolean }[] = p ? [
    { label: t.aPayProvider, v: p.provider === 'multicard' ? 'Multicard' : p.provider === 'manual' ? t.aPayManual : p.provider },
    { label: t.aPayStatus, v: p.configured ? t.aPayOn : p.provider === 'multicard' ? t.aPayOff : t.aPayManualOn },
    { label: t.aPayApi, v: p.api_host || 'https://mesh.multicard.uz' },
    { label: t.aPayStore, v: p.store_id || '—' },
    { label: t.aPayCallback, v: p.callback_url || '—', url: true },
    { label: t.aPayReturn, v: p.return_url || '—', url: true },
  ] : []

  function copy(v: string) {
    try { navigator.clipboard.writeText(v) } catch {}
  }

  return (
    <div className="px-4 mt-3">
      <div className="bg-[var(--panel)] border border-navy-line rounded-[20px] p-4">
        <div className="text-[13.5px] font-extrabold">{t.aPayTitle}</div>
        <div className="mt-1.5 text-[12px] font-medium text-[var(--mut)] leading-snug">{t.aPayHint}</div>
        <div className="mt-3 space-y-2">
          {rows.map(({ label, v, url }) => (
            <div key={label} className="flex items-center gap-2 text-[12.5px]">
              <span className="w-28 shrink-0 font-bold text-[var(--mut)]">{label}</span>
              <span className={`flex-1 min-w-0 truncate font-semibold ${v === t.aPayOff ? 'text-amber-600' : ''}`}>{v}</span>
              {url && v !== '—' && (
                <button type="button" onClick={() => copy(v)}
                  className="press shrink-0 text-[11.5px] font-extrabold text-[var(--acc)] px-2 py-1 rounded-lg bg-navy-soft">
                  {t.aPayCopy}
                </button>
              )}
            </div>
          ))}
          {!p && <div className="text-[12.5px] font-semibold text-[var(--mut)]">…</div>}
        </div>
      </div>
    </div>
  )
}
