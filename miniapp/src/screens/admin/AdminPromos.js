import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useStore } from '../../lib/store';
import { AdminTopBar, useAdmin } from './common';
export default function AdminPromos() {
    return _jsx(Body, {});
}
// Promokodlar endi FAQQAT iikoWeb'da boshqariladi (iiko -> Chegirmalar).
// Bu ekran faqat KO'RISH uchun: qo'shish/tahrirlash tugmalari olib tashlandi,
// iiko'dagi chegirmalar sinxronda promos jadvaliga o'z ko'chib keladi
// (api/_iiko.js -> syncPromosFromIiko).
function Body() {
    const { t } = useStore();
    const a = useAdmin();
    const promos = a.data?.promos || [];
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aTabP }), _jsx("div", { className: "px-4 mt-4", children: _jsx("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 text-[13px] font-semibold text-[var(--mut)] leading-snug", children: t.aPromoIiko }) }), _jsx("div", { className: "px-4 mt-3 space-y-2", children: !a.ready && promos.length === 0 ? [0, 1].map(i => _jsx("div", { className: "h-[64px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) :
                    promos.length === 0 ? (_jsxs("div", { className: "mt-6 text-center text-[14px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.aNoPromos, " \u2014"] })) : promos.map(p => (_jsxs("article", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] p-3.5 flex items-center gap-3", children: [_jsx("div", { className: "w-11 h-11 rounded-2xl tekit-pattern text-white grid place-items-center text-[15px] font-extrabold shadow", children: "\uD83C\uDF81" }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[14.5px] font-extrabold font-mono tracking-wider", children: p.code }), _jsxs("div", { className: "text-[12px] font-bold text-[var(--mut)]", children: ["\u2212", p.percent, "% \u00B7 ", p.active ? t.aActiveA : t.aHidden] })] })] }, p.code))) })] }));
}
