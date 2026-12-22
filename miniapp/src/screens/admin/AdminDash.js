import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { fmt } from '../../lib/money';
import { AdminTopBar, useAdmin } from './common';
import { API_BASE } from '../../lib/api';
export default function AdminDash() {
    return _jsx(Body, {});
}
function Delta({ cur, prev }) {
    const p = prev > 0 ? Math.round(((cur - prev) / prev) * 100) : cur > 0 ? 100 : 0;
    if (cur === 0 && prev === 0)
        return null;
    const up = p >= 0;
    return (_jsxs("span", { className: `text-[11px] font-extrabold px-1.5 py-0.5 rounded-md ${up ? 'a-ok' : 'a-bad'}`, children: [up ? '↑' : '↓', " ", Math.abs(p), "%"] }));
}
function Card({ title, children }) {
    return (_jsx("div", { className: "px-4 mt-3", children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: title }), _jsx("div", { className: "mt-3", children: children })] }) }));
}
function Body() {
    const { t } = useStore();
    const a = useAdmin();
    const [local, setLocal] = React.useState(null);
    const [range, setRange] = React.useState(7);
    const [err, setErr] = React.useState('');
    React.useEffect(() => {
        if (range === 7) {
            setLocal(null);
            setErr('');
            return;
        }
        if (!a.ready)
            return;
        let dead = false;
        setLocal(null);
        fetch(`${API_BASE}/api/admin?action=stats&days=${range}`, { headers: a.h() })
            .then(r => r.ok ? r.json() : null).then(j => {
            if (dead)
                return;
            if (j?.ok)
                setLocal(j);
            else
                setErr('x');
        }).catch(() => { if (!dead)
            setErr('x'); });
        return () => { dead = true; };
    }, [range, a.ready]);
    React.useEffect(() => {
        if (range !== 7 || !a.ready)
            return;
        const A = a;
        let live = true;
        const tick = () => fetch('/api/admin?action=stats&days=7', { headers: A.h() })
            .then(r => r.ok ? r.json() : null).then(j => { if (live && j?.ok)
            A.update({ stats: j }); }).catch(() => { });
        const iv = setInterval(tick, 20000);
        return () => { live = false; clearInterval(iv); };
    }, [range, a.ready]);
    const st = range === 7 ? (a.data?.stats || null) : local;
    const period = st?.period || { orders: 0, revenue: 0, nonCancelled: 0, prevOrders: 0, prevNonCancelled: 0, prevRevenue: 0 };
    const aov = period.nonCancelled > 0 ? Math.round(period.revenue / period.nonCancelled) : 0;
    const aovPrev = period.prevNonCancelled > 0 ? period.prevRevenue / period.prevNonCancelled : 0;
    const days = st?.days || [];
    const maxN = Math.max(1, ...days.map(d => d.n));
    const bars = days.slice(-14);
    const hoursMap = Array(24).fill(0);
    for (const r of st?.hours || [])
        hoursMap[r.h] = r.n;
    const maxH = Math.max(1, ...hoursMap);
    const peakH = hoursMap.indexOf(maxH);
    const dowsMap = Array(7).fill(0);
    for (const r of st?.dows || [])
        dowsMap[r.dow] = r.n;
    const maxDow = Math.max(1, ...dowsMap);
    const top = st?.topItems || [];
    const maxTop = Math.max(1, ...top.map(x => x.revenue || 0));
    const totalQty = top.reduce((m, x) => m + x.qty, 0);
    const dlv = st?.delivery || [];
    const dlvTotal = Math.max(1, dlv.reduce((m, x) => m + x.n, 0));
    const pay = st?.payment || [];
    const payTotal = Math.max(1, pay.reduce((m, x) => m + x.n, 0));
    const splitRows = [
        ...dlv.map(x => ({ label: x.k === 'pickup' ? t.pickup : t.deliveryMode, n: x.n, total: dlvTotal })),
        ...pay.map(x => ({ label: x.k === 'transfer' || x.k === 'card' ? t.cardTransfer : t.cash, n: x.n, total: payTotal })),
    ];
    const canc = st?.cancels || { n: 0, revenue: 0, reasons: [] };
    const custs = st?.customers || [];
    const promos = st?.promos || [];
    const labels = { 1: t.aToday, 7: t.aThisWeek, 30: t.aThisMonth };
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aTabD }), _jsx("div", { className: "px-4 mt-4 flex gap-2", children: [1, 7, 30].map(r => (_jsx("button", { onClick: () => setRange(r), className: `press px-4 py-2 rounded-xl text-[13px] font-extrabold transition-all ${range === r ? 'bg-[var(--btn)] text-[var(--btn-ink)] shadow-[0_6px_14px_-6px_rgba(15,30,154,.5)]' : 'bg-[var(--panel)] text-[var(--mut)] border border-navy-line'}`, children: labels[r] }, r))) }), err ? _jsxs("div", { className: "px-4 mt-6 text-center text-[13.5px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.noResults, " \u2014"] }) : !st ? (_jsxs("div", { className: "px-4 mt-4 space-y-2.5", children: [_jsx("div", { className: "h-[96px] rounded-[20px] bg-[var(--panel)] border border-navy-line animate-pulse" }), _jsx("div", { className: "grid grid-cols-2 gap-2.5", children: [0, 1, 2, 3].map(i => _jsx("div", { className: "h-[96px] rounded-[20px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) })] })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "px-4 mt-4", children: _jsxs("div", { className: "bg-navy text-white rounded-[20px] p-4 shadow-[0_10px_24px_-10px_rgba(15,30,154,.55)]", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("div", { className: "text-[12px] font-bold text-white/70", children: [t.aRevenue, " \u00B7 ", labels[range]] }), _jsx("span", { className: "text-[10px] bg-[var(--panel)]/15 rounded-md px-1.5 py-0.5 font-extrabold", children: period.prevRevenue > 0 ? `${period.revenue >= period.prevRevenue ? '↑' : '↓'} ${Math.abs(Math.round(((period.revenue - period.prevRevenue) / period.prevRevenue) * 100))}%` : '' })] }), _jsxs("div", { className: "mt-1 text-[26px] font-extrabold tracking-tight", children: [fmt(period.revenue), " ", _jsx("span", { className: "text-[13px] font-bold text-white/70", children: "UZS" })] }), _jsxs("div", { className: "mt-2.5 text-[11.5px] font-semibold text-white/80", children: [period.orders, " ", t.aOrdersN] })] }) }), _jsxs("div", { className: "px-4 mt-2.5 grid grid-cols-2 gap-2.5", children: [_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-3.5", children: [_jsx("div", { className: "text-[11.5px] font-bold text-[var(--mut)]", children: t.aOrdCount }), _jsxs("div", { className: "mt-1 flex items-end gap-1.5", children: [_jsx("div", { className: "text-[22px] font-extrabold leading-none", children: period.orders }), _jsx(Delta, { cur: period.orders, prev: period.prevOrders })] })] }), _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-3.5", children: [_jsx("div", { className: "text-[11.5px] font-bold text-[var(--mut)]", children: t.aAvgCheck }), _jsxs("div", { className: "mt-1 flex items-end gap-1.5", children: [_jsx("div", { className: "text-[22px] font-extrabold leading-none", children: aov > 0 ? fmt(aov) : '—' }), _jsx(Delta, { cur: aov, prev: aovPrev })] }), _jsx("div", { className: "mt-1 text-[10px] font-semibold text-[var(--ink3)]", children: t.aVsPrev })] }), _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-3.5", children: [_jsx("div", { className: "text-[11.5px] font-bold text-[var(--mut)]", children: t.aPendingA }), _jsx("div", { className: "mt-1 text-[22px] font-extrabold leading-none", children: st.pending })] }), _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-3.5", children: [_jsx("div", { className: "text-[11.5px] font-bold text-[var(--mut)]", children: t.aCancels }), _jsx("div", { className: "mt-1 text-[22px] font-extrabold leading-none", children: canc.n }), _jsxs("div", { className: "mt-1 text-[10px] font-semibold text-[var(--ink3)]", children: [period.orders > 0 ? Math.round((canc.n / period.orders) * 100) : 0, "% ", t.aCancelOf] })] })] }), _jsx(Card, { title: `${range} ${t.aDynKun}`, children: _jsxs("div", { className: "flex items-end gap-[5px] h-[110px]", children: [bars.length === 0 && _jsx("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: "\u2014" }), bars.map((d, i) => (_jsxs("div", { className: "flex-1 flex flex-col items-center gap-1", title: `${d.d}: ${d.n}`, children: [_jsx("div", { className: "w-full rounded-t-md a-bar transition-all", style: { height: `${Math.max(4, (d.n / maxN) * 86)}px`, opacity: 0.55 + 0.45 * (d.n / maxN) } }), _jsx("div", { className: "text-[8.5px] font-bold text-[var(--mut)] leading-none", children: d.d.slice(8, 10) })] }, d.d)))] }) }), _jsxs(Card, { title: t.aByHour, children: [_jsx("div", { className: "flex items-end gap-[3px] h-[92px]", children: hoursMap.map((n, h) => (_jsxs("div", { className: "flex-1 flex flex-col items-center gap-1", title: `${h}:00 — ${n}`, children: [_jsx("div", { className: `w-full rounded-t-md transition-all ${h === peakH ? 'a-bar' : 'a-bar-45'}`, style: { height: `${Math.max(3, (n / maxH) * 70)}px` } }), _jsx("div", { className: "text-[7.5px] font-bold text-[var(--mut)] leading-none", children: h % 3 === 0 ? h : '' })] }, h))) }), _jsx("div", { className: "mt-2 text-[11px] font-semibold text-[var(--mut)]", children: maxH > 0 ? `Peak: ${String(peakH).padStart(2, '0')}:00` : '' })] }), _jsx(Card, { title: t.aByDow, children: _jsx("div", { className: "flex items-end gap-[6px] h-[92px]", children: dowsMap.map((n, i) => (_jsxs("div", { className: "flex-1 flex flex-col items-center gap-1", title: `${t['dow' + i]}: ${n}`, children: [_jsx("div", { className: `w-full rounded-t-md transition-all ${n === maxDow && n > 0 ? 'a-bar' : 'a-bar-45'}`, style: { height: `${Math.max(3, (n / maxDow) * 70)}px` } }), _jsx("div", { className: "text-[8.5px] font-bold text-[var(--mut)] leading-none", children: t['dow' + i] })] }, i))) }) }), _jsx(Card, { title: t.aTopItems, children: top.length === 0 ? _jsxs("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.noResults, " \u2014"] }) : (_jsx("div", { className: "space-y-2.5", children: top.map((it, i) => (_jsxs("div", { children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("div", { className: `w-6 h-6 rounded-lg grid place-items-center text-[11px] font-extrabold shrink-0 ${i === 0 ? 'bg-[var(--btn)] text-[var(--btn-ink)]' : 'bg-navy-soft text-navy-ink'}`, children: i + 1 }), _jsx("div", { className: "flex-1 min-w-0 text-[13px] font-bold truncate", children: it.title || '—' }), _jsxs("div", { className: "text-[12.5px] font-extrabold whitespace-nowrap", children: [it.qty, "\u00D7"] }), _jsx("div", { className: "text-[12px] font-bold text-[var(--mut)] whitespace-nowrap", children: fmt(it.revenue) })] }), _jsx("div", { className: "mt-1 ml-[34px] h-1.5 rounded-full bg-navy-soft overflow-hidden", children: _jsx("div", { className: "h-full rounded-full a-bar-70", style: { width: `${Math.max(4, (it.revenue / maxTop) * 100)}%` } }) })] }, it.id || i))) })) }), _jsx(Card, { title: t.aSplits, children: _jsxs("div", { className: "space-y-2.5", children: [splitRows.map((r, i) => (_jsxs("div", { children: [_jsxs("div", { className: "flex items-center justify-between text-[12.5px] font-bold", children: [_jsx("span", { children: r.label }), _jsxs("span", { className: "text-[var(--mut)]", children: [r.n, " \u00B7 ", Math.round((r.n / r.total) * 100), "%"] })] }), _jsx("div", { className: "mt-1 h-1.5 rounded-full bg-navy-soft overflow-hidden", children: _jsx("div", { className: "h-full rounded-full a-bar-70", style: { width: `${Math.max(3, (r.n / r.total) * 100)}%` } }) })] }, i))), splitRows.length === 0 && _jsx("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: "\u2014" })] }) }), _jsx(Card, { title: `${t.aCancels} · ${t.aReasons}`, children: canc.n === 0 ? _jsxs("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.noResults, " \u2014"] }) : (_jsxs("div", { className: "space-y-2", children: [canc.reasons.map((r, i) => (_jsxs("div", { className: "flex items-center gap-2 text-[12.5px] font-semibold", children: [_jsx("span", { className: "w-6 h-6 rounded-lg bg-navy-soft text-navy-ink grid place-items-center text-[11px] font-extrabold shrink-0", children: r.n }), _jsx("span", { className: "flex-1 truncate", children: r.reason === '-' ? t.aNoReason : r.reason })] }, i))), canc.revenue > 0 && _jsxs("div", { className: "pt-1 text-[11.5px] font-bold text-[var(--mut)]", children: [fmt(canc.revenue), " UZS \u00B7 ", t.aCancels] })] })) }), _jsx(Card, { title: t.aCustomers, children: custs.length === 0 ? _jsxs("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.noResults, " \u2014"] }) : (_jsx("div", { className: "space-y-2.5", children: custs.map((c, i) => (_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("div", { className: "w-6 h-6 rounded-lg bg-navy-soft text-navy-ink grid place-items-center text-[11px] font-extrabold shrink-0", children: i + 1 }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13px] font-bold truncate", children: c.name || '—' }), _jsx("div", { className: "text-[10.5px] font-semibold text-[var(--mut)]", children: c.phone })] }), _jsxs("div", { className: "text-right", children: [_jsxs("div", { className: "text-[12.5px] font-extrabold", children: [c.n, "\u00D7"] }), _jsxs("div", { className: "text-[10.5px] font-bold text-[var(--mut)]", children: [fmt(c.revenue), " UZS"] })] })] }, c.phone || i))) })) }), _jsx(Card, { title: t.aPromoStats, children: promos.length === 0 ? _jsxs("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.noResults, " \u2014"] }) : (_jsx("div", { className: "space-y-2.5", children: promos.map((p, i) => (_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("div", { className: "w-6 h-6 rounded-lg bg-navy-soft text-navy-ink grid place-items-center text-[11px] font-extrabold shrink-0", children: i + 1 }), _jsx("div", { className: "flex-1 min-w-0 text-[13px] font-extrabold truncate", children: p.code }), _jsxs("div", { className: "text-[12.5px] font-bold text-[var(--mut)]", children: [p.n, " ", t.aTimes] }), _jsxs("div", { className: "text-[12px] font-extrabold", children: ["\u2212", fmt(p.discount)] })] }, p.code || i))) })) })] })), _jsx(SettingsSection, {}), _jsx(PaymentSection, {})] }));
}
/* Fulfillment sozlamalari: olib ketish jadvali va yetkazib berish ETA.
   Bo'sh maydon = sozlanmagan; ilova o'z holatida halol ko'rsatadi. */
const FF_KEYS = [
    { k: 'pickup_prep_minutes', label: 'aFulPrep' },
    { k: 'pickup_slot_minutes', label: 'aFulSlot' },
    { k: 'pickup_days_ahead', label: 'aFulDays' },
    { k: 'delivery_eta_minutes', label: 'aFulEta' },
    { k: 'delivery_free_threshold', label: 'aFulFreeSum' },
];
function SettingsSection() {
    const { t } = useStore();
    const a = useAdmin();
    const [vals, setVals] = React.useState(null);
    const [msg, setMsg] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => {
        if (!a.ready)
            return;
        let dead = false;
        fetch('/api/admin?action=settings', { headers: a.h() })
            .then(r => (r.ok ? r.json() : null))
            .then(j => { if (!dead && j?.ok)
            setVals(j.settings); })
            .catch(() => { });
        return () => { dead = true; };
    }, [a.ready]);
    async function save() {
        if (!vals || busy)
            return;
        setBusy(true);
        setMsg('');
        try {
            const r = await fetch('/api/admin', {
                method: 'POST', headers: { ...a.h(), 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'settings', settings: vals }),
            });
            const j = await r.json();
            if (j?.ok) {
                setVals(j.settings);
                setMsg(t.aFulSaved);
            }
            else
                setMsg('');
        }
        catch {
            setMsg('');
        }
        setBusy(false);
    }
    return (_jsx("div", { className: "px-4 mt-3", children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: t.aFulTitle }), _jsx("div", { className: "mt-1.5 text-[12px] font-medium text-[var(--mut)] leading-snug", children: t.aFulHint }), _jsx("div", { className: "mt-3 grid grid-cols-2 gap-2.5", children: vals && FF_KEYS.map(({ k, label }) => (_jsxs("label", { className: "block", children: [_jsx("span", { className: "block text-[11.5px] font-bold text-[var(--mut)] mb-1", children: t[label] }), _jsx("input", { inputMode: "numeric", value: vals[k] ?? '', onChange: e => setVals(v => ({ ...v, [k]: e.target.value.replace(/\D/g, '') })), className: "w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3 py-2.5 text-[14px] font-semibold outline-none focus:border-[var(--btn)]", placeholder: "\u2014" })] }, k))) }), _jsxs("div", { className: "mt-3 flex items-center gap-3", children: [_jsx("button", { onClick: save, disabled: !vals || busy, className: "press px-5 py-2.5 rounded-xl bg-[var(--btn)] text-[var(--btn-ink)] text-[13px] font-bold disabled:opacity-40", children: busy ? t.aFulSaving : t.aFulSave }), msg && _jsx("span", { className: "text-[12.5px] font-bold a-ok-text", children: msg })] })] }) }));
}
/* To'lov holati: Multicard konfiguratsiyasi faqat O'QISH uchun ko'rsatiladi.
   Kalitlar Coolify env'da saqlanadi (panel ularni o'zgartira olmaydi), sir qaytmaydi.
   Admin bu yerdan Multicard kabinetiga ro'yxatdan o'tkazish kerak bo'lgan
   callback/return URL'larni nusxalaydi. */
function PaymentSection() {
    const { t } = useStore();
    const a = useAdmin();
    const [p, setP] = React.useState(null);
    React.useEffect(() => {
        if (!a.ready)
            return;
        let dead = false;
        fetch('/api/admin?action=settings', { headers: a.h() })
            .then(r => (r.ok ? r.json() : null))
            .then(j => { if (!dead && j?.ok)
            setP(j.payment || null); })
            .catch(() => { });
        return () => { dead = true; };
    }, [a.ready]);
    // Qatorlar: matnli qiymat + url bo'lsa nusxalash tugmasi
    const rows = p ? [
        { label: t.aPayProvider, v: p.provider === 'multicard' ? 'Multicard' : p.provider === 'manual' ? t.aPayManual : p.provider },
        { label: t.aPayStatus, v: p.configured ? t.aPayOn : p.provider === 'multicard' ? t.aPayOff : t.aPayManualOn },
        { label: t.aPayApi, v: p.api_host || 'https://mesh.multicard.uz' },
        { label: t.aPayStore, v: p.store_id || '—' },
        { label: t.aPayCallback, v: p.callback_url || '—', url: true },
        { label: t.aPayReturn, v: p.return_url || '—', url: true },
    ] : [];
    function copy(v) {
        try {
            navigator.clipboard.writeText(v);
        }
        catch { }
    }
    return (_jsx("div", { className: "px-4 mt-3", children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: t.aPayTitle }), _jsx("div", { className: "mt-1.5 text-[12px] font-medium text-[var(--mut)] leading-snug", children: t.aPayHint }), _jsxs("div", { className: "mt-3 space-y-2", children: [rows.map(({ label, v, url }) => (_jsxs("div", { className: "flex items-center gap-2 text-[12.5px]", children: [_jsx("span", { className: "w-28 shrink-0 font-bold text-[var(--mut)]", children: label }), _jsx("span", { className: `flex-1 min-w-0 truncate font-semibold ${v === t.aPayOff ? 'text-amber-600' : ''}`, children: v }), url && v !== '—' && (_jsx("button", { type: "button", onClick: () => copy(v), className: "press shrink-0 text-[11.5px] font-extrabold text-[var(--acc)] px-2 py-1 rounded-lg bg-navy-soft", children: t.aPayCopy }))] }, label))), !p && _jsx("div", { className: "text-[12.5px] font-semibold text-[var(--mut)]", children: "\u2026" })] })] }) }));
}
