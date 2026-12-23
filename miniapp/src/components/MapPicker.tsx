import React from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { API_BASE } from '../lib/api'
import { haptic } from '../lib/tg'
import { IcChevL, IcLocate, IcPin, IcX } from './ui'
import { hasNativeBack as hasNativeBackBtn } from '../lib/tg'
import { useBackLayer } from '../lib/backstack'

type Pt = { lat: number; lon: number }
type Sug = Pt & { label: string; title?: string; sub?: string }

export default function MapPicker({ open, initial, onPick, onClose, t }: {
  open: boolean
  initial?: Pt | null
  onPick: (addr: string, lat: number | null, lon: number | null) => void
  onClose: () => void
  t: any
}) {
  const boxRef = React.useRef<HTMLDivElement | null>(null)
  const mapRef = React.useRef<L.Map | null>(null)
  const mkRef = React.useRef<L.Marker | null>(null)
  const [pt, setPt] = React.useState<Pt>(initial || { lat: 41.3111, lon: 69.2797 })
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState(false)
  const [locBusy, setLocBusy] = React.useState(false)
  /* Qidiruv: tepadagi maydonga yozilgan sari takliflar chiqadi. null = hali
     qidirilmagan, [] = topilmadi. */
  const [query, setQuery] = React.useState('')
  const [sugs, setSugs] = React.useState<Sug[] | null>(null)
  const [searching, setSearching] = React.useState(false)
  const [listOpen, setListOpen] = React.useState(false)
  /* Taklifdan tanlangan joy: belgi surilmaguncha shu manzil matni saqlanadi */
  const [chosen, setChosen] = React.useState<Sug | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)

  /* Telegramda native BackButton bor bo'lsa, o'z qaytish tugmamizni ko'rsatmaymiz (desktopda ikki marta chiqmasligi uchun). */
  const hasNativeBack = hasNativeBackBtn()

  React.useEffect(() => {
    document.body.dataset.mapOpen = open ? '1' : ''
    return () => { document.body.dataset.mapOpen = '' }
  }, [open])

  React.useEffect(() => {
    if (!open) return
    setQuery(''); setSugs(null); setListOpen(false); setChosen(null); setErr(false)
    if (initial) setPt(initial)
    const t0 = setTimeout(() => {
      if (!boxRef.current) return
      if (mapRef.current && mapRef.current.getContainer() !== boxRef.current) {
        /* Qayta ochilishda portal konteyneri qayta yaratiladi: eski xaritaning
           konteyneri DOM'dan tushib qoladi va OQ EKRAN korinadi. Eskini butunlay
           yechib, yangi konteynerda qayta quramiz. */
        try { mapRef.current.remove() } catch {}
        mapRef.current = null
        mkRef.current = null
      }
      if (!mapRef.current) {
        const start = initial || pt
        const m = L.map(boxRef.current, { zoomControl: false, center: [start.lat, start.lon], zoom: 16 })
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m)
        const icon = L.divIcon({
          className: '',
          html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--brand-blue);border:3px solid #fff;box-shadow:0 6px 14px rgba(15,30,154,.45)"></div>',
          iconSize: [26, 26],
          iconAnchor: [13, 26],
        })
        const mk = L.marker([start.lat, start.lon], { draggable: true, icon }).addTo(m)
        mk.on('drag', () => { const p = mk.getLatLng(); setPt({ lat: p.lat, lon: p.lng }); setChosen(null) })
        m.on('click', (e: L.LeafletMouseEvent) => { mk.setLatLng(e.latlng); setPt({ lat: e.latlng.lat, lon: e.latlng.lng }); setChosen(null); setListOpen(false); inputRef.current?.blur(); haptic('light') })
        m.on('dragstart', () => { setListOpen(false); inputRef.current?.blur() })
        L.control.zoom({ position: 'bottomright' }).addTo(m)
        mapRef.current = m
        mkRef.current = mk
      } else {
        mapRef.current.setView([pt.lat, pt.lon], mapRef.current.getZoom() || 16)
        mkRef.current?.setLatLng([pt.lat, pt.lon])
      }
      mapRef.current?.invalidateSize()
    }, 60)
    return () => clearTimeout(t0)
  }, [open])

  /* Telegramning native "orqaga" tugmasi: xaritani yopadi (tarixga qaytmaydi).
     Markaziy stek orqali: xarita stekda eng yuqorida, orqaga FAQAT xaritani yopadi. */
  const zMap = useBackLayer(open, onClose)

  /* Yozgan sari qidiramiz (300 ms kutish). Kech kelgan eski javob yangisini
     almashtirmasligi uchun har so'rov bekor qilinadi. */
  React.useEffect(() => {
    const q = query.trim()
    if (!open || q.length < 3) { setSugs(null); setSearching(false); return }
    const ac = new AbortController()
    setSearching(true)
    const tm = setTimeout(async () => {
      try {
        const r = await fetch(`${API_BASE}/api/geocode?q=${encodeURIComponent(q)}`, { signal: ac.signal })
        const j = await r.json().catch(() => null)
        if (ac.signal.aborted) return
        setSugs(Array.isArray(j?.results) ? j.results : [])
      } catch { if (!ac.signal.aborted) setSugs([]) }
      if (!ac.signal.aborted) setSearching(false)
    }, 300)
    return () => { clearTimeout(tm); ac.abort() }
  }, [open, query])

  /* Taklif tanlandi: xarita o'sha joyga boradi, mijoz ko'rib pastdagi tugma
     bilan tasdiqlaydi (kerak bo'lsa belgini aniqroq suradi). */
  function chooseSug(s: Sug) {
    haptic('medium')
    setPt({ lat: s.lat, lon: s.lon })
    setChosen(s)
    mapRef.current?.setView([s.lat, s.lon], 17)
    mkRef.current?.setLatLng([s.lat, s.lon])
    setListOpen(false)
    inputRef.current?.blur()
  }

  /* Topilmagan manzil: yozilgan matnning o'zi, koordinatasiz */
  function takeTyped() {
    const a = query.trim()
    if (a.length < 6) return
    haptic('medium')
    onPick(a, null, null)
    onClose()
  }

  function locateMe() {
    if (locBusy || !navigator.geolocation) return
    setLocBusy(true)
    navigator.geolocation.getCurrentPosition((pos) => {
      const p = { lat: pos.coords.latitude, lon: pos.coords.longitude }
      setPt(p)
      setChosen(null)
      mapRef.current?.setView([p.lat, p.lon], 16)
      mkRef.current?.setLatLng([p.lat, p.lon])
      haptic('light')
      setLocBusy(false)
    }, () => setLocBusy(false), { enableHighAccuracy: true, timeout: 8000 })
  }

  async function pick() {
    if (busy) return
    if (chosen) { haptic('medium'); onPick(chosen.label, chosen.lat, chosen.lon); onClose(); return }
    setBusy(true)
    try {
      const r = await fetch(`${API_BASE}/api/geocode?lat=${pt.lat}&lon=${pt.lon}`)
      const j = await r.json().catch(() => null)
      haptic('medium')
      onPick(j?.ok && j.addr ? j.addr : `${pt.lat.toFixed(5)}, ${pt.lon.toFixed(5)}`, pt.lat, pt.lon)
      onClose()
    } catch { setErr(true) }
    setBusy(false)
  }

  if (!open) return null
  const layer = (
    <div className="fixed inset-0 z-[90] bg-[var(--bg2)] flex flex-col" style={zMap ? { zIndex: zMap } : undefined}>
      <div className="flex items-center gap-3 px-4 pt-[calc(12px+var(--sat))] pb-3 border-b border-[var(--line)] bg-[var(--bg2)]">
        {hasNativeBack ? null : (
          <button onClick={onClose} className="press w-9 h-9 rounded-full bg-[var(--panel)] text-[var(--ink)] grid place-items-center active:scale-90 transition-transform" aria-label="back">
            <IcChevL s={17} />
          </button>
        )}
        <div className="text-[15px] font-extrabold flex-1 text-[var(--ink)]">{t.mapTitle}</div>
      </div>
      <div className="flex-1 relative">
        <div ref={boxRef} className="absolute inset-0" />
        {/* Joy qidirish: xarita ustida, klaviatura takliflarni yopib qo'ymaydi */}
        <div className="absolute inset-x-3 top-3 z-[600] lg:inset-x-0 lg:mx-auto lg:w-[520px]">
          <div className="flex items-center gap-2.5 h-[50px] pl-4 pr-1.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] focus-within:border-[var(--acc)] shadow-[0_10px_26px_-8px_rgba(0,0,0,.35)] transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--mut2)" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" className="shrink-0"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg>
            <input ref={inputRef} value={query} type="text" enterKeyHint="search" autoComplete="off" maxLength={120}
              onChange={(e) => { setQuery(e.target.value); setListOpen(true) }}
              onFocus={() => setListOpen(true)}
              onKeyDown={(e) => { if (e.key === 'Enter' && sugs?.[0]) { e.preventDefault(); chooseSug(sugs[0]) } }}
              placeholder={t.mapSearchPh} aria-label={t.mapSearchPh}
              className="flex-1 min-w-0 h-full bg-transparent outline-none font-semibold text-[var(--ink)] placeholder:text-[var(--mut2)] placeholder:font-medium" />
            {searching && <span className="shrink-0 w-4 h-4 border-2 border-[var(--line2)] border-t-[var(--acc)] rounded-full animate-spin" />}
            {query && (
              <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus() }} aria-label="clear"
                className="press shrink-0 w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] active:scale-90 transition-transform"><IcX s={16} /></button>
            )}
          </div>
          {listOpen && sugs && query.trim().length >= 3 && (
            <div className="mt-2 max-h-[min(46vh,360px)] overflow-y-auto overscroll-contain rounded-2xl bg-[var(--panel)] border border-[var(--line2)] shadow-[0_18px_40px_-12px_rgba(0,0,0,.4)] divide-y divide-[var(--line)] anim-fade">
              {sugs.map((s, i) => (
                <button key={i} type="button" onClick={() => chooseSug(s)}
                  className="w-full text-left px-3.5 py-3 flex items-center gap-3 active:bg-[var(--soft)] [@media(hover:hover)]:hover:bg-[var(--soft)] transition-colors">
                  <span className="shrink-0 w-9 h-9 rounded-xl grid place-items-center bg-[var(--acc-soft10)] text-[var(--acc)]"><IcPin s={17} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-extrabold text-[var(--ink)]">{s.title || s.label}</span>
                    {s.sub ? <span className="block truncate text-[12px] font-semibold text-[var(--mut2)] mt-0.5">{s.sub}</span> : null}
                  </span>
                </button>
              ))}
              {sugs.length === 0 && !searching && (
                <div className="px-4 py-3.5 text-[13px] font-semibold text-[var(--mut2)]">{t.mapNotFound}</div>
              )}
              {!searching && query.trim().length >= 6 && (
                <button type="button" onClick={takeTyped}
                  className="w-full text-left px-4 py-3 text-[13px] font-extrabold text-[var(--acc)] active:bg-[var(--soft)] [@media(hover:hover)]:hover:bg-[var(--soft)] transition-colors">
                  <span className="block truncate">{t.mapUseTyped.replace('{x}', query.trim())}</span>
                </button>
              )}
            </div>
          )}
        </div>
        <button onClick={locateMe} aria-label="locate"
          className="absolute left-3 bottom-6 z-[500] w-11 h-11 rounded-xl bg-[var(--panel)] text-[var(--ink)] border border-[var(--line2)] shadow-[0_8px_20px_rgba(0,0,0,.22)] grid place-items-center active:scale-90 transition-transform">
          {locBusy ? <span className="w-4 h-4 border-2 border-[var(--line2)] border-t-[var(--ink)] rounded-full animate-spin" /> : (
            <IcLocate s={19} />
          )}
        </button>
      </div>
      <div className="px-4 pt-3 border-t border-[var(--line)] bg-[var(--bg2)]" style={{ paddingBottom: 'calc(14px + var(--sab))' }}>
        <div className="lg:w-[520px] lg:mx-auto">
          <div className="flex items-center justify-center gap-2 min-h-[20px]">
            {chosen ? (
              <><span className="shrink-0 text-[var(--acc)]"><IcPin s={15} /></span><span className="text-[13px] font-bold text-[var(--ink)] line-clamp-2">{chosen.label}</span></>
            ) : (
              <span className="text-[12px] font-semibold text-[var(--mut2)] text-center">{err ? t.mapErr : t.mapHint}</span>
            )}
          </div>
          <button onClick={pick} disabled={busy}
            className="press mt-2.5 w-full py-3.5 rounded-2xl bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold disabled:opacity-60 flex items-center justify-center gap-2 active:scale-[.98] transition-transform">
            {busy ? '…' : t.mapPick}
          </button>
        </div>
      </div>
    </div>
  )
  return createPortal(layer, document.body)
}
