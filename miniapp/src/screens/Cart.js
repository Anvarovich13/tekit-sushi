import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore, pName, pImg } from '../lib/store';
import { cartLiveText } from '../lib/i18n';
import { fmt } from '../lib/money';
import { haptic } from '../lib/tg';
import { TopBar, Qty, Empty, BigButton, IcStore, IcPlus, IcTruck, IcBin, IcBag, QtyStepper, setCartPanelOpen } from '../components/ui';
import { pickupSummary } from '../components/Fulfillment';
/* Savatdagi "qoshimcha qoshish" zonalari: faqat Souslar va Ichimliklar —
   gorizontal kichik kartochka qatorlari (menyu uslubi), ro'yxatdan keyin,
   buyurtma tugmasidan oldin. */
function ExtraChip({ x, lang, t }) {
    const { cart, add, setQty } = useStore();
    const q = cart.find((l) => l.id === x.id)?.q ?? 0;
    return (_jsxs("div", { className: "shrink-0 w-[136px] bg-[var(--panel)] border border-navy-line rounded-[16px] p-2 flex flex-col", children: [_jsx("div", { className: "relative aspect-square rounded-[12px] overflow-hidden bg-navy-soft", children: _jsx("img", { src: pImg(x) || undefined, alt: pName(x, lang), loading: "lazy", decoding: "async", className: "w-full h-full object-cover" }) }), _jsx("div", { className: "text-[12px] font-bold leading-tight line-clamp-2 mt-1.5", children: pName(x, lang) }), _jsxs("div", { className: "text-[12px] font-extrabold mt-0.5 whitespace-nowrap", children: [fmt(x.price), " ", _jsx("span", { className: "text-[9.5px] font-bold text-[var(--mut2)]", children: "UZS" })] }), q > 0 ? (_jsx("div", { className: "mt-auto pt-1.5", children: _jsx(QtyStepper, { size: "sm", full: true, q: q, min: 0, onDec: () => { setQty(x.id, q - 1); haptic(); }, onInc: () => { add(x.id); haptic('medium'); } }) })) : (_jsxs("button", { onClick: () => { add(x.id); haptic('medium'); }, className: "press mt-1.5 h-[32px] rounded-[11px] bg-[var(--btn)] text-[var(--btn-ink)] text-[12px] font-extrabold flex items-center justify-center gap-1.5 active:scale-[.98] transition-transform", children: [_jsx(IcPlus, { s: 12 }), t.cardAdd] }))] }));
}
function ExtraSection({ title, items, lang, t }) {
    if (!items.length)
        return null;
    return (_jsxs("div", { children: [_jsx("div", { className: "text-[15px] font-extrabold", children: title }), _jsx("div", { className: "mt-2 flex gap-2 overflow-x-auto no-scrollbar pb-1", children: items.map(x => _jsx(ExtraChip, { x: x, lang: lang, t: t }, x.id)) })] }));
}
export default function Cart({ variant = 'page', onCheckout }) {
    const panel = variant === 'panel';
    const { t, lang, cart, setQty, clearCart, openP, myOrders, products, cats, add, mode, pickup, ff, deliveryCfg, user, coins } = useStore();
    const nav = useNavigate();
    /* Savat sahifasiga kirganda doim tepadan boshlash. Yon panel (desktop)
       ochilganda esa sahifa o'z joyida qolishi kerak: panel mount bo'lganda
       sahifani tepaga otqazib yuborardi (scroll lock ham buni qutqara olmasdi,
       chunki bu effekt qulfdan OLDIN ishlab yuborardi). */
    React.useEffect(() => { if (panel)
        return; const el = document.scrollingElement || document.documentElement; el.scrollTop = 0; }, []);
    const lines = cart.filter(l => l.q > 0);
    const sum = lines.reduce((s, l) => s + l.q * (l.price + (l.modsPrice || 0)), 0);
    /* Sarlavhadagi son DONA hisobida: 2 dona bir mahsulot = "2 ta mahsulot"
       (avval qatorlar soni chiqardi: 2 dona = "1 ta" xato ko'rsatkichi edi). */
    const nItems = lines.reduce((s, l) => s + l.q, 0);
    /* Bepul yetkazib berish holati: navbar iconidagi halqa bilan bir xil mantiq. */
    const threshold = deliveryCfg?.threshold || 200000;
    const left = Math.max(0, threshold - sum);
    const fdPct = Math.min(1, sum / threshold);
    const fdDone = left <= 0;
    /* Yetkazib berish narxi: manzil saqlangan bo'lsa haqiqiy taklif olinadi
       (Millennium), hali yo'q bo'lsa admin sozlamasidagi standart ko'rinadi.
       Shu tarzda narx buyurtma tugmasidan oldin ham to'g'ri bo'ladi. */
    const [dFee, setDFee] = React.useState(null);
    const addrKey = mode === 'delivery' ? (user?.addr || '') : '';
    React.useEffect(() => {
        if (!addrKey) {
            setDFee(null);
            return;
        }
        let dead = false;
        const tm = setTimeout(async () => {
            try {
                const r = await fetch('/api/delivery-quote', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ subtotal: sum, address: addrKey, lat: user?.lat ?? undefined, lon: user?.lon ?? undefined }),
                });
                const j = r.ok ? await r.json() : null;
                if (!dead && j?.ok)
                    setDFee(j.free ? 0 : (Number(j.fee) || 0));
            }
            catch { /* standart qiymat qoladi */ }
        }, 300);
        return () => { dead = true; clearTimeout(tm); };
    }, [addrKey, user?.lat, user?.lon, sum >= threshold]);
    const fee = mode === 'delivery' ? (sum >= threshold ? 0 : (dFee ?? deliveryCfg?.fee ?? 0)) : 0;
    /* O'chirishda silliq yiqilish. reduced-motion bo'lsa darhol o'chadi. */
    const [leaving, setLeaving] = React.useState({});
    const remove = (id) => {
        haptic('light');
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setQty(id, 0);
            return;
        }
        setLeaving(s => ({ ...s, [id]: true }));
        window.setTimeout(() => {
            setQty(id, 0);
            setLeaving(s => { const n = { ...s }; delete n[id]; return n; });
        }, 200);
    };
    /* Qoshimchalar: savatda birinchi Souslar, keyin ichimliklar reklama qilinadi
       (ega qarori, 2026-12-08); savatdagi narsalar takrorlanmaydi. Kategoriya
       nomi uch tilda ham moslashtiriladi; topilmasa avvalgi tartib (birinchi
       ikki kategoriya) ishlaydi. */
    /* Ega qarori 2026-12-22: qo'shilgan sous/ichimlik stripdan yo'qolmaydi —
       kartochka joyida qoladi va tugma sonli bosqichga (+/−) aylanadi. Avval
       savatdagi narsalar chetlatilardi, strip bo'shashi sahifani sakratardi. */
    const extras = React.useMemo(() => {
        const act = products.filter(x => x.active !== false);
        const all = cats
            .map((c) => ({ id: c.id, title: c[lang] || c.uz || c.id, items: act.filter(x => x.cat === c.id) }))
            .filter((s) => s.items.length > 0);
        const pick = (re) => all.find((s) => re.test(String(s.title).toLowerCase()));
        const sous = pick(/sous|соус/);
        const drinks = pick(/ichimlik|напит|drink|suvlar?/);
        const ordered = [];
        for (const sec of [sous, drinks]) {
            if (sec && !ordered.some((o) => o.id === sec.id))
                ordered.push(sec);
        }
        return ordered.length ? ordered : all.slice(0, 2);
    }, [lines, products, cats, lang]);
    const hasExtras = extras.some(s => s.items.length > 0);
    /* Ega qarori 2026-12-22 (tuzatish): qo'shilgan sous/ichimlik asosiy
       ro'yxatda alohida qator sifatida KO'RSATILMAYDI. Ular pastdagi stripdagi
       kartochkada (+/− bosqich) yashaydi; jami summa va sarlavhadagi songa
       baribir kiradi (shuning uchun `lines` o'zgarmagan qoladi). */
    const extraCatIds = new Set(extras.map((s) => s.id));
    const listLines = lines.filter(l => !extraCatIds.has(l.cat));
    return (_jsxs("div", { className: panel ? 'pb-4' : 'tk-basket-tone bg-[var(--bg)] pb-[calc(194px+var(--sab))] lg:pb-28', style: panel ? undefined : { minHeight: '100dvh' }, children: [!panel && _jsx(TopBar, { title: t.tabCart, right: _jsx("div", {}) }), !panel && lines.length > 0 && (_jsxs("div", { className: "fixed inset-x-3.5 z-[39] lg:hidden flex items-center justify-between gap-3 rounded-[22px] p-2.5 pl-4 text-white", style: { bottom: 'calc(94px + var(--sab))', background: 'var(--btn)', boxShadow: '0 18px 40px -12px rgba(15,30,154,.55)' }, children: [_jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-[10.5px] font-bold leading-tight", style: { color: 'rgba(255,255,255,.72)' }, children: t.total }), _jsxs("div", { className: "text-[16px] font-extrabold tabular-nums whitespace-nowrap leading-tight", children: [fmt(sum + fee), " ", _jsx("span", { className: "text-[10px] font-bold", style: { color: 'rgba(255,255,255,.72)' }, children: "UZS" })] }), mode === 'delivery' && fdDone && (_jsx("div", { className: "text-[10px] font-bold leading-tight mt-0.5", style: { color: 'rgba(255,255,255,.82)' }, children: t.fdDone }))] }), _jsxs("button", { onClick: () => { haptic(); nav('/checkout'); }, className: "press shrink-0 h-[48px] px-5 rounded-[15px] bg-white text-[var(--btn)] text-[14.5px] font-extrabold flex items-center gap-1 active:scale-[.97] transition-transform shadow-[0_6px_16px_-6px_rgba(0,0,0,.35)]", children: [t.checkout, _jsx("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: _jsx("path", { d: "M9 6l6 6-6 6" }) })] })] })), lines.length === 0 ? (_jsx("div", { className: "px-4", children: _jsx(Empty, { icon: _jsx(IcBag, { s: 42 }), title: t.cartEmpty, sub: t.cartEmptySub, action: _jsxs("div", { className: "flex flex-col gap-2.5 w-full", children: [_jsx(BigButton, { onClick: () => { if (panel)
                                    setCartPanelOpen(false); nav('/'); }, children: t.toMenu }), myOrders[0]?.items?.length ? (_jsx("button", { onClick: () => {
                                    haptic();
                                    for (const it of myOrders[0].items) {
                                        const p = products.find(x => x.id === it.id);
                                        if (p)
                                            add(it.id, it.q);
                                    }
                                    if (panel)
                                        setCartPanelOpen(false);
                                    nav('/');
                                }, className: "press py-2.5 rounded-xl bg-navy-soft text-[var(--acc)] text-[13px] font-bold", children: t.repeatOrder })) : null] }) }) })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "px-4 mt-4 flex items-center justify-between gap-3 lg:max-w-[1240px] lg:mx-auto lg:px-0", children: [_jsxs("div", { className: "flex items-center gap-2 min-w-0 h-9 pl-3 pr-3.5 rounded-full bg-navy-soft border border-navy-line", children: [_jsx("span", { className: "w-[22px] h-[22px] shrink-0 rounded-full bg-[var(--btn)] text-white text-[11px] font-extrabold grid place-items-center", children: nItems }), _jsx("span", { className: "text-[12.5px] font-bold text-[var(--ink2)] truncate", children: cartLiveText(t, nItems) })] }), _jsxs("button", { onClick: () => { haptic('light'); clearCart(); }, className: "press shrink-0 flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[var(--panel)] border border-navy-line text-[12.5px] font-bold text-[var(--mut2)] active:text-red-500 active:border-red-300 transition-colors", children: [_jsx(IcBin, { s: 13 }), t.clearCart] })] }), _jsxs("div", { className: panel ? '' : 'lg:max-w-[1240px] lg:mx-auto lg:flex lg:gap-8 lg:items-start', children: [_jsxs("div", { className: panel ? 'px-4 mt-3 space-y-2.5' : 'px-4 mt-3 space-y-2.5 lg:flex-1 lg:min-w-0 lg:px-0', children: [listLines.map(l => (_jsxs("div", { className: `flex gap-3 bg-[var(--panel)] border border-navy-line rounded-[18px] p-2.5 ${leaving[l.id] ? 'opacity-0 scale-[.97] -translate-y-1' : ''} motion-safe:transition-[opacity,transform] duration-200`, children: [_jsx("img", { src: pImg(l) || undefined, alt: "", className: "w-[76px] h-[76px] rounded-[14px] object-cover bg-navy-soft cursor-pointer", onClick: () => { haptic(); openP(l); } }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "flex items-start gap-1.5", children: _jsx("div", { className: "text-[14.5px] font-bold line-clamp-2 flex-1", children: pName(l, lang) }) }), l.mods && l.mods.length ? (_jsx("div", { className: "text-[11.5px] font-semibold text-[var(--mut2)] mt-0.5 leading-tight", children: l.mods.map(m => {
                                                            const g = l.mods.find(x => x.group_id === m.group_id);
                                                            const grp = l.mods && (products.find(x => x.id === l.id)?.mods || []).find(g2 => g2.id === m.group_id);
                                                            const opt = grp?.options.find(o => o.id === m.option_id);
                                                            return opt ? `${opt.name}${m.q > 1 ? ` ×${m.q}` : ''}` : null;
                                                        }).filter(Boolean).join(', ') })) : (_jsxs("div", { className: "text-[12.5px] font-semibold text-[var(--mut2)] mt-0.5 truncate", children: [l.weight, l.q > 1 ? ` · ${fmt(l.price)} × ${l.q}` : ''] })), _jsxs("div", { className: "text-[14px] font-extrabold mt-1 anim-pop", children: [fmt(l.q * (l.price + (l.modsPrice || 0))), " ", _jsx("span", { className: "text-[10px] font-bold text-[var(--mut2)]", children: "UZS" })] }, l.q)] }), _jsxs("div", { className: "flex flex-col items-end justify-between gap-1", children: [_jsx("button", { onClick: () => remove(l.id), "aria-label": "remove", className: "press w-7 h-7 rounded-full grid place-items-center text-[var(--mut2)] bg-[var(--soft)] border border-[var(--line2)] active:text-red-500 active:border-red-300", children: _jsx(IcBin, { s: 14 }) }), _jsx(Qty, { small: true, min: 0, q: l.q, onInc: () => { setQty(l.id, l.q + 1); haptic(); }, onDec: () => { setQty(l.id, l.q - 1); haptic(); } })] })] }, l.id))), lines.length > 0 && coins?.can_spend && (_jsx("div", { className: "mt-4 bg-navy-soft border border-navy/20 rounded-[14px] px-3.5 py-2.5 text-[12.5px] font-semibold text-[var(--acc)] leading-snug", children: t.coinsCartHint.replace('{n}', fmt(coins.balance)) })), hasExtras && (_jsx("div", { className: "mt-6 space-y-5", children: extras.map(s => _jsx(ExtraSection, { title: s.title, items: s.items, lang: lang, t: t }, s.id)) }))] }), _jsxs("div", { className: panel ? 'px-4 mt-4' : 'lg:w-[380px] lg:shrink-0 lg:sticky lg:top-4 lg:px-4', children: [_jsxs("div", { className: panel ? 'mt-4 bg-[var(--panel)] border border-navy-line rounded-[18px] p-4' : 'mx-4 mt-4 bg-[var(--panel)] border border-navy-line rounded-[18px] p-4 lg:mx-0 lg:mt-0', children: [_jsxs("div", { className: "flex justify-between text-[13.5px] font-semibold text-[var(--mut2)]", children: [_jsx("span", { children: t.subtotal }), _jsxs("span", { children: [fmt(sum), " UZS"] })] }), mode === null ? null : mode === 'pickup' ? (_jsxs("div", { className: "flex items-center gap-2 text-[13.5px] font-semibold text-[var(--mut2)] mt-2", children: [_jsx(IcStore, { s: 15 }), _jsx("span", { className: "min-w-0 truncate", children: pickup ? pickupSummary(t, pickup, ff.branches, lang) : t.pickBranch })] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center gap-2 text-[13.5px] font-semibold text-[var(--mut2)] mt-2", children: [_jsx(IcTruck, { s: 15 }), _jsx("span", { className: "min-w-0 truncate", children: user?.addr || t.pAddress })] }), _jsxs("div", { className: "flex justify-between text-[13.5px] font-semibold text-[var(--mut2)] mt-2", children: [_jsx("span", { children: t.delivery }), _jsx("span", { className: deliveryCfg?.fee > 0 ? 'text-[var(--ink)] font-bold' : 'text-emerald-600 font-bold', children: fee > 0 ? `${fmt(fee)} UZS` : t.free })] }), _jsxs("div", { className: "mt-3", children: [_jsxs("div", { className: "flex justify-between items-baseline text-[11.5px] font-bold", children: [_jsx("span", { style: { color: fdDone ? 'var(--promo-deep)' : 'var(--mut2)' }, children: fdDone ? t.fdDone : t.fdLeft.replace('{x}', fmt(left)) }), _jsxs("span", { className: "text-[var(--mut2)]", children: [fmt(threshold), " UZS"] })] }), _jsx("div", { className: "mt-1.5 h-[5px] rounded-full bg-navy-line overflow-hidden", children: _jsx("div", { className: "h-full rounded-full motion-safe:transition-[width] duration-500", style: { width: `${Math.round(fdPct * 100)}%`, background: 'var(--promo)' } }) })] })] })), _jsx("div", { className: "h-px bg-navy-line my-3" }), _jsxs("div", { className: "flex justify-between text-[16px] font-extrabold", children: [_jsx("span", { children: t.total }), _jsxs("span", { children: [fmt(sum + fee), " UZS"] })] })] }), _jsx("div", { className: panel ? 'px-4 mt-4 flex flex-col gap-2.5' : 'px-4 mt-4 flex flex-col gap-2.5 lg:px-0', children: _jsx("div", { className: panel ? '' : 'hidden lg:block', children: _jsxs(BigButton, { onClick: () => { haptic(); if (panel && onCheckout)
                                                    onCheckout();
                                                else
                                                    nav('/checkout'); }, children: [t.checkout, " \u00B7 ", fmt(sum)] }) }) })] })] })] }))] }));
}
