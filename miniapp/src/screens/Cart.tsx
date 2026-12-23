import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore, pName, pImg, type Product, type ModPick } from '../lib/store'
import { cartLiveText } from '../lib/i18n'
import { fmt } from '../lib/money'
import { haptic } from '../lib/tg'
import { TopBar, Qty, Empty, BigButton, IcX, IcStore, IcPlus, IcTruck, IcBin, IcBag, QtyStepper, setCartPanelOpen } from '../components/ui'
import { pickupSummary } from '../components/Fulfillment'
import { SmoothRow } from '../components/SmoothRow'

/* Savatdagi "qoshimcha qoshish" zonalari: faqat Souslar va Ichimliklar —
   gorizontal kichik kartochka qatorlari (menyu uslubi), ro'yxatdan keyin,
   buyurtma tugmasidan oldin. */
function ExtraChip({ x, lang, t, onTouch }: { x: Product; lang: any; t: any; onTouch: () => void }) {
  const { cart, add, setQty } = useStore()
  const q = cart.find((l: any) => l.id === x.id)?.q ?? 0
  return (
    <div className="shrink-0 w-[136px] bg-[var(--panel)] border border-navy-line rounded-[16px] p-2 flex flex-col">
      <div className="relative aspect-square rounded-[12px] overflow-hidden bg-navy-soft">
        <img src={pImg(x) || undefined} alt={pName(x, lang)} loading="lazy" decoding="async" className="w-full h-full object-cover" />
      </div>
      <div className="text-[12px] font-bold leading-tight line-clamp-2 mt-1.5">{pName(x, lang)}</div>
      <div className="text-[12px] font-extrabold mt-0.5 whitespace-nowrap">{fmt(x.price)} <span className="text-[9.5px] font-bold text-[var(--mut2)]">UZS</span></div>
      {q > 0 ? (
        <div className="mt-auto pt-1.5">
          <QtyStepper size="sm" full q={q} min={0}
            onDec={() => { onTouch(); setQty(x.id, q - 1); haptic() }}
            onInc={() => { onTouch(); add(x.id); haptic('medium') }} />
        </div>
      ) : (
        /* Balandligi +/− bosqich bilan bir xil (42px): almashganda kartochka o'smaydi */
        <div className="mt-auto pt-1.5">
        <button onClick={() => { onTouch(); add(x.id); haptic('medium') }}
          className="press w-full h-[42px] rounded-[12px] bg-[var(--btn)] text-[var(--btn-ink)] text-[12px] font-extrabold flex items-center justify-center gap-1.5 active:scale-[.98] transition-transform">
          <IcPlus s={12} />{t.cardAdd}
        </button>
        </div>
      )}
    </div>
  )
}

function ExtraSection({ title, items, lang, t, onTouch }: { title: string; items: Product[]; lang: any; t: any; onTouch: () => void }) {
  if (!items.length) return null
  return (
    <div>
      <div className="text-[15px] font-extrabold">{title}</div>
      <div className="mt-2 flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {items.map(x => <ExtraChip key={x.id} x={x} lang={lang} t={t} onTouch={onTouch} />)}
      </div>
    </div>
  )
}

export default function Cart({ variant = 'page', onCheckout }: { variant?: 'page' | 'panel'; onCheckout?: () => void }) {
  const panel = variant === 'panel'
  const { t, lang, cart, setQty, clearCart, openP, myOrders, products, cats, add, mode, pickup, ff, deliveryCfg, user, coins } = useStore()
  const nav = useNavigate()
  /* Savat sahifasiga kirganda doim tepadan boshlash. Yon panel (desktop)
     ochilganda esa sahifa o'z joyida qolishi kerak: panel mount bo'lganda
     sahifani tepaga otqazib yuborardi (scroll lock ham buni qutqara olmasdi,
     chunki bu effekt qulfdan OLDIN ishlab yuborardi). */
  React.useEffect(() => { if (panel) return; const el = document.scrollingElement || document.documentElement; el.scrollTop = 0 }, [])
  const lines = cart.filter(l => l.q > 0)
  const sum = lines.reduce((s, l) => s + l.q * (l.price + (l.modsPrice || 0)), 0)
  /* Sarlavhadagi son DONA hisobida: 2 dona bir mahsulot = "2 ta mahsulot"
     (avval qatorlar soni chiqardi: 2 dona = "1 ta" xato ko'rsatkichi edi). */
  const nItems = lines.reduce((s, l) => s + l.q, 0)

  /* Bepul yetkazib berish holati: navbar iconidagi halqa bilan bir xil mantiq. */
  const threshold = deliveryCfg?.threshold || 200000
  const left = Math.max(0, threshold - sum)
  const fdPct = Math.min(1, sum / threshold)
  const fdDone = left <= 0

  /* Yetkazib berish narxi: manzil saqlangan bo'lsa haqiqiy taklif olinadi
     (Millennium), hali yo'q bo'lsa admin sozlamasidagi standart ko'rinadi.
     Shu tarzda narx buyurtma tugmasidan oldin ham to'g'ri bo'ladi. */
  const [dFee, setDFee] = React.useState<number | null>(null)
  const addrKey = mode === 'delivery' ? (user?.addr || '') : ''
  React.useEffect(() => {
    if (!addrKey) { setDFee(null); return }
    let dead = false
    const tm = setTimeout(async () => {
      try {
        const r = await fetch('/api/delivery-quote', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subtotal: sum, address: addrKey, lat: user?.lat ?? undefined, lon: user?.lon ?? undefined }),
        })
        const j = r.ok ? await r.json() : null
        if (!dead && j?.ok) setDFee(j.free ? 0 : (Number(j.fee) || 0))
      } catch { /* standart qiymat qoladi */ }
    }, 300)
    return () => { dead = true; clearTimeout(tm) }
  }, [addrKey, user?.lat, user?.lon, sum >= threshold])
  const fee = mode === 'delivery' ? (sum >= threshold ? 0 : (dFee ?? deliveryCfg?.fee ?? 0)) : 0

  /* Qator o'chishi silliq yopiladi (SmoothRow). */
  const remove = (id: string) => { haptic('light'); fromStrip.current = false; setQty(id, 0) }

  /* Qoshimchalar: savatda birinchi Souslar, keyin ichimliklar reklama qilinadi
     (ega qarori, 2026-12-08); savatdagi narsalar takrorlanmaydi. Kategoriya
     nomi uch tilda ham moslashtiriladi; topilmasa avvalgi tartib (birinchi
     ikki kategoriya) ishlaydi. */
  /* Ega qarori 2026-12-22: qo'shilgan sous/ichimlik stripdan yo'qolmaydi —
     kartochka joyida qoladi va tugma sonli bosqichga (+/−) aylanadi. Avval
     savatdagi narsalar chetlatilardi, strip bo'shashi sahifani sakratardi. */
  const extras = React.useMemo(() => {
    const act = products.filter(x => x.active !== false)
    const all = cats
      .map((c: any) => ({ id: c.id, title: (c as any)[lang] || c.uz || c.id, items: act.filter(x => x.cat === c.id) }))
      .filter((s: any) => s.items.length > 0)
    const pick = (re: RegExp) => all.find((s: any) => re.test(String(s.title).toLowerCase()))
    const sous = pick(/sous|соус/)
    const drinks = pick(/ichimlik|напит|drink|suvlar?/)
    const ordered: any[] = []
    for (const sec of [sous, drinks]) {
      if (sec && !ordered.some((o: any) => o.id === sec.id)) ordered.push(sec)
    }
    return ordered.length ? ordered : all.slice(0, 2)
  }, [lines, products, cats, lang])
  const hasExtras = extras.some(s => s.items.length > 0)
  /* Ega qarori 2026-12-23: qo'shilgan sous/ichimlik asosiy ro'yxatda ham
     qator bo'lib chiqadi (taomlardan keyin), silliq animatsiya bilan. */
  const extraCatIds = new Set(extras.map((s: any) => s.id))
  const isExtra = (l: any) => extraCatIds.has(l.cat)

  /* Strip kartochkasi bosilganda strip joyida qotadi; ro'yxatdagi tugmalar
     bosilganda esa pastdagilar odatdagidek silliq ko'tariladi. */
  const stripRef = React.useRef<HTMLDivElement>(null)
  const fromStrip = React.useRef(false)
  const onStripTouch = () => { fromStrip.current = true }
  const pin = () => (fromStrip.current ? stripRef.current : null)

  /* O'chirilgan qator yopilib bo'lguncha ro'yxatda turadi. */
  const shownRef = React.useRef<typeof lines>([])
  const mounted = React.useRef(false)
  const [, redraw] = React.useReducer((n: number) => n + 1, 0)
  const liveIds = new Set(lines.map(l => l.id))
  const kept = lines.length ? shownRef.current.map(o => lines.find(l => l.id === o.id) ?? o) : []
  const keptIds = new Set(kept.map(l => l.id))
  const merged = [...kept, ...lines.filter(l => !keptIds.has(l.id))]
  const rows = [...merged.filter(l => !isExtra(l)), ...merged.filter(isExtra)]
  React.useLayoutEffect(() => { shownRef.current = rows })
  React.useEffect(() => { mounted.current = lines.length > 0 }, [lines.length > 0])
  const dropRow = (id: string) => { shownRef.current = shownRef.current.filter(l => l.id !== id); redraw() }

  return (
    <div className={panel ? 'pb-4' : 'tk-basket-tone bg-[var(--bg)] pb-[calc(194px+var(--sab))] lg:pb-28'} style={panel ? undefined : { minHeight: '100dvh' }}>
      {!panel && <TopBar title={t.tabCart} right={<div />} />}
      {/* Biriktirilgan buyurtma paneli: pastki navbar ustida doim ko'rinadi.
          Jami chapda, tugma o'ngda; mobil uchun (desktopda yon panel bor). */}
      {/* Brend ko'k bar (qattiq rang, gradientsiz — ega tanlovi 2026-12-08):
          oq matn, o'ngda oq tugma. */}
      {!panel && lines.length > 0 && (
        <div className="fixed inset-x-3.5 z-[39] lg:hidden flex items-center justify-between gap-3 rounded-[22px] p-2.5 pl-4 text-white"
          style={{ bottom: 'calc(94px + var(--sab))', background: 'var(--btn)', boxShadow: '0 18px 40px -12px rgba(15,30,154,.55)' }}>
          <div className="min-w-0">
            <div className="text-[10.5px] font-bold leading-tight" style={{ color: 'rgba(255,255,255,.72)' }}>{t.total}</div>
            <div className="text-[16px] font-extrabold tabular-nums whitespace-nowrap leading-tight">
              {fmt(sum + fee)} <span className="text-[10px] font-bold" style={{ color: 'rgba(255,255,255,.72)' }}>UZS</span>
            </div>
            {mode === 'delivery' && fdDone && (
              <div className="text-[10px] font-bold leading-tight mt-0.5" style={{ color: 'rgba(255,255,255,.82)' }}>{t.fdDone}</div>
            )}
          </div>
          <button onClick={() => { haptic(); nav('/checkout') }}
            className="press shrink-0 h-[48px] px-5 rounded-[15px] bg-white text-[var(--btn)] text-[14.5px] font-extrabold flex items-center gap-1 active:scale-[.97] transition-transform shadow-[0_6px_16px_-6px_rgba(0,0,0,.35)]">
            {t.checkout}
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      )}
      {lines.length === 0 ? (
        <div className="px-4 anim-fade">
          <Empty icon={<IcBag s={42} />} title={t.cartEmpty} sub={t.cartEmptySub}
            action={
              <div className="flex flex-col gap-2.5 w-full">
                <BigButton onClick={() => { if (panel) setCartPanelOpen(false); nav('/') }}>{t.toMenu}</BigButton>
                {myOrders[0]?.items?.length ? (
                  <button onClick={() => {
                    haptic()
                    for (const it of myOrders[0].items) { const p = products.find(x => x.id === it.id); if (p) add(it.id, it.q) }
                    if (panel) setCartPanelOpen(false)
                    nav('/')
                  }} className="press py-2.5 rounded-xl bg-navy-soft text-[var(--acc)] text-[13px] font-bold">{t.repeatOrder}</button>
                ) : null}
              </div>
            } />
        </div>
      ) : (
        <>
          {/* Sarlavha qatori: son chapda yumshoq pillda, "Tozalash" o'ngda
              chetga bosiladigan pill tugmada (ega tanlovi, 2026-12-08). */}
          <div className="px-4 mt-4 flex items-center justify-between gap-3 lg:max-w-[1240px] lg:mx-auto lg:px-0">
            <div className="flex items-center gap-2 min-w-0 h-9 pl-3 pr-3.5 rounded-full bg-navy-soft border border-navy-line">
              <span className="w-[22px] h-[22px] shrink-0 rounded-full bg-[var(--btn)] text-white text-[11px] font-extrabold grid place-items-center">{nItems}</span>
              <span className="text-[12.5px] font-bold text-[var(--ink2)] truncate">{cartLiveText(t, nItems)}</span>
            </div>
            <button onClick={() => { haptic('light'); clearCart() }}
              className="press shrink-0 flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[var(--panel)] border border-navy-line text-[12.5px] font-bold text-[var(--mut2)] active:text-red-500 active:border-red-300 transition-colors">
              <IcBin s={13} />{t.clearCart}
            </button>
          </div>
          <div className={panel ? '' : 'lg:max-w-[1240px] lg:mx-auto lg:flex lg:gap-8 lg:items-start'}>
          <div className={panel ? 'px-4 mt-3 space-y-2.5' : 'px-4 mt-3 space-y-2.5 lg:flex-1 lg:min-w-0 lg:px-0'}>
            <div className="-mb-2.5" style={{ overflowAnchor: 'none' }}>
            {rows.map(l => (
              <SmoothRow key={l.id} open={liveIds.has(l.id)} animateIn={mounted.current} pin={pin} onGone={() => dropRow(l.id)}>
              {/* Oraliq qator ichida: u ham balandlik bilan birga yopiladi */}
              <div className="pb-2.5">
              <div className="flex gap-3 bg-[var(--panel)] border border-navy-line rounded-[18px] p-2.5">
                <img src={pImg(l) || undefined} alt="" className="w-[76px] h-[76px] rounded-[14px] object-cover bg-navy-soft cursor-pointer"
                  onClick={() => { haptic(); openP(l) }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start gap-1.5">
                    <div className="text-[14.5px] font-bold line-clamp-2 flex-1">{pName(l, lang)}</div>
                  </div>
                  {l.mods && l.mods.length ? (
                    <div className="text-[11.5px] font-semibold text-[var(--mut2)] mt-0.5 leading-tight">
                      {(l.mods as ModPick[]).map(m => {
                        const g = (l.mods as ModPick[]).find(x => x.group_id === m.group_id)
                        const grp = (l as any).mods && (products.find(x => x.id === l.id)?.mods || []).find(g2 => g2.id === m.group_id)
                        const opt = grp?.options.find(o => o.id === m.option_id)
                        return opt ? `${opt.name}${m.q > 1 ? ` ×${m.q}` : ''}` : null
                      }).filter(Boolean).join(', ')}
                    </div>
                  ) : (
                  <div className="text-[12.5px] font-semibold text-[var(--mut2)] mt-0.5 truncate">
                    {l.weight}{l.q > 1 ? ` · ${fmt(l.price)} × ${l.q}` : ''}
                  </div>
                  )}
                  {/* Son o'zgarganda narx jonli yangilanadi (pop) */}
                  <div key={l.q} className="text-[14px] font-extrabold mt-1 anim-pop">
                    {fmt(l.q * (l.price + (l.modsPrice || 0)))} <span className="text-[10px] font-bold text-[var(--mut2)]">UZS</span>
                  </div>
                </div>
                <div className="flex flex-col items-end justify-between gap-1">
                  <button onClick={() => remove(l.id)} aria-label="remove"
                    className="press w-7 h-7 rounded-full grid place-items-center text-[var(--mut2)] bg-[var(--soft)] border border-[var(--line2)] active:text-red-500 active:border-red-300">
                    <IcBin s={14} />
                  </button>
                  <Qty small min={0} q={l.q} onInc={() => { fromStrip.current = false; setQty(l.id, l.q + 1); haptic() }} onDec={() => { fromStrip.current = false; setQty(l.id, l.q - 1); haptic() }} />
                </div>
              </div>
              </div>
              </SmoothRow>
            ))}
            </div>
            {lines.length > 0 && coins?.can_spend && (
              <div className="mt-4 bg-navy-soft border border-navy/20 rounded-[14px] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--acc)] leading-snug">
                {t.coinsCartHint.replace('{n}', fmt(coins.balance))}
              </div>
            )}
            {hasExtras && (
              <div ref={stripRef} className="mt-6 space-y-5" style={{ overflowAnchor: 'none' }}>
                {extras.map(s => <ExtraSection key={s.id} title={s.title} items={s.items} lang={lang} t={t} onTouch={onStripTouch} />)}
              </div>
            )}
          </div>
          <div className={panel ? 'px-4 mt-4' : 'lg:w-[380px] lg:shrink-0 lg:sticky lg:top-4 lg:px-4'}>
          <div className={panel ? 'mt-4 bg-[var(--panel)] border border-navy-line rounded-[18px] p-4' : 'mx-4 mt-4 bg-[var(--panel)] border border-navy-line rounded-[18px] p-4 lg:mx-0 lg:mt-0'}>
            <div className="flex justify-between text-[13.5px] font-semibold text-[var(--mut2)]"><span>{t.subtotal}</span><span>{fmt(sum)} UZS</span></div>
            {mode === null ? null : mode === 'pickup' ? (
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--mut2)] mt-2">
                <IcStore s={15} />
                <span className="min-w-0 truncate">{pickup ? pickupSummary(t, pickup, ff.branches, lang) : t.pickBranch}</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--mut2)] mt-2">
                  <IcTruck s={15} />
                  <span className="min-w-0 truncate">{user?.addr || t.pAddress}</span>
                </div>
                <div className="flex justify-between text-[13.5px] font-semibold text-[var(--mut2)] mt-2">
                  <span>{t.delivery}</span>
                  <span className={deliveryCfg?.fee > 0 ? 'text-[var(--ink)] font-bold' : 'text-emerald-600 font-bold'}>{fee > 0 ? `${fmt(fee)} UZS` : t.free}</span>
                </div>
              </>
            )}
            {mode !== 'pickup' && (
              <>
                {/* Bepul yetkazib berish progressi (GiftProgress bilan bir uslub).
                    Yetkazish turi hali tanlanmagan bo'lsa ham ko'rinadi; faqat olib
                    ketishda kerak emas. */}
                <div className="mt-3">
                  <div className="flex justify-between items-baseline gap-3 text-[11.5px] font-bold">
                    <span style={{ color: fdDone ? 'var(--promo-deep)' : 'var(--mut2)' }}>{fdDone ? t.fdDone : `${t.fdLeft.replace('{x}', fmt(left))} ${t.fdTo}`}</span>
                    <span className="text-[var(--mut2)] whitespace-nowrap">{fmt(threshold)} UZS</span>
                  </div>
                  <div className="mt-1.5 h-[5px] rounded-full bg-navy-line overflow-hidden">
                    <div className="h-full rounded-full motion-safe:transition-[width] duration-500"
                      style={{ width: `${Math.round(fdPct * 100)}%`, background: 'var(--promo)' }} />
                  </div>
                </div>
              </>
            )}
            <div className="h-px bg-navy-line my-3" />
            <div className="flex justify-between text-[16px] font-extrabold"><span>{t.total}</span><span>{fmt(sum + fee)} UZS</span></div>
          </div>
          <div className={panel ? 'px-4 mt-4 flex flex-col gap-2.5' : 'px-4 mt-4 flex flex-col gap-2.5 lg:px-0'}>
            <div className={panel ? '' : 'hidden lg:block'}><BigButton onClick={() => { haptic(); if (panel && onCheckout) onCheckout(); else nav('/checkout') }}>{t.checkout} · {fmt(sum)}</BigButton></div>
          </div>
          </div>
          </div>
        </>
      )}
    </div>
  )
}
