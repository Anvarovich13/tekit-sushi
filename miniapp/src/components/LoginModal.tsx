import React from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../lib/store'
import { lockPageScroll } from '../lib/scrolllock'
import { haptic } from '../lib/tg'
import { custOtpRequest, custOtpVerify, type Cust } from '../lib/api'
import { useBackLayer } from '../lib/backstack'
import { IcChevL, IcX } from './ui'

const fmtD = (d: string) => {
  if (d.startsWith('998')) return [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean).join(' ')
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ')
}
const to9 = (d: string) => (d.length === 12 && d.startsWith('998') ? d.slice(3) : d)
const okPh = (d: string) => d.length === 9 || (d.length === 12 && d.startsWith('998'))

/* Veb uchun login popapi: to'liq ekran, orqa fon xiralashadi (blur). Ikki qadam:
   1) telefon raqam — maydon foydalanuvchi yozgan 998 ni O'CHIRMAYDI (998 bilan
      yozilsa ham qoladi, 9 xona bo'lsa ham qabul qilinadi);
   2) SMS kelgan 6 xonali kod (qayta yuborish taymeri bilan).
   Telegramda yopishni native BackButton bajaradi, brauzerda chapdagi orqaga tugmasi. */
export default function LoginModal({ open, onClose, initialPhoneD, onVerified }: {
  open: boolean
  onClose: () => void
  initialPhoneD?: string   // 9 raqam (998 siz): saqlangan raqam bo'lsa kod qadami darhol ochiladi
  onVerified: (c: Cust) => void
}) {
  const { t } = useStore()
  const [step, setStep] = React.useState<'phone' | 'code'>('phone')
  const [phone, setPhone] = React.useState('')
  const [code, setCode] = React.useState('')
  const [wait, setWait] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState('')
  const stepRef = React.useRef(step)
  stepRef.current = step
  /* Orqaga tugmasi: kod bosqichida raqamga qaytadi, boshqacha bo'lsa modalni yopadi */
  const goBack = () => { if (stepRef.current === 'code') { setStep('phone'); setErr('') } else onClose() }
  const zLogin = useBackLayer(open, goBack)
  /* Maydonlar nazor qilinmaydigan (uncontrolled) rejimda yuritiladi: ba'zi
     vebviewlar (masalan Telegram Desktop) controlled inputda kiritilgan
     belgilarni yutib yuboradi. Qiymat DOMda saqlanadi, holat faqat o'qish uchun. */
  const phRef = React.useRef<HTMLInputElement>(null)
  const codeRef = React.useRef<HTMLInputElement>(null)
  const onPhInput = () => {
    const el = phRef.current; if (!el) return
    const digits = el.value.replace(/\D/g, '').slice(0, 12)
    setPhone(digits); setErr('')
    const f = fmtD(digits)
    if (el.value !== f) { el.value = f; try { el.setSelectionRange(f.length, f.length) } catch {} }
  }
  const onCodeInput = () => {
    const el = codeRef.current; if (!el) return
    const digits = el.value.replace(/\D/g, '').slice(0, 6)
    setCode(digits)
    if (el.value !== digits) { el.value = digits; try { el.setSelectionRange(digits.length, digits.length) } catch {} }
  }

  /* Ochilish: saqlangan raqam bo'lsa darhol kod qadamiga o'tamiz va kod yuboramiz */
  React.useEffect(() => {
    if (!open) return
    const has = !!(initialPhoneD && initialPhoneD.length === 9)
    setStep(has ? 'code' : 'phone')
    setPhone(has ? '998' + initialPhoneD : '')
    setCode(''); setErr(''); setBusy(false); setWait(0)
    if (!has) return
    let dead = false
    ;(async () => {
      try {
        const j = await custOtpRequest(initialPhoneD!)
        if (dead) return
        /* Avval ro'yxatdan o'tgan raqam: server OTPsiz sessiya beradi —
           kod qadami ochilmaydi, darhol kiradi. */
        if (j.verified && j.customer) { onVerified(j.customer); return }
        setWait(j.wait || 60)
      }
      catch (e: any) { if (!dead) setErr(e?.code === 'too_many' ? t.otpTooMany : t.otpFail) }
    })()
    return () => { dead = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  React.useEffect(() => {
    if (!wait) return
    const tm = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000)
    return () => clearInterval(tm)
  }, [wait])

  React.useEffect(() => {
    if (!open) return
    /* prevScrollY qulf qo'yilishidan OLDIN olinadi: overflow:hidden scrollY'ni 0 ga qaytaradi */
    const prevScrollY = window.scrollY
    const unlock = lockPageScroll()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const id = window.setTimeout(() => {
      const el = document.querySelector('[data-autofocus]') as HTMLInputElement | null
      el?.focus()
    }, 60)
    return () => {
      window.clearTimeout(id)
      unlock()
      document.removeEventListener('keydown', onKey)
      if (Math.abs(window.scrollY - prevScrollY) > 2) window.scrollTo(0, prevScrollY)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function sendCode() {
    if (!okPh(phone) || busy) return
    setBusy(true); setErr('')
    try {
      const j = await custOtpRequest(to9(phone))
      /* Avval ro'yxatdan o'tgan raqam: OTPsiz darhol kiradi. */
      if (j.verified && j.customer) { setBusy(false); onVerified(j.customer); return }
      setWait(j.wait || 60)
      setCode(''); setStep('code')
      haptic('success')
    } catch (e: any) { setErr(e?.code === 'too_many' ? t.otpTooMany : t.otpFail) }
    setBusy(false)
  }

  async function verify() {
    if (code.length !== 6 || busy) return
    setBusy(true); setErr('')
    try {
      const c = await custOtpVerify(to9(phone), code)
      setCode(''); setBusy(false)
      onVerified(c)
    } catch (e: any) {
      setErr(e?.code === 'wrong_code' || e?.code === 'expired' || e?.code === 'no_code' ? t.otpWrong : t.otpFail)
      setBusy(false)
    }
  }

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[90]" style={zLogin ? { zIndex: zLogin } : undefined}>
      <div className="absolute inset-0 bg-black/55 backdrop-blur-md" onClick={onClose} />
      <div className="absolute inset-0 grid place-items-center p-4 pointer-events-none">
        <div role="dialog" aria-modal="true" aria-label={t.login}
          className="pointer-events-auto relative w-[min(380px,92vw)] bg-[var(--sheet)] rounded-[24px] shadow-[0_40px_120px_rgba(4,10,40,.55)] p-5 anim-modal">
          <button
            onClick={() => { if (step === 'code') { setStep('phone'); setErr('') } else onClose() }}
            aria-label="back"
            className="absolute top-4 left-4 w-9 h-9 rounded-full bg-[var(--panel)] border border-[var(--line2)] grid place-items-center text-[var(--mut2)] hover:text-[var(--ink)] active:scale-90 transition-all cursor-pointer"
          >
            <IcChevL s={16} />
          </button>
          <button
            onClick={onClose}
            aria-label="close"
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[var(--panel)] border border-[var(--line2)] grid place-items-center text-[var(--mut2)] hover:text-[var(--ink)] active:scale-90 transition-all cursor-pointer"
          >
            <IcX s={16} />
          </button>
          {step === 'phone' ? (
            <div>
              <div className="text-[17px] font-extrabold text-center">{t.login}</div>
              <div className="mt-5 mb-1.5 text-[12px] font-bold text-[var(--mut2)]">{t.phone}</div>
              <input
                data-autofocus
                ref={phRef}
                defaultValue={fmtD(phone)}
                onInput={onPhInput}
                onChange={onPhInput}
                type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="998 90 123 45 67"
                className="w-full bg-[var(--panel)] border border-navy-line rounded-2xl px-3.5 py-3.5 text-[15px] font-semibold tracking-wide outline-none focus:border-[var(--acc)]"
              />
              {err ? <p className="mt-2 text-[12.5px] font-bold text-red-600">{err}</p> : null}
              <button
                disabled={!okPh(phone) || busy}
                onClick={sendCode}
                className="mt-4 w-full bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold rounded-2xl py-3.5 disabled:opacity-50 cursor-pointer disabled:cursor-default"
              >
                {busy ? '…' : t.obNext}
              </button>
            </div>
          ) : (
            <div>
              <div className="text-[17px] font-extrabold text-center">{t.otpTitle}</div>
              <p className="mt-1.5 text-[13.5px] text-[var(--mut2)] font-medium text-center">{t.otpSub.replace('{phone}', '+' + fmtD(phone))}</p>
              <input
                data-autofocus
                ref={codeRef}
                defaultValue=""
                onInput={onCodeInput}
                onChange={onCodeInput}
                inputMode="numeric" autoComplete="one-time-code" placeholder="––––––"
                className="mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-2xl px-3.5 py-3.5 text-[18px] font-extrabold tracking-[8px] text-center outline-none focus:border-[var(--acc)]"
              />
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
                  if (!okPh(phone) || busy) return
                  setErr('')
                  try { const j = await custOtpRequest(to9(phone)); setWait(j.wait || 60) } catch (e: any) { setErr(e?.code === 'too_many' ? t.otpTooMany : t.otpFail) }
                }}
                className="mt-3 w-full text-center text-[12.5px] font-bold text-[var(--mut2)] disabled:opacity-50 cursor-pointer disabled:cursor-default"
              >
                {wait > 0 ? t.otpResendIn.replace('{s}', String(wait)) : t.otpResend}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
