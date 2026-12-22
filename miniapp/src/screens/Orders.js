import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store';
import { fmt } from '../lib/money';
import { TopBar, Empty, BigButton, IcNavOrders, IcTruck, IcStar, setOrdersPanelOpen } from '../components/ui';
import RateModal, { RateBadge } from '../components/RateOrder';
import { haptic, openPayPage } from '../lib/tg';
import { branchLabel, pickupWhenText } from '../components/Fulfillment';
const ACTIVE = ['new', 'confirmed', 'cooking', 'delivering'];
const ARCHIVE = ['done', 'cancelled'];
export function statusLabel(s, t) {
    return t[`st_${s}`] || s;
}
function payLabel(s, t) {
    if (!s)
        return '';
    return s === 'paid' ? t.payPaid : s === 'failed' ? t.payFailed : s === 'refunded' ? t.payRefunded : t.payPending;
}
function itemsWord(n, t) {
    if (n === 1)
        return t.ordItemOne || t.ordItemsN;
    const m10 = n % 10, m100 = n % 100;
    if (t.ordItemFew && t.ordItemFew !== t.ordItemOne) {
        const few = m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14);
        return few ? t.ordItemFew : t.ordItemsN;
    }
    return t.ordItemsN;
}
export const CHIP_STYLE = {
    new: 'bg-[var(--chip-new-bg)] text-[var(--chip-new)]',
    confirmed: 'bg-[var(--chip-cf-bg)] text-[var(--chip-cf)]',
    cooking: 'bg-[var(--chip-ck-bg)] text-[var(--chip-ck)]',
    delivering: 'bg-[var(--chip-dl-bg)] text-[var(--chip-dl)]',
    done: 'bg-[var(--chip-done-bg)] text-[var(--chip-done)]',
    cancelled: 'bg-[var(--chip-cx-bg)] text-[var(--chip-cx)]',
};
const STAGE = { new: 0, confirmed: 1, cooking: 1, delivering: 2, done: 3 };
const STEPS = ['new', 'confirmed', 'delivering', 'done'];
function ago(at, t) {
    const m = Math.floor((Date.now() - new Date(at).getTime()) / 60000);
    if (m < 1)
        return t.ordNow;
    if (m < 60)
        return `${m} ${t.ordMinAgo}`;
    if (m < 60 * 24)
        return `${Math.floor(m / 60)} ${t.ordHourAgo}`;
    return `${Math.floor(m / 1440)} ${t.ordDayAgo}`;
}
function Stepper({ o, t }) {
    // Olib ketishda 'delivering' bosqichi mavjud emas: yangi → tasdiqlandi → tayyor
    const steps = o.mode === 'pickup' ? ['new', 'confirmed', 'done'] : STEPS;
    const stage = o.mode === 'pickup' ? (o.status === 'done' ? 2 : o.status === 'new' ? 0 : 1) : (STAGE[o.status] ?? 0);
    return (_jsx("div", { className: "mt-3.5", children: _jsxs("div", { className: "relative flex items-center", children: [_jsx("div", { className: "absolute left-[7%] right-[7%] top-[5px] h-[3px] rounded-full bg-navy-line" }), _jsx("div", { className: "absolute left-[7%] top-[5px] h-[3px] rounded-full bg-[var(--acc)] transition-all duration-500", style: { width: `${(stage / (steps.length - 1)) * 86}%` } }), steps.map((s, i) => (_jsxs("div", { className: "relative flex-1 flex flex-col items-center gap-1.5", children: [_jsx("span", { className: `w-[13px] h-[13px] rounded-full border-[3px] transition-all duration-300 ${i < stage ? 'bg-[var(--acc)] border-[var(--acc)]' : i === stage ? 'bg-[var(--acc)] border-[var(--acc-ring)] animate-pulse' : 'bg-[var(--panel)] border-navy-line'}` }), _jsx("span", { className: `text-[8.5px] font-bold leading-none ${i <= stage ? 'text-[var(--acc)]' : 'text-[var(--mut2)]'}`, children: statusLabel(s, t) })] }, s)))] }) }));
}
export default function Orders({ variant = 'page' }) {
    const panel = variant === 'panel';
    const { t, lang, myOrders, refreshOrders, ff, ordersLoaded } = useStore();
    const nav = useNavigate();
    React.useEffect(() => {
        refreshOrders();
        const iv = setInterval(refreshOrders, 5000);
        return () => clearInterval(iv);
    }, []);
    const act = myOrders.filter(o => ACTIVE.includes(o.status));
    const arc = myOrders.filter(o => ARCHIVE.includes(o.status));
    const [view, setView] = React.useState('active');
    const [rateFor, setRateFor] = React.useState(null);
    const manual = React.useRef(false);
    /* Faollar bo'sh, arxivda buyurtma bor bo'lsa: foydalanuvchi hali tanlamagan
       bo'lsa arxivni ko'rsatamiz (bo'sh ekranda qoldirmaymiz). */
    React.useEffect(() => {
        if (manual.current || !ordersLoaded)
            return;
        const hasActive = myOrders.some(o => ACTIVE.includes(o.status));
        if (!hasActive && myOrders.some(o => ARCHIVE.includes(o.status)))
            setView('archive');
    }, [ordersLoaded, myOrders]);
    const ActiveCard = ({ o }) => {
        const shown = o.items.slice(0, 3);
        const rest = o.items.length - shown.length;
        return (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 shadow-[0_2px_10px_-6px_rgba(15,30,154,.15)]", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("span", { className: "text-[15px] font-extrabold", children: ["#", o.oid] }), _jsx("span", { className: "text-[11px] font-semibold text-[var(--mut2)]", children: ago(o.at, t) })] }), _jsxs("div", { className: "mt-1.5 flex items-center gap-2", children: [_jsxs("span", { className: `text-[11px] font-extrabold px-2.5 py-1 rounded-full ${CHIP_STYLE[o.status] || 'bg-navy-soft text-[var(--acc)]'}`, children: [o.status === 'done' ? '✓ ' : '', statusLabel(o.status, t)] }), _jsxs("span", { className: "text-[11px] font-semibold text-[var(--mut2)]", children: [o.mode === 'delivery' ? t.deliveryMode : t.pickup, " \u00B7 ", o.pay === 'cash' ? t.cash : o.pay === 'online' && o.payStatus ? payLabel(o.payStatus, t) : t.cardTransfer] })] }), o.mode === 'pickup' && (o.branch || o.when) && (_jsx("div", { className: "mt-1 text-[12px] font-semibold text-[var(--mut2)]", children: [branchLabel(t, o.branch, ff.branches, lang), o.when ? pickupWhenText(t, o.when) : t.pickAsap].filter(Boolean).join(' · ') })), o.mode === 'delivery' && o.addr && (_jsx("div", { className: "mt-1 text-[12px] font-semibold text-[var(--mut2)] truncate", children: o.addr })), _jsx(Stepper, { o: o, t: t }), _jsxs("div", { className: "mt-3.5 flex flex-wrap gap-1.5", children: [shown.map(it => (_jsxs("span", { className: "text-[11.5px] font-bold bg-navy-soft text-navy-ink px-2.5 py-1.5 rounded-lg", children: [it.q, "\u00D7 ", it.title] }, it.id))), rest > 0 && _jsxs("span", { className: "text-[11.5px] font-bold bg-[var(--panel)] border border-navy-line text-[var(--mut2)] px-2.5 py-1.5 rounded-lg", children: ["+", rest, " ", t.ordMore] })] }), _jsx("div", { className: "h-px bg-navy-line my-3" }), _jsxs("div", { className: "flex justify-between items-center", children: [_jsxs("span", { className: "text-[11.5px] font-semibold text-[var(--mut2)]", children: [o.items.length, " ", itemsWord(o.items.length, t), o.coinsUsed ? ` · −${fmt(o.coinsUsed)} coin` : ''] }), _jsxs("span", { className: "text-[16px] font-extrabold", children: [fmt(o.sum - (o.coinsUsed || 0)), " UZS"] })] }), o.coinsEarned && o.status === 'done' && (_jsxs("div", { className: "mt-1 text-right text-[11.5px] font-bold text-emerald-600", children: ["+", fmt(o.coinsEarned), " ", t.ordCoinsEarned] }))] }));
    };
    const ArchiveCard = ({ o }) => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 shadow-[0_2px_10px_-6px_rgba(15,30,154,.15)]", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("span", { className: "text-[15px] font-extrabold", children: ["#", o.oid] }), _jsxs("span", { className: `text-[11px] font-extrabold px-2.5 py-1 rounded-full ${CHIP_STYLE[o.status] || 'bg-navy-soft text-[var(--acc)]'}`, children: [o.status === 'done' ? '✓ ' : '', statusLabel(o.status, t)] })] }), _jsxs("div", { className: "mt-1.5 flex items-center gap-2 flex-wrap text-[11px] font-semibold text-[var(--mut2)]", children: [_jsxs("span", { children: [o.mode === 'delivery' ? t.deliveryMode : t.pickup, " \u00B7 ", o.pay === 'cash' ? t.cash : o.pay === 'online' && o.payStatus ? payLabel(o.payStatus, t) : t.cardTransfer] }), _jsxs("span", { children: ["\u00B7 ", ago(o.at, t)] })] }), o.pay === 'online' && o.payUrl && o.payStatus !== 'paid' && o.status !== 'cancelled' && (_jsx("button", { onClick: (e) => { e.stopPropagation(); openPayPage(o.payUrl); }, className: "press focus-ring mt-2 w-full py-2.5 rounded-xl bg-navy text-white text-[13.5px] font-extrabold active:scale-[.99] transition-transform", children: t.payNow })), o.mode === 'delivery' && o.addr && (_jsx("div", { className: "mt-1 text-[12px] font-semibold text-[var(--mut2)] truncate", children: o.addr })), _jsxs("div", { className: "mt-3.5 flex flex-wrap gap-1.5", children: [o.items.slice(0, 3).map(it => (_jsxs("span", { className: "text-[11.5px] font-bold bg-navy-soft text-navy-ink px-2.5 py-1.5 rounded-lg", children: [it.q, "\u00D7 ", it.title] }, it.id))), o.items.length > 3 && _jsxs("span", { className: "text-[11.5px] font-bold bg-[var(--panel)] border border-navy-line text-[var(--mut2)] px-2.5 py-1.5 rounded-lg", children: ["+", o.items.length - 3, " ", t.ordMore] })] }), _jsx("div", { className: "h-px bg-navy-line my-3" }), _jsxs("div", { className: "flex justify-between items-center", children: [_jsxs("span", { className: "text-[11.5px] font-semibold text-[var(--mut2)]", children: [o.items.length, " ", itemsWord(o.items.length, t), o.coinsUsed ? ` · −${fmt(o.coinsUsed)} coin` : ''] }), _jsxs("span", { className: "text-[16px] font-extrabold", children: [fmt(o.sum - (o.coinsUsed || 0)), " UZS"] })] }), o.status === 'done' && (_jsxs("div", { className: "mt-2.5 flex items-center justify-between gap-2", children: [_jsx("span", { className: "text-[11.5px] font-bold text-emerald-600", children: o.coinsEarned ? `+${fmt(o.coinsEarned)} ${t.ordCoinsEarned}` : '' }), o.rated
                        ? _jsx(RateBadge, { rating: o.myRating || 5 })
                        : (_jsxs("button", { onClick: () => { haptic(); setRateFor(o); }, className: "press h-8 shrink-0 px-4 rounded-full bg-[var(--btn)] text-white text-[12px] font-extrabold flex items-center gap-1.5 active:scale-[.97] transition-transform", children: [_jsx(IcStar, { s: 12 }), t.rateBtn] }))] }))] }));
    return (_jsxs("div", { className: panel ? 'pb-4' : 'bg-[var(--bg)] pb-[calc(160px+var(--sab))] lg:pb-28', style: panel ? undefined : { minHeight: '100dvh' }, children: [!panel && _jsx(TopBar, { title: t.tabOrders }), _jsx("div", { className: "flex justify-center px-4 mt-2.5", children: _jsx("div", { className: "bg-[var(--soft)] rounded-full p-1 flex", role: "tablist", "aria-label": t.tabOrders, children: ['active', 'archive'].map(v => (_jsxs("button", { role: "tab", "aria-selected": view === v, onClick: () => { manual.current = true; if (view !== v) {
                            haptic();
                            setView(v);
                        } }, className: `press px-5 py-2 rounded-full text-[13px] font-extrabold transition-colors ${view === v ? 'bg-navy text-white shadow-sm' : 'text-[var(--mut2)]'}`, children: [v === 'active' ? t.active : t.archive, _jsx("span", { className: "ml-1.5 tabular-nums opacity-70", children: v === 'active' ? act.length : arc.length })] }, v))) }) }), !ordersLoaded ? (_jsx("div", { className: "px-4 mt-4 space-y-2.5", "aria-hidden": "true", children: [0, 1, 2].map(i => _jsx("div", { className: "skel h-[120px]" }, i)) })) : view === 'active' ? (myOrders.length === 0 ? (_jsx("div", { className: "px-4", children: _jsx(Empty, { icon: _jsx(IcNavOrders, { s: 40 }), title: t.noOrders, sub: t.noOrdersSub, action: _jsx(BigButton, { onClick: () => { if (panel)
                            setOrdersPanelOpen(false); nav('/'); }, children: t.toMenu }) }) })) : act.length === 0 ? (_jsx("div", { className: "px-4", children: _jsx(Empty, { icon: _jsx(IcTruck, { s: 40 }), title: t.noActive, sub: arc.length > 0 ? t.ordersInProfile : t.noActiveSub, action: _jsx(BigButton, { onClick: () => { if (panel)
                            setOrdersPanelOpen(false); nav('/'); }, children: t.toMenu }) }) })) : (_jsx("div", { className: panel ? 'px-4 mt-4 space-y-3' : 'px-4 mt-4 space-y-3 anim-up lg:max-w-[1240px] lg:mx-auto lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0', children: act.map(o => _jsx(ActiveCard, { o: o }, o.oid)) }))) : arc.length === 0 ? (_jsx("div", { className: "px-4", children: _jsx(Empty, { icon: _jsx(IcNavOrders, { s: 40 }), title: t.noArchive, sub: t.noArchiveSub, action: _jsx(BigButton, { onClick: () => { if (panel)
                            setOrdersPanelOpen(false); nav('/'); }, children: t.toMenu }) }) })) : (_jsx("div", { className: panel ? 'px-4 mt-4 space-y-3' : 'px-4 mt-4 space-y-3 anim-up lg:max-w-[1240px] lg:mx-auto lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0', children: arc.map(o => _jsx(ArchiveCard, { o: o }, o.oid)) })), _jsx(RateModal, { order: rateFor, onClose: () => setRateFor(null) })] }));
}
