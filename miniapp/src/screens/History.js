import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../lib/store';
import { fmt } from '../lib/money';
import { TopBar, Empty } from '../components/ui';
import { statusLabel, CHIP_STYLE } from './Orders';
import { haptic } from '../lib/tg';
import RateModal, { RateBadge } from '../components/RateOrder';
export default function History({ variant = 'page', onBack }) {
    const panel = variant === 'panel';
    const { t, myOrders, refreshOrders, ordersLoaded } = useStore();
    const [rateFor, setRateFor] = React.useState(null);
    React.useEffect(() => { refreshOrders(); }, []);
    const arc = myOrders.filter((o) => ['done', 'cancelled'].includes(o.status));
    return (_jsxs("div", { className: panel ? '' : 'bg-[var(--bg)] pb-[calc(160px+var(--sab))] lg:pb-28', style: panel ? undefined : { minHeight: '100dvh' }, children: [!panel && _jsx(TopBar, { title: t.historyTitle }), !ordersLoaded ? (_jsx("div", { className: "px-4 mt-4 space-y-2.5", "aria-hidden": "true", children: [0, 1, 2].map(i => _jsx("div", { className: "skel h-[64px]" }, i)) })) : arc.length === 0 ? (_jsx("div", { className: "px-4", children: _jsx(Empty, { emoji: "\uD83D\uDDC4", title: t.noArchive, sub: t.noArchiveSub }) })) : (_jsx("div", { className: "px-4 mt-4 space-y-2.5 lg:max-w-[860px] lg:mx-auto", children: arc.map(o => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3.5 flex items-center gap-3", children: [_jsx("div", { className: `w-9 h-9 rounded-xl grid place-items-center text-[15px] shrink-0 ${o.status === 'done' ? 'bg-emerald-100' : 'bg-rose-100'}`, children: o.status === 'done' ? '✓' : '✕' }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("span", { className: "text-[13.5px] font-extrabold", children: ["#", o.oid] }), _jsx("span", { className: `text-[10.5px] font-extrabold px-2 py-0.5 rounded-full ${CHIP_STYLE[o.status]}`, children: statusLabel(o.status, t) })] }), _jsxs("div", { className: "mt-0.5 text-[11px] font-semibold text-[var(--mut2)] truncate", children: [new Date(o.at).toLocaleDateString(), " \u00B7 ", o.items.map(i => i.title).slice(0, 2).join(', '), o.items.length > 2 ? ` +${o.items.length - 2}` : ''] })] }), _jsxs("div", { className: "text-right shrink-0", children: [_jsx("span", { className: "text-[13.5px] font-extrabold whitespace-nowrap", children: fmt(o.sum - (o.coinsUsed || 0)) }), o.coinsUsed ? _jsxs("div", { className: "text-[10.5px] font-bold text-[var(--mut2)]", children: ["\u2212", fmt(o.coinsUsed), " coin"] }) : null, o.coinsEarned && o.status === 'done' ? _jsxs("div", { className: "text-[10.5px] font-bold text-emerald-600", children: ["+", fmt(o.coinsEarned), " ", t.ordCoinsEarned] }) : null, o.status === 'done' && (o.rated
                                    ? _jsx("div", { className: "mt-1", children: _jsx(RateBadge, { rating: o.myRating || 5 }) })
                                    : _jsx("button", { onClick: () => { haptic(); setRateFor(o); }, className: "press mt-1.5 h-7 px-3 rounded-full bg-[var(--btn)] text-white text-[10.5px] font-extrabold active:scale-[.97] transition-transform", children: t.rateBtn }))] })] }, o.oid))) })), _jsx(RateModal, { order: rateFor, onClose: () => setRateFor(null) })] }));
}
