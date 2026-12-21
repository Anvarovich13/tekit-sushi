import React from 'react'
import { useStore } from '../lib/store'
import { lockPageScroll } from '../lib/scrolllock'
import { API_BASE } from '../lib/api'
import { tgUser, requestLocation, haptic } from '../lib/tg'
import { IcPin } from '../components/ui'

const input = 'w-full bg-white border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium text-[#101821] outline-none focus:border-navy focus:ring-2 focus:ring-navy/10 placeholder:text-[#A2A9C6]'

export default function Onboarding() {
  const { t, user, saveUser, closeOb } = useStore()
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

  // Telegram orqali raqam ulashish (web_app_request_phone): foydalanuvchi tasdiqlasa
  // raqam BOTga contact sifatida keladi, webhook uni bot_users.phone ga yozadi.
  const [tgPh, setTgPh] = React.useState<'idle' | 'sent' | 'fail'>('idle')
  const askTgPhone = React.useCallback(() => {
    const wa: any = (window as any).Telegram?.WebApp
    if (!wa?.requestPhone) { setTgPh('fail'); return }
    try {
      const h = (e: any) => {
        const st = typeof e === 'string' ? e : (e?.status || e?.detail?.status)
        try { wa.offEvent('phoneRequested', h) } catch {}
        if (st === 'sent') {
          setTgPh('sent'); haptic('success')
          setTimeout(async () => {
            try {
              const r = await fetch('/api/me', { headers: { 'X-Init-Data': wa.initData } })
              const j = r.ok ? await r.json() : null
              if (j?.ok && j.phone) setPhoneD('998' + digitsOf(j.phone))
            } catch {}
          }, 1500)
        } else setTgPh('fail')
      }
      wa.onEvent('phoneRequested', h)
      wa.requestPhone()
    } catch { setTgPh('fail') }
  }, [])

  React.useEffect(() => {
    const unlock = lockPageScroll()
        return () => { unlock() }
  }, [])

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
  const commit = (a: string) => {
    haptic('success')
    saveUser({ tg_id: u?.id, name: name.trim() || u?.first_name || 'Mijoz', phone: '+998' + to9(phoneD), addr: a.trim(), lat: coords?.lat, lon: coords?.lon })
    closeOb()
  }

  return (
    <div className="tk-ob fixed inset-0 z-[70] bg-[var(--brand-blue)] overflow-y-auto">
      <div className="min-h-full flex flex-col">
        <div className="px-5 pt-[calc(var(--sat)+22px)] pb-7 text-white lg:max-w-[620px] lg:mx-auto lg:pt-10">
          <div className="flex items-center justify-between">
            <div className="w-12 h-12 rounded-2xl bg-white grid place-items-center shadow-lg"><img src="/logo.png" alt="" className="w-8 h-8" /></div>
            <div className="flex gap-1.5">
              {[0, 1].map(i => (
                <span key={i} className={`w-2 h-2 rounded-full transition-all ${i <= step ? 'bg-white' : 'bg-white/25'}`} />
              ))}
            </div>
          </div>
          <h1 className="mt-7 text-[26px] font-extrabold leading-tight">{step === 0 ? t.obHi : t.obLocTitle}</h1>
          <p className="mt-1.5 text-[13.5px] text-white/70 font-medium">{step === 0 ? t.obSub1 : t.obLocSub}</p>
        </div>
        <div className="flex-1 bg-[#F6F7FB] rounded-t-[28px] px-5 pt-6 pb-[calc(env(safe-area-inset-bottom)+28px)] lg:flex-none lg:max-w-[520px] lg:mx-auto lg:rounded-[28px] lg:my-10 lg:pb-8 lg:shadow-[0_24px_60px_-24px_rgba(0,0,0,.45)]">
          {step === 0 ? (
            <div className="space-y-3.5 anim-up">
              <div>
                <div className="text-[12px] font-bold text-[#8A93B8] mb-1.5">{t.yourName}</div>
                <input className={input} value={name} onChange={e => setName(e.target.value)} placeholder={u?.first_name || 'Nurmuhammad'} />
              </div>
              <div>
                <div className="text-[12px] font-bold text-[#8A93B8] mb-1.5">{t.phone}</div>
                <input className={input} type="tel" inputMode="numeric" value={fmtPhone(phoneD)} onChange={e => { let r = e.target.value.replace(/\D/g, '').slice(0, 12); if (r.startsWith('998')) r = r.slice(3); setPhoneD('998' + r.slice(0, 9)) }} placeholder="+998 90 123 45 67" />
              </div>
              {!!u && (
                <div>
                  <button onClick={askTgPhone} type="button"
                    className={`w-full py-2.5 rounded-xl border border-navy-line bg-white text-[13px] font-bold press ${tgPh === 'sent' ? 'text-emerald-600 border-emerald-300' : 'text-navy'}`}>
                    {tgPh === 'sent' ? t.obTgSent : t.obTgPhone}
                  </button>
                  {tgPh === 'fail' && <div className="mt-1 text-center text-[11.5px] font-semibold text-amber-600">{t.obTgFail}</div>}
                </div>
              )}
              <button onClick={() => { if (valid1) { haptic(); setStep(1) } }}
                className={`w-full py-3.5 rounded-2xl text-[14.5px] font-extrabold press transition-all ${valid1 ? 'bg-navy text-white shadow-[0_8px_20px_-6px_rgba(15,30,154,.45)]' : 'bg-white text-[#A2A9C6] border border-navy-line'}`}>
                {t.obNext}
              </button>
              <button onClick={() => commit('')} className="w-full py-3 text-[13px] font-bold text-[#8A93B8] press">{t.obSkip}</button>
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
              <textarea className={input + ' min-h-[92px] resize-none'} value={addr} onChange={e => setAddr(e.target.value)} placeholder={t.addressPh} />
              <button onClick={() => commit(addr)} disabled={addr.trim().length < 5 || busy}
                className={`w-full py-3.5 rounded-2xl text-[14.5px] font-extrabold press transition-all ${addr.trim().length >= 5 ? 'bg-navy text-white shadow-[0_8px_20px_-6px_rgba(15,30,154,.45)]' : 'bg-white text-[#A2A9C6] border border-navy-line'}`}>
                {t.obDone}
              </button>
              <button onClick={() => commit('')} className="w-full py-3 text-[13px] font-bold text-[#8A93B8] press">{t.obSkip}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
