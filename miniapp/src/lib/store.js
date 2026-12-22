import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { T } from './i18n';
import { tgUser, TGA, resolveTheme, applyTheme, onSystemThemeChange } from './tg';
import { custMe } from './api';
/* Kategoriya bo'yicha filtrlash. Ega qarori 2026-12-22: "Achchiq" bo'limi va
   belgisi butunlay olib tashlandi — iiko bunday kategoriyani bilmaydi, menyuda
   faqat iikodan kelgan kategoriyalar ishlaydi. */
export function inCat(p, cat) {
    return p.cat === cat;
}
export const CATS = [
    { id: 'hit', uz: 'Xitlar', ru: 'Хиты', en: 'Best sellers', emoji: '🔥' },
    { id: 'set', uz: 'Setlar', ru: 'Сеты', en: 'Sets', emoji: '🍱' },
    { id: 'roll', uz: 'Rollar', ru: 'Роллы', en: 'Rolls', emoji: '🍣' },
    { id: 'sushi', uz: 'Sushi', ru: 'Суши', en: 'Sushi', emoji: '🍥' },
    { id: 'salat', uz: 'Salatlar', ru: 'Салаты', en: 'Salads', emoji: '🥗' },
    { id: 'sup', uz: 'Suplar', ru: 'Супы', en: 'Soups', emoji: '🍲' },
    { id: 'issiq', uz: 'Issiq taomlar', ru: 'Горячее', en: 'Hot dishes', emoji: '🍛' },
    { id: 'wok', uz: 'Wok', ru: 'Вок', en: 'Wok', emoji: '🍜' },
    { id: 'bola', uz: 'Bolalar', ru: 'Детям', en: 'For kids', emoji: '🧸' },
    { id: 'desert', uz: 'Desertlar', ru: 'Десерты', en: 'Desserts', emoji: '🍰' },
    { id: 'garnir', uz: 'Garnirlar', ru: 'Гарниры', en: 'Sides', emoji: '🍚' },
    { id: 'ichimlik', uz: 'Ichimliklar', ru: 'Напитки', en: 'Drinks', emoji: '🥤' },
    { id: 'sous', uz: 'Souslar', ru: 'Соусы', en: 'Sauces', emoji: '🥫' },
];
export const CDN = 'https://cdn.delever.uz/delever/';
export const pDesc = (p, l) => p['d_' + l] || p.d_uz;
/* Admin panelda qo'shilgan til nomlari (name_uz/name_en) iiko nomidan
   ustun turadi; bo'sh bo'lsa iiko nomi ko'rinadi. */
/* iiko nomlariga tushib qolgan emoji (🌶 va b.) UI qoidalariga zid:
   bazada qoladi, ko'rinishda tozalanadi. */
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu;
export const cleanName = (s) => s ? s.replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim() : '';
export const pName = (p, l) => {
    const q = p;
    if (l === 'uz')
        return cleanName(q.name_uz || q.t_uz);
    if (l === 'en')
        return cleanName(q.name_en || q.t_en || q.t_uz);
    return cleanName(q.t_ru || q.t_uz);
};
/* Qidiruv 3 tilda: nomning barcha til variantlari bo'yicha, apostrof va
   registrdan qat'iy nazar ("losos", "лосось", "salmon" bir xil topadi).
   Izchli qidiruv bir tilning o'zida emas, hamma tillarda bir vaqtda boradi. */
export const normSearch = (s) => (s || '').toLowerCase().replace(/[\u02BB\u02BC'\u2018\u2019`.,]/g, '').replace(/\u0451/g, '\u0435');
export const pSearchable = (p) => {
    const q = p;
    return normSearch([q.name_uz, q.name_en, q.name_ru, q.t_uz, q.t_ru, q.t_en].filter(Boolean).join(' '));
};
export const pImg = (p) => {
    const im = String(p.img || '');
    if (!im)
        return '';
    if (/^https?:/i.test(im))
        return im;
    if (im.startsWith('/'))
        return im;
    if (/^up_/i.test(im))
        return `/api/img?id=${im}`;
    return CDN + im;
};
/* Toshkent vaqti: saqlangan olib-ketish jadvalining muddati o'tganini tekshirish */
function tkNowParts() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const g = (t) => p.find(x => x.type === t)?.value || '';
    return { ymd: `${g('year')}-${g('month')}-${g('day')}`, hm: `${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}` };
}
const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);
const NavCtx = createContext(null);
export const useNav = () => useContext(NavCtx);
const load = (k, d) => { try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : d;
}
catch {
    return d;
} };
export function StoreProvider({ children }) {
    const [lang, setLangS] = useState(() => load('tk-lang', 'uz'));
    const [cartMap, setCartMap] = useState(() => load('tk-cart', {}));
    const [favs, setFavs] = useState(() => load('tk-favs', []));
    const [toast, setToast] = useState(null);
    const [myOrders, setMyOrders] = useState([]);
    const [sheetP, setSheetP] = useState(null);
    /* Menyu KESHLANMAYDI: serverdan yuklanadi, kelguncha skelet ko'rsatiladi.
       Server javob bermasa — ilova ichidagi asosiy menyu ishlaydi. */
    const [products, setProducts] = useState([]);
    const [cats, setCats] = useState([]);
    const [menuLoading, setMenuLoading] = useState(true);
    /* Server javob bermasa: lokal menyu koʻrsatiladi va netLost=true — Homeʻda
       "Server bilan aloqa yoʻq" xabari chiqadi. retryMenu — qayta urinish. */
    const [netLost, setNetLost] = useState(false);
    const [menuRetrying, setMenuRetrying] = useState(false);
    const [ordersLoaded, setOrdersLoaded] = useState(false);
    const [role, setRole] = useState(null);
    const [roleReady, setRoleReady] = useState(false);
    /* Foydalanuvchi profili Telegram sessiyasida KESHLANMAYDI: ochilishida
       server (/api/me) darhol tekshiradi — u yerda bo'lsa profili qaytadi,
       bo'lmasa onboarding. Brauzerda (Telegram tashqarisida) mehmon profili
       mahalliy qoladi — bu faqat UI holati. ?demo=1 — ko'rish uchun demo. */
    const [user, setUser] = useState(() => {
        try {
            if (TGA?.initData && tgUser())
                return null;
            const g = load('tk-guest', null);
            if (g)
                return g;
            if (new URLSearchParams(window.location.search).has('demo')) {
                const d = { tg_id: undefined, name: 'Demo mijoz', phone: '+998901234567', addr: 'Toshkent' };
                localStorage.setItem('tk-guest', JSON.stringify(d));
                return d;
            }
        }
        catch { }
        return null;
    });
    /* Server tekshiruvi tugaguncha (Telegram sessiyasida) boot splash ko'rsatiladi */
    const [userChecked, setUserChecked] = useState(() => !TGA?.initData);
    /* Mijoz: telefon OTP orqali tasdiqlangan (cookie serverda). Yo'q bo'lsa
       checkoutda bir marta so'raladi. */
    const [cust, setCust] = useState(null);
    /* Coin balansi: Telegram sessiyasida /api/me'dan, web (OTP) sessiyasida
       /api/me?type=customer javobidan (hisob telefon raqam bo'yicha topiladi). */
    const [coins, setCoins] = useState(null);
    useEffect(() => { let dead = false; custMe().then(c => { if (!dead)
        setCust(c); }).catch(() => { }); return () => { dead = true; }; }, []);
    const [ob, setOb] = useState(false);
    /* Tema holati kontekstdan chiqarildi (tg.ts moduli). Sabab: theme
       kontekst qiymatida turganda har almashtirish butun daraxtni qayta
       render qilardi — bu qotishning asosiy sababi. */
    useEffect(() => {
        applyTheme(resolveTheme());
        const onSys = () => {
            try {
                if (localStorage.getItem('tk-theme'))
                    return;
            }
            catch { }
            applyTheme(resolveTheme());
        };
        onSystemThemeChange(onSys);
    }, []);
    /* Yangi tashrif: tanlov nolga teng — saqlangan afzallik yoki eski
       buyurtma hech qachon tugmani avtomatik yondirmaydi (so'rov bo'yicha).
       Dastlabki tanlov dialogi faqat birinchi tashrifda so'raladi
       ('tk-onboarded' bayrog'i) va tanlov faqat shu sessiya uchun yashaydi. */
    const [mode, setModeS] = useState(() => {
        try {
            localStorage.removeItem('tk-mode');
            localStorage.removeItem('tk-ff');
        }
        catch { }
        return null;
    });
    const [pickup, setPickupS] = useState(() => {
        const p = load('tk-pickup', null);
        if (!p || !p.branch)
            return null;
        if (p.date && p.time) {
            const n = tkNowParts();
            if (p.date < n.ymd || (p.date === n.ymd && p.time <= n.hm))
                return { branch: p.branch };
        }
        return p;
    });
    const [navOpen, setNavOpenS] = useState(false);
    const [deliveryCfg, setDeliveryCfg] = useState(() => ({ fee: 0, threshold: 200000 }));
    // Filiallar va fulfillment sozlamalari: server /api/branches (yagona manba).
    // Fallback: server javob bermasa tasdiqlangan faktlar (2 filial, 24/7).
    const [ff, setFF] = useState(() => ({
        branches: [
            { id: 'mirobod', name: { uz: 'Mirobod filiali', ru: 'Филиал Миробод' }, hours_24_7: true, address: null, lat: null, lon: null },
            { id: 'sampi', name: { uz: 'Sampi filiali', ru: 'Филиал Сампи' }, hours_24_7: true, address: null, lat: null, lon: null },
        ],
        pickup_cfg: null,
        delivery: { fee: 0, threshold: 200000, eta_minutes: null },
    }));
    useEffect(() => { localStorage.setItem('tk-lang', JSON.stringify(lang)); }, [lang]);
    useEffect(() => { localStorage.setItem('tk-cart', JSON.stringify(cartMap)); }, [cartMap]);
    useEffect(() => { localStorage.setItem('tk-favs', JSON.stringify(favs)); }, [favs]);
    const setLang = useCallback((l) => setLangS(l), []);
    const setPickup = useCallback((p) => { setPickupS(p); try {
        if (p)
            localStorage.setItem('tk-pickup', JSON.stringify(p));
        else
            localStorage.removeItem('tk-pickup');
    }
    catch { } }, []);
    const setNavOpen = useCallback((v) => setNavOpenS(v), []);
    const setMode = useCallback((m) => { setModeS(m); }, []);
    const add = useCallback((id, q = 1, mods) => setCartMap(c => {
        const cur = c[id];
        const curQ = typeof cur === 'number' ? cur : (cur?.q || 0);
        const nextMods = mods && mods.length ? mods : (typeof cur === 'number' ? undefined : cur?.mods);
        const nq = curQ + q;
        return { ...c, [id]: nextMods && nextMods.length ? { q: nq, mods: nextMods } : nq };
    }), []);
    const setQty = useCallback((id, q) => setCartMap(c => {
        const copy = { ...c };
        if (q <= 0) {
            delete copy[id];
            return copy;
        }
        const cur = c[id];
        copy[id] = typeof cur === 'number' ? q : { ...cur, q };
        return copy;
    }), []);
    const clearCart = useCallback(() => setCartMap({}), []);
    const toggleFav = useCallback((id) => setFavs(f => (f.includes(id) ? f.filter(x => x !== id) : [...f, id])), []);
    const showToast = useCallback((s) => { setToast(s); setTimeout(() => setToast(null), 1800); }, []);
    const saveMyOrder = useCallback((o) => setMyOrders(a => [o, ...a].slice(0, 30)), []);
    const openP = useCallback((p) => setSheetP(p), []);
    const saveUser = useCallback((p) => setUser(u => {
        const merged = { ...(u || {}), ...p };
        /* Profil o'zgartirilganda serverga yoziladi (Telegram sessiyasida):
           keyingi yuklanishda u yerdan qaytadi. Brauzerda — UI holati sifatida. */
        try {
            if (TGA?.initData && merged.tg_id) {
                fetch('/api/me', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Init-Data': TGA.initData },
                    body: JSON.stringify({ name: merged.name || '', phone: merged.phone || '', addr: merged.addr || '', lat: merged.lat ?? null, lon: merged.lon ?? null }),
                }).catch(() => { });
            }
            else {
                localStorage.setItem('tk-guest', JSON.stringify(merged));
            }
        }
        catch { }
        return merged;
    }), []);
    const refreshCoins = useCallback(() => {
        /* Telegram sessiyasi: /api/me javobida coinlar bor. */
        if (TGA?.initData && tgUser()) {
            fetch('/api/me', { headers: { 'X-Init-Data': TGA.initData } })
                .then(r => r.ok ? r.json() : null)
                .then((j) => {
                if (!j?.ok || !j.coins)
                    return;
                setCoins({ balance: Number(j.coins.balance) || 0, can_spend: !!j.coins.can_spend, history: Array.isArray(j.coins.history) ? j.coins.history : [] });
            }).catch(() => { });
            return;
        }
        /* Web (OTP) sessiya: balans telefon raqam bo'yicha topilgan hisobdan,
           customer javobida keladi. Hisob bo'lmasa coinlar yashirinadi. */
        fetch('/api/me?type=customer', { credentials: 'same-origin' })
            .then(r => r.ok ? r.json() : null)
            .then((j) => {
            if (!j?.ok)
                return;
            if (j.coins)
                setCoins({ balance: Number(j.coins.balance) || 0, can_spend: !!j.coins.can_spend, history: Array.isArray(j.coins.history) ? j.coins.history : [] });
            else
                setCoins(null);
        }).catch(() => { });
    }, []);
    /* Web (OTP) sessiya: kirilganda/ Logan o'zgarganda coin balansini yuklash.
       Telegram sessiyasida balans pastdagi init effectida yuklanadi. */
    useEffect(() => { if (cust && !(TGA?.initData && tgUser()))
        refreshCoins(); }, [!!cust]);
    const refreshOrders = useCallback(() => {
        const u = tgUser();
        if (!u) {
            setOrdersLoaded(true);
            return;
        }
        fetch('/api/orders', { headers: { 'X-Init-Data': TGA?.initData || '' } }).then(r => r.ok ? r.json() : null).then(j => {
            if (!j || !j.orders)
                return;
            const mapped = j.orders.map(o => ({
                oid: o.id, at: o.created_at, status: o.status || 'new',
                items: typeof o.items === 'string' ? JSON.parse(o.items) : (o.items || []),
                sum: o.grand_total != null ? Number(o.grand_total) : Number(o.total) || 0,
                mode: o.delivery_type || 'delivery', pay: o.payment || 'cash',
                addr: o.address || '', name: o.name || '', phone: o.phone || '',
                branch: o.branch || null, when: o.delivery_time || null,
                fee: o.delivery_fee != null ? Number(o.delivery_fee) : null,
                discount: o.discount != null ? Number(o.discount) : null,
                payStatus: o.payment_status || null,
                payUrl: o.pay_url || null,
                coinsUsed: o.coins_used != null ? Number(o.coins_used) : null,
                coinsEarned: o.coins_earned != null ? Number(o.coins_earned) : null,
                rated: !!o.rated, myRating: o.feedback_rating != null ? Number(o.feedback_rating) : null,
            }));
            setMyOrders(prev => {
                const ids = new Set(mapped.map(x => x.oid));
                const localOnly = prev.filter(x => !ids.has(x.oid));
                const next = [...mapped, ...localOnly].slice(0, 30);
                // O'zgarish bo'lmasa holat yangilanmaydi — keraksiz render bo'lmaydi
                return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
            });
            setOrdersLoaded(true);
        }).catch(() => setOrdersLoaded(true));
    }, []);
    const openOb = useCallback(() => setOb(true), []);
    const closeOb = useCallback(() => setOb(false), []);
    const closeP = useCallback(() => setSheetP(null), []);
    /* Boot sinxronizatsiyasi: ilova ochilishi bilan server bilan bog'lanadi.
       1) Foydalanuvchi mavjudligi (/api/me): u yerda bo'lsa profili keladi,
          bo'lmasa onboarding ko'rsatiladi.
       2) Menyu: serverdan, kelguncha skelet.
       3) Filiallar va yetkazib berish sozlamalari: server yagona manba.
       4) Buyurtmalar: serverdan.
       Keshda faqat UI holati qoladi (til, tema, savat, saralanganlar, rejim). */
    useEffect(() => {
        let dead = false;
        // eski ma'lumot-keshlari tozalanadi (endi faqat UI holati keshlanadi)
        try {
            localStorage.removeItem('tk-user');
            localStorage.removeItem('tk-menu-v2');
            localStorage.removeItem('tk-orders');
        }
        catch { }
        if (TGA?.initData && tgUser()) {
            fetch('/api/me', { headers: { 'X-Init-Data': TGA.initData } })
                .then(r => r.ok ? r.json() : null).then((j) => {
                if (dead)
                    return;
                setRole(j?.role || null);
                setRoleReady(true);
                setUserChecked(true);
                if (j?.ok && j.exists && j.user) {
                    const u = tgUser();
                    setUser({ tg_id: u?.id, name: j.user.name || u?.first_name || '', phone: j.user.phone || '', addr: j.user.addr || '', lat: j.user.lat ?? undefined, lon: j.user.lon ?? undefined });
                }
                else {
                    setUser(null); // serverda yo'q — onboarding ko'rsatiladi
                }
                if (j?.coins)
                    setCoins({ balance: Number(j.coins.balance) || 0, can_spend: !!j.coins.can_spend, history: Array.isArray(j.coins.history) ? j.coins.history : [] });
            }).catch(() => { if (!dead) {
                setRoleReady(true);
                setUserChecked(true);
            } });
        }
        fetch('/api/menu').then(r => r.ok ? r.json() : null).then((j) => {
            if (dead)
                return;
            if (j?.ok && Array.isArray(j.items) && j.items.length) {
                setProducts(j.items);
                // Kategoriyalar serverdan: iiko bilan sinxronlangan ro'yxat.
                if (Array.isArray(j.cats) && j.cats.length) {
                    setCats(j.cats.map((c) => ({ id: String(c.slug), uz: c.title_uz || '', ru: c.title_ru || '', en: c.title_en || undefined, emoji: c.emoji || null })));
                }
                else {
                    setCats([...new Set(j.items.map((x) => String(x.cat)))].map(id => ({ id, uz: id, ru: id, en: undefined, emoji: null })));
                }
                if (j.delivery)
                    setDeliveryCfg({ fee: Number(j.delivery.fee) || 0, threshold: Number(j.delivery.threshold) || 200000 });
                setNetLost(false);
            }
            else {
                setProducts([]); // server javob bermasa: bo'sh menyu (iiko manba)
                setNetLost(true);
            }
            setMenuLoading(false);
        }).catch(() => { if (!dead) {
            setProducts([]);
            setMenuLoading(false);
            setNetLost(true);
        } });
        fetch('/api/branches').then(r => r.ok ? r.json() : null).then(j => {
            if (dead || !j?.ok || !Array.isArray(j.branches) || !j.branches.length)
                return;
            setFF(prev => ({
                branches: j.branches.map((b) => ({
                    id: String(b.id), name: { uz: b.name?.uz || '', ru: b.name?.ru || '', en: b.name?.en || undefined },
                    hours_24_7: !!b.hours_24_7, address: b.address ?? null, lat: b.lat ?? null, lon: b.lon ?? null,
                })),
                pickup_cfg: j.pickup_cfg || null,
                delivery: {
                    fee: Number(j.delivery?.fee) || 0,
                    threshold: Number(j.delivery?.threshold) || 200000,
                    eta_minutes: j.delivery?.eta_minutes ?? null,
                },
            }));
        }).catch(() => { });
        refreshOrders();
        return () => { dead = true; };
    }, []);
    /* Jim sinxronizatsiya: sahifa ko'rinayotganda har 30 soniyada backend
       tekshiriladi. Javob joriy holatdan FARQ qilsagina UI yangilanadi —
       tab almashinuvi yoki kutish paytida qayta render va qayta yuklash
       bo'lmaydi (foydalanuvchi talabi: faqat belgilangan vaqtda tekshirish). */
    useEffect(() => {
        let dead = false;
        let lastMenu = '';
        let lastBranches = '';
        const tick = () => {
            if (document.visibilityState !== 'visible' || dead)
                return;
            fetch('/api/menu').then(r => r.ok ? r.json() : null).then((j) => {
                if (dead || !j)
                    return;
                const items = (j.ok && Array.isArray(j.items) && j.items.length) ? j.items : null;
                const sig = items ? JSON.stringify(items) + '|' + JSON.stringify(j.delivery || null) : '';
                if (!sig || sig === lastMenu)
                    return;
                lastMenu = sig;
                setProducts(prev => (JSON.stringify(prev) === JSON.stringify(items) ? prev : items));
                if (j.delivery)
                    setDeliveryCfg(prev => {
                        const next = { fee: Number(j.delivery.fee) || 0, threshold: Number(j.delivery.threshold) || 200000 };
                        return (prev.fee === next.fee && prev.threshold === next.threshold) ? prev : next;
                    });
            }).catch(() => { });
            fetch('/api/branches').then(r => r.ok ? r.json() : null).then((j) => {
                if (dead || !j?.ok || !Array.isArray(j.branches) || !j.branches.length)
                    return;
                setFF(prev => {
                    const next = {
                        branches: j.branches.map((b) => ({
                            id: String(b.id), name: { uz: b.name?.uz || '', ru: b.name?.ru || '', en: b.name?.en || undefined },
                            hours_24_7: !!b.hours_24_7, address: b.address ?? null, lat: b.lat ?? null, lon: b.lon ?? null,
                        })),
                        pickup_cfg: j.pickup_cfg || null,
                        delivery: {
                            fee: Number(j.delivery?.fee) || 0,
                            threshold: Number(j.delivery?.threshold) || 200000,
                            eta_minutes: j.delivery?.eta_minutes ?? null,
                        },
                    };
                    return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
                });
            }).catch(() => { });
            if (tgUser())
                refreshOrders();
        };
        const id = window.setInterval(tick, 30000);
        const onVis = () => { if (document.visibilityState === 'visible')
            tick(); };
        document.addEventListener('visibilitychange', onVis);
        return () => { dead = true; window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
    }, [refreshOrders]);
    /* Server bilan aloqa yoʻqolganda menyuni qayta yuklash (Homeʻdagi tugma) */
    const retryMenu = () => {
        setMenuRetrying(true);
        fetch('/api/menu').then(r => r.ok ? r.json() : null).then((j) => {
            if (j?.ok && Array.isArray(j.items) && j.items.length) {
                setProducts(j.items);
                if (j.delivery)
                    setDeliveryCfg({ fee: Number(j.delivery.fee) || 0, threshold: Number(j.delivery.threshold) || 200000 });
                setNetLost(false);
            }
            setMenuLoading(false);
        }).catch(() => { setMenuLoading(false); }).finally(() => setMenuRetrying(false));
    };
    /* Baholash yuborilgach: ro'yxatdagi buyurtmani darhol baholangan deb belgilaymiz */
    const markRated = (oid, rating) => setMyOrders(prev => prev.map(o => o.oid === oid ? { ...o, rated: true, myRating: rating } : o));
    const value = useMemo(() => {
        const lineOf = (prod, v) => {
            const q = typeof v === 'number' ? v : v.q;
            const mods = typeof v === 'number' ? undefined : v.mods;
            let modsPrice = 0;
            if (mods && mods.length) {
                for (const g of (prod.mods || []))
                    for (const m of mods) {
                        if (m.group_id !== g.id)
                            continue;
                        const opt = g.options.find(o => o.id === m.option_id);
                        if (opt)
                            modsPrice += opt.price * m.q;
                    }
            }
            return { ...prod, q, mods, modsPrice };
        };
        const lines = Object.entries(cartMap)
            .map(([id, v]) => { const p = products.find(x => x.id === id); return p ? lineOf(p, v) : null; })
            .filter(Boolean);
        // Badge savat xaritasidan: menyu hali yuklanmagan bo'lsa ham to'g'ri
        const count = Object.values(cartMap).reduce((s, v) => s + (typeof v === 'number' ? v : v.q), 0);
        const sum = lines.reduce((s, l) => s + l.q * (l.price + (l.modsPrice || 0)), 0);
        const ordersActiveCount = myOrders.filter(o => ['new', 'confirmed', 'cooking', 'delivering'].includes(o.status)).length;
        return { lang, setLang, t: T[lang], products, cats, cart: lines, cartCount: count, cartSum: sum, add, setQty, clearCart, favs, toggleFav, toast, showToast, myOrders, ordersActiveCount, saveMyOrder, refreshOrders, sheetP, openP, closeP, role, roleReady, user, saveUser, ob, openOb, closeOb, mode, setMode, pickup, setPickup, deliveryCfg, ff, menuLoading, ordersLoaded, userChecked, netLost, menuRetrying, retryMenu, cust, setCust, coins, setCoins, refreshCoins, markRated };
    }, [lang, cartMap, favs, toast, myOrders, sheetP, role, roleReady, products, cats, user, ob, setLang, add, setQty, clearCart, toggleFav, showToast, saveMyOrder, refreshOrders, openP, closeP, saveUser, openOb, closeOb, mode, setMode, pickup, setPickup, deliveryCfg, ff, menuLoading, ordersLoaded, userChecked, netLost, menuRetrying, retryMenu, cust, coins, refreshCoins, markRated]);
    const navValue = useMemo(() => ({ navOpen, setNavOpen }), [navOpen, setNavOpen]);
    return (_jsx(Ctx.Provider, { value: value, children: _jsx(NavCtx.Provider, { value: navValue, children: children }) }));
}
