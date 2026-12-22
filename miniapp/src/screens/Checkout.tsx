import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore, pName, type Branch } from '../lib/store'
import { API_BASE, custAddresses, custAddressDel, custMe, type CustAddr } from '../lib/api'
import { fmt } from '../lib/money'
import { haptic, openPayPage, tgInitData, requestLocation } from '../lib/tg'
import { TopBar, BigButton, IcTruck, IcCheck, IcPin, IcStore, IcChevR, IcCash, IcCard } from '../components/ui'
import MapPicker from '../components/MapPicker'
import { LoadingScreen } from '../components/status'
import { PickupModal, MapLinksModal, pickupSummary, branchLabel } from '../components/Fulfillment'

const Line = ({ label, children }: any) => <div><div className="text-[13px] font-bold text-[var(--mut2)] mb-1.5">{label}</div>{children}</div>

export default function Checkout({ variant = 'page', onBack, onDone }: { variant?: 'page' | 'panel'; onBack?: () => void; onDone?: () => void }) {
  const { t, lang, cart, myOrders, setLang, clearCart, user, saveUser, saveMyOrder, refreshOrders, mode, setMode, deliveryCfg, pickup, ff, cust, coins, refreshCoins, coinCfg, openOb } = useStore()
  const nav = useNavigate()
  const panel = variant === 'panel'
  const sum = cart.filter(l => l.q > 0).reduce((s, l) => s + l.q * l.price, 0)
  const last = myOrders[0]
  const [name, setName] = React.useState(last?.name || user?.name || '')
  // +998 avtomatik: faqat 9 ta raqam (2 xil kod + 7 raqam) yoziladi
  const digitsOf = (v: string) => { let d = (v || '').replace(/\D/g, ''); if (!d.startsWith('998') && d.length === 9) d = '998' + d; return d.slice(0, 12) }
  const [phoneD, setPhoneD] = React.useState(digitsOf(last?.phone || user?.phone || ''))
  const fmtNat = (d: string) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ')
  const phone9 = (d: string) => (d.length === 12 && d.startsWith('998') ? d.slice(3) : d)
  const okPh = (d: string) => d.length === 9 || (d.length === 12 && d.startsWith('998'))
  const [addr, setAddr] = React.useState(last?.addr || user?.addr || '')
  const [pay, setPay] = React.useState<'cash' | 'online'>('cash')
  const [note, setNote] = React.useState('')
  /* "Boshqa odamga yuborish": buyurtma boshqa odam nomiga bo'lsa, olib
     boruvchining ismi va raqami kiritiladi va o'sha raqamga SMS ketadi. */
  const [sendOther, setSendOther] = React.useState(false)
  const [otherName, setOtherName] = React.useState('')
  const [otherPhoneD, setOtherPhoneD] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState('')
  /* To'lov provayderi javob bermadi (payment_unavailable): naqdga o'tish /
     qayta urinish oynasi. Bu paytda buyurtma umuman saqlanmagan bo'ladi. */
  const [payFail, setPayFail] = React.useState(false)
  const [done, setDone] = React.useState<{ oid: number; payWarn?: boolean; payUrl?: string } | null>(null)

  /* Zakaz yuborilgach: 2 sekund "qabul qilindi" ekrani ko'rinadi, so'ng
     avtomatik ravishda Buyurtmalar sahifasiga o'tadi. */
  React.useEffect(() => {
    if (!done) return
    /* Olib ketishda avtomatik o'tish YO'Q: filial lokatsiyasini ko'rishga
       vaqt beriladi, "Buyurtmalar" tugmasi o'zi olib boradi. */
    if (mode === 'pickup') return
    /* Onlayn to'lov: Buyurtmalarga emas, to'lov sahifasiga o'tiladi */
    if (done.payUrl) return
    const tm = setTimeout(() => { if (panel && onDone) onDone(); else nav('/orders') }, 2000)
    return () => clearTimeout(tm)
  }, [done, panel, onDone, nav, mode])
  const [promoCode, setPromoCode] = React.useState('')
  const [promoPct, setPromoPct] = React.useState(0)
  const [promoMsg, setPromoMsg] = React.useState('')
  const [promoBusy, setPromoBusy] = React.useState(false)
  const [sugs, setSugs] = React.useState<{ label: string; lat: number; lon: number }[]>([])
  const [mapOpen, setMapOpen] = React.useState(false)
  const [pickOpen, setPickOpen] = React.useState(false)
  const [mapB, setMapB] = React.useState<Branch | null>(null)
  /* Olib ketish buyurtmasi: muvaffaqiyat ekranida filial lokatsiyasi ko'rsatiladi */
  const isPick = mode === 'pickup' && !!pickup?.branch
  const pickupBranch = isPick ? (ff.branches.find(b => b.id === pickup!.branch) || null) : null
  const sugT = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const sugSeq = React.useRef(0)
  const [locBusy, setLocBusy] = React.useState(false)
  const [locMsg, setLocMsg] = React.useState('')
  /* Saqlangan manzillar va manzil tafsilotlari (faqat yetkazib berishda so'raladi) */
  const [ad, setAd] = React.useState({ building: '', housing: '', entrance: '', floor: '', apartment: '', passcode: '', gate_passcode: '', note_driver: '', leave_on_door: false })
  const [savedAddrs, setSavedAddrs] = React.useState<CustAddr[]>([])
  const [addrId, setAddrId] = React.useState<number | null>(null)
  React.useEffect(() => {
    if (!cust) { setSavedAddrs([]); return }
    let alive = true
    custAddresses().then((l) => { if (alive) setSavedAddrs(l || []) }).catch(() => {})
    return () => { alive = false }
  }, [cust])
  const discount = promoPct > 0 ? Math.round(sum * promoPct / 100) : 0
  const threshold = deliveryCfg?.threshold || 200000
  // 200 000 so'mdan past buyurtma: narx Millennium/Noor API'dan avtomatik olinadi
  const [quote, setQuote] = React.useState<{ fee: number | null; coverage: string } | null>(null)
  React.useEffect(() => {
    if (mode !== 'delivery' || !addr.trim()) { setQuote(null); return }
    const tm = setTimeout(async () => {
      try {
        const r = await fetch('/api/delivery-quote', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subtotal: sum, address: addr, lat: user?.lat, lon: user?.lon }),
        })
        const j = await r.json()
        setQuote(j?.ok ? { fee: j.free ? 0 : (j.fee == null ? null : Math.max(0, Math.round(Number(j.fee) || 0))), coverage: j.coverage || 'unknown' } : null)
      } catch { setQuote(null) }
    }, 400)
    return () => clearTimeout(tm)
  }, [sum, mode, addr, user?.lat, user?.lon])
  const dFee = mode === 'delivery' ? (sum >= threshold ? 0 : (quote?.fee ?? null)) : 0
  const outside = mode === 'delivery' && !!addr.trim() && quote?.coverage === 'outside'
  const grand = sum - discount + (dFee ?? 0)
  /* Coinlar: balans 20 000 dan oshsa buyurtmada ishlatiladi (1 coin = 1 so'm).
     Server ham balans va chegarani qayta tekshiradi — bu faqat UI old ko'rsatkichi. */
  const coinsBal = coins?.balance || 0
  const coinMax = Math.min(coinsBal, Math.max(0, grand))
  const [coinUse, setCoinUse] = React.useState('')
  const coinTyped = coins?.can_spend ? (parseInt(coinUse.replace(/\D/g, ''), 10) || 0) : 0
  const coinsUsed = coins?.can_spend ? Math.min(coinTyped, coinMax) : 0
  const payable = Math.max(0, grand - coinsUsed)
  const idemRef = React.useRef<string>('')

  async function detectLoc() {
    setLocBusy(true); setLocMsg('')
    const loc = await requestLocation()
    if (!loc) { setLocBusy(false); setLocMsg(t.obLocFail); return }
    try {
      const r = await fetch(`${API_BASE}/api/geocode?lat=${loc.lat}&lon=${loc.lon}`)
      const j = r.ok ? await r.json() : null
      if (j?.ok && j.addr) { setAddr(j.addr); setLocMsg(t.obLocOk) }
      else setLocMsg(t.obLocFail)
    } catch { setLocMsg(t.obLocFail) }
    setLocBusy(false)
  }

  function onAddr(v: string) {
    setAddr(v)
    if (sugT.current) clearTimeout(sugT.current)
    const query = v.trim()
    if (query.length < 3) { setSugs([]); return }
    /* 250ms kutish + navbat raqami: kech qolgan eski javob yangi yozuvni
       almashtirmasligi uchun (o'zgaruvchan yozishda takliflar doim dolzarb) */
    sugT.current = setTimeout(async () => {
      const id = ++sugSeq.current
      try {
        const r = await fetch(`${API_BASE}/api/geocode?q=${encodeURIComponent(query)}`)
        const j = await r.json()
        if (id === sugSeq.current) setSugs(j?.results || [])
      } catch { if (id === sugSeq.current) setSugs([]) }
    }, 250)
  }

  function pickSug(s: { label: string; lat: number; lon: number }) {
    setAddr(s.label)
    setSugs([])
    setAddrId(null)
    haptic('light')
    saveUser({ name: user?.name || '', phone: user?.phone || '', addr: s.label, lat: s.lat, lon: s.lon })
  }

  function onMapPick(a: string, lat: number | null, lon: number | null) {
    setAddr(a)
    setSugs([])
    setAddrId(null)
    haptic('medium')
    saveUser({ name: user?.name || '', phone: user?.phone || '', addr: a, lat: lat ?? undefined, lon: lon ?? undefined })
    /* manzil tasdiqlandi — delivery rejimi endi haqiqiy tanlov */
    if (mode !== 'delivery') setMode('delivery')
  }

  async function applyPromo() {
    const c = promoCode.trim().toUpperCase()
    if (!c) return
    setPromoBusy(true); setPromoMsg('')
    try {
      const r = await fetch(`${API_BASE}/api/promo?code=${encodeURIComponent(c)}`)
      if (r.ok) { const j = await r.json(); setPromoPct(j.percent); setPromoMsg(`${t.promoOk} · −${j.percent}%`) }
      else { setPromoPct(0); setPromoMsg(t.promoInvalid) }
    } catch { setPromoMsg(t.promoInvalid) }
    setPromoBusy(false)
  }

  /* Birinchi buyurtma oqimi (ega qarori 2026-12-22): yangi mijoz ilovada
     erkin ko'zdan kechiradi; "buyurtmani davom ettirish" bosilib checkout
     ochilganda ONBOARDING oynasi chiqadi — ism + telefon, telefon tasdiqlash
     (eski raqam bo'lsa OTPsiz), so'ng manzil. Yopilganda buyurtma sahifasi
     avtomatik to'ldiriladi. Bu tekshiruv faqat bir marta (mount) ishlaydi;
     oynani yopib qo'ysa ham majburlamaymiz — maydonlar bo'sh bo'lsa
     yuborish tugmasi baribir o'chadi. custMe() to'g'ridan-to'g'ri
     so'raladi: store'dagi cust boot'da kech kelishi mumkin. */
  const obTried = React.useRef(false)
  React.useEffect(() => {
    if (obTried.current) return
    obTried.current = true
    custMe().then((c) => {
      /* Ro'yxatdan o'tgan mijoz (profilida telefon saqlangan) onboarding
         oynasini ko'rmaydi: checkout darhol ochiladi. Faqat yangi
         mijozga (profil bo'sh) oyna ko'rsatiladi. */
      if (!c && !user?.phone) openOb()
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* Tasdiqlangan mijoz keldi: ism/telefonni oldindan to'ldiramiz */
  /* Manzil ham onboarding'dan qaytgach avtomatik to'ldiriladi (bo'sh bo'lsa) */
  React.useEffect(() => {
    if (cust && !addr.trim() && user?.addr) setAddr(user.addr)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cust, user?.addr])
  React.useEffect(() => {
    if (!cust) return
    setPhoneD(digitsOf(cust.phone))
    if (!name.trim()) setName(cust.name || name)
  }, [cust?.phone, cust?.name])

  const pickOk = !!(pickup && pickup.branch && (pickup.asap || (pickup.date && pickup.time)))
  const valid = name.trim().length > 1 && okPh(phoneD) && !!mode && !outside && (mode === 'pickup' ? pickOk : addr.trim().length > 4)
    && (!sendOther || (otherName.trim().length > 1 && okPh(otherPhoneD)))

  /* Telefon bu yerda ERKIN tahrirlanadi va qayta tekshirilmaydi: mijoz
     o'z raqamini bir marta onboarding'da tasdiqlaydi, buyurtmani esa boshqa
     kishi uchun ham berishi mumkin (qabul qilib oluvchi raqami). SMS kod
     tekshiruvi faqat onboarding oynasida bir marta ishlaydi. */
  function submit() { doPlace() }

  async function doPlace(payOverride?: 'cash' | 'online') {
    /* payOverride: "Naqdga o'tish" tugmasi to'lov usulini cash qilib qayta
       yuboradi (state yangilanishi keyingi renderda bo'lgani uchun alohida
       uzatiladi). */
    const payNow = payOverride || pay
    setBusy(true); setErr('')
    // Idempotentlik: bir urinish = bitta ref; xato bo'lsa xuddi shu ref bilan qayta uriniladi
    if (!idemRef.current) {
      idemRef.current = (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : `ref-${Date.now()}-${Math.random().toString(36).slice(2)}`
    }
    const pickupWhen = pickup && !pickup.asap && pickup.date && pickup.time ? `${pickup.date} ${pickup.time}` : null
    try {
      const items = cart.filter(l => l.q > 0).map(l => ({ id: l.id, slug: l.slug, title: pName(l, lang), q: l.q, price: l.price, mods: l.mods && l.mods.length ? l.mods : undefined }))
      const r = await fetch('/api/order', {
        /* X-Init-Data: server Telegram ID ni faqat tekshirilgan imzodan oladi */
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(tgInitData() ? { 'X-Init-Data': tgInitData() as string } : {}) },
        body: JSON.stringify({
          name, phone: '+998' + phone9(phoneD), mode,
          send_other: sendOther,
          other_name: sendOther && otherName.trim() ? otherName.trim() : null,
          other_phone: sendOther && okPh(otherPhoneD) ? '+998' + phone9(otherPhoneD) : null,
          delivery_type: mode,
          address: mode === 'delivery' ? addr : null,
          lat: mode === 'delivery' ? (user?.lat ?? null) : null,
          lon: mode === 'delivery' ? (user?.lon ?? null) : null,
          branch: mode === 'pickup' && pickup ? pickup.branch : null,
          when: pickupWhen,
          pay: payNow, payment: payNow, note,
          change_amount: null,
          promo: promoPct > 0 ? promoCode : '',
          coins_to_use: coinsUsed,
          address_id: mode === 'delivery' ? addrId : null,
          addr_details: mode === 'delivery' ? ad : null,
          save_address: mode === 'delivery' && !!cust,
          total: sum, lang, tg_user_id: (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id ?? null,
          client_ref: idemRef.current,
          items,
        }),
      })
      if (!r.ok) {
        const j = await r.json().catch(() => null)
        if (j?.error === 'outside_coverage') setErr(t.delCoverageOut)
        else if (j?.error === 'when_too_soon' || j?.error === 'when_invalid' || j?.error === 'when_out_of_range') setErr(t.pickExpired)
        else if (j?.error === 'branch_invalid') setErr(t.pickNeed)
        else if (j?.error === 'unavailable_items') setErr(t.orderFail)
        else if (j?.error === 'coins_locked') setErr(t.coinsErrLocked.replace('{n}', fmt(coinCfg.min_balance)))
        else if (j?.error === 'coins_exceed_balance') setErr(t.coinsErrBalance)
        else if (j?.error === 'coins_need_telegram') setErr(t.coinsErrTg)
        else if (j?.error === 'payment_unavailable') setPayFail(true)
        else throw new Error()
      } else {
        const j = await r.json()
        // Multicard havolasi kelmadi (kalitlar sozlanmagan yoki API xato): buyurtma baribir
        // qabul qilindi, lekin mijozga to'lovni operator bilan kelishib to'lash kerakligini
        // aytaqda ogohlantiramiz.
        setDone({ oid: j.order_id, payWarn: payNow === 'online' && !j.pay_url, payUrl: j.pay_url || undefined })
        /* To'lov sahifasi shu oynada ochiladi; ochilmasa ekrandagi "To'lash" tugmasi bor */
        if (j.pay_url) setTimeout(() => openPayPage(j.pay_url), 900)
        saveMyOrder({ oid: j.order_id, at: new Date().toISOString(), status: 'new', payUrl: j.pay_url || null, pay: payNow, payStatus: payNow === 'online' ? 'pending' : null, items, sum: j.grand_total ?? grand, mode, pay, addr: mode === 'delivery' ? addr : branchLabel(t, pickup?.branch, ff.branches, lang), name, phone: '+998' + phone9(phoneD), branch: mode === 'pickup' && pickup ? pickup.branch : null, when: pickupWhen, fee: mode === 'delivery' ? dFee : 0, discount, coinsUsed: typeof j.coins_used === 'number' ? j.coins_used : coinsUsed })
        refreshCoins()
        clearCart()
        idemRef.current = ''
        setTimeout(refreshOrders, 2500)
        saveUser({ name: name.trim() || user?.name || '', phone: okPh(phoneD) ? '+998' + phone9(phoneD) : (user?.phone || ''), addr: mode === 'delivery' && addr.trim() ? addr.trim() : (user?.addr ?? '') })
        if (cust && mode === 'delivery') custAddresses().then(setSavedAddrs).catch(() => {})
      }
    } catch { setErr(t.orderFail) }
    setBusy(false)
  }

  const chip = (on: boolean) => `press flex-1 flex items-center justify-center py-3 rounded-xl text-[13px] font-bold border transition-all ${on ? 'bg-navy-soft text-[var(--acc)] border-navy/40' : 'bg-[var(--panel)] text-[var(--ink)] border-[var(--line2)]'}`
  const input = "w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium outline-none focus:border-navy focus:ring-2 focus:ring-navy/10 placeholder:text-[var(--mut2)]"

  return (
    <div className={panel ? 'pb-6' : 'pb-[calc(104px+var(--sab))] lg:pb-28'}>
      {/* Sahifa tagida pastki navbar uchun joy: tasdiqlash tugmasi navnar
          (62px pill, pastdan 10px + --sab) ostida qolib qolmasligi kerak.
          --sab Android navigatsiya panelini ham oladi; lg+ (desktop)da navbar
          yo'q, oddiy pb-28 yetarli. */}
      {/* Buyurtma yuborilayotganda umumiy yuklanish ekrani (ikki marta bosishdan ham saqlaydi) */}
      {busy && <LoadingScreen />}
      {/* To'lov provayderi javob bermadi (payment_unavailable): hech narsa
          saqlanmagan. Mijoz naqdga o'tishi yoki qayta urinib ko'rishi mumkin. */}
      {payFail && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/55 p-5">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--panel)] border border-[var(--line2)] p-5 text-center shadow-xl">
            <div className="text-[16px] font-extrabold text-[var(--ink)]">{t.payFailTitle}</div>
            <div className="mt-2 text-[13.5px] leading-snug text-[var(--mut2)]">{t.payFailText}</div>
            <button disabled={busy} onClick={() => { setPayFail(false); setPay('cash'); doPlace('cash') }}
              className="press focus-ring mt-4 w-full py-3.5 rounded-2xl bg-navy text-white text-[14.5px] font-extrabold disabled:opacity-40 active:scale-[.99] transition-transform">
              {t.payFailCash}
            </button>
            <button disabled={busy} onClick={() => { if (!busy) { setPayFail(false); doPlace() } }}
              className="press mt-2 w-full py-3.5 rounded-2xl bg-navy-soft text-[var(--acc)] text-[14.5px] font-bold disabled:opacity-40">
              {t.payFailRetry}
            </button>
          </div>
        </div>
      )}
      {!panel && <TopBar title={t.checkout} />}
      {done ? (
        <div className="px-4 pt-16 text-center lg:max-w-[560px] lg:mx-auto">
          <div className="tekit-pattern w-24 h-24 rounded-[26px] mx-auto grid place-items-center text-white shadow-lg"><IcCheck s={34} /></div>
          <h2 className="mt-4 text-[20px] font-extrabold">{t.orderPlaced}</h2>
          <p className="mt-1.5 text-[13.5px] text-[var(--mut2)] font-medium">{t.orderPlacedSub}</p>
          <div className="mt-4 inline-block bg-[var(--panel)] border border-navy-line rounded-xl px-4 py-2.5 text-[14px] font-extrabold">#{done.oid}</div>
          {done.payWarn && (
            <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-amber-800 leading-snug max-w-[420px] mx-auto">{t.payOpenFail}</div>
          )}
          {pickupBranch && (
            <button onClick={() => { haptic('light'); setMapB(pickupBranch) }}
              className="press focus-ring mt-4 flex w-full items-center gap-3.5 px-4 py-4 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-left active:scale-[.99] transition-colors">
              <span className="w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0"><IcStore s={19} /></span>
              <span className="min-w-0 flex-1">
                <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-[var(--mut2)] block">{t.pickBranch}</span>
                <span className="text-[15px] font-extrabold text-[var(--ink)] leading-tight block">{(pickupBranch.name as any)[lang] || pickupBranch.name.uz}</span>
                {pickupBranch.address && <span className="text-[12.5px] font-semibold text-[var(--mut2)] mt-0.5 block">{pickupBranch.address}</span>}
                <span className="text-[12.5px] font-extrabold text-[var(--acc)] mt-1.5 flex items-center gap-1.5"><IcPin s={14} /> {t.mapOpen}</span>
              </span>
            </button>
          )}
          {done.payUrl && <div className="mt-6"><BigButton onClick={() => openPayPage(done.payUrl!)}>{t.payNow}</BigButton></div>}
          <div className={done.payUrl ? 'mt-3' : 'mt-6'}><BigButton ghost={!!done.payUrl} onClick={() => { if (panel && onDone) onDone(); else nav('/orders') }}>{t.tabOrders}</BigButton></div>
          <MapLinksModal branch={mapB} onClose={() => setMapB(null)} />
        </div>
      ) : (
        <>
          <div className={panel ? '' : 'lg:max-w-[1240px] lg:mx-auto lg:flex lg:gap-8 lg:items-start'}>
          <div className={panel ? 'px-4 mt-4 space-y-3.5' : 'px-4 mt-4 space-y-3.5 lg:flex-1 lg:min-w-0 lg:px-0'}>
            <Line label={t.contactInfo}>
              <div className="flex flex-wrap gap-2">
                <input className={input + ' flex-1 min-w-[168px]'} value={name} onChange={e => setName(e.target.value)} placeholder={t.namePh} />
                <div className={input + ' flex-1 min-w-[168px] flex items-center gap-2'}>
                  <span className="text-[14.5px] font-extrabold text-[var(--acc)] shrink-0">+998</span>
                  <span className="w-px h-5 bg-[var(--line2)] shrink-0" aria-hidden="true" />
                  <input className="flex-1 min-w-0 bg-transparent outline-none text-[14px] font-medium" type="tel" inputMode="numeric" autoComplete="tel-national"
                    value={fmtNat(phone9(phoneD))} onChange={e => { let r = e.target.value.replace(/\D/g, ''); if (r.startsWith('998')) r = r.slice(3); setPhoneD(r.slice(0, 9)) }} placeholder="90 123 45 67" />
                </div>
              </div>
              <button type="button" onClick={() => { setSendOther(!sendOther); haptic('light') }}
                className={`mt-2 w-full py-2.5 rounded-xl text-[13.5px] font-bold border transition-all ${sendOther ? 'bg-navy text-white border-navy' : 'bg-[var(--panel)] text-[var(--ink)] border-navy-line'}`}>
                {t.sendOther}
              </button>
              {sendOther && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <input className={input + ' flex-1 min-w-[168px]'} value={otherName} onChange={(e) => setOtherName(e.target.value)} placeholder={t.otherNamePh} />
                  <div className={input + ' flex-1 min-w-[168px] flex items-center gap-2'}>
                    <span className="text-[14.5px] font-extrabold text-[var(--acc)] shrink-0">+998</span>
                    <span className="w-px h-5 bg-[var(--line2)] shrink-0" aria-hidden="true" />
                    <input className="flex-1 min-w-0 bg-transparent outline-none text-[14px] font-medium" type="tel" inputMode="numeric"
                      value={fmtNat(phone9(otherPhoneD))} onChange={(e) => { let r = e.target.value.replace(/\D/g, ''); if (r.startsWith('998')) r = r.slice(3); setOtherPhoneD(r.slice(0, 9)) }} placeholder="90 123 45 67" />
                  </div>
                  <div className="w-full text-[11.5px] font-bold text-[var(--mut2)]">{t.otherHint}</div>
                </div>
              )}
            </Line>

            <Line label={t.howGet}>
              <div className="flex gap-2">
                <button className={chip(mode === 'delivery')} onClick={() => { if (user?.addr) setMode('delivery'); else setMapOpen(true); haptic() }}><span className="inline-flex items-center gap-1.5"><IcTruck s={15} />{t.deliveryMode}</span></button>
                <button className={chip(mode === 'pickup')} onClick={() => { setPickOpen(true); haptic() }}><span className="inline-flex items-center gap-1.5"><IcStore s={15} />{t.pickup}</span></button>
              </div>
            </Line>

            {mode === 'pickup' && (
              <Line label={t.pickWhen}>
                <button onClick={() => setPickOpen(true)}
                  className="press focus-ring w-full text-left bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 flex items-center gap-3 active:scale-[.99] transition-transform">
                  <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${pickup ? 'bg-navy text-white' : 'bg-navy-soft text-[var(--acc)]'}`}><IcStore s={16} /></span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-bold text-[var(--ink)] truncate">{pickup ? pickupSummary(t, pickup, ff.branches, lang) : t.pickNeed}</span>
                    <span className="block text-[13px] font-semibold text-[var(--mut2)]">{pickup ? t.pickChange : t.pickBranch}</span>
                  </span>
                  <span className="text-[var(--mut2)] shrink-0"><IcChevR s={16} /></span>
                </button>
              </Line>
            )}

            {mode === 'delivery' && (
              <Line label={t.address}>
                <div className="relative">
                  <textarea className={input + ' min-h-[72px] resize-none'} value={addr} onChange={e => onAddr(e.target.value)} placeholder={t.addressPh} />
                  {sugs.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-[var(--panel)] border border-navy-line rounded-xl shadow-lg overflow-hidden z-30 max-h-56 overflow-y-auto">
                      {sugs.map((sg, i) => (
                        <button key={i} type="button" onMouseDown={e => e.preventDefault()} onClick={() => pickSug(sg)}
                          className="block w-full text-left px-3.5 py-2.5 text-[13px] font-medium border-b border-[var(--line)] last:border-0 hover:bg-[var(--line)] active:bg-navy-soft">
                          {sg.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button onClick={detectLoc} disabled={locBusy}
                  className="press mt-2 w-full py-3 rounded-xl bg-navy-soft text-[var(--acc)] text-[14px] font-bold flex items-center justify-center gap-2 disabled:opacity-60">
                  {locBusy ? <span className="w-3.5 h-3.5 border-2 border-navy/30 border-t-navy rounded-full animate-spin" /> : (
                    <IcPin s={15} />
                  )}
                  {locBusy ? t.obLocDetecting : t.obLocBtn}
                </button>
                <button onClick={() => setMapOpen(true)}
                  className="press mt-2 w-full py-3 rounded-xl bg-navy-soft text-[var(--acc)] text-[14px] font-bold flex items-center justify-center gap-2">
                  <IcPin s={15} />
                  {t.mapBtn}
                </button>
                {cust && savedAddrs.length > 0 && (
                  <div className="mt-2">
                    <div className="text-[11.5px] font-bold text-[var(--mut2)] mb-1">{t.dSaved}</div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {savedAddrs.map((sa) => (
                        <span key={sa.id}
                          onClick={() => {
                            setAddrId(sa.id); setAddr(sa.addr); setSugs([]); haptic('light')
                            if (sa.lat != null) saveUser({ addr: sa.addr, lat: sa.lat ?? undefined, lon: sa.lon ?? undefined })
                            if (sa.building || sa.housing || sa.entrance || sa.floor || sa.apartment || sa.passcode || sa.gate_passcode || sa.note_driver || sa.leave_on_door) setAd({ building: sa.building || '', housing: sa.housing || '', entrance: sa.entrance || '', floor: sa.floor || '', apartment: sa.apartment || '', passcode: sa.passcode || '', gate_passcode: sa.gate_passcode || '', note_driver: sa.note_driver || '', leave_on_door: !!sa.leave_on_door })
                          }}
                          className={`press shrink-0 inline-flex items-center gap-1.5 pl-3 pr-1.5 py-2 rounded-full border text-[12.5px] font-bold cursor-pointer transition-all ${addrId === sa.id ? 'bg-navy text-white border-navy' : 'bg-[var(--panel)] border-navy-line text-[var(--ink)]'}`}>
                          <span className="max-w-[190px] truncate">{sa.apartment ? `${sa.addr} · ${sa.apartment}` : sa.addr}</span>
                          <span onClick={(e) => { e.stopPropagation(); custAddressDel(sa.id).then(() => custAddresses()).then(setSavedAddrs).catch(() => {}); haptic('light') }}
                            className="w-5 h-5 rounded-full grid place-items-center bg-black/5 text-[13px] leading-none">×</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <input className={input} value={ad.building} onChange={(e) => setAd({ ...ad, building: e.target.value })} placeholder={t.dHouse} />
                  <input className={input} value={ad.housing} onChange={(e) => setAd({ ...ad, housing: e.target.value })} placeholder={t.dHousing} />
                  <input className={input} value={ad.entrance} onChange={(e) => setAd({ ...ad, entrance: e.target.value })} placeholder={t.dEntrance} />
                  <input className={input} value={ad.floor} onChange={(e) => setAd({ ...ad, floor: e.target.value })} placeholder={t.dFloor} />
                  <input className={input} value={ad.apartment} onChange={(e) => setAd({ ...ad, apartment: e.target.value })} placeholder={t.dApartment} />
                  <input className={input} value={ad.passcode} onChange={(e) => setAd({ ...ad, passcode: e.target.value })} placeholder={t.dPasscode} />
                  <input className={input + ' col-span-2'} value={ad.gate_passcode} onChange={(e) => setAd({ ...ad, gate_passcode: e.target.value })} placeholder={t.dGate} />
                  <input className={input + ' col-span-2'} value={ad.note_driver} onChange={(e) => setAd({ ...ad, note_driver: e.target.value })} placeholder={t.dNoteDriver} />
                  <button type="button" onClick={() => { setAd((x) => ({ ...x, leave_on_door: !x.leave_on_door })); haptic('light') }}
                    className={`press col-span-2 py-2.5 rounded-xl text-[13.5px] font-bold border transition-all ${ad.leave_on_door ? 'bg-navy text-white border-navy' : 'bg-[var(--panel)] text-[var(--ink)] border-navy-line'}`}>
                    {t.dLeaveDoor}
                  </button>
                </div>
                {locMsg && <div className={`text-[11.5px] font-bold mt-1.5 ${locMsg === t.obLocOk ? 'text-emerald-600' : 'text-amber-600'}`}>{locMsg}</div>}
              </Line>
            )}

            <Line label={t.payment}>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPay('cash')} className={chip(pay === 'cash')}>
                  <span className="inline-flex items-center justify-center gap-1.5"><IcCash s={15} />{t.cash}</span>
                </button>
                <button type="button" onClick={() => setPay('online')} className={chip(pay === 'online')}>
                  <span className="inline-flex items-center justify-center gap-1.5"><IcCard s={15} />{t.payCard}</span>
                </button>
              </div>
              {pay === 'online' && (
                /* Onlayn to'lov tanlanganda: sarlavha va tushuntirish — mijoz
                   nimadan xabardor bo'lishini aniq biladi (kartani tanlash,
                   SMS tasdiqlash, to'lovdan keyin oshxonaga tushadi). */
                <div className="mt-2.5 bg-navy-soft rounded-xl px-3.5 py-3 flex items-start gap-2.5">
                  <span className="mt-0.5 shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/70 text-[var(--acc)]"><IcCard s={15} /></span>
                  <div>
                    <div className="text-[13.5px] font-extrabold text-[var(--acc)]">{t.payOnlineTitle}</div>
                    <div className="text-[12.5px] font-medium text-[var(--mut2)] leading-snug mt-0.5">{t.payOnlineHint}</div>
                  </div>
                </div>
              )}
              {pay === 'cash' && mode === 'delivery' && (
                <div className="mt-2.5">
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold text-amber-800 leading-snug">{t.cashWarn}</div>
                </div>
              )}
                          </Line>

            <Line label={t.promo}>
              <div className="flex gap-2">
                <input className={input + ' flex-1 uppercase'} value={promoCode} onChange={e => { setPromoCode(e.target.value.toUpperCase()); setPromoPct(0); setPromoMsg('') }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!promoBusy && promoCode.trim()) applyPromo() } }} placeholder="TEKIT10" />
                <button onClick={applyPromo} disabled={promoBusy || !promoCode.trim()}
                  className="press px-5 rounded-xl bg-navy text-white text-[13px] font-bold disabled:opacity-40">{t.promoApply}</button>
              </div>
              {promoMsg && <div className={`text-[13px] font-bold mt-1.5 ${promoPct > 0 ? 'text-emerald-600' : 'text-[var(--mut2)]'}`}>{promoMsg}</div>}
            </Line>
            {coins && coinsBal > 0 && (
              <Line label={t.coinsUseTitle}>
                {coins.can_spend ? (
                  <>
                    <div className="flex gap-2">
                      <input className={input + ' flex-1'} inputMode="numeric" value={coinUse}
                        onChange={(e) => { setCoinUse(e.target.value.replace(/\D/g, '').slice(0, 7)); haptic('light') }}
                        placeholder={t.coinsUsePh} />
                      <button type="button" onClick={() => { setCoinUse(String(coinMax)); haptic('light') }}
                        className="press px-5 rounded-xl bg-navy text-white text-[13px] font-bold shrink-0">{t.coinsAll}</button>
                    </div>
                    <div className="text-[12.5px] font-semibold text-[var(--mut2)] mt-1.5">{t.coinsBalanceLabel}: {fmt(coinsBal)} coin</div>
                    {coinTyped > coinsBal && <div className="text-[12.5px] font-bold text-rose-500 mt-1">{t.coinsErrBalance}</div>}
                  </>
                ) : (
                  <div className="bg-navy-soft rounded-xl px-3 py-2.5 text-[13px] font-semibold text-[var(--acc)] leading-snug">{t.coinsLockedHint.replace('{n}', fmt(coinCfg.min_balance))} · {t.coinsBalanceLabel}: {fmt(coinsBal)} coin</div>
                )}
              </Line>
            )}
            <Line label={<label htmlFor="tk-note" className="cursor-text select-none">{t.comment}</label>}><input id="tk-note" className={input} value={note} onChange={e => setNote(e.target.value)} placeholder={mode === 'pickup' ? t.commentPhPickup : t.commentPh} /></Line>

          </div>
            <div className={panel ? 'px-4' : 'px-4 lg:w-[400px] lg:shrink-0 lg:sticky lg:top-4 lg:px-4 lg:mt-4'}>
            <div className={panel ? 'mt-7 pt-6 border-t border-[var(--line)]' : 'mt-7 pt-6 border-t border-[var(--line)] lg:hidden'} aria-hidden="true" />
            <div className="bg-[var(--panel)] border border-navy-line rounded-[18px] p-4">
              {mode && (
                <div className="mb-2.5 pb-2.5 border-b border-[var(--line)] space-y-1">
                  <div className="flex items-center gap-2 text-[13.5px] font-extrabold text-[var(--ink)]">
                    {mode === 'delivery' ? <IcTruck s={15} /> : <IcStore s={15} />}
                    {mode === 'delivery' ? t.deliveryMode : t.pickup}
                  </div>
                  {mode === 'delivery'
                    ? <div className="text-[12.5px] font-semibold text-[var(--mut2)] leading-snug break-words">{addr || '—'}</div>
                    : <div className="text-[12.5px] font-semibold text-[var(--mut2)] leading-snug">{pickup ? pickupSummary(t, pickup, ff.branches, lang) : '—'}</div>}
                  <div className="pt-1 space-y-0.5">
                    {cart.filter(l => l.q > 0).map(l => (
                      <div key={l.id} className="flex justify-between text-[12.5px] font-semibold text-[var(--mut2)]">
                        <span className="min-w-0 truncate pr-2">{l.q}× {pName(l, lang)}</span>
                        <span className="shrink-0">{fmt(l.price * l.q)} UZS</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-between text-[13.5px] font-semibold text-[var(--mut2)]"><span>{t.subtotal}</span><span>{fmt(sum)} UZS</span></div>
              {mode === 'delivery' && (<>
                <div className="mt-3 rounded-2xl bg-[var(--bg2)] px-3.5 py-3 border border-[var(--line)]">
                  <div className="flex justify-between items-center">
                    <span className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--mut2)]"><IcTruck s={15} />{t.delivery}</span>
                    <span className={`text-[14px] font-extrabold ${dFee == null ? 'text-[var(--mut2)] text-[12.5px] font-semibold' : dFee > 0 ? 'text-[var(--ink)]' : 'text-emerald-600'}`}>{dFee == null ? t.delFeeCheckout : dFee > 0 ? `${fmt(dFee)} UZS` : t.free}</span>
                  </div>
                  <div className="mt-2.5 h-[7px] rounded-full bg-[var(--line2)] overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-[var(--brand-blue)] to-[var(--acc-on-dark)] transition-all duration-700" style={{ width: `${Math.round(Math.min(1, sum / threshold) * 100)}%` }} />
                  </div>
                  <div className={`mt-1.5 text-[12.5px] font-semibold ${dFee == null ? 'text-[var(--mut2)]' : dFee > 0 ? 'text-[var(--mut2)]' : 'text-emerald-600'}`}>{dFee == null ? t.delFeeCheckout : dFee > 0 ? `${t.fdLeft.replace('{x}', fmt(threshold - sum))} · ${t.fdTo}` : t.fdDone}</div>
                </div>
              </>)}
              {discount > 0 && <div className="flex justify-between text-[13.5px] font-semibold text-[var(--mut2)] mt-2"><span>{t.promo} ({promoCode})</span><span className="text-emerald-600 font-bold">−{fmt(discount)} UZS</span></div>}
              {coinsUsed > 0 && <div className="flex justify-between text-[13.5px] font-semibold text-[var(--mut2)] mt-2"><span>{t.coinsUseTitle}</span><span className="text-emerald-600 font-bold">−{fmt(coinsUsed)} coin</span></div>}
              <div className="h-px bg-navy-line my-3" />
              <div className="flex justify-between text-[17px] font-extrabold"><span>{t.total}</span><span>{fmt(payable)} UZS</span></div>
            </div>

            {outside && <div className="mt-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-[13.5px] font-semibold text-[var(--ink)] leading-snug">{t.delCoverageOut}</div>}
            {err && <div className="text-[14px] font-bold text-red-500 text-center">{err}</div>}
          <div className={panel ? 'px-4 mt-5' : 'px-4 mt-5 lg:px-0'}>
            <button disabled={!valid || busy} onClick={submit}
              className="press focus-ring w-full py-4 rounded-2xl bg-navy text-white text-[16px] font-extrabold flex items-center justify-center disabled:opacity-40 active:scale-[.99] transition-transform shadow-[0_10px_22px_-8px_rgba(15,30,154,.6)]">
              {busy ? '…' : t.confirmOrder}
            </button>
          </div>
          </div>
          </div>
        </>
      )}
      <MapPicker
        open={mapOpen}
        initial={user?.lat && user?.lon ? { lat: user.lat, lon: user.lon } : null}
        onPick={onMapPick}
        onClose={() => setMapOpen(false)}
        t={t}
      />
      <PickupModal open={pickOpen} onClose={() => setPickOpen(false)} />

    </div>
  )
}
