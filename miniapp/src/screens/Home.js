import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useStore, inCat, pSearchable, normSearch } from '../lib/store';
import { Header, CatalogNav, CityBanner, HeroSlider, ProductCard } from '../components/ui';
import { haptic } from '../lib/tg';
const SEC = (id) => `cat-${id}`;
/* Menyu serverdan kelguncha skelet: joyi va tartibi real bo'limlarga mos */
function HomeSkeleton() {
    return (_jsxs("div", { "aria-hidden": "true", children: [_jsx("div", { className: "px-4 lg:px-6 mt-4", children: _jsx("div", { className: "skel h-[150px] lg:h-[210px]" }) }), [0, 1].map(r => (_jsxs("div", { className: "px-4 lg:px-6 mt-7", children: [_jsx("div", { className: "skel h-7 w-40 mb-4" }), _jsx("div", { className: "grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7", children: Array.from({ length: 6 }).map((_, i) => (_jsxs("div", { className: "space-y-2", children: [_jsx("div", { className: "skel aspect-square" }), _jsx("div", { className: "skel h-4 w-3/4" }), _jsx("div", { className: "skel h-9" })] }, i))) })] }, r)))] }));
}
function Section({ id, title, items }) {
    if (!items.length)
        return null;
    const list = items;
    return (_jsxs("section", { id: id, className: "mt-7", style: { scrollMarginTop: 'calc(var(--hdr-h, 0px) + 8px)' }, children: [_jsx("div", { className: "px-4 lg:px-6 pt-2 pb-1.5", children: _jsx("h2", { className: "text-[26px] lg:text-[34px] font-extrabold tracking-tight leading-none", children: title }) }), _jsx("div", { className: "px-4 lg:px-6 pt-3 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7", children: list.map((p, i) => _jsx(ProductCard, { p: p, i: i }, p.id)) })] }));
}
/* Katalog bo'limlarini kuzatib, faol kategoriyani aniqlaydi.
   IntersectionObserver sticky qator ostidagi ingichka chegara chizig'ini kesib
   o'tgan bo'limlarni xabar qiladi; faol holat faqat o'zgarganda yangilanadi.
   Skroll listeneri yo'q, takroriy o'lchash yo'q. */
function useCatalogTracking(ids, paused) {
    const navRef = React.useRef(null);
    const [active, setActive] = React.useState(null);
    /* Chip bosilishlari hisoblagichi: strip faqat foydalanuvchi bosganda
       tekislanadi (CatalogNav), skroll-spy o'zgarishlarida emas. */
    const [tapSeq, setTapSeq] = React.useState(0);
    const lockRef = React.useRef(null);
    const animRef = React.useRef(null);
    const resumeT = React.useRef(0);
    const idsKey = ids.join('|');
    /* Yopishqoq header blokining PASTKI chizig'i: onSelect va computeActive
       BIR XIL chegara bilan ishlaydi (avvalgi xato shu edida edi — ikki xil
       hisob, shuning uchun chip boshqasini ko'rsatardi). Order-type overlayi
       bu o'lchovga KIRMAYDI: u absolute, blok balandligini o'zgartirmaydi. */
    const getStickyBottom = React.useCallback(() => {
        const nav = navRef.current;
        return nav ? nav.getBoundingClientRect().bottom : 0;
    }, []);
    /* Faol kategoriya har skroll hodisasida (rAF bilan cheklangan) hisoblanadi:
       IntersectionObserver moslashtirilmaydigan holatlarda (sarlavha yig'ilib
       ochilganda, tez skrollda) faol nom belgisi shovqinli almashtirardi. */
    const computeActive = React.useCallback(() => {
        if (lockRef.current)
            return;
        const list = idsKey ? idsKey.split('|') : [];
        if (!list.length) {
            setActive(null);
            return;
        }
        const boundary = getStickyBottom() + 1;
        let cur = null;
        for (const id of list) {
            const el = document.getElementById(SEC(id));
            if (!el)
                continue;
            if (el.getBoundingClientRect().top <= boundary)
                cur = id;
            else
                break;
        }
        const doc = document.documentElement;
        if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2)
            cur = list[list.length - 1];
        setActive(prev => (prev === cur ? prev : cur));
    }, [idsKey, getStickyBottom]);
    /* Foydalanuvchi aralashuvi: touch/pointer/wheel/keyboard — animatsiya darhol
       to'xtaydi, foydalanuvchi g'olib bo'ladi. Har biri bir marta eshitiladi. */
    const USER_EVENTS = ['touchstart', 'pointerdown', 'wheel', 'keydown'];
    const listenUser = (fn) => {
        const h = () => fn();
        USER_EVENTS.forEach(ev => window.addEventListener(ev, h, { capture: true, passive: true }));
        return () => { USER_EVENTS.forEach(ev => window.removeEventListener(ev, h, { capture: true })); };
    };
    const onSelect = React.useCallback((id) => {
        const el = document.getElementById(SEC(id));
        if (!el)
            return;
        // Avvalgi animatsiyani to'xtat (tez ketma-ket bosishlar)
        if (animRef.current) {
            animRef.current.cancel();
            animRef.current = null;
        }
        window.clearTimeout(resumeT.current);
        // Faol chip DARHOL belgilanadi; kuzatuv (scroll-spy) animatsiya davomida bloklangan
        lockRef.current = id;
        setActive(id);
        setTapSeq(n => n + 1);
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        /* Maqsad HAR KADRDA qayta o'qiladi: yuqorida rasm/skelet yuklanib joy
           siljisa ham aynan maqsadga boradi. Sarlavha header ostiga AYNAN tekislanadi
           (top == chegara), shuning uchun computeActive ham shu chipni ko'rsatadi. */
        const readTarget = () => {
            const bottom = getStickyBottom();
            return Math.max(0, el.getBoundingClientRect().top + window.scrollY - bottom + 1);
        };
        const scheduleResume = () => {
            // Faol chip saqlanadi: kuzatuv faqat keyingi FOYDALANUVCHI harakatida yoki
            // xavfsizlik taymeri (1.2s) bilan davom etadi
            let off2 = () => { };
            const resume = () => {
                window.clearTimeout(resumeT.current);
                off2();
                lockRef.current = null;
                computeActive();
            };
            off2 = listenUser(resume);
            resumeT.current = window.setTimeout(resume, 1200);
        };
        let raf = 0;
        let done = false;
        let off = () => { };
        const interrupt = () => {
            if (done)
                return;
            done = true;
            cancelAnimationFrame(raf);
            off();
            animRef.current = null;
            scheduleResume();
        };
        const finish = () => {
            if (done)
                return;
            done = true;
            window.scrollTo(0, readTarget());
            off();
            animRef.current = null;
            scheduleResume();
        };
        if (reduced) {
            window.scrollTo(0, readTarget());
            finish();
            return;
        }
        const startY = window.scrollY;
        const dist0 = Math.abs(readTarget() - startY);
        // Masofaga mos davomiylik (380-750ms), ease-in-out kub
        const dur = Math.min(750, Math.max(380, 380 + dist0 * 0.18));
        const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
        const t0 = performance.now();
        const tick = (now) => {
            if (done)
                return;
            const p = Math.min(1, (now - t0) / dur);
            const y = startY + (readTarget() - startY) * easeInOut(p);
            window.scrollTo(0, y);
            if (p < 1)
                raf = requestAnimationFrame(tick);
            else
                finish();
        };
        off = listenUser(interrupt);
        raf = requestAnimationFrame(tick);
        animRef.current = { cancel: interrupt };
    }, [computeActive, getStickyBottom]);
    React.useEffect(() => {
        if (paused) {
            setActive(null);
            return;
        }
        let raf = 0;
        const fn = () => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(computeActive);
        };
        window.addEventListener('scroll', fn, { passive: true });
        window.addEventListener('resize', fn);
        computeActive();
        // layout barqarorlashgach bir marta qayta hisoblash (skelet/rasm almashinuvi)
        const t = window.setTimeout(computeActive, 350);
        return () => {
            window.removeEventListener('scroll', fn);
            window.removeEventListener('resize', fn);
            cancelAnimationFrame(raf);
            window.clearTimeout(t);
        };
    }, [idsKey, paused, computeActive]);
    return { navRef, active, onSelect, tapSeq };
}
/* lg+ breakpoint kuzatuvi: sarlavha sticky faqat mobilda, desktopda eskicha.
   Qaror 2026-12-22: YAGONA qo'ida faqat oyna kengligi (lg+) ishlaydi —
   Telegram Desktop platformasiga qarab majbur desktop qilish bekror qilindi
   (tor oynada desktop header + mobil navbar birga chiqib buzilgan korinish
   berardi). To'liq ekran tg.ts tomonidan so'raladi: keng oynada desktop UI. */
function useWideScreen() {
    const [wide, setWide] = React.useState(() => window.matchMedia('(min-width: 1024px)').matches);
    React.useEffect(() => {
        const mq = window.matchMedia('(min-width: 1024px)');
        const fn = (e) => setWide(e.matches);
        mq.addEventListener('change', fn);
        return () => mq.removeEventListener('change', fn);
    }, []);
    return wide;
}
export default function Home() {
    const { t, lang, products, cats, menuLoading, netLost, menuRetrying, retryMenu } = useStore();
    const [q, setQ] = React.useState('');
    const hits = products.filter(p => p.hit);
    const sales = products.filter(p => p.sale_active && (p.old_price ?? 0) > p.price);
    const query = normSearch(q.trim());
    const found = query ? products.filter(p => pSearchable(p).includes(query)) : null;
    const searching = found != null;
    // menyu serverdan kelguncha skelet ko'rsatiladi
    const loading = menuLoading && products.length === 0;
    // chiplar: faqat haqiqatan bo'limi bor kategoriyalar
    const chips = React.useMemo(() => {
        const list = cats
            .filter(c => products.some(p => p.cat === c.id))
            .map(c => ({ id: c.id, label: c[lang] || c.uz || c.id }));
        /* Ega qarori 2026-12-22: "Achchiq" bo'limi olib tashlandi — iiko bunday
           kategoriyani bilmaydi, chipsda faqat iiko kategoriyalari ko'rinadi. */
        return list;
    }, [cats, products, lang, t]);
    const wide = useWideScreen();
    const { navRef, active, onSelect, tapSeq } = useCatalogTracking(chips.map(c => c.id), searching);
    // Kategoriya qatori balandligi: yopishqoq bo'lim sarlavhalari uning OSTIDA
    // qotishi uchun (skroll holatida aniq chiziqda turadi).
    const catRef = React.useRef(null);
    React.useEffect(() => {
        const el = catRef.current;
        if (!el)
            return;
        const set = () => { try {
            document.documentElement.style.setProperty('--catnav-h', el.offsetHeight + 'px');
        }
        catch { /* noop */ } };
        set();
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(set) : null;
        ro?.observe(el);
        document.fonts?.ready?.then(set).catch(() => { });
        return () => { ro?.disconnect(); };
    }, []);
    // BUTUN header bloki balandligi (--hdr-h): logo + qatorlar + panel
    // (ochilganda) + chips. ResizeObserver bilan har o'zgarishda yangilanadi.
    React.useEffect(() => {
        const el = navRef.current;
        if (!el)
            return;
        const set = () => { try {
            document.documentElement.style.setProperty('--hdr-h', el.offsetHeight + 'px');
        }
        catch { /* noop */ } };
        set();
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(set) : null;
        ro?.observe(el);
        document.fonts?.ready?.then(set).catch(() => { });
        return () => { ro?.disconnect(); };
    }, []);
    return (_jsxs("div", { className: "pb-[calc(160px+var(--sab))] lg:pb-12", children: [(() => {
                const catalogNav = _jsx(CatalogNav, { q: q, setQ: setQ, chips: chips, active: searching ? null : active, onSelect: onSelect, tapSeq: tapSeq });
                return wide ? (_jsx("div", { ref: navRef, className: "sticky z-30 tk-hdr-sticky", style: { marginLeft: 'calc((100% - 100vw) / 2)', marginRight: 'calc((100% - 100vw) / 2)' }, children: _jsxs("div", { className: "tk-hdr-blue", style: { paddingTop: 'calc(6px + var(--sat))' }, children: [_jsx(Header, {}), _jsx("div", { ref: catRef, children: catalogNav })] }) })) : (
                /* Ko'k header bloki EKRAN TEPASIDAN boshlanadi: xavfsiz hudud
                   (Telegram tugmalari) ham ko'k fon ortida qoladi, kontent esa
                   paddingTop: var(--sat) bilan inset ostidan boshlanadi. */
                _jsx("div", { ref: navRef, className: "sticky z-30 tk-hdr-sticky", children: _jsxs("div", { className: "tk-hdr-blue", style: { paddingTop: 'calc(var(--hdr-title-top, 0px) + 4px)' }, children: [_jsx(Header, {}), _jsx("div", { ref: catRef, children: catalogNav })] }) }));
            })(), netLost && (_jsx("div", { className: "px-4 mt-3 lg:max-w-[1240px] lg:mx-auto lg:px-6", children: _jsxs("div", { className: "flex items-center justify-between gap-3 rounded-2xl border border-[rgba(245,158,11,.45)] bg-[rgba(245,158,11,.14)] px-4 py-2.5", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-[13.5px] font-bold text-[var(--ink)]", children: t.netLostTitle }), _jsx("div", { className: "text-[12.5px] text-[var(--mut2)]", children: t.netLostSub })] }), _jsx("button", { onClick: () => { haptic('light'); retryMenu(); }, disabled: menuRetrying, className: "press shrink-0 h-9 px-4 rounded-full bg-[var(--btn)] text-[var(--btn-ink)] text-[12.5px] font-extrabold active:scale-[.97] transition-transform disabled:opacity-60", children: menuRetrying ? t.retrying : t.retryBtn })] }) })), _jsxs("div", { className: "lg:max-w-[1240px] lg:mx-auto", children: [_jsx(CityBanner, {}), found ? (_jsx("section", { className: "px-4 lg:px-6 mt-4", children: found.length === 0 ? (_jsxs("div", { className: "py-10 text-center text-[14px] font-semibold text-[var(--mut2)]", children: ["\u2014 ", t.noResults, " \u2014"] })) : (_jsx("div", { className: "grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7", children: found.map((p, i) => _jsx(ProductCard, { p: p, i: i }, p.id)) })) })) : loading ? (_jsx(HomeSkeleton, {})) : (_jsxs(_Fragment, { children: [_jsx(HeroSlider, {}), _jsx(Section, { title: t.aSaleHome, items: sales }), _jsx(Section, { title: t.hit, items: hits }), chips.map(c => {
                                const list = products.filter(p => inCat(p, c.id));
                                return _jsx(Section, { id: SEC(c.id), title: c.label, items: list }, c.id);
                            }), _jsx("div", { id: "catalog-end", "aria-hidden": "true", className: "h-px" })] }))] })] }));
}
