import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Home from './screens/Home';
import Cat from './screens/Cat';
import Product from './screens/Product';
import Cart from './screens/Cart';
import Checkout from './screens/Checkout';
import Orders from './screens/Orders';
import History from './screens/History';
import Profile from './screens/Profile';
import AdminDash from './screens/admin/AdminDash';
import AdminCustomers from './screens/admin/AdminCustomers';
import AdminAccess from './screens/admin/AdminAccess';
import AdminOrders from './screens/admin/AdminOrders';
import AdminMenu from './screens/admin/AdminMenu';
import AdminCats from './screens/admin/AdminCats';
import AdminItemForm from './screens/admin/AdminItemForm';
import AdminPromos from './screens/admin/AdminPromos';
import AdminFeedback from './screens/admin/AdminFeedback';
import AdminCoins from './screens/admin/AdminCoins';
import AdminReviews from './screens/admin/AdminReviews';
import Review from './screens/Review';
import { AdminShell, AdminGate } from './screens/admin/common';
import { TabBar, ProductSheet, FloatingCart, ScrollTop, GiftProgress, useIsWide, useCartPanelOpen, setCartPanelOpen, useOrdersPanelOpen, setOrdersPanelOpen, useProfilePanelOpen, setProfilePanelOpen, IcChevL } from './components/ui';
import Onboarding from './screens/Onboarding';
import { useStore } from './lib/store';
import { lockPageScroll } from './lib/scrolllock';
import { initBackButton, useBackLayer } from './lib/backstack';
import { LoadingScreen, OfflineBanner } from './components/status';
/* /review_telegram: doimiy Telegram sharh havolasi. VPSda server 302 beradi;
   Vercel/tekit.uzda shu SPA yo'naltirishi ishlaydi. Ochildi hisobi yoziladi. */
function TgReviewRedirect() {
    const { t } = useStore();
    React.useEffect(() => {
        try {
            fetch('/api/me?type=review-click&kind=tg', { method: 'POST', keepalive: true });
        }
        catch { }
        const tm = setTimeout(() => { window.location.replace('https://t.me/tekitsushi_bot?start=review'); }, 300);
        return () => clearTimeout(tm);
    }, []);
    return (_jsx("div", { className: "min-h-[100dvh] bg-[var(--bg)] flex items-center justify-center", children: _jsx("p", { className: "text-[14px] font-bold text-[var(--mut)]", children: t.aRevGo }) }));
}
/* Desktop savat yon paneli (lg+): FloatingCart ochadi. Yopish: overlay,
   Escape yoki Telegramning native BackButton tugmasi (tarixga qaytmaydi). */
function CartDrawer() {
    const open = useCartPanelOpen();
    const isWide = useIsWide();
    const loc = useLocation();
    const { t } = useStore();
    const [stage, setStage] = React.useState('cart');
    React.useEffect(() => { setCartPanelOpen(false); setStage('cart'); }, [loc.pathname]);
    /* Tana skrolli qulflanadi + Escape bilan yopiladi */
    React.useEffect(() => {
        if (!open || !isWide)
            return;
        const unlock = lockPageScroll();
        const onKey = (e) => { if (e.key === 'Escape')
            setCartPanelOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => { unlock(); window.removeEventListener('keydown', onKey); };
    }, [open, isWide]);
    /* Native BackButton: markaziy stek orqali. Checkout bosqichida orqaga
       savatga qaytadi, oddiy holatda esa panelni yopadi. */
    const zCart = useBackLayer(open && isWide, () => {
        if (stage === 'checkout')
            setStage('cart');
        else
            setCartPanelOpen(false);
    });
    if (!isWide)
        return null;
    return (_jsxs("div", { className: `fixed inset-0 z-[80] pointer-events-none ${open ? '' : 'invisible'}`, style: zCart ? { zIndex: zCart } : undefined, "aria-hidden": !open || undefined, children: [_jsx("div", { className: `absolute inset-0 bg-black/45 pointer-events-auto motion-safe:transition-opacity motion-safe:duration-300 ${open ? 'opacity-100' : 'opacity-0'}`, onClick: () => setCartPanelOpen(false) }), _jsxs("aside", { role: "dialog", "aria-label": t.tabCart, className: `pointer-events-auto absolute right-0 top-0 bottom-0 w-[460px] max-w-[94vw] bg-[var(--bg)] border-l border-[var(--line)] ${open ? 'shadow-[-24px_0_60px_-30px_rgba(0,0,0,.6)]' : ''} flex flex-col motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`, children: [_jsx("div", { className: "flex items-center justify-between px-4 py-3 border-b border-[var(--line)] shrink-0", children: _jsxs("div", { className: "flex items-center gap-1 min-w-0", children: [_jsx("button", { onClick: () => { if (stage === 'checkout')
                                        setStage('cart');
                                    else
                                        setCartPanelOpen(false); }, "aria-label": "back-cart", className: "press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors shrink-0", children: _jsx(IcChevL, { s: 16 }) }), _jsx("div", { className: "text-[16px] font-extrabold", children: stage === 'checkout' ? t.checkout : t.tabCart })] }) }), _jsx("div", { className: "flex-1 min-h-0 overflow-y-auto", children: open && (stage === 'checkout'
                            ? _jsx(Checkout, { variant: "panel", onDone: () => { setCartPanelOpen(false); setOrdersPanelOpen(true); } })
                            : _jsx(Cart, { variant: "panel", onCheckout: () => setStage('checkout') })) })] })] }));
}
/* Desktop buyurtmalar yon paneli (lg+): headerdagi "Buyurtmalar" tugmasi ochadi.
   Yopish: chapdagi orqaga strelkasi, overlay, Escape yoki Telegramning native BackButton tugmasi. */
function OrdersDrawer() {
    const open = useOrdersPanelOpen();
    const isWide = useIsWide();
    const loc = useLocation();
    const { t } = useStore();
    React.useEffect(() => { setOrdersPanelOpen(false); }, [loc.pathname]);
    /* Tana skrolli qulflanadi + Escape bilan yopiladi */
    React.useEffect(() => {
        if (!open || !isWide)
            return;
        const unlock = lockPageScroll();
        const onKey = (e) => { if (e.key === 'Escape')
            setOrdersPanelOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => { unlock(); window.removeEventListener('keydown', onKey); };
    }, [open, isWide]);
    /* Native BackButton: markaziy stek orqali - panelni yopadi. */
    const zOrders = useBackLayer(open && isWide, () => setOrdersPanelOpen(false));
    if (!isWide)
        return null;
    return (_jsxs("div", { className: `fixed inset-0 z-[80] pointer-events-none ${open ? '' : 'invisible'}`, style: zOrders ? { zIndex: zOrders } : undefined, "aria-hidden": !open || undefined, children: [_jsx("div", { className: `absolute inset-0 bg-black/45 pointer-events-auto motion-safe:transition-opacity motion-safe:duration-300 ${open ? 'opacity-100' : 'opacity-0'}`, onClick: () => setOrdersPanelOpen(false) }), _jsxs("aside", { role: "dialog", "aria-label": t.tabOrders, className: `pointer-events-auto absolute right-0 top-0 bottom-0 w-[560px] max-w-[94vw] bg-[var(--bg)] border-l border-[var(--line)] ${open ? 'shadow-[-24px_0_60px_-30px_rgba(0,0,0,.6)]' : ''} flex flex-col motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`, children: [_jsx("div", { className: "flex items-center justify-between px-4 py-3 border-b border-[var(--line)] shrink-0", children: _jsxs("div", { className: "flex items-center gap-1 min-w-0", children: [_jsx("button", { onClick: () => setOrdersPanelOpen(false), "aria-label": "back-orders", className: "press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors shrink-0", children: _jsx(IcChevL, { s: 16 }) }), _jsx("div", { className: "text-[16px] font-extrabold", children: t.tabOrders })] }) }), _jsx("div", { className: "flex-1 min-h-0 overflow-y-auto", children: open && _jsx(Orders, { variant: "panel" }) })] })] }));
}
/* Desktop profil yon paneli (lg+): headerdagi "Profil" tugmasi ochadi.
   Yopish: chapdagi orqaga strelkasi, overlay, Escape yoki Telegramning native BackButton tugmasi. */
function ProfileDrawer() {
    const open = useProfilePanelOpen();
    const isWide = useIsWide();
    const loc = useLocation();
    const { t } = useStore();
    const [stage, setStage] = React.useState('profile');
    React.useEffect(() => { setProfilePanelOpen(false); setStage('profile'); }, [loc.pathname]);
    /* Tana skrolli qulflanadi + Escape bilan yopiladi */
    React.useEffect(() => {
        if (!open || !isWide)
            return;
        const unlock = lockPageScroll();
        const onKey = (e) => { if (e.key === 'Escape')
            setProfilePanelOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => { unlock(); window.removeEventListener('keydown', onKey); };
    }, [open, isWide]);
    /* Native BackButton: markaziy stek orqali. Tarix bosqichida orqaga profilga
       qaytadi, oddiy holatda esa panelni yopadi. */
    const zProfile = useBackLayer(open && isWide, () => {
        if (stage === 'history')
            setStage('profile');
        else
            setProfilePanelOpen(false);
    });
    if (!isWide)
        return null;
    return (_jsxs("div", { className: `fixed inset-0 z-[80] pointer-events-none ${open ? '' : 'invisible'}`, style: zProfile ? { zIndex: zProfile } : undefined, "aria-hidden": !open || undefined, children: [_jsx("div", { className: `absolute inset-0 bg-black/45 pointer-events-auto motion-safe:transition-opacity motion-safe:duration-300 ${open ? 'opacity-100' : 'opacity-0'}`, onClick: () => setProfilePanelOpen(false) }), _jsxs("aside", { role: "dialog", "aria-label": t.tabProfile, className: `pointer-events-auto absolute right-0 top-0 bottom-0 w-[480px] max-w-[94vw] bg-[var(--bg)] border-l border-[var(--line)] ${open ? 'shadow-[-24px_0_60px_-30px_rgba(0,0,0,.6)]' : ''} flex flex-col motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`, children: [_jsx("div", { className: "flex items-center justify-between px-4 py-3 border-b border-[var(--line)] shrink-0", children: _jsxs("div", { className: "flex items-center gap-1 min-w-0", children: [_jsx("button", { onClick: () => { if (stage === 'history')
                                        setStage('profile');
                                    else
                                        setProfilePanelOpen(false); }, "aria-label": "back-profile", className: "press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors shrink-0", children: _jsx(IcChevL, { s: 16 }) }), _jsx("div", { className: "text-[16px] font-extrabold", children: stage === 'history' ? t.historyTitle : t.tabProfile })] }) }), _jsx("div", { className: "flex-1 min-h-0 overflow-y-auto", children: open && (stage === 'history'
                            ? _jsx(History, { variant: "panel", onBack: () => setStage('profile') })
                            : _jsx(Profile, { variant: "panel" })) })] })] }));
}
/* Buyurtmalar belgisi yangi bo'lib tursin: har 30 sekundda zakazlar
   tekshiriladi (Buyurtmalar sahifasining o'z 5 sekundlik yangilanishi bor). */
function OrdersPoll() {
    const { refreshOrders } = useStore();
    React.useEffect(() => {
        const iv = setInterval(() => { try {
            refreshOrders();
        }
        catch { } }, 30000);
        return () => clearInterval(iv);
    }, [refreshOrders]);
    return null;
}
/* Sahifa o'rnini eslab qolish: tab almashganda (savatga o'tib qaytganda)
   menyu foydalanuvchi qoldirgan joyidan davom etadi. Har skroll joriy
   yo'l ostida saqlanadi (history allaqachon yangilangan, shuning uchun
   brauzer kontent qisqargandagi "qisish" hodisasi yangi sahifaga yoziladi);
   qaytganda kontent to'liq yig'ilgunga qadar qisqa rAF davrida tiklanadi. */
function ScrollRestorer() {
    const loc = useLocation();
    const posRef = React.useRef({});
    React.useEffect(() => {
        const save = () => { try {
            posRef.current[window.location.pathname] = window.scrollY;
        }
        catch { } };
        window.addEventListener('scroll', save, { passive: true });
        return () => window.removeEventListener('scroll', save);
    }, []);
    React.useEffect(() => {
        const y = posRef.current[loc.pathname];
        if (y == null || y < 8)
            return;
        let tries = 0;
        let raf = 0;
        const tick = () => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            if (window.scrollY >= y - 2)
                return;
            if (max >= y) {
                window.scrollTo(0, y);
                return;
            }
            if (++tries < 90)
                raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [loc.pathname]);
    return null;
}
export default function App() {
    /* Telegramning native orqaga tugmasi butun ilovada BITTA joyga ulanadi:
       stekdagi eng yuqori qatlam yopiladi, stek bo'sh bo'lsa sahifa orqaga qaytadi. */
    React.useEffect(() => { initBackButton(); }, []);
    const { toast, ob, userChecked } = useStore();
    const loc = useLocation();
    const isAdmin = loc.pathname.startsWith('/admin');
    const booting = !isAdmin && !userChecked;
    const wide = !isAdmin && !loc.pathname.startsWith('/p/');
    /* /review: QR sharh ekrani — tabbar va suzuvchi elementlarsiz */
    const bare = isAdmin || loc.pathname === '/review';
    /* Bepul yetkazib berish halqasi va suzuvchi savat DOIM ko'rinadi va joyida
       qotadi: skroll yo'nalishi bo'yicha yashirish (html[data-floats]) bekor
       qilindi — foydalanuvchi talabi, 2026-11-20. */
    return (_jsxs(_Fragment, { children: [_jsx("div", { className: wide ? 'lg:max-w-[1240px] lg:mx-auto' : undefined, children: _jsxs(Routes, { children: [_jsx(Route, { path: "/", element: _jsx(Home, {}) }), _jsx(Route, { path: "/cat/:cat", element: _jsx(Cat, {}) }), _jsx(Route, { path: "/p/:id", element: _jsx(Product, {}) }), _jsx(Route, { path: "/cart", element: _jsx(Cart, {}) }), _jsx(Route, { path: "/checkout", element: _jsx(Checkout, {}) }), _jsx(Route, { path: "/orders", element: _jsx(Orders, {}) }), _jsx(Route, { path: "/history", element: _jsx(History, {}) }), _jsx(Route, { path: "/profile", element: _jsx(Profile, {}) }), _jsx(Route, { path: "/admin", element: _jsx(AdminShell, { children: _jsx(AdminOrders, {}) }) }), _jsx(Route, { path: "/admin/orders", element: _jsx(Navigate, { to: "/admin", replace: true }) }), _jsx(Route, { path: "/admin/dashboard", element: _jsx(Navigate, { to: "/admin/dash", replace: true }) }), _jsx(Route, { path: "/admin/dash", element: _jsx(AdminShell, { children: _jsx(AdminDash, {}) }) }), _jsx(Route, { path: "/admin/menu", element: _jsx(AdminShell, { children: _jsx(AdminMenu, {}) }) }), _jsx(Route, { path: "/admin/menu/:cat", element: _jsx(AdminShell, { children: _jsx(AdminMenu, {}) }) }), _jsx(Route, { path: "/admin/item/:id", element: _jsx(AdminShell, { children: _jsx(AdminItemForm, {}) }) }), _jsx(Route, { path: "/admin/cats", element: _jsx(AdminGate, { children: _jsx(AdminCats, {}) }) }), _jsx(Route, { path: "/admin/customers", element: _jsx(AdminShell, { children: _jsx(AdminCustomers, {}) }) }), _jsx(Route, { path: "/admin/access", element: _jsx(AdminShell, { children: _jsx(AdminAccess, {}) }) }), _jsx(Route, { path: "/admin/promos", element: _jsx(AdminShell, { children: _jsx(AdminPromos, {}) }) }), _jsx(Route, { path: "/admin/fikrlar", element: _jsx(AdminShell, { children: _jsx(AdminFeedback, {}) }) }), _jsx(Route, { path: "/admin/coins", element: _jsx(AdminShell, { children: _jsx(AdminCoins, {}) }) }), _jsx(Route, { path: "/admin/reviews", element: _jsx(AdminShell, { children: _jsx(AdminReviews, {}) }) }), _jsx(Route, { path: "/review", element: _jsx(Review, {}) }), _jsx(Route, { path: "/review_telegram", element: _jsx(TgReviewRedirect, {}) })] }) }), !isAdmin && booting && _jsx(LoadingScreen, {}), _jsx(OfflineBanner, {}), _jsx(OrdersPoll, {}), _jsx(ScrollRestorer, {}), !bare && !booting && ob && _jsx(Onboarding, {}), !bare && _jsxs(_Fragment, { children: [_jsx(TabBar, {}), _jsx("div", { className: "floating-row-left", children: _jsx(ScrollTop, {}) }), _jsxs("div", { className: "floating-row-right", children: [_jsx(GiftProgress, {}), _jsx(FloatingCart, {})] })] }), !bare && _jsx(ProductSheet, {}), !bare && _jsx(CartDrawer, {}), !bare && _jsx(OrdersDrawer, {}), !bare && _jsx(ProfileDrawer, {}), toast && _jsx("div", { className: "anim-toast fixed bottom-28 left-1/2 -translate-x-1/2 lg:left-1/2 z-[60] bg-navy text-white text-[13px] font-bold px-5 py-3 rounded-2xl shadow-xl whitespace-nowrap", children: toast })] }));
}
