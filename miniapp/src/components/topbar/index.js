import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '../../lib/store';
import { tgUser, hasNativeBack, haptic } from "../../lib/tg";
import { setPageBack, goBackOr } from "../../lib/backstack";
import { setCartPanelOpen, setOrdersPanelOpen, setProfilePanelOpen } from '../../lib/panels';
import { peekMetrics, measureHdr, animateHdr, note } from '../../lib/navtrack';
import { BrandLogo } from './brand-logo';
/* ---------- yuqori panel: BARCHA ekranlarning umumiy sarlavhasi.
   Home'dagi katta brend sarlavhasi bundan tashqari (components/ui.tsx > Header). ---------- */
/* Pastki tab ekranlarida (Home/Cart/Orders/Profile/History) native "orqaga"
   yopiq turadi: tab almashinuvi tarix yozuvini ALMASHTIRADI (replace), shu
   sababli Telegram orqaga tugmasi tab orasida sakramaydi. Ichki sahifalarda
   (mahsulot, checkout va h.k.) push bo'ladi va orqaga ko'rinadi. */
export const TAB_PATHS = ['/', '/cart', '/orders', '/profile', '/history'];
export function WhaleMark({ size = 40 }) {
    return _jsx(BrandLogo, { size: size });
}
function hiName(t, user) {
    let h = 12;
    try {
        h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tashkent' }).format(new Date()));
    }
    catch { }
    const g = h >= 5 && h < 12 ? t.greetMorning : h < 18 ? t.greetDay : t.greetEvening;
    return `${g}, ${user?.name || tgUser()?.first_name || t.greetGuest}!`;
}
/* Keng ekran (lg+): YAGONA qoida — faqat oyna kengligiga qaraydi (Home'dagi
   useWideScreen va ui.tsx'dagi useIsDesktop bilan bir xil). Qaror 2026-12-22:
   Telegram Desktopda platformaga qarab MAJBUR desktop qilish BEKOR qilindi —
   tor oynada desktop header pill tugmalari + mobil pastki navbar birga
   chiqib "aralash" ko'rinish berardi. Endi tor oynada yaxlit mobil UI,
   keng/to'liq ekran oynada yaxlit desktop UI (fullscreen tg.ts'da so'raladi). */
function useWide() {
    const [w, setW] = React.useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width:1024px)').matches);
    React.useEffect(() => {
        const m = window.matchMedia('(min-width:1024px)');
        const f = () => setW(m.matches);
        f();
        m.addEventListener ? m.addEventListener('change', f) : m.addListener(f);
        return () => { m.removeEventListener ? m.removeEventListener('change', f) : m.removeListener(f); };
    }, []);
    return w;
}
/* Navbar tugmalari ikonkalari (desktop headerda navbar yo'q, shuning uchun
   tugmalar headerning o'ng tomonida turadi). Ikonkalar ui.tsx dagi bilan bir xil. */
const IcBagSm = ({ s = 16 }) => (_jsxs("svg", { width: s, height: s, viewBox: "0 0 16 16", fill: "currentColor", xmlns: "http://www.w3.org/2000/svg", children: [_jsx("path", { d: "M1.89481 1.33334C3.0908 1.33334 4.12244 2.16546 4.36518 3.32594L4.61076 4.50001H13.1524C14.147 4.50001 14.8713 5.43423 14.6151 6.3865L13.8281 9.31083C13.5336 10.4052 12.5334 11.1667 11.3904 11.1667H6.32462C5.12202 11.1667 4.08659 10.3255 3.85074 9.15697C3.48088 7.32445 3.10103 5.49411 2.71827 3.66421C2.63736 3.27738 2.29348 3.00001 1.89481 3.00001H1.50795C1.0435 3.00001 0.666992 2.62691 0.666992 2.16668C0.666992 1.70644 1.0435 1.33334 1.50795 1.33334H1.89481ZM5.5 8.83011L4.96244 6.16668H12.9335L12.203 8.88139C12.1048 9.24619 11.7714 9.50001 11.3904 9.50001H6.32462C5.92375 9.50001 5.57861 9.21963 5.5 8.83011Z" }), _jsx("path", { d: "M7.30046 13.3333C7.30046 14.0697 6.69804 14.6667 5.95492 14.6667C5.21181 14.6667 4.60939 14.0697 4.60939 13.3333C4.60939 12.597 5.21181 12 5.95492 12C6.69804 12 7.30046 12.597 7.30046 13.3333Z" }), _jsx("path", { d: "M11.3371 14.6667C12.0802 14.6667 12.6826 14.0697 12.6826 13.3333C12.6826 12.597 12.0802 12 11.3371 12C10.5939 12 9.99152 12.597 9.99152 13.3333C9.99152 14.0697 10.5939 14.6667 11.3371 14.6667Z" })] }));
const IcOrdersSm = ({ s = 16 }) => (_jsxs("svg", { width: s, height: s, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [_jsx("circle", { cx: "12", cy: "12", r: "8.2" }), _jsx("path", { d: "M12 7.4V12l3 1.9" })] }));
const IcUserSm = ({ s = 16 }) => (_jsxs("svg", { width: s, height: s, viewBox: "0 0 16 16", fill: "currentColor", xmlns: "http://www.w3.org/2000/svg", children: [_jsx("path", { d: "M11.3332 4.66668C11.3332 6.50763 9.84079 8.00001 7.99984 8.00001C6.15889 8.00001 4.6665 6.50763 4.6665 4.66668C4.6665 2.82573 6.15889 1.33334 7.99984 1.33334C9.84079 1.33334 11.3332 2.82573 11.3332 4.66668ZM9.6665 4.66668C9.6665 5.58715 8.92031 6.33334 7.99984 6.33334C7.07936 6.33334 6.33317 5.58715 6.33317 4.66668C6.33317 3.7462 7.07936 3.00001 7.99984 3.00001C8.92031 3.00001 9.6665 3.7462 9.6665 4.66668Z" }), _jsx("path", { d: "M7.45544 8.66784L7.45462 8.66784C6.81334 8.6657 6.2 8.66365 5.64744 8.68961C4.93885 8.72291 4.25011 8.80409 3.63933 9.02407C3.00646 9.25202 2.45474 9.63012 2.04717 10.2364C1.6511 10.8256 1.43327 11.5678 1.34209 12.4574L1.34201 12.4582C1.28497 13.0202 1.54253 13.5118 1.78238 13.8204C1.9115 13.9866 2.06423 14.1382 2.22958 14.2593C2.38249 14.3714 2.60468 14.5005 2.87159 14.542C2.88105 14.5435 2.89068 14.5448 2.90018 14.546L2.93052 14.5495C2.94949 14.5517 2.97714 14.5549 3.01295 14.5589C3.08458 14.5669 3.18893 14.5782 3.32209 14.5917C3.58833 14.6187 3.97013 14.6545 4.43606 14.6902C5.36664 14.7616 6.63897 14.8334 7.99983 14.8334C10.6839 14.8334 11.0609 14.833 13.116 14.5438L13.1281 14.542C13.395 14.5004 13.6172 14.3714 13.7701 14.2593C13.9354 14.1382 14.0882 13.9866 14.2173 13.8205C14.4571 13.5119 14.7148 13.0203 14.6577 12.4582L14.6577 12.4574C14.5665 11.5678 14.3486 10.8256 13.9526 10.2364C13.545 9.63012 12.9933 9.25202 12.3604 9.02407C11.7496 8.80409 11.0609 8.72291 10.3523 8.68961C9.79975 8.66365 9.1864 8.6657 8.54513 8.66784L8.5443 8.66784C8.36477 8.66844 8.18306 8.66905 7.99987 8.66905C7.81669 8.66905 7.63497 8.66844 7.45544 8.66784ZM4.5636 13.0284C4.11286 12.9938 3.74466 12.9593 3.49007 12.9335C3.26386 12.9106 3.05342 12.8885 3.0013 12.6155C3.07661 11.8931 3.2402 11.4491 3.43035 11.1662C3.61003 10.8989 3.85066 10.7194 4.2041 10.5921C4.57963 10.4569 5.07117 10.3852 5.72567 10.3544C6.23226 10.3306 6.78851 10.3324 7.42111 10.3345C7.60714 10.3351 7.79996 10.3357 7.99987 10.3357C8.19979 10.3357 8.39242 10.3351 8.57845 10.3345C9.21104 10.3324 9.76748 10.3306 10.2741 10.3544C10.9286 10.3852 11.4201 10.4569 11.7956 10.5921C12.1491 10.7194 12.3897 10.8989 12.5694 11.1662C12.7595 11.4491 12.9231 11.8931 12.9984 12.6155C12.9335 12.9551 12.5256 12.9784 12.2033 12.9968C12.1292 13.0011 12.0597 13.0051 11.9998 13.0126C10.7693 13.1667 10.1914 13.1667 8.01077 13.1667H7.99983C6.69402 13.1667 5.46636 13.0977 4.5636 13.0284Z" })] }));
export function TopBar({ title, right, flat }) {
    /* Brauzerda ochiq bo'lsa (Telegram mini app EMAS) ichki sahifalarda
       o'z "orqaga" tugmamiz ko'rinadi; Telegramda uni QO'SHMAYMIZ —
       Telegramning native BackButton o'zi ishlaydi (useNativeBack). */
    const { t, user } = useStore();
    const loc = useLocation();
    const nav = useNavigate();
    const goBack = React.useCallback(() => goBackOr(() => nav('/', { replace: true })), [nav]);
    const wide = useWide();
    /* Brauzerda ochiq bo'lsa (Telegram mini app EMAS) ichki sahifalarda
       o'z "orqaga" tugmamiz ko'rinadi; Telegramda uni QO'SHMAYMIZ —
       Telegramning native BackButton o'zi ishlaydi (useNativeBack). */
    const isInner = !!title && !TAB_PATHS.includes(loc.pathname);
    const browserBack = isInner && !hasNativeBack();
    /* Sahifa darajasidagi orqaga: markaziy stek BO'SH bo'lgandagina ishlaydi
       (stekda modal/varaq bo'lsa, orqaga avval uni yopadi). */
    React.useEffect(() => {
        const inner = !!title && !TAB_PATHS.includes(loc.pathname);
        setPageBack(inner && hasNativeBack() ? goBack : null);
        return () => setPageBack(null);
    }, [title, loc.pathname, goBack]);
    /* Header balandligi sahifa o'tishida silliq o'zgaradi: oldingi sahifa
       headeri balandligini qoldiradi, shu balandlikdan hozirgisiga 300ms da
       o'tamiz (ega qarori 2026-12-08). Birinchi yuklanishda animatsiya yo'q. */
    const hdrRef = React.useRef(null);
    const fromRef = React.useRef(peekMetrics());
    React.useLayoutEffect(() => {
        const el = hdrRef.current;
        const m = measureHdr(el);
        if (!m)
            return;
        if (fromRef.current) {
            animateHdr(el, fromRef.current);
            fromRef.current = null;
        }
        note(loc.pathname, m);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wide]);
    const inner = (_jsx("div", { className: `text-[var(--ink)] ${flat ? 'border-b border-[var(--line)]' : ''}`, children: _jsx("div", { "data-hdr-row": true, className: `max-w-[1240px] mx-auto flex items-center gap-2 px-4 lg:px-6 ${title ? 'min-h-[40px]' : 'pt-1 pb-2'}`, style: title && !flat ? { paddingInline: 'max(16px, var(--tg-ctl-side, 0px))' } : undefined, children: title ? (_jsxs("div", { className: "grid grid-cols-[1fr_auto_1fr] items-center gap-2 w-full", children: [browserBack ? (_jsx("button", { onClick: goBack, "aria-label": "back", className: "press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors", children: _jsx("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: _jsx("path", { d: "M15 18l-6-6 6-6" }) }) })) : _jsx("div", {}), _jsx("div", { className: "text-[20px] font-extrabold text-center truncate leading-tight", children: title }), _jsx("div", { className: "flex items-center justify-end gap-2", children: right || null })] })) : (_jsxs(_Fragment, { children: [_jsx(WhaleMark, {}), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[16px] font-extrabold leading-tight", children: t.brand }), _jsx("div", { className: "text-[12.5px] font-semibold text-[var(--mut2)] leading-tight truncate", children: hiName(t, user) })] })] })) }) }));
    if (flat)
        return inner;
    /* KENG EKRAN (lg+): desktopda navbar yo'q, shuning uchun navbar tugmalari
       header o'ng tomonidagi modulda turadi (ega qarori 2026-12-08). Chapda
       orqaga + sarlavha, o'ngda Savat/Buyurtmalar/Profil. */
    if (wide && title) {
        return (_jsx("header", { ref: hdrRef, className: "sticky top-0 z-30 tk-topbar-blue", style: { paddingTop: 'calc(10px + var(--sat))', paddingBottom: 10, borderRadius: '0 0 36px 36px' }, children: _jsx("div", { className: "max-w-[1240px] mx-auto", children: _jsxs("div", { "data-hdr-row": true, className: "flex items-center gap-3 px-6 py-2", children: [browserBack ? (_jsx("button", { onClick: goBack, "aria-label": "back", className: "press w-10 h-10 rounded-xl grid place-items-center text-white/80 hover:bg-white/10 active:scale-95 transition-colors shrink-0", children: _jsx("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: _jsx("path", { d: "M15 18l-6-6 6-6" }) }) })) : null, _jsx("div", { className: "text-[22px] font-extrabold text-white truncate flex-1 leading-tight", children: title }), right ? _jsx("div", { className: "flex items-center gap-2 shrink-0", children: right }) : null, _jsx("div", { className: "flex items-center gap-1.5 shrink-0", children: [['cart', t.tabCart, IcBagSm], ['orders', t.tabOrders, IcOrdersSm], ['profile', t.tabProfile, IcUserSm]].map(([k, label, Ico]) => (_jsxs("button", { onClick: () => {
                                    haptic('light');
                                    setProfilePanelOpen(false);
                                    setOrdersPanelOpen(false);
                                    setCartPanelOpen(false);
                                    if (k === 'cart')
                                        setCartPanelOpen(true);
                                    else if (k === 'orders')
                                        setOrdersPanelOpen(true);
                                    else
                                        setProfilePanelOpen(true);
                                }, "aria-label": label, className: "press focus-ring flex items-center gap-2 h-11 px-4 rounded-full bg-[var(--hdr-chip)] text-[14px] font-medium uppercase tracking-wide text-white hover:bg-[var(--hdr-chip-hover)] active:scale-[.97] transition-all", children: [_jsx(Ico, { s: 16 }), _jsx("span", { className: "hidden lg:inline", children: label })] }, k))) })] }) }) }));
    }
    return _jsx("header", { ref: hdrRef, className: "sticky top-0 z-30 tk-topbar-blue", style: {
            /* Sarlavhali sahifa: sarlavha Telegram native tugmalari orasida
               (markazda). Sarlavhasiz (bosh menyu): kontent tugmalar OSTIDA. */
            paddingTop: title ? 'calc(var(--hdr-title-top, 0px) + 4px)' : 'calc(2px + var(--sat))',
            /* Text ko'k blokning ANIQ o'rtasida: pastgi ko'k masofa tepadagi
               bilan bir xil (paddingBottom = paddingTop). */
            paddingBottom: title ? 'calc(var(--hdr-title-top, 0px) + 4px)' : undefined,
            borderRadius: '0 0 36px 36px',
        }, children: inner });
}
