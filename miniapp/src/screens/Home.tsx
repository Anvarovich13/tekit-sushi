import React from 'react'
import { useStore, pName, inCat, isSpicy, pSearchable, normSearch, type Product } from '../lib/store'
import { Header, CatalogNav, CityBanner, HeroSlider, ProductCard } from '../components/ui'
import { haptic, isTelegramDesktop } from '../lib/tg'

const SEC = (id: string) => `cat-${id}`

/* Menyu serverdan kelguncha skelet: joyi va tartibi real bo'limlarga mos */
function HomeSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="px-4 lg:px-6 mt-4"><div className="skel h-[150px] lg:h-[210px]" /></div>
      {[0, 1].map(r => (
        <div key={r} className="px-4 lg:px-6 mt-7">
          <div className="skel h-7 w-40 mb-4" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="skel aspect-square" />
                <div className="skel h-4 w-3/4" />
                <div className="skel h-9" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Section({ id, title, items }: { id?: string; title: string; items: Product[] }) {
  if (!items.length) return null
  const list = items
  return (
    <section id={id} className="mt-7" style={{ scrollMarginTop: 'calc(var(--hdr-h, 0px) + 8px)' }}>
      <div className="px-4 lg:px-6 pt-2 pb-1.5">
        <h2 className="text-[26px] lg:text-[34px] font-extrabold tracking-tight leading-none">{title}</h2>
      </div>
      <div className="px-4 lg:px-6 pt-3 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7">
        {list.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}
      </div>
    </section>
  )
}

/* Katalog bo'limlarini kuzatib, faol kategoriyani aniqlaydi.
   IntersectionObserver sticky qator ostidagi ingichka chegara chizig'ini kesib
   o'tgan bo'limlarni xabar qiladi; faol holat faqat o'zgarganda yangilanadi.
   Skroll listeneri yo'q, takroriy o'lchash yo'q. */
function useCatalogTracking(ids: string[], paused: boolean) {
  const navRef = React.useRef<HTMLDivElement>(null)
  const [active, setActive] = React.useState<string | null>(null)
  /* Chip bosilishlari hisoblagichi: strip faqat foydalanuvchi bosganda
     tekislanadi (CatalogNav), skroll-spy o'zgarishlarida emas. */
  const [tapSeq, setTapSeq] = React.useState(0)
  const lockRef = React.useRef<string | null>(null)
  const animRef = React.useRef<{ cancel: () => void } | null>(null)
  const resumeT = React.useRef(0)
  const idsKey = ids.join('|')

  /* Yopishqoq header blokining PASTKI chizig'i: onSelect va computeActive
     BIR XIL chegara bilan ishlaydi (avvalgi xato shu edida edi — ikki xil
     hisob, shuning uchun chip boshqasini ko'rsatardi). Order-type overlayi
     bu o'lchovga KIRMAYDI: u absolute, blok balandligini o'zgartirmaydi. */
  const getStickyBottom = React.useCallback(() => {
    const nav = navRef.current
    return nav ? nav.getBoundingClientRect().bottom : 0
  }, [])

  /* Faol kategoriya har skroll hodisasida (rAF bilan cheklangan) hisoblanadi:
     IntersectionObserver moslashtirilmaydigan holatlarda (sarlavha yig'ilib
     ochilganda, tez skrollda) faol nom belgisi shovqinli almashtirardi. */
  const computeActive = React.useCallback(() => {
    if (lockRef.current) return
    const list = idsKey ? idsKey.split('|') : []
    if (!list.length) { setActive(null); return }
    const boundary = getStickyBottom() + 1
    let cur: string | null = null
    for (const id of list) {
      const el = document.getElementById(SEC(id))
      if (!el) continue
      if (el.getBoundingClientRect().top <= boundary) cur = id
      else break
    }
    const doc = document.documentElement
    if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) cur = list[list.length - 1]
    setActive(prev => (prev === cur ? prev : cur))
  }, [idsKey, getStickyBottom])

  /* Foydalanuvchi aralashuvi: touch/pointer/wheel/keyboard — animatsiya darhol
     to'xtaydi, foydalanuvchi g'olib bo'ladi. Har biri bir marta eshitiladi. */
  const USER_EVENTS = ['touchstart', 'pointerdown', 'wheel', 'keydown']
  const listenUser = (fn: () => void) => {
    const h = () => fn()
    USER_EVENTS.forEach(ev => window.addEventListener(ev, h, { capture: true, passive: true } as AddEventListenerOptions))
    return () => { USER_EVENTS.forEach(ev => window.removeEventListener(ev, h, { capture: true } as EventListenerOptions)) }
  }
  const onSelect = React.useCallback((id: string) => {
    const el = document.getElementById(SEC(id))
    if (!el) return
    // Avvalgi animatsiyani to'xtat (tez ketma-ket bosishlar)
    if (animRef.current) { animRef.current.cancel(); animRef.current = null }
    window.clearTimeout(resumeT.current)
    // Faol chip DARHOL belgilanadi; kuzatuv (scroll-spy) animatsiya davomida bloklangan
    lockRef.current = id
    setActive(id)
    setTapSeq(n => n + 1)

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    /* Maqsad HAR KADRDA qayta o'qiladi: yuqorida rasm/skelet yuklanib joy
       siljisa ham aynan maqsadga boradi. Sarlavha header ostiga AYNAN tekislanadi
       (top == chegara), shuning uchun computeActive ham shu chipni ko'rsatadi. */
    const readTarget = () => {
      const bottom = getStickyBottom()
      return Math.max(0, el.getBoundingClientRect().top + window.scrollY - bottom + 1)
    }
    const scheduleResume = () => {
      // Faol chip saqlanadi: kuzatuv faqat keyingi FOYDALANUVCHI harakatida yoki
      // xavfsizlik taymeri (1.2s) bilan davom etadi
      let off2: () => void = () => {}
      const resume = () => {
        window.clearTimeout(resumeT.current); off2()
        lockRef.current = null
        computeActive()
      }
      off2 = listenUser(resume)
      resumeT.current = window.setTimeout(resume, 1200)
    }
    let raf = 0
    let done = false
    let off = () => {}
    const interrupt = () => {
      if (done) return
      done = true
      cancelAnimationFrame(raf)
      off()
      animRef.current = null
      scheduleResume()
    }
    const finish = () => {
      if (done) return
      done = true
      window.scrollTo(0, readTarget())
      off()
      animRef.current = null
      scheduleResume()
    }
    if (reduced) {
      window.scrollTo(0, readTarget())
      finish()
      return
    }
    const startY = window.scrollY
    const dist0 = Math.abs(readTarget() - startY)
    // Masofaga mos davomiylik (380-750ms), ease-in-out kub
    const dur = Math.min(750, Math.max(380, 380 + dist0 * 0.18))
    const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
    const t0 = performance.now()
    const tick = (now: number) => {
      if (done) return
      const p = Math.min(1, (now - t0) / dur)
      const y = startY + (readTarget() - startY) * easeInOut(p)
      window.scrollTo(0, y)
      if (p < 1) raf = requestAnimationFrame(tick)
      else finish()
    }
    off = listenUser(interrupt)
    raf = requestAnimationFrame(tick)
    animRef.current = { cancel: interrupt }
  }, [computeActive, getStickyBottom])

  React.useEffect(() => {
    if (paused) { setActive(null); return }
    let raf = 0
    const fn = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(computeActive)
    }
    window.addEventListener('scroll', fn, { passive: true })
    window.addEventListener('resize', fn)
    computeActive()
    // layout barqarorlashgach bir marta qayta hisoblash (skelet/rasm almashinuvi)
    const t = window.setTimeout(computeActive, 350)
    return () => {
      window.removeEventListener('scroll', fn)
      window.removeEventListener('resize', fn)
      cancelAnimationFrame(raf)
      window.clearTimeout(t)
    }
  }, [idsKey, paused, computeActive])

  return { navRef, active, onSelect, tapSeq }
}

/* lg+ breakpoint kuzatuvi: sarlavha sticky faqat mobilda, desktopda eskicha.
   Telegram Desktopda doim desktop — TopBar va panellar bilan bir xil qoida
   (isTelegramDesktop). Sababi: TG Desktopning boshlang'ich oynasi tor
   bo'lsa ham foydalanuvchi desktop ko'rinish kutadi; oynani kengaytirsa
   matchMedia o'zi yoqadi (macOS'da dastlabki viewport kichik bo'ladi). */
function useWideScreen() {
  const [wide, setWide] = React.useState(() => isTelegramDesktop() || window.matchMedia('(min-width: 1024px)').matches)
  React.useEffect(() => {
    if (isTelegramDesktop()) { setWide(true); return }
    const mq = window.matchMedia('(min-width: 1024px)')
    const fn = (e: MediaQueryListEvent) => setWide(e.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  return wide
}

export default function Home() {
  const { t, lang, products, cats, menuLoading, netLost, menuRetrying, retryMenu } = useStore()
  const [q, setQ] = React.useState('')
  const hits = products.filter(p => p.hit)
  const sales = products.filter(p => (p as any).sale_active && ((p as any).old_price ?? 0) > p.price)
  const query = normSearch(q.trim())
  const found = query ? products.filter(p => pSearchable(p).includes(query)) : null
  const searching = found != null
  // menyu serverdan kelguncha skelet ko'rsatiladi
  const loading = menuLoading && products.length === 0

  // chiplar: faqat haqiqatan bo'limi bor kategoriyalar
  const chips = React.useMemo(() => {
    const list = cats
      .filter(c => products.some(p => p.cat === c.id))
      .map(c => ({ id: c.id, label: (c as any)[lang] || c.uz || c.id }))
    if (!products.some(p => isSpicy(p))) return list
    const spicy = { id: 'spicy', label: t.catNames.spicy as string }
    // Ega qarori 2026-12-08: "Achchiq" birinchi chip emas — "Issiq rollar"
    // bo'limidan keyin turadi (uchala til nomi bo'yicha topiladi). Bunday
    // bo'lim topilmasa avvalgi xulq: birinchi chip.
    const i = list.findIndex(c => /issiq roll/i.test(c.label) || /горячие ролл/i.test(c.label) || /hot roll/i.test(c.label))
    if (i < 0) return [spicy, ...list]
    const out = list.slice()
    out.splice(i + 1, 0, spicy)
    return out
  }, [cats, products, lang, t])

  const wide = useWideScreen()
  const { navRef, active, onSelect, tapSeq } = useCatalogTracking(chips.map(c => c.id), searching)

  // Kategoriya qatori balandligi: yopishqoq bo'lim sarlavhalari uning OSTIDA
  // qotishi uchun (skroll holatida aniq chiziqda turadi).
  const catRef = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const el = catRef.current
    if (!el) return
    const set = () => { try { document.documentElement.style.setProperty('--catnav-h', el.offsetHeight + 'px') } catch { /* noop */ } }
    set()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(set) : null
    ro?.observe(el)
    document.fonts?.ready?.then(set).catch(() => {})
    return () => { ro?.disconnect() }
  }, [])

  // BUTUN header bloki balandligi (--hdr-h): logo + qatorlar + panel
  // (ochilganda) + chips. ResizeObserver bilan har o'zgarishda yangilanadi.
  React.useEffect(() => {
    const el = navRef.current
    if (!el) return
    const set = () => { try { document.documentElement.style.setProperty('--hdr-h', el.offsetHeight + 'px') } catch { /* noop */ } }
    set()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(set) : null
    ro?.observe(el)
    document.fonts?.ready?.then(set).catch(() => {})
    return () => { ro?.disconnect() }
  }, [])

  return (
    <div className="pb-[calc(160px+var(--sab))] lg:pb-12">
      {/* Bitta sticky blok: brend qatori + qidiruv/kategoriyalar birgalikda
          safe-zone chegarasida (sat) pinlanadi. Blok oqim o'rnidan yuqorida
          render bo'lgani uchun pastdagi kontent sat bilan kompensatsiya. */}
      {(() => {
        const catalogNav = <CatalogNav q={q} setQ={setQ} chips={chips} active={searching ? null : active} onSelect={onSelect} tapSeq={tapSeq} />
        return wide ? (
          <div ref={navRef} className="sticky z-30 tk-hdr-sticky"
            style={{ marginLeft: 'calc((100% - 100vw) / 2)', marginRight: 'calc((100% - 100vw) / 2)' }}>
            <div className="tk-hdr-blue" style={{ paddingTop: 'calc(6px + var(--sat))' }}>
              <Header />
              <div ref={catRef}>{catalogNav}</div>
            </div>
          </div>
        ) : (
          /* Ko'k header bloki EKRAN TEPASIDAN boshlanadi: xavfsiz hudud
             (Telegram tugmalari) ham ko'k fon ortida qoladi, kontent esa
             paddingTop: var(--sat) bilan inset ostidan boshlanadi. */
          <div ref={navRef} className="sticky z-30 tk-hdr-sticky">
            <div className="tk-hdr-blue" style={{ paddingTop: 'calc(var(--hdr-title-top, 0px) + 4px)' }}>
              <Header />
              <div ref={catRef}>{catalogNav}</div>
            </div>
          </div>
        )
      })()}
      {netLost && (
        <div className="px-4 mt-3 lg:max-w-[1240px] lg:mx-auto lg:px-6">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[rgba(245,158,11,.45)] bg-[rgba(245,158,11,.14)] px-4 py-2.5">
            <div className="min-w-0">
              <div className="text-[13.5px] font-bold text-[var(--ink)]">{t.netLostTitle}</div>
              <div className="text-[12.5px] text-[var(--mut2)]">{t.netLostSub}</div>
            </div>
            <button onClick={() => { haptic('light'); retryMenu() }} disabled={menuRetrying}
              className="press shrink-0 h-9 px-4 rounded-full bg-[var(--btn)] text-[var(--btn-ink)] text-[12.5px] font-extrabold active:scale-[.97] transition-transform disabled:opacity-60">
              {menuRetrying ? t.retrying : t.retryBtn}
            </button>
          </div>
        </div>
      )}
      <div className="lg:max-w-[1240px] lg:mx-auto">
        <CityBanner />
        {found ? (
          <section className="px-4 lg:px-6 mt-4">
            {found.length === 0 ? (
              <div className="py-10 text-center text-[14px] font-semibold text-[var(--mut2)]">— {t.noResults} —</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7">
                {found.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}
              </div>
            )}
          </section>
        ) : loading ? (
          <HomeSkeleton />
        ) : (
          <>
            <HeroSlider />
            <Section title={t.aSaleHome} items={sales} />
            <Section title={t.hit} items={hits} />
            {chips.map(c => {
              const list = products.filter(p => inCat(p, c.id))
              return <Section key={c.id} id={SEC(c.id)} title={c.label} items={list} />
            })}
            <div id="catalog-end" aria-hidden="true" className="h-px" />
          </>
        )}
      </div>
    </div>
  )
}
