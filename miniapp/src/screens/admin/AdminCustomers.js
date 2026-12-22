import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { fmt } from '../../lib/money';
import { AdminTopBar, useAdmin } from './common';
import { fmtDT } from '../../lib/admin';
import { API_BASE } from '../../lib/api';
const RANGES = [
    { d: 30, key: 'aCustMonth' },
    { d: 90, key: 'aCustQuarter' },
    { d: 365, key: 'aCustYear' },
    { d: 0, key: 'aCustAll' },
];
export default function AdminCustomers() {
    return _jsx(Body, {});
}
function Body() {
    const { t } = useStore();
    const a = useAdmin();
    const [days, setDays] = React.useState(90);
    const [q, setQ] = React.useState('');
    const [rows, setRows] = React.useState(null);
    const [err, setErr] = React.useState(false);
    const [open, setOpen] = React.useState(null);
    const [lt, setLt] = React.useState(null);
    const aRef = React.useRef(a);
    aRef.current = a;
    React.useEffect(() => {
        if (!a.ready)
            return;
        const A = aRef.current;
        let dead = false;
        setRows(null);
        setErr(false);
        fetch(`${API_BASE}/api/admin?action=customers&days=${days}`, { headers: A.h() })
            .then(r => (r.ok ? r.json() : null))
            .then(j => { if (dead)
            return; if (j?.ok)
            setRows(j.customers || []);
        else
            setErr(true); })
            .catch(() => { if (!dead)
            setErr(true); });
        return () => { dead = true; };
    }, [days, a.ready]);
    const all = rows || [];
    const search = q.trim().toLowerCase();
    const shown = search
        ? all.filter(c => (c.name || '').toLowerCase().includes(search) || String(c.phone || '').toLowerCase().includes(search))
        : all;
    React.useEffect(() => {
        if (!open) {
            setLt(null);
            return;
        }
        setLt(null);
        const A = aRef.current;
        let dead = false;
        fetch(`${API_BASE}/api/admin?action=customer_orders&phone=${encodeURIComponent(open)}`, { headers: A.h() })
            .then(r => (r.ok ? r.json() : null))
            .then(j => { if (!dead && j?.ok)
            setLt({ n: j.n || 0, revenue: j.revenue || 0, orders: j.orders || [] }); })
            .catch(() => { });
        return () => { dead = true; };
    }, [open]);
    const totalRevenue = all.reduce((s, c) => s + c.revenue, 0);
    const repeat = all.filter(c => c.n > 1).length;
    return (_jsxs("div", { className: "pb-28 lg:pb-10", children: [_jsx(AdminTopBar, { title: t.aCustTitle }), _jsxs("div", { className: "px-4 mt-3", children: [_jsx("div", { className: "text-[12px] font-medium text-[var(--mut)] leading-snug", children: t.aCustHint }), _jsx("div", { className: "mt-3 flex flex-wrap gap-2", children: RANGES.map(r => (_jsx("button", { onClick: () => setDays(r.d), className: `press px-3.5 py-2 rounded-xl text-[12.5px] font-extrabold border ${days === r.d ? 'bg-[var(--chip-on)] text-[var(--chip-on-ink)] border-transparent' : 'bg-[var(--panel)] text-navy-ink border-navy-line'}`, children: r.d === 0 ? t.aCustAll : r.d === 30 ? t.aCustMonth : r.d === 90 ? t.aCustQuarter : t.aCustYear }, r.d))) }), _jsxs("div", { className: "mt-3 grid grid-cols-3 gap-2.5", children: [_jsx(Tile, { label: t.aCustTitle, value: String(all.length) }), _jsx(Tile, { label: t.aCustRepeat, value: String(repeat) }), _jsx(Tile, { label: t.aCustRevenue, value: fmt(totalRevenue) })] }), _jsx("input", { value: q, onChange: e => setQ(e.target.value), placeholder: t.aCustSearch, className: "mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium outline-none focus:border-[var(--btn)]" })] }), rows === null && !err && (_jsx("div", { className: "px-4 mt-6 text-center text-[13px] font-semibold text-[var(--mut3)]", children: t.aCustLoading })), err && _jsx("div", { className: "px-4 mt-6 text-center text-[13px] font-bold a-bad-text", children: t.aCustErr }), rows !== null && shown.length === 0 && (_jsx("div", { className: "px-4 mt-6 text-center text-[13px] font-semibold text-[var(--mut3)]", children: t.aCustEmpty })), _jsx("div", { className: "px-4 mt-3 space-y-2", children: shown.map((c, i) => {
                    const isOpen = open === c.phone;
                    return (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] overflow-hidden", children: [_jsxs("button", { onClick: () => setOpen(isOpen ? null : c.phone), className: "w-full text-left px-4 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { className: "w-9 h-9 rounded-xl bg-navy-soft text-navy-ink grid place-items-center text-[13px] font-extrabold shrink-0", children: (c.name || '?').trim().charAt(0).toUpperCase() || '?' }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[14px] font-extrabold truncate", children: c.name || c.phone }), _jsx("a", { href: `tel:${c.phone}`, onClick: e => e.stopPropagation(), className: "text-[12px] font-semibold text-[var(--mut)] underline-offset-2 hover:underline", children: c.phone })] }), _jsxs("div", { className: "text-right shrink-0", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: fmt(c.revenue) }), _jsxs("div", { className: "text-[11px] font-bold text-[var(--mut)]", children: [c.n, " ", t.aCustOrdersN] })] })] }), !!c.cancels && (_jsxs("div", { className: "mt-2 text-[11px] font-bold a-bad-text", children: [t.aCustCancels, ": ", c.cancels] }))] }), isOpen && (_jsxs("div", { className: "border-t border-navy-line px-4 py-3 space-y-2", children: [_jsxs("div", { className: "flex justify-between text-[11.5px] font-bold text-[var(--mut)]", children: [_jsx("span", { children: t.aCustFirst }), _jsx("span", { children: fmtDT(c.first_at) })] }), _jsxs("div", { className: "flex justify-between text-[11.5px] font-bold text-[var(--mut)]", children: [_jsx("span", { children: t.aCustLast }), _jsx("span", { children: fmtDT(c.last_at) })] }), _jsxs("div", { className: "flex justify-between text-[11.5px] font-extrabold", children: [_jsx("span", { children: t.aCustLifetime }), _jsx("span", { children: lt ? `${lt.n} ${t.aCustOrdersN} · ${fmt(lt.revenue)}` : '…' })] }), lt && lt.orders.length > 0 ? (_jsx("div", { className: "mt-1 space-y-2", children: lt.orders.slice(0, 20).map((o) => (_jsxs("div", { className: "rounded-xl bg-navy-soft/40 px-3 py-2", children: [_jsxs("div", { className: "flex items-center gap-2 text-[12.5px]", children: [_jsxs("span", { className: "font-extrabold text-[var(--mut)] shrink-0", children: ["#", o.id] }), _jsx("span", { className: "text-[var(--mut)] shrink-0", children: fmtDT(o.created_at) }), _jsx("span", { className: "flex-1" }), _jsx("span", { className: "font-extrabold", children: fmt(o.total) }), _jsx("span", { className: `text-[10.5px] font-extrabold px-2 py-0.5 rounded-lg ${o.status === 'cancelled' ? 'a-bad' : o.status === 'new' ? 'a-warn' : 'a-ok'}`, children: t['st_' + o.status] })] }), !!o.items_text && _jsx("div", { className: "mt-1 text-[11.5px] font-medium text-[var(--mut)] leading-snug", children: o.items_text })] }, o.id))) })) : (_jsx("div", { className: "text-[12px] font-semibold text-[var(--mut3)]", children: t.aCustNoOrders }))] }))] }, c.phone || i));
                }) })] }));
}
function Tile({ label, value }) {
    return (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] p-3.5", children: [_jsx("div", { className: "text-[11px] font-bold uppercase tracking-wide text-[var(--mut)] truncate", children: label }), _jsx("div", { className: "mt-1 text-[17px] font-extrabold tracking-tight leading-none", children: value })] }));
}
