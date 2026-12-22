import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { lockPageScroll } from '../lib/scrolllock'
import { API_BASE } from '../lib/api'
import { tgUser, requestLocation, haptic, hasNativeBack as hasNativeBackBtn } from '../lib/tg'
import { useBackLayer } from '../lib/backstack'
import { IcPin, IcChevL } from '../components/ui'
import OtpModal from '../components/OtpModal'

const input = 'w-full bg-[var(--bg2)] border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium text-[var(--ink)] outline-none focus:border-navy focus:ring-2 focus:ring-navy/10'

export default function Onboarding() {
  const { t, user, saveUser, closeOb } = useStore()
  /* Yopish (orqaga/X) har doim savat sahifasiga qaytaradi, buyurtma sahifasiga emas:
     onboarding yopilsa checkout maydonlari bo'sh qoladi — foydalanuvchi savatga
     qaytadi va keyin yana davom etsa oyna qayta chiqadi (egа qarori 2026-12-22). */
  const nav = useNavigate()
  const u = tgUser()
  const first = !user
  const [step, setStep] = React.useState(0)
  const [name, setName] = React.useState(user?.name || u?.first_name || '')
  // Raqam maydoni 998 ni o'chirmaydi: 998 bilan yozilsa ham qoladi, 9 xona ham qabul qilinadi
  const digitsOf = (v: string) => { let d = (v || '').replace(/\D/g, ''); if (d.startsWith('998')) d = d.slice(3); return d.slice(-9) }
  const [phoneD, setPhoneD] = React.useState(user?.phone ? '998' + digitsOf(user?.phone || '') : '')
  const fmtPhone = (d: string) => { const n = d.replace(/^998/, ''); return '+998 ' + [n.slice(0, 2), n.slice(2, 5), n.slice(5, 7), n.slice(7, 9)].filter(Boolean).join(' ') }
  const to9 = (d: string) => (d.length === 12 && d.startsWith('998') ? d.slice(3) : d)
  const okPh = (d: string) => d.length === 9 || (d.length === 12 && d.startsWith('998'))
  const [addr, setAddr] = React.useState(user?.addr || '')
  const [coords, setCoords] = React.useState<{ lat: number; lon: number } | null>(user?.lat != null ? { lat: user.lat, lon: user.lon! } : null)
  const [busy, setBusy] = React.useState(false)
  const [locState, setLocState] = React.useState<'idle' | 'ok' | 'fail'>(user?.addr ? 'ok' : 'idle')

  /* Raqam tasdiqlash oqimi: "Davom etish" bosilganda avval popup ("Raqam to'g'rimi?"),
     tasdiqlangach SMS kod kiritish oynasi (OtpModal) ochiladi. Kod to'g'ri kelsa
     2-qadamga (manzil) o'tamiz. */
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [otpOpen, setOtpOpen] = React.useState(false)

  /* Orqaga xatti-harakati: 1-qadamda 0-qadamga qaytamiz, 0-qadamda oynani yopamiz.
     SMS kod oynasi (OtpModal) o'z qatlamini o'zi boshqaradi. Telegramda (BackButton
     ishlaydigan versiyada) Telegramning o'z orqaga tugmasi ishlaydi, webda esa
     headerdagi ko'rinadigan orqaga tugmasi — ikkalasi ham shu funksiyani chaqiradi. */
  const hasNativeBack = hasNativeBackBtn()
  const backAction = () => {
    haptic('light')
    if (confirmOpen) { setConfirmOpen(false); return }
    if (step === 1) { setStep(0); return }
    closeOb()
    nav('/cart')
  }
  /* Telegramning native BackButton stekiga yozilamiz: onboarding ochiq turganda
     "orqaga" aynan shu oynani boshqaradi. */
  useBackLayer(true, backAction)

  React.useEffect(() => {
    const unlock = lockPageScroll()
        return () => { unlock() }
  }, [])

  /* Manzil qidiruvi: foydalanuvchi yozgan sari /api/geocode?q=... (Nominatim,
     Toshkent chegarasida) so'rov yuboriladi, 350ms debounce bilan. Taklifni
     tanlaganda manzil ham, koordinatalar ham o'rnatiladi (Millennium uchun lat/lon
     kerak). Faqat QO'LDA yozilganda qidiriladi: aniqlash (detect) yoki taklif
     tanlash orqali qo'yilgan manzilni qayta qidirmaymiz (typedRef shuni nazorat qiladi). */
  const typedRef = React.useRef(false)
  const searchSeq = React.useRef(0)
  const [sugs, setSugs] = React.useState<{ label: string; lat: number; lon: number }[]>([])
  React.useEffect(() => {
    if (step !== 1 || !typedRef.current) return
    const q = addr.trim()
    if (q.length < 3) { setSugs([]); return }
    const seq = ++searchSeq.current
    const tm = setTimeout(async () => {
      try {
        const r = await fetch(`${API_BASE}/api/geocode?q=${encodeURIComponent(q)}`)
        const j = r.ok ? await r.json() : null
        if (seq === searchSeq.current) setSugs(j?.ok && Array.isArray(j.results) ? j.results : [])
      } catch { if (seq === searchSeq.current) setSugs([]) }
    }, 350)
    return () => clearTimeout(tm)
  }, [addr, step])

  const detect = React.useCallback(async () => {
    setBusy(true)
    const loc = await requestLocation()
    if (!loc) { setBusy(false); setLocState('fail'); haptic('error'); return }
    try {
      const r = await fetch(`${API_BASE}/api/geocode?lat=${loc.lat}&lon=${loc.lon}`)
      const j = r.ok ? await r.json() : null
      setCoords(loc)
      if (j?.ok && j.addr) { setAddr(j.addr); setLocState('ok'); haptic('success') }
      else setLocState('fail')
    } catch { setCoords(loc); setLocState('fail') }
    setBusy(false)
  }, [])

  React.useEffect(() => {
    if (step === 1 && first && !addr && !busy && locState === 'idle') detect()
  }, [step])

  const valid1 = name.trim().length > 1 && okPh(phoneD)
  /* Taklif tanlandi: manzil matni + koordinatalar birga o'rnatiladi */
  const pickSug = (sg: { label: string; lat: number; lon: number }) => {
    typedRef.current = false
    setAddr(sg.label); setCoords({ lat: sg.lat, lon: sg.lon })
    setSugs([]); setLocState('ok'); haptic('success')
  }

  const commit = (a: string) => {
    haptic('success')
    saveUser({ tg_id: u?.id, name: name.trim() || u?.first_name || 'Mijoz', phone: '+998' + to9(phoneD), addr: a.trim(), lat: coords?.lat, lon: coords?.lon })
    closeOb()
  }

  return (
    /* Qatlam tuzilishi: mobilda o'zgarishsiz to'liq ekran (ko'k fon + oq panel).
       Desktopda (lg+) katta ko'k fon OLIB TASHLANDI: endi markazda faqat bitta
       yorug' kartochka — logo, sarlavha/izoh va inputlar bir joyda. Orqada esa
       faqat qoraytirilgan blur fon qoladi. Oyna barcha qatlamlar (checkout
       sidebar z-80, modallar) USTIDA ko'rinadi (z-[95]) — buyurtma sahifasi
       ortida qolib qolmaydi. Fon bosilganda oyna yopilmaydi: yopish faqat
       mavjud orqaga/yopish boshqaruvi orqali. */
    <div className="fixed inset-0 z-[95]">
      <div className="absolute inset-0 bg-[var(--brand-blue)] lg:bg-black/55 lg:backdrop-blur-md" aria-hidden="true" />
      <div className="absolute inset-0 overflow-y-auto">
        <div className="tk-ob relative min-h-full flex flex-col bg-[var(--brand-blue)] lg:min-h-0 lg:w-[440px] lg:mx-auto lg:my-[6vh] lg:bg-[var(--bg)] lg:rounded-[28px] lg:overflow-hidden lg:shadow-[0_40px_120px_rgba(4,10,40,.45)]">
      <div className="min-h-full flex flex-col lg:min-h-0">
        <div className="px-5 pt-[calc(var(--sat)+22px)] pb-7 text-white lg:pt-8 lg:pb-1 lg:text-[var(--ink)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {/* Webda ko'rinadigan orqaga tugmasi: Telegramda native BackButton bor,
                  ikki marta chiqmasligi uchun ko'rsatmaymiz (MapPicker bilan bir xil qoida). */}
              {!hasNativeBack && (
                <button onClick={backAction} aria-label="Orqaga"
                  className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 grid place-items-center text-white press shrink-0 lg:bg-[var(--bg2)] lg:border-[var(--line2)] lg:text-[var(--ink)]">
                  <IcChevL s={20} />
                </button>
              )}
              <div className="w-12 h-12 rounded-2xl bg-white grid place-items-center shadow-lg lg:bg-[var(--bg2)] lg:border lg:border-[var(--line2)] lg:shadow-none"><img src="/logo.png" alt="" className="w-8 h-8" /></div>
            </div>
            <div className="flex gap-1.5">
              {[0, 1].map(i => (
                <span key={i} className={`w-2 h-2 rounded-full transition-all ${i <= step ? 'bg-white lg:bg-navy' : 'bg-white/25 lg:bg-navy/20'}`} />
              ))}
            </div>
          </div>
          <h1 className="mt-7 text-[26px] font-extrabold leading-tight">{step === 0 ? t.obHi : t.obLocTitle}</h1>
          <p className="mt-1.5 text-[13.5px] text-white/70 font-medium lg:text-[var(--mut)]">{step === 0 ? t.obSub1 : t.obLocSub}</p>
        </div>
        <div className="flex-1 bg-[var(--bg)] rounded-t-[28px] px-5 pt-6 pb-[calc(env(safe-area-inset-bottom)+28px)] lg:flex-none lg:px-6 lg:pt-3 lg:pb-8">
          {step === 0 ? (
            <div className="space-y-3.5 anim-up">
              <div>
                <div className="text-[12px] font-bold text-[var(--mut)] mb-1.5">{t.yourName}</div>
                <input className={input} value={name} onChange={e => setName(e.target.value)} placeholder={u?.first_name || 'Nurmuhammad'} />
              </div>
              <div>
                <div className="text-[12px] font-bold text-[var(--mut)] mb-1.5">{t.phone}</div>
                <input className={input} type="tel" inputMode="numeric" value={fmtPhone(phoneD)} onChange={e => { let r = e.target.value.replace(/\D/g, '').slice(0, 12); if (r.startsWith('998')) r = r.slice(3); setPhoneD('998' + r.slice(0, 9)) }} placeholder="+998 90 123 45 67" />
              </div>
              <button onClick={() => { if (valid1) { haptic(); setConfirmOpen(true) } }}
                className={`w-full py-3.5 rounded-2xl text-[14.5px] font-extrabold press transition-all ${valid1 ? 'bg-navy text-white shadow-[0_8px_20px_-6px_rgba(15,30,154,.45)]' : 'bg-[var(--bg2)] text-[var(--mut3)] border border-navy-line'}`}>
                {t.obNext}
              </button>
              {/* "Keyinroq" tugmasi olib tashlandi (egа qarori 2026-12-22):
               ism va raqamni hozir kiritish majburiy, o'tkazib yuborish yo'q. */}
            </div>
          ) : (
            <div className="space-y-3.5 anim-up">
              <button onClick={detect} disabled={busy}
                className="w-full py-4 rounded-2xl bg-navy text-white text-[14.5px] font-extrabold press shadow-[0_8px_20px_-6px_rgba(15,30,154,.45)] flex items-center justify-center gap-2.5 disabled:opacity-60">
                {busy ? <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : (
                  <IcPin s={18} />
                )}
                {busy ? t.obLocDetecting : t.obLocBtn}
              </button>
              {locState !== 'idle' && (
                <div className={`text-[12.5px] font-bold ${locState === 'ok' ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {locState === 'ok' ? t.obLocOk : t.obLocFail}
                </div>
              )}
              <textarea className={input + ' min-h-[92px] resize-none'} value={addr} onChange={e => { typedRef.current = true; setAddr(e.target.value); if (locState === 'ok') setLocState('idle') }} placeholder={t.addressPh} />
              {sugs.length > 0 && (
                <div className="bg-[var(--bg2)] border border-navy-line rounded-xl overflow-hidden divide-y divide-[var(--line)] shadow-[0_12px_28px_-14px_rgba(15,30,154,.3)]">
                  {sugs.map((sg, i) => (
                    <button key={i} type="button" onClick={() => pickSug(sg)}
                      className="block w-full text-left px-3.5 py-2.5 text-[13px] font-semibold text-[var(--ink)] hover:bg-[var(--soft)] press">
                      <span className="block truncate">{sg.label}</span>
                    </button>
                  ))}
                </div>
              )}
              <button onClick={() => commit(addr)} disabled={addr.trim().length < 5 || busy}
                className={`w-full py-3.5 rounded-2xl text-[14.5px] font-extrabold press transition-all ${addr.trim().length >= 5 ? 'bg-navy text-white shadow-[0_8px_20px_-6px_rgba(15,30,154,.45)]' : 'bg-[var(--bg2)] text-[var(--mut3)] border border-navy-line'}`}>
                {t.obDone}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 1-qadam: "Raqam to'g'rimi?" tasdiqlash oynasi
        Oyna va tugmalar tema tokenlari bilan chiziladi, qattiq rang yo'q:
        - panel --panel, chegara --line2 (tunda --line panel bilan deyarli bir xil
          bo'lib qolib, oyna qirrasi ko'rinmas edi);
        - asosiy tugma --btn/--btn-ink: kunduz brend ko'k + oq matn, tunda
          och ko'k (#29A8E0) + to'q matn, xuddi ilovaning boshqa tugmalari kabi;
        - raqam rangi .ob-confirm-phone (kunduz brend ko'k, tunda och ko'k). */}
      {confirmOpen && (
        <div className="fixed inset-0 z-[85] bg-[rgba(10,15,24,.62)] grid place-items-center p-6" onClick={() => setConfirmOpen(false)}>
          <div className="w-full max-w-[340px] bg-[var(--panel)] border border-[var(--line2)] rounded-3xl p-5 text-center shadow-2xl anim-up" onClick={(e) => e.stopPropagation()}>
            <div className="text-[16px] font-extrabold text-[var(--ink)]">{t.obConfirmTitle}</div>
            <div className="ob-confirm-phone mt-1.5 text-[18px] font-extrabold tracking-wide">{fmtPhone(phoneD)}</div>
            <button onClick={() => { setConfirmOpen(false); setOtpOpen(true) }}
              className="mt-4 w-full py-3 rounded-2xl bg-[var(--btn)] text-[var(--btn-ink)] text-[14px] font-extrabold press">
              {t.obConfirmYes}
            </button>
            <button onClick={() => setConfirmOpen(false)}
              className="mt-2 w-full py-2.5 rounded-2xl bg-[var(--bg)] border border-[var(--line2)] text-[var(--mut)] text-[13px] font-bold press">
              {t.obConfirmEdit}
            </button>
          </div>
        </div>
      )}

      {/* 2-qadam: SMS kod oynasi (kod avtomatik yuboriladi, qayta yuborish ham bor) */}
      <OtpModal open={otpOpen} onClose={() => setOtpOpen(false)} phoneD={to9(phoneD)} name={name.trim()}
        onVerified={() => { setOtpOpen(false); haptic('success'); setStep(1) }} />
        </div>
      </div>
    </div>
  )
}
