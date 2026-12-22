import React from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Home from './screens/Home'
import Cat from './screens/Cat'
import Product from './screens/Product'
import Cart from './screens/Cart'
import Checkout from './screens/Checkout'
import Orders from './screens/Orders'
import History from './screens/History'
import Profile from './screens/Profile'
import Review from './screens/Review'
/* Admin ekranlari alohida chunk'larda yuklanadi (React.lazy): oddiy mijoz
   bosh sahifada ularni umuman yuklamaydi, PageSpeed "unused JS" kamayadi. */
const AdminDash = React.lazy(() => import('./screens/admin/AdminDash'))
const AdminCustomers = React.lazy(() => import('./screens/admin/AdminCustomers'))
const AdminAccess = React.lazy(() => import('./screens/admin/AdminAccess'))
const AdminOrders = React.lazy(() => import('./screens/admin/AdminOrders'))
const AdminMenu = React.lazy(() => import('./screens/admin/AdminMenu'))
const AdminCats = React.lazy(() => import('./screens/admin/AdminCats'))
const AdminItemForm = React.lazy(() => import('./screens/admin/AdminItemForm'))
const AdminPromos = React.lazy(() => import('./screens/admin/AdminPromos'))
const AdminFeedback = React.lazy(() => import('./screens/admin/AdminFeedback'))
const AdminDelivery = React.lazy(() => import('./screens/admin/AdminDelivery'))
const AdminCoins = React.lazy(() => import('./screens/admin/AdminCoins'))
const AdminReviews = React.lazy(() => import('./screens/admin/AdminReviews'))
const AdminSettings = React.lazy(() => import('./screens/admin/AdminSettings'))
const NotFound = React.lazy(() => import('./screens/NotFound'))
import { AdminShell, AdminGate } from './screens/admin/common'
import { TabBar, ProductSheet, FloatingCart, ScrollTop, GiftProgress, useIsWide, useCartPanelOpen, setCartPanelOpen, useOrdersPanelOpen, setOrdersPanelOpen, useProfilePanelOpen, setProfilePanelOpen, IcChevL } from './components/ui'
import Onboarding from './screens/Onboarding'
import { useStore } from './lib/store'
import { TGA, cameFromPayment } from './lib/tg'
import { lockPageScroll } from './lib/scrolllock'
import { initBackButton, useBackLayer } from './lib/backstack'
import { LoadingScreen, OfflineBanner } from './components/status'

/* Brauzerda savat/buyurtma/profil sahifalariga TASHQARIDAN to'g'ridan-to'g'ri
   kirilsa (manzil qo'lda yozilsa yoki havola ochilsa) bosh sahifaga qaytariladi.
   Ilova ICHIDAGI o'tishlar (tabbar, savat, checkout) va sahifani yangilash ishlaydi:
   react-router faqat tashqi kirishda location.key ni 'default' qiladi.
   To'lov sahifasidan qaytish ham ruxsat etiladi (cameFromPayment).
   Telegram ichida (initData bor) cheklov yo'q. */
function TgOnly({ children }: { children: React.ReactNode }) {
  const { key } = useLocation()
  if (TGA?.initData || key !== 'default' || cameFromPayment()) return <>{children}</>
  return <Navigate to="/" replace />
}

/* /review_telegram: doimiy Telegram sharh havolasi. VPSda server 302 beradi;
   Vercel/tekit.uzda shu SPA yo'naltirishi ishlaydi. Ochildi hisobi yoziladi. */
function TgReviewRedirect() {
  const { t } = useStore()
  React.useEffect(() => {
    try { fetch('/api/me?type=review-click&kind=tg', { method: 'POST', keepalive: true } as RequestInit) } catch {}
    const tm = setTimeout(() => { window.location.replace('https://t.me/tekitsushi_bot?start=review') }, 300)
    return () => clearTimeout(tm)
  }, [])
  return (
    <div className="min-h-[100dvh] bg-[var(--bg)] flex items-center justify-center">
      <p className="text-[14px] font-bold text-[var(--mut)]">{t.aRevGo}</p>
    </div>
  )
}

/* Desktop savat yon paneli (lg+): FloatingCart ochadi. Yopish: overlay,
   Escape yoki Telegramning native BackButton tugmasi (tarixga qaytmaydi). */
function CartDrawer() {
  const open = useCartPanelOpen()
  const isWide = useIsWide()
  const loc = useLocation()
  const { t } = useStore()
  const [stage, setStage] = React.useState<'cart' | 'checkout'>('cart')
  React.useEffect(() => { setCartPanelOpen(false); setStage('cart') }, [loc.pathname])
  /* Tana skrolli qulflanadi + Escape bilan yopiladi */
  React.useEffect(() => {
    if (!open || !isWide) return
    const unlock = lockPageScroll()
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCartPanelOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { unlock(); window.removeEventListener('keydown', onKey) }
  }, [open, isWide])
  /* Native BackButton: markaziy stek orqali. Checkout bosqichida orqaga
     savatga qaytadi, oddiy holatda esa panelni yopadi. */
  const zCart = useBackLayer(open && isWide, () => {
    if (stage === 'checkout') setStage('cart')
    else setCartPanelOpen(false)
  })
  if (!isWide) return null
  return (
    <div className={`fixed inset-0 z-[80] pointer-events-none ${open ? '' : 'invisible'}`} style={zCart ? { zIndex: zCart } : undefined} aria-hidden={!open || undefined}>
      <div className={`absolute inset-0 bg-black/45 pointer-events-auto motion-safe:transition-opacity motion-safe:duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setCartPanelOpen(false)} />
      <aside role="dialog" aria-label={t.tabCart}
        className={`pointer-events-auto absolute right-0 top-0 bottom-0 w-[460px] max-w-[94vw] bg-[var(--bg)] border-l border-[var(--line)] ${open ? 'shadow-[-24px_0_60px_-30px_rgba(0,0,0,.6)]' : ''} flex flex-col motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line)] shrink-0">
          <div className="flex items-center gap-1 min-w-0">
            <button onClick={() => { if (stage === 'checkout') setStage('cart'); else setCartPanelOpen(false) }} aria-label="back-cart"
              className="press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors shrink-0"><IcChevL s={16} /></button>
            <div className="text-[16px] font-extrabold">{stage === 'checkout' ? t.checkout : t.tabCart}</div>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{open && (stage === 'checkout'
          ? <Checkout variant="panel" onDone={() => { setCartPanelOpen(false); setOrdersPanelOpen(true) }} />
          : <Cart variant="panel" onCheckout={() => setStage('checkout')} />)}</div>
      </aside>
    </div>
  )
}

/* Desktop buyurtmalar yon paneli (lg+): headerdagi "Buyurtmalar" tugmasi ochadi.
   Yopish: chapdagi orqaga strelkasi, overlay, Escape yoki Telegramning native BackButton tugmasi. */
function OrdersDrawer() {
  const open = useOrdersPanelOpen()
  const isWide = useIsWide()
  const loc = useLocation()
  const { t } = useStore()
  React.useEffect(() => { setOrdersPanelOpen(false) }, [loc.pathname])
  /* Tana skrolli qulflanadi + Escape bilan yopiladi */
  React.useEffect(() => {
    if (!open || !isWide) return
    const unlock = lockPageScroll()
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOrdersPanelOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { unlock(); window.removeEventListener('keydown', onKey) }
  }, [open, isWide])
  /* Native BackButton: markaziy stek orqali - panelni yopadi. */
  const zOrders = useBackLayer(open && isWide, () => setOrdersPanelOpen(false))
  if (!isWide) return null
  return (
    <div className={`fixed inset-0 z-[80] pointer-events-none ${open ? '' : 'invisible'}`} style={zOrders ? { zIndex: zOrders } : undefined} aria-hidden={!open || undefined}>
      <div className={`absolute inset-0 bg-black/45 pointer-events-auto motion-safe:transition-opacity motion-safe:duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOrdersPanelOpen(false)} />
      <aside role="dialog" aria-label={t.tabOrders}
        className={`pointer-events-auto absolute right-0 top-0 bottom-0 w-[560px] max-w-[94vw] bg-[var(--bg)] border-l border-[var(--line)] ${open ? 'shadow-[-24px_0_60px_-30px_rgba(0,0,0,.6)]' : ''} flex flex-col motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line)] shrink-0">
          <div className="flex items-center gap-1 min-w-0">
            <button onClick={() => setOrdersPanelOpen(false)} aria-label="back-orders"
              className="press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors shrink-0"><IcChevL s={16} /></button>
            <div className="text-[16px] font-extrabold">{t.tabOrders}</div>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{open && <Orders variant="panel" />}</div>
      </aside>
    </div>
  )
}

/* Desktop profil yon paneli (lg+): headerdagi "Profil" tugmasi ochadi.
   Yopish: chapdagi orqaga strelkasi, overlay, Escape yoki Telegramning native BackButton tugmasi. */
function ProfileDrawer() {
  const open = useProfilePanelOpen()
  const isWide = useIsWide()
  const loc = useLocation()
  const { t } = useStore()
  const [stage, setStage] = React.useState<'profile' | 'history'>('profile')
  React.useEffect(() => { setProfilePanelOpen(false); setStage('profile') }, [loc.pathname])
  /* Tana skrolli qulflanadi + Escape bilan yopiladi */
  React.useEffect(() => {
    if (!open || !isWide) return
    const unlock = lockPageScroll()
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setProfilePanelOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { unlock(); window.removeEventListener('keydown', onKey) }
  }, [open, isWide])
  /* Native BackButton: markaziy stek orqali. Tarix bosqichida orqaga profilga
     qaytadi, oddiy holatda esa panelni yopadi. */
  const zProfile = useBackLayer(open && isWide, () => {
    if (stage === 'history') setStage('profile')
    else setProfilePanelOpen(false)
  })
  if (!isWide) return null
  return (
    <div className={`fixed inset-0 z-[80] pointer-events-none ${open ? '' : 'invisible'}`} style={zProfile ? { zIndex: zProfile } : undefined} aria-hidden={!open || undefined}>
      <div className={`absolute inset-0 bg-black/45 pointer-events-auto motion-safe:transition-opacity motion-safe:duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setProfilePanelOpen(false)} />
      <aside role="dialog" aria-label={t.tabProfile}
        className={`pointer-events-auto absolute right-0 top-0 bottom-0 w-[480px] max-w-[94vw] bg-[var(--bg)] border-l border-[var(--line)] ${open ? 'shadow-[-24px_0_60px_-30px_rgba(0,0,0,.6)]' : ''} flex flex-col motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line)] shrink-0">
          <div className="flex items-center gap-1 min-w-0">
            <button onClick={() => { if (stage === 'history') setStage('profile'); else setProfilePanelOpen(false) }} aria-label="back-profile"
              className="press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors shrink-0"><IcChevL s={16} /></button>
            <div className="text-[16px] font-extrabold">{stage === 'history' ? t.historyTitle : t.tabProfile}</div>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{open && (stage === 'history'
          ? <History variant="panel" onBack={() => setStage('profile')} />
          : <Profile variant="panel" />)}</div>
      </aside>
    </div>
  )
}

/* Buyurtmalar belgisi yangi bo'lib tursin: har 30 sekundda zakazlar
   tekshiriladi (Buyurtmalar sahifasining o'z 5 sekundlik yangilanishi bor). */
function OrdersPoll() {
  const { refreshOrders } = useStore()
  React.useEffect(() => {
    const iv = setInterval(() => { try { refreshOrders() } catch {} }, 30000)
    return () => clearInterval(iv)
  }, [refreshOrders])
  return null
}

/* Sahifa o'rnini eslab qolish: tab almashganda (savatga o'tib qaytganda)
   menyu foydalanuvchi qoldirgan joyidan davom etadi. Har skroll joriy
   yo'l ostida saqlanadi (history allaqachon yangilangan, shuning uchun
   brauzer kontent qisqargandagi "qisish" hodisasi yangi sahifaga yoziladi);
   qaytganda kontent to'liq yig'ilgunga qadar qisqa rAF davrida tiklanadi. */
function ScrollRestorer() {
  const loc = useLocation()
  const posRef = React.useRef<Record<string, number>>({})
  React.useEffect(() => {
    const save = () => { try { posRef.current[window.location.pathname] = window.scrollY } catch {} }
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [])
  React.useEffect(() => {
    const y = posRef.current[loc.pathname]
    if (y == null || y < 8) return
    let tries = 0
    let raf = 0
    const tick = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      if (window.scrollY >= y - 2) return
      if (max >= y) { window.scrollTo(0, y); return }
      if (++tries < 90) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [loc.pathname])
  return null
}

export default function App() {
  /* Telegramning native orqaga tugmasi butun ilovada BITTA joyga ulanadi:
     stekdagi eng yuqori qatlam yopiladi, stek bo'sh bo'lsa sahifa orqaga qaytadi. */
  React.useEffect(() => { initBackButton() }, [])
  const { toast, ob, userChecked } = useStore()
  const loc = useLocation()
  const isAdmin = loc.pathname.startsWith('/admin')
  const booting = !isAdmin && !userChecked

  const wide = !isAdmin && !loc.pathname.startsWith('/p/')
  /* /review: QR sharh ekrani — tabbar va suzuvchi elementlarsiz */
  const bare = isAdmin || loc.pathname === '/review'

  /* Bepul yetkazib berish halqasi va suzuvchi savat DOIM ko'rinadi va joyida
     qotadi: skroll yo'nalishi bo'yicha yashirish (html[data-floats]) bekor
     qilindi — foydalanuvchi talabi, 2026-11-20. */

  return (
    <>
      {/* A11y: sahifa mazmuni bitta <main> landmark ichida (PageSpeed: "no main landmark") */}
      <main className={wide ? 'lg:max-w-[1240px] lg:mx-auto' : undefined}>
      <React.Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/cat/:cat" element={<Cat />} />
        <Route path="/p/:id" element={<Product />} />
        <Route path="/cart" element={<TgOnly><Cart /></TgOnly>} />
        <Route path="/checkout" element={<TgOnly><Checkout /></TgOnly>} />
        <Route path="/orders" element={<TgOnly><Orders /></TgOnly>} />
        <Route path="/history" element={<TgOnly><History /></TgOnly>} />
        <Route path="/profile" element={<TgOnly><Profile /></TgOnly>} />
        <Route path="/admin" element={<AdminShell><AdminOrders /></AdminShell>} />
        <Route path="/admin/orders" element={<Navigate to="/admin" replace />} />
        <Route path="/admin/dashboard" element={<Navigate to="/admin/dash" replace />} />
        <Route path="/admin/dash" element={<AdminShell><AdminDash /></AdminShell>} />
        <Route path="/admin/menu" element={<AdminShell><AdminMenu /></AdminShell>} />
        <Route path="/admin/menu/:cat" element={<AdminShell><AdminMenu /></AdminShell>} />
        <Route path="/admin/item/:id" element={<AdminShell><AdminItemForm /></AdminShell>} />
        <Route path="/admin/cats" element={<AdminGate><AdminCats /></AdminGate>} />
        <Route path="/admin/customers" element={<AdminShell><AdminCustomers /></AdminShell>} />
        <Route path="/admin/access" element={<AdminShell><AdminAccess /></AdminShell>} />
        <Route path="/admin/promos" element={<AdminShell><AdminPromos /></AdminShell>} />
        <Route path="/admin/fikrlar" element={<AdminShell><AdminFeedback /></AdminShell>} />
        <Route path="/admin/delivery" element={<AdminShell><AdminDelivery /></AdminShell>} />
        <Route path="/admin/coins" element={<AdminShell><AdminCoins /></AdminShell>} />
        <Route path="/admin/reviews" element={<AdminShell><AdminReviews /></AdminShell>} />
        <Route path="/admin/settings" element={<AdminShell><AdminSettings /></AdminShell>} />
        <Route path="/review" element={<Review />} />
        <Route path="/review_telegram" element={<TgReviewRedirect />} />
        {/* 404: mavjud bo'lmagan barcha manzillar uchun catch-all (masalan tekit.uz/random).
            Telegram va brauzerda bir xil ko'rinadi; admin panel va yuqoridagi yo'naltirishlar
            undan oldin ishlaydi. */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </React.Suspense>
      </main>
      {!isAdmin && booting && <LoadingScreen />}
      <OfflineBanner />
      <OrdersPoll />
      <ScrollRestorer />
      {!bare && !booting && ob && <Onboarding />}
      {!bare && <>
        <TabBar />
        {/* uchala suzuvchi boshqaruv bitta qatorda, o'lchamlari bir xil */}
        <div className="floating-row-left"><ScrollTop /></div>
        <div className="floating-row-right"><GiftProgress /><FloatingCart /></div>
      </>}
      {!bare && <ProductSheet />}
      {!bare && <CartDrawer />}
      {!bare && <OrdersDrawer />}
      {!bare && <ProfileDrawer />}
      {toast && <div className="anim-toast fixed bottom-28 left-1/2 -translate-x-1/2 lg:left-1/2 z-[60] bg-navy text-white text-[13px] font-bold px-5 py-3 rounded-2xl shadow-xl whitespace-nowrap">{toast}</div>}
    </>
  )
}
