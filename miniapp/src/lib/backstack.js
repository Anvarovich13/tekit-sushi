import { useEffect, useRef, useState } from 'react';
let seq = 0;
const layers = [];
let pageBack = null;
function bb() {
    return window?.Telegram?.WebApp?.BackButton;
}
function versionOk() {
    const v = String(window?.Telegram?.WebApp?.version || '');
    const m = v.match(/(\d+)(?:\.(\d+))?/);
    if (!m)
        return false;
    const major = Number(m[1]);
    const minor = Number(m[2] || 0);
    return major > 6 || (major === 6 && minor >= 1);
}
function syncBB() {
    const b = bb();
    if (!b?.show || !versionOk())
        return;
    const need = layers.length > 0 || !!pageBack;
    try {
        need ? b.show() : b.hide();
    }
    catch { }
}
export function backDepth() { return layers.length; }
export function pushBackLayer(close) {
    const id = ++seq;
    layers.push({ id, close });
    const z = 80 + layers.length * 6;
    syncBB();
    return { id, z };
}
export function popBackLayer(id) {
    const i = layers.findIndex((l) => l.id === id);
    if (i >= 0)
        layers.splice(i, 1);
    syncBB();
}
/* Sahifa darajasidagi orqaga (ichki sahifalar). TopBar/AdminTopBar o'rnatadi. */
export function setPageBack(f) {
    pageBack = f;
    syncBB();
}
/* Sahifadan orqaga: ilova ichida oldingi sahifa bo'lsa tarix bo'yicha qaytadi.
   Sahifa to'g'ridan-to'g'ri ochilgan bo'lsa (havola, sahifa yangilangan,
   to'lovdan qaytish) tarixda orqaga joy yo'q — history.back() hech narsa
   qilmas yoki ilovadan chiqarib yuborar edi; bunday holatda bosh sahifaga o'tiladi.
   (React Router har yozuvga history.state.idx tartib raqamini qo'yadi.) */
export function goBackOr(fallback) {
    const idx = window.history.state?.idx;
    if (typeof idx === 'number' && idx > 0)
        window.history.back();
    else
        fallback();
}
/* Telegram barcha ro'yxatdan o'tgan handlerlarni BIR bosishda chaqiradi,
   shuning uchun butun ilovada FAQAT bitta handler bo'ladi (App ildizida). */
export function dispatchBack() {
    const top = layers[layers.length - 1];
    if (top) {
        top.close();
        return;
    }
    pageBack?.();
}
export function initBackButton() {
    const b = bb();
    if (!b?.show || !versionOk())
        return;
    try {
        b.offClick?.(dispatchBack);
        b.onClick(dispatchBack);
    }
    catch { }
}
/* Qatlam komponenti uchun hook: ochiq bo'lsa stekga yoziladi va o'z z
   qiymatini qaytaradi (0 = yopiq). close eng so'nggi renderdagi funksiya
   ishlatiladi, shuning uchun onClose prop o'zgarsa ham yangi holat turadi. */
export function useBackLayer(open, close) {
    const ref = useRef(close);
    ref.current = close;
    const [z, setZ] = useState(0);
    useEffect(() => {
        if (!open) {
            setZ(0);
            return;
        }
        const { id, z: zz } = pushBackLayer(() => ref.current());
        setZ(zz);
        return () => { popBackLayer(id); setZ(0); };
    }, [open]);
    return z;
}
