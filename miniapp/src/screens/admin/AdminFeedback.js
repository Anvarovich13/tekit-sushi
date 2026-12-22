import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { fmt } from '../../lib/money';
import { API_BASE } from '../../lib/api';
import { AdminTopBar, useAdmin } from './common';
/* Admin → Fikrlar: mijozlar yulduzcha bahosi va izohlari.
   Baholash botda, buyurtma 'done' bo'lgach so'raladi (har buyurtmaga bir marta). */
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
export default function AdminFeedback() {
    return _jsx(Body, {});
}
function Body() {
    const { t } = useStore();
    const a = useAdmin();
    const [rows, setRows] = React.useState(null);
    const [stats, setStats] = React.useState(null);
    const [err, setErr] = React.useState(false);
    const aRef = React.useRef(a);
    aRef.current = a;
    React.useEffect(() => {
        if (!a.ready)
            return;
        let dead = false;
        setErr(false);
        fetch(`${API_BASE}/api/admin?action=feedback`, { headers: aRef.current.h() })
            .then(r => (r.ok ? r.json() : null))
            .then(j => { if (dead)
            return; if (j?.ok) {
            setRows(j.feedback || []);
            setStats(j.stats || null);
        }
        else
            setErr(true); })
            .catch(() => { if (!dead)
            setErr(true); });
        return () => { dead = true; };
    }, [a.ready]);
    const fb = rows || [];
    const statRows = stats ? [[t.aFbAvg, stats.avg], [t.aFbCount, stats.n], [t.aFbFives, stats.fives], [t.aFbLows, stats.lows]] : [];
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aTabF }), _jsxs("div", { className: "px-4 mt-4 lg:max-w-[1100px]", children: [_jsx("div", { className: "bg-navy-soft rounded-[20px] px-4 py-3 text-[13px] font-semibold text-[var(--mut2)] leading-snug", children: t.aFbHint }), statRows.length > 0 && (_jsx("div", { className: "grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-2.5", children: statRows.map(([label, val], i) => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-3.5 py-3", children: [_jsx("div", { className: "text-[11px] font-bold text-[var(--mut2)] uppercase tracking-wide", children: label }), _jsx("div", { className: "text-[19px] font-extrabold leading-tight mt-0.5", children: String(val) })] }, i))) }))] }), _jsx("div", { className: "px-4 mt-3 space-y-2.5 lg:max-w-[860px]", children: !a.ready || rows === null ? [0, 1, 2].map(i => _jsx("div", { className: "h-[86px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) :
                    err ? (_jsx("div", { className: "mt-6 text-center text-[14px] font-semibold text-[var(--mut)]", children: t.orderFail })) : fb.length === 0 ? (_jsxs("div", { className: "mt-6 text-center text-[14px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.aFbEmpty, " \u2014"] })) : fb.map(f => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3.5", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsxs("div", { className: "flex items-center gap-2 min-w-0", children: [_jsxs("span", { className: "text-[15px] font-extrabold", children: ["#", f.order_id] }), _jsx("span", { className: "text-[13px] font-extrabold text-amber-500 shrink-0", "aria-label": `${f.rating}/5`, children: stars(f.rating) })] }), _jsx("span", { className: "text-[11px] font-semibold text-[var(--mut2)] whitespace-nowrap", children: new Date(f.created_at).toLocaleDateString() })] }), _jsxs("div", { className: "mt-1 text-[12px] font-semibold text-[var(--mut2)] truncate", children: [f.name || `TG ${f.tg_user_id}`, f.phone ? ` · ${f.phone}` : '', " \u00B7 ", fmt(Number(f.total) || 0), " UZS"] }), f.comment ? _jsx("div", { className: "mt-2 text-[13.5px] leading-snug", children: f.comment }) : _jsx("div", { className: "mt-2 text-[12px] font-semibold text-[var(--mut)]", children: t.aFbNoComment })] }, f.id))) })] }));
}
