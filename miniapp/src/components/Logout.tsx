/* Chiqish: mijoz profili va admin panel uchun bitta belgi va bitta tasdiqlash oynasi */
import React from 'react'
import { useStore } from '../lib/store'
import { haptic } from '../lib/tg'
import { Sheet } from './ui'

export function IcLogout({ s = 21 }: { s?: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" />
    </svg>
  )
}

/* run() true qaytarsa chiqildi; false bo'lsa oyna ochiq qoladi va xato yoziladi */
export function LogoutSheet({ open, onClose, note, run, onDone }: {
  open: boolean; onClose: () => void; note?: string; run: () => Promise<boolean>; onDone?: () => void
}) {
  const { t } = useStore()
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState(false)
  React.useEffect(() => { if (open) setErr(false) }, [open])
  const go = async () => {
    setBusy(true); setErr(false)
    const ok = await run().catch(() => false)
    setBusy(false)
    haptic(ok ? 'success' : 'error')
    if (!ok) { setErr(true); return }
    onClose(); onDone?.()
  }
  return (
    <Sheet open={open} onClose={onClose} title={t.logoutAsk}>
      {note && <p className="text-[14px] font-medium leading-relaxed text-[var(--mut2)]">{note}</p>}
      {err && <p role="alert" className="mt-2 text-[13px] font-bold text-red-600">{t.logoutFail}</p>}
      <div className="mt-4 flex gap-2.5">
        <button onClick={onClose} className="press focus-ring flex-1 py-3.5 rounded-2xl bg-[var(--soft)] text-[14.5px] font-extrabold">{t.logoutStay}</button>
        <button onClick={go} disabled={busy} className="press focus-ring flex-1 py-3.5 rounded-2xl bg-red-600 text-white text-[14.5px] font-extrabold disabled:opacity-60">{t.logout}</button>
      </div>
    </Sheet>
  )
}
