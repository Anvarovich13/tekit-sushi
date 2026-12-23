import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { lockPageScroll } from '../lib/scrolllock'
import { API_BASE } from '../lib/api'
import { tgUser, requestLocation, haptic, hasNativeBack as hasNativeBackBtn } from '../lib/tg'
import { useBackLayer } from '../lib/backstack'
import { IcPin, IcChevL, IcUser, IcLocate, IcCheck } from '../components/ui'
import OtpModal from '../components/OtpModal'

/* Maydon: ilovaning boshqa kartalari bilan bir xil — ikonka, kichik yorliq va
   qiymat bitta qatorda. Fokusda chegara mavzu rangiga o'tadi. */
const field = 'flex items-center gap-3 rounded-2xl bg-[var(--bg)] border border-[var(--line2)] px-3.5 py-2.5 focus-within:border-[var(--acc)] focus-within:ring-2 focus-within:ring-[var(--acc-ring)] transition-shadow'
const fieldIcon = 'shrink-0 w-10 h-10 rounded-xl grid place-items-center bg-[var(--acc-soft10)] text-[var(--acc)]'
const fieldInput = 'w-full bg-transparent p-0 mt-0.5 font-bold text-[var(--ink)] placeholder:text-[var(--mut3)] placeholder:font-semibold outline-none'
const mainBtn = 'press w-full py-3.5 rounded-2xl text-[15px] font-extrabold flex items-center justify-center gap-2 active:scale-[.98] transition-all'
const btnOn = 'bg-[var(--btn)] text-[var(--btn-ink)]'
const btnOff = 'bg-[var(--soft)] text-[var(--mut2)] cursor-default'

const IcPhone = ({ s = 18 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z" />
  </svg>
)

export default function Onboarding() {
  const { t, user, cust, saveUser, closeOb, showToast } = useStore()
  /* Yopish (orqaga/X) har doim savat sahifasiga qaytaradi, buyurtma sahifasiga emas:
     onboarding yopilsa checkout maydonlari bo'sh qoladi — foydalanuvchi savatga
     qaytadi va keyin yana davom etsa oyna qayta chiqadi (egа qarori 2026-12-22). */
  const nav = useNavigate()
  const u = tgUser()
  const first = !user
  /* Tahrirlash rejimi: raqami bor mijoz profildan ochdi. Sarlavha boshqacha,
     orqaga profilning o'zida qoldiradi, raqam o'zgarmagan bo'lsa SMS kod
     so'ralmaydi. Ochilgandagi holat saqlanadi (saqlash paytida almashmasin). */
  const oldPhone = user?.phone || cust?.phone || ''
  const [edit] = React.useState(() => !!oldPhone)
  const [step, setStep] = React.useState(0)
  const [name, setName] = React.useState(user?.name || cust?.name || u?.first_name || '')
  // Raqam maydoni 998 ni o'chirmaydi: 998 bilan yozilsa ham qoladi, 9 xona ham qabul qilinadi
  const digitsOf = (v: string) => { let d = (v || '').replace(/\D/g, ''); if (d.startsWith('998')) d = d.slice(3); return d.slice(-9) }
  const [phoneD, setPhoneD] = React.useState(oldPhone ? '998' + digitsOf(oldPhone) : '')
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
    if (!edit) nav('/cart')
  }
  /* Telegramning native BackButton stekiga yozilamiz: onboarding ochiq turganda
     "orqaga" aynan shu oynani boshqaradi. */
  const z = useBackLayer(true, backAction)

  React.useEffect(() => {
    const unlock = lockPageScroll()
    return () => { unlock() }
  }, [])

  /* Escape (kompyuter): orqaga bilan bir xil. Kod oynasi ochiq bo'lsa u o'zini yopadi. */
  const backRef = React.useRef(backAction); backRef.current = backAction
  React.useEffect(() => {
    if (otpOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') backRef.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [otpOpen])

  /* Manzil qidiruvi: foydalanuvchi yozgan sari /api/geocode?q=... (Photon,
     Toshkent chegarasida) so'rov yuboriladi, 350ms debounce bilan. Taklifni
     tanlaganda manzil ham, koordinatalar ham o'rnatiladi (Millennium uchun lat/lon
     kerak). Faqat QO'LDA yozilganda qidiriladi: aniqlash (detect) yoki taklif
     tanlash orqali qo'yilgan manzilni qayta qidirmaymiz (typedRef shuni nazorat qiladi). */
  const typedRef = React.useRef(false)
  const searchSeq = React.useRef(0)
  const [sugs, setSugs] = React.useState<{ label: string; title?: string; sub?: string; lat: number; lon: number }[]>([])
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

  const samePhone = edit && to9(phoneD) === digitsOf(oldPhone)
  /* Tahrirlash: faqat ism va raqam saqlanadi, manzilga tegilmaydi */
  const saveEdit = () => {
    haptic('success')
    saveUser({ tg_id: u?.id, name: name.trim(), phone: '+998' + to9(phoneD) })
    showToast(t.obSaved)
    closeOb()
  }
  const next = () => {
    if (!valid1) return
    if (samePhone) { saveEdit(); return }
    haptic(); setConfirmOpen(true)
  }

  const commit = (a: string) => {
    haptic('success')
    saveUser({ tg_id: u?.id, name: name.trim() || u?.first_name || 'Mijoz', phone: '+998' + to9(phoneD), addr: a.trim(), lat: coords?.lat, lon: coords?.lon })
    closeOb()
  }

  const title = step === 1 ? t.obLocTitle : edit ? t.obEditTitle : t.obHi
  const sub = step === 1 ? t.obLocSub : edit ? t.obEditSub : t.obSub1

  return (
    /* Mobilda oddiy ilova sahifasi: Profil bilan bir xil header, naqshli brend
       kartochka va oq (tunda to'q) kartada maydonlar. Desktopda (lg+) shu
       mazmun markazdagi oynada, orqasi xira. Fon bosilganda yopilmaydi: yopish
       faqat orqaga tugmasi orqali. z-index orqaga-stekdan olinadi, shunda SMS
       kod oynasi doim shu sahifaning USTIDA chiqadi. */
    <div className="fixed inset-0" style={{ zIndex: z || 86 }} role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[var(--bg)] lg:bg-black/55 lg:backdrop-blur-md" aria-hidden="true" />
      <div className="absolute inset-0 overflow-y-auto overscroll-contain lg:grid lg:place-items-center lg:p-6">
        <div className="tk-ob relative min-h-full flex flex-col text-[var(--ink)] lg:min-h-0 lg:w-[440px] lg:bg-[var(--sheet)] lg:rounded-[28px] lg:overflow-hidden lg:shadow-[0_40px_120px_rgba(4,10,40,.45)]">
          <header className="sticky top-0 z-10 bg-[var(--hdr-bg)] shadow-[inset_0_-1px_0_var(--hdr-line)] lg:static lg:bg-transparent lg:shadow-none lg:!rounded-none lg:!p-0"
            style={{ paddingTop: 'calc(var(--hdr-title-top, 0px) + 4px)', paddingBottom: 'calc(var(--hdr-title-top, 0px) + 4px)', borderRadius: '0 0 36px 36px' }}>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 min-h-[40px] px-4 lg:px-5 lg:pt-4 text-white lg:text-[var(--ink)]" style={{ paddingInline: 'max(16px, var(--tg-ctl-side, 0px))' }}>
              {/* Telegramda native BackButton bor, ikki marta chiqmasin */}
              {!hasNativeBack ? (
                <button onClick={backAction} aria-label="back"
                  className="press w-10 h-10 rounded-xl grid place-items-center text-white/90 lg:text-[var(--mut2)] lg:bg-[var(--panel)] lg:border lg:border-[var(--line2)] lg:hover:text-[var(--ink)] active:scale-95 transition-all">
                  <IcChevL s={18} />
                </button>
              ) : <span />}
              <div className="text-[20px] lg:text-[18px] font-extrabold leading-tight text-center truncate">{edit ? t.obEditTitle : t.obReg}</div>
              {/* Qadamlar faqat ro'yxatdan o'tishda: tahrirlash bitta sahifa */}
              {!edit ? (
                <div className="flex justify-end gap-1.5" aria-hidden="true">
                  {[0, 1].map(i => (
                    <span key={i} className={`h-2 rounded-full transition-all ${i === step ? 'w-5 bg-white lg:bg-[var(--acc)]' : 'w-2 bg-white/35 lg:bg-[var(--line2)]'}`} />
                  ))}
                </div>
              ) : <span />}
            </div>
          </header>

          <div className="px-4 pt-4 pb-[calc(var(--sab)+28px)] space-y-2.5 lg:px-5 lg:pb-6">
            <div className="tekit-pattern rounded-[18px] p-4 flex items-center gap-3.5 shadow-lg">
              <img src="/logo-light.png" className="relative w-12 h-12 object-contain shrink-0" alt="" />
              <div className="relative min-w-0 text-white">
                <div className="text-[16px] font-extrabold leading-tight">{edit && step === 0 ? (name.trim() || t.brand) : title}</div>
                <div className="mt-1 text-[12.5px] text-white/75 font-medium leading-snug">{sub}</div>
              </div>
            </div>

            {step === 0 ? (
              <form className="bg-[var(--panel)] border border-navy-line rounded-[18px] p-3.5 space-y-2.5 anim-up" onSubmit={(e) => { e.preventDefault(); next() }}>
                <label className={field}>
                  <span className={fieldIcon}><IcUser s={19} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-bold text-[var(--mut2s)]">{t.yourName}</span>
                    <input className={fieldInput} value={name} autoComplete="name" maxLength={60} onChange={e => setName(e.target.value)} placeholder={u?.first_name || 'Nurmuhammad'} />
                  </span>
                </label>
                <label className={field}>
                  <span className={fieldIcon}><IcPhone s={19} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-bold text-[var(--mut2s)]">{t.phone}</span>
                    <input className={fieldInput} type="tel" inputMode="numeric" autoComplete="tel" value={fmtPhone(phoneD)} onChange={e => { let r = e.target.value.replace(/\D/g, '').slice(0, 12); if (r.startsWith('998')) r = r.slice(3); setPhoneD('998' + r.slice(0, 9)) }} placeholder="+998 90 123 45 67" />
                  </span>
                </label>
                {edit && !samePhone && okPh(phoneD) && (
                  <p className="px-1 text-[12.5px] font-semibold text-[var(--mut)]">{t.obNewCode}</p>
                )}
                <button type="submit" disabled={!valid1} className={`${mainBtn} ${valid1 ? btnOn : btnOff}`}>
                  {samePhone ? t.aSave : t.obNext}
                </button>
                {/* "Keyinroq" tugmasi olib tashlandi (egа qarori 2026-12-22):
                 ism va raqamni hozir kiritish majburiy, o'tkazib yuborish yo'q. */}
              </form>
            ) : (
              <div className="bg-[var(--panel)] border border-navy-line rounded-[18px] p-3.5 space-y-2.5 anim-up">
                <button onClick={detect} disabled={busy}
                  className={`${mainBtn} bg-[var(--acc-soft15)] text-[var(--acc)] disabled:opacity-60`}>
                  {busy ? <span className="w-4 h-4 border-2 border-[var(--acc-line50)] border-t-[var(--acc)] rounded-full animate-spin" /> : <IcLocate s={18} />}
                  {busy ? t.obLocDetecting : t.obLocBtn}
                </button>
                {locState !== 'idle' && (
                  <div className={`flex items-center gap-1.5 px-1 text-[12.5px] font-bold ${locState === 'ok' ? 'text-[var(--ok)]' : 'text-[var(--mut)]'}`}>
                    {locState === 'ok' && <IcCheck s={14} />}{locState === 'ok' ? t.obLocOk : t.obLocFail}
                  </div>
                )}
                <label className={field + ' !items-start'}>
                  <span className={fieldIcon}><IcPin s={19} /></span>
                  <textarea className={fieldInput + ' min-h-[72px] resize-none'} value={addr} onChange={e => { typedRef.current = true; setAddr(e.target.value); if (locState === 'ok') setLocState('idle') }} placeholder={t.addressPh} aria-label={t.obLocTitle} />
                </label>
                {sugs.length > 0 && (
                  <div className="bg-[var(--bg)] border border-[var(--line2)] rounded-2xl overflow-hidden divide-y divide-[var(--line)]">
                    {sugs.map((sg, i) => (
                      <button key={i} type="button" onClick={() => pickSug(sg)}
                        className="block w-full text-left px-3.5 py-2.5 active:bg-[var(--soft)] [@media(hover:hover)]:hover:bg-[var(--soft)] transition-colors">
                        <span className="block truncate text-[13.5px] font-extrabold">{sg.title || sg.label}</span>
                        {sg.sub ? <span className="block truncate text-[12px] font-semibold text-[var(--mut2s)] mt-0.5">{sg.sub}</span> : null}
                      </button>
                    ))}
                  </div>
                )}
                <button onClick={() => commit(addr)} disabled={addr.trim().length < 5 || busy}
                  className={`${mainBtn} ${addr.trim().length >= 5 && !busy ? btnOn : btnOff}`}>
                  {t.obDone}
                </button>
              </div>
            )}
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
        onVerified={() => { setOtpOpen(false); if (edit) { saveEdit(); return } haptic('success'); setStep(1) }} />
        </div>
      </div>
    </div>
  )
}
