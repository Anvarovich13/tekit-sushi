import React, { useEffect, useRef, useState } from 'react'
import Modal from './Modal'
import { useStore, type PickupSel, type MyOrder, type Branch } from '../lib/store'
import { API_BASE } from '../lib/api'
import { requestLocation, haptic, hasNativeBack } from '../lib/tg'
import MapPicker from './MapPicker'
import { IcLocate, IcPin, IcCheck, IcStore, IcChevL, IcChevR, IcTruck, IcClock, IcInfo, IcBolt } from './ui'
import { fmt } from '../lib/money'

/* ============ Filial manzili: qaysi xaritada ochish tanlovi ============ */
const MAP_APPS = [
  { id: 'google', label: 'Google Maps', url: (la: number, lo: number, nm: string) => `https://www.google.com/maps/search/?api=1&query=${la},${lo}` },
  { id: 'yandex', label: 'Yandex Maps', url: (la: number, lo: number) => `https://yandex.uz/maps/?ll=${lo},${la}&z=17&pt=${lo},${la}` },
  { id: '2gis', label: '2GIS', url: (la: number, lo: number) => `https://2gis.uz/tashkent/geo/${lo}%2C${la}` },
  { id: 'apple', label: 'Apple Maps', url: (la: number, lo: number, nm: string) => `https://maps.apple.com/?ll=${la},${lo}&q=${encodeURIComponent(nm)}` },
]

export function MapLinksModal({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const { t, lang } = useStore()
  const b = branch
  return (
    <Modal open={!!b} onClose={onClose} title={t.mapChoose} width={420}>
      <div className="space-y-2.5">
        {MAP_APPS.map(m => (
          <a key={m.id} href={b && b.lat != null && b.lon != null ? m.url(b.lat, b.lon, (b.name as any)[lang] || b.name.uz) : '#'}
            target="_blank" rel="noreferrer" onClick={() => haptic('light')}
            className="press focus-ring flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] hover:border-[var(--acc-line50)] active:scale-[.99] transition-all">
            <span className="w-9 h-9 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0"><IcPin s={17} /></span>
            <span className="text-[14.5px] font-extrabold text-[var(--ink)]">{m.label}</span>
            <span className="ml-auto text-[var(--ink3)] grid"><IcChevR s={16} /></span>
          </a>
        ))}
      </div>
    </Modal>
  )
}

/* ============ Filiallar va jadval ============
 * YAGONA manba: store.ff (server /api/branches dan keladi).
 * Bu faylga faqat UI tiplari kiradi; ixtiyoriy operatsion qiymat YOZILMAYDI. */

export function branchLabel(t: any, id: string | null | undefined, branches?: Branch[], lang?: string): string {
  if (!id) return ''
  const b = (branches || []).find(x => x.id === id)
  if (!b) return id
  const n = b.name as Record<string, string>
  return n[lang || 'uz'] || n.uz || id
}

/* ---------- Toshkent vaqti (qurilma soati emas) ---------- */
const TZ = 'Asia/Tashkent'
function partsOf(d: Date) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d)
  const g = (t: string) => p.find(x => x.type === t)?.value || ''
  return {
    ymd: `${g('year')}-${g('month')}-${g('day')}`,
    hm: `${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`,
  }
}
const ymdOf = (d: Date) => partsOf(d).ymd
const hmOf = (d: Date) => partsOf(d).hm
const minOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}
const dowOf = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/* Slotlarni kun qismlariga guruhlash: Tun / Ertalab / Kunduzi / Kechqurun */
function slotGroups(slots: string[]): { key: string; slots: string[] }[] {
  const bands: { key: string; from: number; to: number }[] = [
    { key: 'slotNight', from: 0, to: 6 },
    { key: 'slotMorning', from: 6, to: 12 },
    { key: 'slotDay', from: 12, to: 17 },
    { key: 'slotEvening', from: 17, to: 24 },
  ]
  return bands
    .map(b => ({ key: b.key, slots: slots.filter(x => { const h = Number(x.slice(0, 2)); return h >= b.from && h < b.to }) }))
    .filter(g => g.slots.length > 0)
}

/* ===== Yuborilgan OLIB KETISH buyurtmalari ===== */
export function activePickupOrders(list: MyOrder[]): MyOrder[] {
  return list
    .filter(o => o.mode === 'pickup' && !['done', 'cancelled'].includes(o.status))
    .sort((a, b) => String(a.when || '9999').localeCompare(String(b.when || '9999')) || b.oid - a.oid)
}

/* 'YYYY-MM-DD HH:MM' → 'Bugun, 18:30' / 'Ertaga, 12:00' / 'Ju · 21.11, 18:30'. Bo'sh bo'lsa ''. */
export function pickupWhenText(t: any, when?: string | null): string {
  const m = String(when || '').trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/)
  if (!m) return ''
  const today = ymdOf(new Date())
  let day: string
  if (m[1] === today) day = t.pickToday
  else if (m[1] === addDaysYmd(today, 1)) day = t.pickTomorrow
  else {
    const [, mo, dd] = m[1].split('-')
    day = `${(t as any)['dow' + dowOf(m[1])]} · ${dd}.${mo}`
  }
  return `${day}, ${m[2]}`
}

/* Header chip xulosasi */
export function pickupOrderLine(t: any, o: MyOrder, branches?: Branch[], lang?: string): string {
  const parts = [`#${o.oid}`]
  const bl = branchLabel(t, o.branch, branches, lang)
  if (bl) parts.push(bl)
  const w = o.when ? pickupWhenText(t, o.when) : t.pickAsap
  if (w) parts.push(w)
  return parts.join(' · ')
}

/* Header/Cart/Checkout uchun qisqa xulosa:
   "Sampi filiali · Imkon qadar tezroq" yoki "Sampi filiali · Bugun · 18:30". */
export function pickupSummary(t: any, p: PickupSel | null, branches?: Branch[], lang?: string): string {
  if (!p) return ''
  const bl = branchLabel(t, p.branch, branches, lang)
  if (!p.date || !p.time) return p.asap ? `${bl} · ${t.pickAsap}` : bl
  const today = ymdOf(new Date())
  let day: string
  if (p.date === today) day = t.pickToday
  else if (p.date === addDaysYmd(today, 1)) day = t.pickTomorrow
  else {
    const [y, m, d] = p.date.split('-').map(Number)
    day = `${(t as any)['dow' + dowOf(p.date)]} · ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`
  }
  return `${bl} · ${day} · ${p.time}`
}

/* jadval slotlari: filiallar 24/7 — kun bo'ylab barcha slotlar;
   bugun bo'lsa hozir + lead dan keyingilar. Kechasi o'tish (midnight rollover)
   tkNow asosida hal qilinadi. */
function slotsFor(date: string, cfg: { slot_minutes: number; prep_minutes: number }): { slots: string[]; isToday: boolean } {
  const now = new Date()
  const today = ymdOf(now)
  const isToday = date === today
  const from = isToday ? minOf(hmOf(now)) + cfg.prep_minutes : -1
  const out: string[] = []
  for (let h = 0; h < 24; h++) {
    for (let mm = 0; mm < 60; mm += cfg.slot_minutes) {
      const label = `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
      if (isToday && h * 60 + mm < from) continue
      out.push(label)
    }
  }
  return { slots: out, isToday }
}

type Draft = { addr: string; lat: number | null; lon: number | null; verified: boolean } | null
type Quote = { loading: boolean; fee: number | null; free: boolean; coverage: string; eta_minutes: number | null } | null

/* ============ YO'L XARITASI (qadamlar ko'rsatkichi) ============
 * Birinchi kirgan odam qayerda turganini va keyin nima bolishini oldindan koradi:
 * tugallangan qadam teksga aylanadi, hozirgi qadam ajratiladi. Gorizontal
 * ko'rinish 2 qadamli modallarga, vertikal ro'yxat 3 qadamli onboardingga. */
function StepTrail({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div role="group" aria-label="steps" className="flex items-center mb-3.5">
      {steps.map((s, i) => (
        <React.Fragment key={i}>
          {i > 0 && (
            <span aria-hidden="true"
              className={'h-0.5 min-w-[10px] flex-1 rounded-full transition-colors ' + (i <= current ? 'bg-[var(--acc-line50)]' : 'bg-[var(--line2)]')} />
          )}
          <div className={'flex items-center gap-1.5 rounded-full pl-1 pr-2.5 py-1 border transition-colors shrink-0 '
            + (i === current ? 'bg-[var(--acc-soft10)] border-[var(--acc)]' : 'bg-transparent border-transparent')}>
            <span className={'w-[22px] h-[22px] rounded-full grid place-items-center shrink-0 transition-colors '
              + (i <= current ? 'bg-[var(--acc)] text-white' : 'bg-[var(--soft)] text-[var(--mut2)]')}>
              {i < current ? <IcCheck s={11} /> : <span className="text-[11px] font-extrabold leading-none">{i + 1}</span>}
            </span>
            <span className={'text-[12px] font-extrabold whitespace-nowrap leading-none '
              + (i === current ? 'text-[var(--acc)]' : i < current ? 'text-[var(--ink2)]' : 'text-[var(--mut2)]')}>{s}</span>
          </div>
        </React.Fragment>
      ))}
    </div>
  )
}

/* Vertikal yo'l xaritasi: 3 qadamli onboarding uchun (tor ekranlarga mos) */
function StepList({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="pt-3 mt-3.5 border-t border-[var(--line)]" aria-label="steps">
      {steps.map((s, i) => (
        <li key={i} className="relative flex items-center gap-2.5">
          {i < steps.length - 1 && (
            <span aria-hidden="true" className={'absolute left-[10px] top-[24px] bottom-0 w-0.5 rounded-full '
              + (i < current ? 'bg-[var(--acc-line50)]' : 'bg-[var(--line2)]')} />
          )}
          <span className={'relative z-[1] w-[21px] h-[21px] rounded-full grid place-items-center shrink-0 '
            + (i <= current ? 'bg-[var(--acc)] text-white' : 'bg-[var(--soft)] text-[var(--mut2)]')}>
            {i < current ? <IcCheck s={11} /> : <span className="text-[10.5px] font-extrabold leading-none">{i + 1}</span>}
          </span>
          <span className={'text-[13px] font-bold py-1.5 '
            + (i === current ? 'text-[var(--acc)]' : i < current ? 'text-[var(--ink2)]' : 'text-[var(--mut2)]')}>{s}</span>
        </li>
      ))}
    </ol>
  )
}

/* ============ YETKAZIB BERISH MODALI ============ */
export function DeliveryModal({ open, onClose, switchTo }: { open: boolean; onClose: () => void; switchTo?: () => void }) {
  const { t, user, saveUser, setMode, cartSum } = useStore()
  type View = 'entry' | 'review'
  const [view, setView] = useState<View>('entry')
  const [draft, setDraft] = useState<Draft>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locFail, setLocFail] = useState(false)
  const [q, setQ] = useState<Quote>(null)
  const qTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const qAbort = useRef<AbortController | null>(null)

  useEffect(() => {
    if (open) {
      setMapOpen(false)
      setLocFail(false)
      if (user?.addr) {
        const d: NonNullable<Draft> = { addr: user.addr, lat: user.lat ?? null, lon: user.lon ?? null, verified: user.lat != null }
        setDraft(d)
        setView('review')
        fetchQuote(d)
      } else {
        setDraft(null)
        setView('entry')
        setQ(null)
      }
    }
    return () => {
      if (qTimer.current) clearTimeout(qTimer.current)
      qAbort.current?.abort()
    }
  }, [open])

  function fetchQuote(d: NonNullable<Draft>) {
    if (qTimer.current) clearTimeout(qTimer.current)
    qAbort.current?.abort()
    setQ({ loading: true, fee: null, free: false, coverage: 'unknown', eta_minutes: null })
    qTimer.current = setTimeout(() => {
      const ac = new AbortController()
      qAbort.current = ac
      fetch('/api/delivery-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ac.signal,
        body: JSON.stringify({ address: d.addr, lat: d.lat ?? undefined, lon: d.lon ?? undefined, subtotal: cartSum }),
      })
        .then(r => (r.ok ? r.json() : null))
        .then(j => {
          if (!j?.ok) { setQ(null); return }
          setQ({ loading: false, fee: j.fee == null ? null : Math.max(0, Math.round(Number(j.fee) || 0)), free: !!j.free, coverage: j.coverage || 'unknown', eta_minutes: j.eta_minutes ?? null })
        })
        .catch(() => { if (!ac.signal.aborted) setQ(null) })
    }, 450)
  }

  function setDraftQ(d: NonNullable<Draft>) {
    setDraft(d)
    setView('review')
    fetchQuote(d)
  }

  async function detect() {
    if (locating) return
    setLocating(true)
    setLocFail(false)
    const loc = await requestLocation()
    if (!loc || !loc.lat) { setLocating(false); setLocFail(true); return }
    let addr = `${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)}`
    let verified = false
    try {
      const r = await fetch(`${API_BASE}/api/geocode?lat=${loc.lat}&lon=${loc.lon}`)
      const j = await r.json()
      if (j?.ok && j.addr) { addr = j.addr; verified = true }
    } catch { /* geokodlanmadi — kordinata ko'rsatiladi */ }
    setLocating(false)
    setDraftQ({ addr, lat: loc.lat, lon: loc.lon, verified })
  }

  function confirm() {
    if (!draft) return
    haptic('medium')
    saveUser({ addr: draft.addr, ...(draft.lat != null ? { lat: draft.lat, lon: draft.lon } : { lat: undefined, lon: undefined }) })
    setMode('delivery')
    onClose()
  }

  const opt = 'press focus-ring w-full flex items-center gap-3.5 px-4 py-4 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] hover:border-[var(--acc-line50)] text-left transition-colors active:scale-[.99]'
  /* 1-usul (avtomatik aniqlash) ajratilgan ko'rinishda: birinchi kirgan odam eng tez yo'lni birinchi koradi */
  const optPrimary = 'press focus-ring w-full flex items-center gap-3.5 px-4 py-4 rounded-2xl bg-[var(--acc-soft10)] border border-[var(--acc)] text-left transition-colors active:scale-[.99]'
  const optTitle = 'text-[15.5px] font-extrabold text-[var(--ink)] leading-tight'
  const optSub = 'text-[13.5px] font-medium text-[var(--mut2)] leading-snug mt-0.5'
  const outside = q && !q.loading && q.coverage === 'outside'

  /* Telegramning orqaga tugmasi: ko'rib chiqish (review) bosqichida orqaga
     tahrirga qaytadi, boshqa paytda modalni yopadi. */
  const backClose = () => {
    if (view === 'review') { setDraft(null); setView('entry'); setQ(null); return }
    onClose()
  }

  return (
    <>
      <Modal open={open} onClose={backClose} title={t.delTitle} width={480}
        foot={
          view === 'review' && draft ? (
            <div className="flex gap-2.5">
              <button onClick={() => setMapOpen(true)}
                className="press focus-ring flex-1 py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[15px] font-extrabold active:scale-[.98] transition-transform">
                {t.delAdj}
              </button>
              <button onClick={confirm} disabled={!!outside} data-autofocus
                className="press focus-ring flex-1 py-3.5 rounded-2xl bg-navy text-white text-[15px] font-extrabold shadow-[0_10px_22px_-8px_rgba(15,30,154,.6)] active:scale-[.98] transition-transform disabled:opacity-40">
                {t.delConfirm}
              </button>
            </div>
          ) : switchTo ? (
            <button onClick={switchTo}
              className="press focus-ring w-full py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[15px] font-extrabold active:scale-[.98] transition-transform">
              {t.delSwitchPickup}
            </button>
          ) : undefined}>
        {/* Yo'l xaritasi: 1 Manzil -> 2 Tasdiqlash */}
        <StepTrail steps={[t.stepAddress, t.stepConfirm]} current={view === 'review' ? 1 : 0} />
        {view === 'review' && draft ? (
          <div className="space-y-3">
            {!hasNativeBack() && (
            <button onClick={() => { setDraft(null); setView('entry'); setQ(null) }}
              className="press focus-ring flex items-center gap-2 text-[14px] font-bold text-[var(--mut2)] hover:text-[var(--ink)] px-1 -mt-1">
              <IcChevL s={16} /> {t.delChange}
            </button>
            )}
            <div className="flex items-start gap-3 bg-[var(--panel)] border border-[var(--line2)] rounded-2xl px-4 py-3.5">
              <span className="text-[var(--acc)] shrink-0 mt-0.5"><IcPin s={18} /></span>
              <div className="min-w-0">
                <div className="text-[15.5px] font-extrabold text-[var(--ink)] leading-snug break-words">{draft.addr}</div>
                {!draft.verified && (
                  <div className="text-[12.5px] font-semibold text-[var(--mut2)] mt-1">{t.delCoords}</div>
                )}
              </div>
            </div>

            {/* Narx va vaqt: haqiqiy javobga asoslangan; sozlanmagan bo'lsa halol yo'q */}
            <div className="bg-[var(--panel)] border border-[var(--line2)] rounded-2xl px-4 py-3.5 space-y-2.5">
              {q?.loading ? (
                <div className="flex items-center gap-3">
                  <span className="w-5 h-5 border-[3px] border-[var(--line2)] border-t-[var(--acc)] rounded-full animate-spin shrink-0" />
                  <span className="text-[14px] font-semibold text-[var(--mut2)]">…</span>
                </div>
              ) : q ? (
                <>
                  <div className="flex items-center gap-2.5">
                    <span className="text-[var(--acc)] shrink-0"><IcTruck s={16} /></span>
                    <span className="text-[15px] font-extrabold text-[var(--ink)]">{t.delFeeLine}:</span>
                    <span className={'text-[15px] font-extrabold ml-auto ' + (q.free ? 'text-emerald-500' : q.fee == null ? 'text-[var(--mut2)] text-[13.5px] font-semibold' : 'text-[var(--ink)]')}>
                      {q.free ? t.freeDelivery : q.fee == null ? t.delFeeCheckout : fmt(q.fee) + ' UZS'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-[var(--acc)] shrink-0"><IcClock s={16} /></span>
                    <span className="text-[14px] font-semibold text-[var(--mut2)] leading-snug">
                      {q.eta_minutes != null ? t.delEtaIn.replace('{n}', String(q.eta_minutes)) : t.delEtaUnknown}
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-[14px] font-semibold text-[var(--mut2)] leading-snug">{t.delCoverageUnknown}</div>
              )}
            </div>

            {outside && (
              <div className="flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3.5">
                <span className="text-amber-500 shrink-0 mt-0.5"><IcPin s={17} /></span>
                <div className="text-[14px] font-semibold text-[var(--ink)] leading-snug">{t.delCoverageOut}</div>
              </div>
            )}
            {!outside && q && !q.loading && q.coverage === 'unknown' && (
              <div className="flex items-start gap-2.5 bg-[var(--panel)] border border-[var(--line2)] rounded-2xl px-4 py-3">
                <span className="text-[var(--acc)] shrink-0 mt-0.5"><IcInfo s={16} /></span>
                <div className="text-[13px] font-medium text-[var(--mut2)] leading-snug">{t.delCoverageUnknown}</div>
              </div>
            )}
            {switchTo && (
              <button onClick={switchTo}
                className="press focus-ring w-full py-3 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[14.5px] font-extrabold active:scale-[.98] transition-transform">
                {t.delSwitchPickup}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {locating ? (
              <div className="py-10 flex flex-col items-center gap-4">
                <span className="w-8 h-8 border-[3px] border-[var(--line2)] border-t-[var(--acc)] rounded-full animate-spin" />
                <div className="text-[15px] font-bold text-[var(--ink2)]">{t.delLocating}</div>
              </div>
            ) : (
              <>
                {user?.addr && (
                  <button className={opt} data-autofocus onClick={() => setDraftQ({ addr: user.addr, lat: user.lat ?? null, lon: user.lon ?? null, verified: user.lat != null })}>
                    <span className="w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0"><IcCheck s={19} /></span>
                    <span className="min-w-0">
                      <span className={optTitle + ' block'}>{t.delSaved}</span>
                      <span className={optSub + ' block truncate'}>{user.addr}</span>
                    </span>
                  </button>
                )}
                {/* Eng tez yo'l: joylashuvni avtomatik aniqlash */}
                <button onClick={detect} className={optPrimary}>
                  <span className="w-11 h-11 rounded-xl bg-[var(--acc)] text-white grid place-items-center shrink-0"><IcLocate s={19} /></span>
                  <span className="min-w-0">
                    <span className={optTitle + ' block'}>{t.delDetect}</span>
                    <span className={optSub + ' block'}>{t.delDetectSub}</span>
                  </span>
                </button>
                
                <button className={opt} onClick={() => setMapOpen(true)}>
                  <span className="w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0"><IcLocate s={19} /></span>
                  <span className="min-w-0">
                    <span className={optTitle + ' block'}>{t.delMapPick}</span>
                    <span className={optSub + ' block'}>{t.delMapSub}</span>
                  </span>
                </button>
                <div className="flex items-start gap-2 pt-1.5 px-1 text-[13px] font-medium text-[var(--mut2)] leading-snug">
                  <span className="text-[var(--acc)] shrink-0 mt-0.5"><IcPin s={14} /></span>
                  {t.cityNote}
                </div>
                {locFail && (
                  <div className="flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3.5">
                    <span className="text-amber-500 shrink-0 mt-0.5"><IcPin s={17} /></span>
                    <div className="text-[14px] font-semibold text-[var(--ink)] leading-snug">{t.delLocFail}</div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>
      <MapPicker
        open={mapOpen}
        initial={draft?.lat != null && draft?.lon != null ? { lat: draft.lat, lon: draft.lon } : (user?.lat != null && user?.lon != null ? { lat: user.lat, lon: user.lon } : null)}
        onPick={(a, lat, lon) => { setMapOpen(false); setDraftQ({ addr: a, lat, lon, verified: lat != null }) }}
        onClose={() => setMapOpen(false)}
        t={t}
      />
    </>
  )
}

/* ============ OLIB KETISH MODALI ============ */
export function PickupModal({ open, onClose, switchTo }: { open: boolean; onClose: () => void; switchTo?: () => void }) {
  const { t, lang, pickup, setPickup, setMode, ff } = useStore()
  const cfg = ff.pickup_cfg
  /* Jadval admin'da yozilmagan bo'lsa ham vaqt tanlash ishlaydi: standart 1 soatlik qadamlar */
  const effCfg = cfg || { slot_minutes: 60, prep_minutes: 0, days_ahead: 6 }
  const [branch, setBranch] = useState<string | null>(null)
  const [mapFor, setMapFor] = useState<Branch | null>(null)
  const [asap, setAsap] = useState(true)
  const [date, setDate] = useState<string | null>(null)
  const [time, setTime] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      /* Bitta filial bo'lsa darhol tanlanadi */
      setBranch(pickup?.branch ?? (ff.branches.length === 1 ? ff.branches[0].id : null))
      if (pickup?.date && pickup?.time) {
        setAsap(false); setDate(pickup.date); setTime(pickup.time)
      } else {
        setAsap(true); setDate(null); setTime(null)
      }
    }
  }, [open])

  const days = Array.from({ length: Math.max(1, effCfg.days_ahead || 6) + 1 }, (_, i) => addDaysYmd(ymdOf(new Date()), i))
  const eff = { slot_minutes: effCfg.slot_minutes || 30, prep_minutes: effCfg.prep_minutes || 0 }
  /* Tanlangan kunning bo'sh vaqtlari: native vaqt oynasidan kelayotgan
     qiymat FAQAT shularga tekislanadi, yopiq vaqt tanlab olish mumkin emas. */
  const slots = React.useMemo(() => (date ? slotsFor(date, eff).slots : []), [date, eff.slot_minutes, eff.prep_minutes])
  /* Kun tanlansa: shu kunning birinchi bo'sh vaqti darhol tanlanadi */
  const setDay = (d: string) => {
    setDate(d)
    const s = slotsFor(d, eff).slots
    setTime(s.length ? s[0] : null)
  }
  const timeBoxRef = useRef<HTMLDivElement | null>(null)
  /* Segmentga o'tganda yangi qadam silliq ochiladi va korinadigan joyga suriladi */
  const openTime = () => {
    setAsap(false)
    haptic('light')
    if (!date) { for (const d of days) { if (slotsFor(d, eff).slots.length) { setDay(d); break } } }
    window.setTimeout(() => {
      timeBoxRef.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'nearest',
      })
    }, 260)
  }
  /* Native oynadan kelgan vaqt AYNAN saqlanadi (14:27 tanlansa 14:27 qoladi).
     Faqat tanlangan kun uchun eng erta mumkin vaqtdan oldin bo'lsa, o'sha
     eng erta vaqtga suriladi (bugun: hozirgi vaqt + tayyorlash). */
  const onNativeTime = (hm: string) => {
    if (!hm || !slots.length) return
    const target = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
    const earliest = minOf(slots[0])
    setTime(target < earliest ? slots[0] : hm)
    haptic('light')
  }

  function confirm() {
    if (!branch) return
    haptic('medium')
    const p: PickupSel = asap || !date || !time
      ? { branch, asap: true }
      : { branch, asap: false, date, time }
    setPickup(p)
    setMode('pickup')
    onClose()
  }

  const chipBase = 'press focus-ring px-3.5 py-2 rounded-xl text-[14px] font-extrabold border transition-colors '
  const chipOn = 'bg-navy text-white border-navy shadow-[0_6px_14px_-6px_rgba(15,30,154,.55)]'
  const chipOff = 'bg-[var(--panel)] text-[var(--ink2)] border-[var(--line2)] hover:border-[var(--acc-line50)]'
  const ready = branch && (asap || (date && time))
  /* Tayyor tanlov xulosasi: foydalanuvchi nimani tasdiqlayotganini oldindan koradi */
  const sel: PickupSel | null = branch
    ? (asap || !date || !time ? { branch, asap: true } : { branch, asap: false, date, time })
    : null

  return (
    <>
    <Modal open={open} onClose={onClose} title={t.pickTitle} width={480}
      foot={
        <div className="flex gap-2.5">
          {switchTo && (
            <button onClick={switchTo}
              className="press focus-ring flex-1 py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[15px] font-extrabold active:scale-[.98] transition-transform">
              {t.fcDel}
            </button>
          )}
          <button onClick={confirm} disabled={!ready} data-autofocus
            className="press focus-ring flex-1 py-3.5 rounded-2xl bg-navy text-white text-[15px] font-extrabold shadow-[0_10px_22px_-8px_rgba(15,30,154,.6)] active:scale-[.98] transition-transform disabled:opacity-40">
            {t.delConfirm}
          </button>
        </div>
      }>
      {/* Yo'l xaritasi: 1 Filial -> 2 Vaqt */}
      <StepTrail steps={[t.stepBranch, t.stepTime]} current={branch ? 1 : 0} />
      <div className="space-y-4">
        {/* Filiallar: faqat haqiqiy ma'lumot — nom, 24/7; manzil ma'lumoti kelsa ko'rsatiladi */}
        <div>
          <div className="text-[13px] font-extrabold uppercase tracking-wide text-[var(--mut2)] mb-2 px-1">{t.pickBranch}</div>
          <div className="space-y-2.5">
            {ff.branches.map(b => {
              const sel = branch === b.id
              return (
                <button key={b.id} onClick={() => { setBranch(b.id); haptic('light') }}
                  className={'press focus-ring w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-left transition-colors active:scale-[.99] border '
                    + (sel ? 'bg-[var(--acc-soft10)] border-[var(--acc)]' : 'bg-[var(--panel)] border-[var(--line2)] hover:border-[var(--acc-line50)]')}>
                  <span className={'w-10 h-10 rounded-xl grid place-items-center shrink-0 ' + (sel ? 'bg-[var(--acc)] text-white' : 'bg-[var(--acc-soft15)] text-[var(--acc)]')}><IcStore s={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="text-[15.5px] font-extrabold text-[var(--ink)] leading-tight block">{b.name[lang] || b.name.uz}</span>
                    <span className="text-[13px] font-bold text-[var(--mut2)] mt-0.5 block">
                      {b.hours_24_7 ? '24/7' : ''}
                      {b.address ? ` · ${b.address}` : ''}
                    </span>
                  </span>
<span role="button" aria-label={t.mapOpen} tabIndex={-1}
                    onClick={(e: React.MouseEvent) => { e.stopPropagation(); haptic('light'); setMapFor(b) }}
                    className="press w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-[var(--acc-soft15)] text-[var(--acc)] active:scale-95 transition-transform">
                    <IcPin s={17} />
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Vaqt: ikki aniq rejim; jadval sozlanmagan bo'lsa halol holat */}
        {branch && (
          <div>
            <div className="text-[13px] font-extrabold uppercase tracking-wide text-[var(--mut2)] mb-2 px-1">{t.pickTiming}</div>
            {/* Segmentli boshqaruv: ikki rejim bir qatorda, faol holati aniq */}
            <div className="flex p-1 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] gap-1">
              <button onClick={() => { setAsap(true); setTime(null); setDate(null); haptic('light') }}
                className={'press focus-ring flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors '
                  + (asap ? chipOn : 'text-[var(--mut2)]')}>
                <IcBolt s={15} /> {t.segAsap}
              </button>
              <button onClick={openTime}
                className={'press focus-ring flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors '
                  + (!asap ? chipOn : 'text-[var(--mut2)]')}>
                <IcClock s={15} /> {t.pickSchedTitle}
              </button>
            </div>

            <div className="grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none"
              style={{ gridTemplateRows: !asap ? '1fr' : '0fr' }} aria-hidden={asap}>
              <div className="min-h-0 overflow-hidden">
                <div ref={timeBoxRef} className="mt-2.5 space-y-2.5">
                <div className="flex gap-2 overflow-x-auto pb-0.5 -mx-0.5 px-0.5">
                  {days.map(d => {
                    const isToday = d === ymdOf(new Date())
                    const isTom = d === addDaysYmd(ymdOf(new Date()), 1)
                    const label = isToday ? t.pickToday : isTom ? t.pickTomorrow : `${(t as any)['dow' + dowOf(d)]} · ${d.slice(8, 10)}.${d.slice(5, 7)}`
                    return (
                      <button key={d} onClick={() => { setDay(d); haptic('light') }}
                        className={chipBase + (date === d ? chipOn : chipOff) + ' shrink-0'}>
                        {label}
                      </button>
                    )
                  })}
                </div>
                {date && (slots.length === 0 ? (
                  <div className="text-[13.5px] font-semibold text-[var(--mut2)] px-1 py-1.5">{t.slotNone}</div>
                ) : (
                  /* Telefonning o'z vaqt oynasi (native) ochiladi: iOSda tizim
                     g'ildiragi, Androidda soat. Tanlangan vaqt daqiqalari bilan
                     aynan saqlanadi; faqat juda erta vaqt eng erta
                     mumkin vaqtga suriladi. */
                  <div className="relative press focus-ring flex items-center gap-3 px-3.5 py-3 rounded-xl bg-[var(--panel)] border border-[var(--line2)] active:scale-[.99] transition-colors">
                    <span className="text-[var(--acc)] shrink-0"><IcClock s={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--mut2)] block leading-tight">{t.pickSchedTitle}</span>
                      <span className="text-[17px] font-extrabold text-[var(--ink)] tabular-nums leading-tight">{time || '--:--'}</span>
                    </span>
                    <span className="text-[12.5px] font-extrabold text-[var(--acc)] flex items-center gap-0.5 shrink-0">{t.pickChange}<IcChevR s={13} /></span>
                    <input type="time" value={time || ''} onChange={e => onNativeTime(e.target.value)}
                      aria-label={t.pickSchedTitle}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer lg:hidden" />
                    {/* PC (lg+): brauzerning o'z tanlash ro'yxati — jadval slotlari.
                        Ko'rinmas input PCda ochilmasligi uchun faqat telefonda ishlaydi. */}
                    <select value={time || ''} onChange={e => onNativeTime(e.target.value)}
                      aria-label={t.pickSchedTitle}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer hidden lg:block">
                      <option value="">{time || '--:--'}</option>
                      {slots.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                ))}
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Tanlov xulosasi: tasdiqlashdan oldin filial va vaqt bir joyda korinadi */}
        {ready && sel && (
          <div className="flex items-start gap-3 bg-[var(--acc-soft10)] border border-[var(--line2)] rounded-2xl px-4 py-3.5">
            <span className="text-[var(--acc)] shrink-0 mt-0.5"><IcStore s={17} /></span>
            <div className="min-w-0">
              <div className="text-[11.5px] font-extrabold uppercase tracking-wide text-[var(--mut2)]">{t.pickWhen}</div>
              <div className="text-[14.5px] font-extrabold text-[var(--ink)] leading-snug mt-0.5 break-words">{pickupSummary(t, sel, ff.branches, lang)}</div>
              {sel.asap && cfg?.prep_minutes ? (
                <div className="text-[12.5px] font-semibold text-[var(--mut2)] mt-1">{t.pickPrepIn.replace('{n}', String(cfg.prep_minutes))}</div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Modal>
    <MapLinksModal branch={mapFor} onClose={() => setMapFor(null)} />
    </>
  )
}

/* ============ BOSHLANG'ICH TANLOV MODALI ============
 * Birinchi kirgan odam uchun yo'l xaritasi: har bir kartada nima bolishi va
 * keyingi qadam nima ekanligi korinadi; pastda umumiy yo'l xaritasi turadi. */
export function InitialChoiceModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick?: (m: 'delivery' | 'pickup') => void }) {
  // dpFree'dagi {x} admin paneldagi 'delivery_free_threshold' bilan to'ldiriladi (env faqat zaxira)
  const { t, setMode, deliveryCfg } = useStore()
  /* Tanlov: rejim ornasiladi, modal yopiladi va mos modal (manzil/filial)
     ochiladi — avval modal ozida qolib ketib, ilova bloklanib turardi. */
  const choose = (m: 'delivery' | 'pickup') => { haptic('medium'); setMode(m); onPick?.(m) }

  const card = 'press focus-ring w-full flex items-start gap-3.5 px-4 py-4 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] hover:border-[var(--acc-line50)] text-left transition-colors active:scale-[.99]'

  return (
    <Modal open={open} onClose={onClose} title={t.fcTitle} width={440}>
      <div className="space-y-2.5">
        <div className="text-[13.5px] font-semibold text-[var(--mut2)] px-1 leading-snug">{t.fcLead}</div>

        <button onClick={() => choose('delivery')} data-autofocus className={card}>
          <span className="w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0"><IcTruck s={21} /></span>
          <span className="min-w-0 flex-1">
            <span className="text-[16px] font-extrabold text-[var(--ink)] block leading-tight">{t.fcDel}</span>
            <span className="text-[13.5px] font-medium text-[var(--mut2)] mt-0.5 block leading-snug">{t.fcDelSub}</span>
            <span className="flex items-center gap-1.5 mt-2 flex-wrap">
              <span className="text-[11.5px] font-extrabold px-2 py-1 rounded-full bg-[var(--acc-soft10)] text-[var(--acc)]">{t.dpFree.replace('{x}', fmt(deliveryCfg?.threshold || 200000))}</span>
              <span className="text-[11.5px] font-extrabold px-2 py-1 rounded-full bg-[var(--acc-soft10)] text-[var(--acc)]">{t.dpTimeVal}</span>
            </span>
            <span className="text-[12.5px] font-extrabold text-[var(--acc)] mt-2 block">{t.fcNextDel}</span>
          </span>
        </button>

        <button onClick={() => choose('pickup')} className={card}>
          <span className="w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0"><IcStore s={21} /></span>
          <span className="min-w-0 flex-1">
            <span className="text-[16px] font-extrabold text-[var(--ink)] block leading-tight">{t.fcPick}</span>
            <span className="text-[13.5px] font-medium text-[var(--mut2)] mt-0.5 block leading-snug">{t.fcPickSub}</span>
            <span className="text-[12.5px] font-extrabold text-[var(--acc)] mt-2 block">{t.fcNextPick}</span>
          </span>
        </button>

        {/* Yo'l xaritasi: 1 Buyurtma turi -> 2 Manzil/Filial -> 3 Buyurtma */}
        <StepList steps={[t.road1, t.road2, t.road3]} current={0} />
      </div>
    </Modal>
  )
}
