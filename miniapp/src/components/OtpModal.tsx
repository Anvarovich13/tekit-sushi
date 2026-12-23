import React from 'react'
import Modal from './Modal'
import { useStore } from '../lib/store'
import { custOtpRequest, custOtpVerify, type Cust } from '../lib/api'

const fmtPhone = (d: string) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ')

/* Telefonni SMS kod bilan tasdiqlash oynasi. Xarid paytida yoki profilga
   kirishda bir marta so'raladi; tasdiqlangach 180 kun qayta so'ralmaydi. */
export default function OtpModal({ open, onClose, phoneD, name, onVerified }: {
  open: boolean
  onClose: () => void
  phoneD: string
  name?: string
  onVerified: (c: Cust) => void
}) {
  /* setCust: tasdiqlash javob kelgach store'dagi mijoz sessiyasi darhol
     yangilanadi — chaqiruvchi ekranlar (checkout) avtomatik to'ldiriladi. */
  const { t, setCust } = useStore()
  const [code, setCode] = React.useState('')
  const [wait, setWait] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState('')
  const [dev, setDev] = React.useState('')

  React.useEffect(() => {
    if (!wait) return
    const tm = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000)
    return () => clearInterval(tm)
  }, [wait])

  /* Oyna ochilishi bilan kod yuboriladi */
  React.useEffect(() => {
    if (!open || phoneD.length !== 9) return
    setCode(''); setErr(''); setDev(''); setBusy(false)
    let dead = false
    ;(async () => {
      try {
        const j = await custOtpRequest(phoneD)
        if (dead) return
        /* Raqam avval ro'yxatdan o'tgan bo'lsa server OTPsiz sessiya beradi:
           kod oynasi umuman ochilmaydi, darhol "tasdiqlandi" deb hisoblanadi. */
        if (j.verified && j.customer) { setBusy(false); setCust(j.customer); onVerified(j.customer); return }
        setWait(j.wait || 60)
        if (j.dev_code) setDev(j.dev_code)
      } catch (e: any) { if (!dead) setErr(e?.code === 'too_many' ? t.otpTooMany : t.otpFail) }
    })()
    return () => { dead = true }
  }, [open, phoneD])

  async function verify() {
    if (code.length !== 6 || busy) return
    setBusy(true); setErr('')
    try {
      const c = await custOtpVerify(phoneD, code, name)
      setCode(''); setDev(''); setBusy(false)
      setCust(c)
      onVerified(c)
    } catch (e: any) {
      setErr(e?.code === 'wrong_code' || e?.code === 'expired' || e?.code === 'no_code' ? t.otpWrong : t.otpFail)
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={() => { onClose(); setErr('') }} title={t.otpTitle} width={420}>
      <p className="text-[13.5px] text-[var(--mut2)] font-medium">{t.otpSub.replace('{phone}', '+998 ' + fmtPhone(phoneD))}</p>
      <input
        data-autofocus
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="––––––"
        className="mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-2xl px-3.5 py-3.5 text-[18px] font-extrabold tracking-[8px] text-center outline-none focus:border-[var(--acc)]"
      />
      {dev ? <p className="mt-2 text-[12px] font-bold text-[var(--mut2)]">{t.otpDevCode.replace('{code}', dev)}</p> : null}
      {err ? <p className="mt-2 text-[12.5px] font-bold text-red-600">{err}</p> : null}
      <button
        disabled={busy || code.length !== 6}
        onClick={verify}
        className="mt-4 w-full bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold rounded-2xl py-3.5 disabled:opacity-50 cursor-pointer disabled:cursor-default"
      >
        {busy ? '…' : t.otpVerifyBtn}
      </button>
      <button
        disabled={wait > 0 || busy}
        onClick={async () => {
          if (phoneD.length !== 9) return
          setErr(''); setDev('')
          try {
            const j = await custOtpRequest(phoneD)
            setWait(j.wait || 60)
            if (j.dev_code) setDev(j.dev_code)
          } catch { setErr(t.otpFail) }
        }}
        className="mt-3 w-full text-center text-[12.5px] font-bold text-[var(--mut2)] disabled:opacity-50 cursor-pointer disabled:cursor-default"
      >
        {wait > 0 ? t.otpResendIn.replace('{s}', String(wait)) : t.otpResend}
      </button>
    </Modal>
  )
}
