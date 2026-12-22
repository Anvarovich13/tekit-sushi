export const TGA = window.Telegram?.WebApp;
/* Telegram versiyasi: "6.0" kabi satr -> (6,0). 6.0'da BackButton,
   setHeaderColor/setBackgroundColor ishlamaydi (Telegram ogohlantiradi) —
   bunday chaqiruvlar umuman qilinmasin. */
export function tgVersionAtLeast(major, minor) {
    const v = String(TGA?.version || '');
    const m = v.match(/^(\d+)(?:\.(\d+))?/);
    if (!m)
        return false;
    return (+m[1] > major) || (+m[1] === major && +m[2] >= minor);
}
/* Telegram Desktop ilovasi: chuvaldirmaning boshlang'ich o'lchami kichik
   bo'lsa ham desktop joylashuv kerak. Avval sahifa mobil ochilib, refresh
   qilgach desktop ko'rinishga o'tishining sababi shu edi (viewport
   kengayishidan OLDIN matchMedia o'qilgan). */
const TG_DESKTOP_PLATFORMS = new Set(['tdesktop', 'macos', 'windows', 'linux', 'unigram']);
export function isTelegramDesktop() {
    const p = String(TGA?.platform || '');
    if (TG_DESKTOP_PLATFORMS.has(p))
        return true;
    /* TGA ba'zi klientlarda birinchi yuklanishda to'lmay qoladi — xuddi shu
       parametr URL hash'da ham yuboriladi (tgWebAppPlatform), u yerdan ham
       o'qiymiz. */
    try {
        const hp = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('tgWebAppPlatform') || '';
        if (TG_DESKTOP_PLATFORMS.has(hp))
            return true;
    }
    catch { }
    /* Platforma string'i baribir tushunarsiz bo'lsa: Telegram ICHIDA va
       qurilma sensorli EMAS (Mac/PC — ontouchstart yo'q, maxTouchPoints=0)
       bo'lsa desktop deb qabul qilamiz. Telefonlar va planshetlarda sensor
       bor, shuning uchun ular mobil qoladi. Mac Telegram'ning har qanday
       build'i shu yo'l bilan ham desktop chiqadi. */
    if (TGA) {
        try {
            if (!('ontouchstart' in window) && (navigator.maxTouchPoints || 0) === 0)
                return true;
        }
        catch { }
    }
    return false;
}
/* 6.0'da ishlamaydigan chaqiruvlar: ogohlantirish chiqarish o'rniga
   butunlay o'tkazib yuboriladi. Versiya katta yoki mos kelmasa hech narsa
   qilinmaydi (Telegramning o'zi ogohlantirardi). */
export function setTgHeaderColor(c) {
    if (!tgVersionAtLeast(6, 1))
        return;
    try {
        TGA.setHeaderColor?.(c);
    }
    catch { }
}
/* Mini Appning umumiy foni: header brend ko'k bo'lsa ham, sahifa qisqa
   bo'lib qolsa (masalan bo'sh Buyurtmalar) pastda brend ko'k ko'rinmasligi
   uchun fon alohida — tema fonida beriladi. */
export function setTgBackgroundColor(c) {
    if (!tgVersionAtLeast(6, 1))
        return;
    try {
        TGA.setBackgroundColor?.(c);
    }
    catch { }
}
export function setTgBottomBarColor(c) {
    if (!tgVersionAtLeast(6, 1))
        return;
    try {
        TGA.setBottomBarColor?.(c);
    }
    catch { }
}
/* disableVerticalSwipes: Bot API 7.7+. requestFullscreen va safeAreaInset: 8.0+. */
export function tgSwipesAllowed() { return tgVersionAtLeast(7, 7); }
export function tgFullscreenAllowed() { return tgVersionAtLeast(8, 0) && typeof TGA?.requestFullscreen === 'function'; }
export function requestTgFullscreen() {
    if (!tgFullscreenAllowed())
        return;
    try {
        TGA.requestFullscreen();
    }
    catch { }
}
export function disableTgVerticalSwipes() {
    if (!tgSwipesAllowed())
        return;
    try {
        TGA.disableVerticalSwipes?.();
    }
    catch { }
}
/* ---------- mavzu: maxsus Telegram tema moduli (lib/theme.ts) ----------
 * Telegram.WebApp.colorScheme + themeParams + themeChanged bir joydan
 * o'qiladi; mustaqil saytda brauzer sozlamasi (prefers-color-scheme). */
import { applyTheme, resolveTheme, initThemeWatch, HEADER_BG } from './theme';
export { applyTheme, resolveTheme, changeTheme, currentTheme, subscribeTheme, onSystemThemeChange, initThemeWatch, THEME_BG, } from './theme';
export function initTelegram() {
    if (!TGA)
        return;
    // Har chaqiruv o'z try/catch'ida: biror API tashlasa (masalan iOSda
    // requestFullscreen qo'llab-quvvatlanmaydi), insetlar baribir qo'llanilsin.
    try {
        TGA.ready();
    }
    catch { }
    try {
        TGA.expand();
    }
    catch { }
    try {
        applyTheme(resolveTheme());
    }
    catch { }
    try {
        initThemeWatch();
    }
    catch { }
    disableTgVerticalSwipes();
    // To'liq ekran: BARCHA platformalarda so'raladi (qaror 2026-12-22: Mac
    // Telegram Desktop ham to'liq ekranda ochilsin). tgFullscreenAllowed() eski
    // klientlarni o'zi o'tkazib yuboradi: requestFullscreen bo'lmasa jim qoladi
    // (expand() allaqachon chaqirilgan, oyna oddiy holatida ishlaydi).
    requestTgFullscreen();
    // Birinchi bo'yoqdan oldin xrom rangi: header joriy mavzuning rangida ko'rinadi
    try {
        if ((TGA.platform === 'ios' || TGA.platform === 'android') && tgVersionAtLeast(6, 1)) {
            const hdr = HEADER_BG[resolveTheme()];
            setTgHeaderColor(hdr);
        }
    }
    catch { }
    /* ---------- Xavfsiz hududlar (notch / kamera o'yig'i / Telegram tugmalari) ----------
       Telegram ikki XIL insetni alohida beradi va ular QO'SHILADI (Bot API 8.0+):
         safeAreaInset        — qurilmaning o'zi: status bar, notch, kamera o'yig'i,
                                pastdagi "home" chizig'i / navigatsiya paneli;
         contentSafeAreaInset — Telegramning o'z tugmalari (Yopish / Orqaga / ...),
                                ular safeAreaInset OSTIDAN boshlanadi.
       To'liq ekranda kontent tepadan (safe.top + content.top) pastda boshlanishi
       kerak. To'liq ekran bo'lmasa Telegram sarlavhasi webview'dan TASHQARIDA
       turadi va ikkala qiymat ham 0 keladi — ortiqcha bo'shliq qo'shilmaydi.
       Qiymatlar faqat hisobot kelmagan holatda (eski klient yoki hodisa hali
       yetib kelmagan) taxminiy zaxira bilan almashtiriladi. */
    const platform = String(TGA?.platform || '');
    const mobile = platform === 'ios' || platform === 'android';
    // requestFullscreen so'raldi, lekin fullscreenChanged hali kelmagan: birinchi
    // kadrda sarlavha Telegram tugmalari ostida chiqib, keyin sakrab tushmasin.
    // requestFullscreen endi desktopda ham so'raladi: fullscreenChanged kelmaguncha
    // desktop ham taxminiy inset bilan ishlaydi (sakrash bo'lmasin).
    let pendingFull = tgFullscreenAllowed();
    const px = (v) => Math.max(0, Math.round(Number(v) || 0));
    const applyInsets = () => {
        const st = document.documentElement.style;
        st.setProperty('--tg-extra', '0px');
        const sa = TGA.safeAreaInset;
        const cs = TGA.contentSafeAreaInset;
        const full = !!TGA.isFullscreen || pendingFull;
        if (!mobile && !full) {
            // Desktop Telegram / oddiy brauzer, ODDIY oyna: Telegram insetlari yo'q,
            // CSS tomonda env(safe-area-inset-*) o'zi ishlaydi. To'liq ekranda esa
            // desktopda ham Telegram tugmalari webview USTIDA turadi — insetlar kerak.
            st.removeProperty('--tg-csa-top');
            st.removeProperty('--tg-csa-bottom');
            st.setProperty('--hdr-title-top', '0px');
            st.setProperty('--tg-ctl-side', '0px');
            return;
        }
        let devTop = px(sa?.top), ctlTop = px(cs?.top);
        let bottom = px(sa?.bottom) + px(cs?.bottom);
        if (full && devTop + ctlTop === 0) {
            // To'liq ekran, lekin insetlar hali kelmagan: xavfsiz taxminiy qiymat
            devTop = platform === 'ios' ? 54 : 32;
            ctlTop = 46;
            if (bottom === 0)
                bottom = platform === 'ios' ? 34 : 24;
        }
        else if (full && ctlTop === 0) {
            ctlTop = 46;
        }
        if (!full) {
            devTop = px(sa?.top);
            ctlTop = px(cs?.top);
        }
        const top = devTop + ctlTop;
        st.setProperty('--tg-safe-top', `${devTop}px`);
        st.setProperty('--tg-content-safe-top', `${ctlTop}px`);
        if (top > 0)
            st.setProperty('--tg-csa-top', `${top}px`);
        else
            st.removeProperty('--tg-csa-top');
        if (bottom > 0)
            st.setProperty('--tg-csa-bottom', `${bottom}px`);
        else
            st.removeProperty('--tg-csa-bottom');
        /* Sarlavhali sahifalar: sarlavha Telegram tugmalari bilan BIR QATORDA,
           ularning o'rtasida turadi. Qator 40px, CSS yana 4px qo'shadi, shuning
           uchun markaz = devTop + ctlTop / 2 chiqadi. */
        st.setProperty('--hdr-title-top', `${Math.max(0, Math.round(devTop + (ctlTop - 48) / 2))}px`);
        /* To'liq ekranda chap/o'ngda Telegram tugmalari turadi: sarlavha matni
           ularning ostiga kirmasligi uchun yon tomondan joy qoldiriladi. */
        st.setProperty('--tg-ctl-side', full && ctlTop > 0 ? '104px' : '0px');
    };
    const onFull = () => { pendingFull = false; applyInsets(); };
    try {
        TGA.onEvent?.('fullscreenFailed', onFull);
    }
    catch { }
    try {
        TGA.onEvent?.('viewportChanged', applyInsets);
    }
    catch { }
    try {
        TGA.onEvent?.('safeAreaChanged', applyInsets);
    }
    catch { }
    try {
        TGA.onEvent?.('contentSafeAreaChanged', applyInsets);
    }
    catch { }
    try {
        TGA.onEvent?.('fullscreenChanged', onFull);
    }
    catch { }
    applyInsets();
    // Hodisa umuman kelmasa (klient to'liq ekranni jimgina rad etsa) taxminiy holatda qolib ketmasin
    setTimeout(() => { if (!TGA.isFullscreen)
        pendingFull = false; applyInsets(); }, 1500);
}
/* To'lov sahifasini ochish (Multicard checkout).
   Telegram.WebApp.openLink havolani TASHQI brauzerda ochadi: to'lovdan keyin
   mijoz mini appga emas, brauzerdagi saytga qaytib qolar edi (u yerda uning
   buyurtmalari yo'q). Shuning uchun sahifa SHU oynaning o'zida ochiladi —
   to'lov tugagach return_url mijozni mini app ichidagi Buyurtmalarga qaytaradi
   (Telegram initData sessionStorage'da saqlanadi). To'liq ekran rejimidan
   chiqiladi: to'lov sahifasi notch/Telegram tugmalari ostida qolmasin. */
export function openPayPage(url) {
    if (!/^https:\/\//i.test(url))
        return;
    try {
        if (TGA?.isFullscreen)
            TGA.exitFullscreen?.();
    }
    catch { }
    try {
        TGA?.BackButton?.hide?.();
    }
    catch { }
    window.location.assign(url);
}
export function tgUser() {
    return TGA?.initDataUnsafe?.user || null;
}
/* Server tekshiruvi uchun xom initData (X-Init-Data sarlavhasi) */
export function tgInitData() {
    return typeof TGA?.initData === 'string' && TGA.initData ? TGA.initData : null;
}
export function requestLocation() {
    return new Promise(resolve => {
        let done = false;
        const fin = (v) => { if (!done) {
            done = true;
            resolve(v);
        } };
        try {
            if (TGA?.requestLocation) {
                try {
                    TGA.requestLocation((r) => {
                        if (r && r.latitude != null && r.longitude != null)
                            fin({ lat: r.latitude, lon: r.longitude });
                        else
                            fin(null);
                    });
                }
                catch {
                    fin(null);
                }
                setTimeout(() => fin(null), 20000);
                return;
            }
        }
        catch { }
        try {
            if (navigator.geolocation?.getCurrentPosition) {
                navigator.geolocation.getCurrentPosition(p => fin({ lat: p.coords.latitude, lon: p.coords.longitude }), () => fin(null), { timeout: 12000, enableHighAccuracy: false });
                return;
            }
        }
        catch { }
        fin(null);
    });
}
export function haptic(kind = 'light') {
    // Ega qarori (2026-11-20): har qanday titrash olib tashlandi.
    // Chaqiruvlar joyida qoladi, lekin hech narsa tebranmaydi.
}
/* Real Telegram ichida ishlayapmi? (Brauzerda platforma 'unknown' va
   BackButton mock'i bor, lekin ishlamaydi — 6.0 versiyada qo'llanilmaydi.) */
export function hasNativeBack() {
    return !!TGA?.BackButton?.show && TGA?.platform !== 'unknown' && tgVersionAtLeast(6, 1);
}
