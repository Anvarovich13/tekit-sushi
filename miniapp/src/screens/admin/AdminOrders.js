import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { fmt } from '../../lib/money';
import { AdminTopBar, Btn, Modal, useAdmin } from './common';
import { fmtDT, startAlertLoop, stopAlertLoop, isSoundMuted, setSoundMuted } from '../../lib/admin';
import { haptic } from '../../lib/tg';
const STATUSES = ['new', 'confirmed', 'delivering', 'done', 'cancelled'];
const ST_CLS = {
    new: 'a-warn', confirmed: 'a-info',
    delivering: 'a-indigo', done: 'a-ok', cancelled: 'a-bad',
};
const NEXT = {
    new: ['confirmed', 'cancelled'],
    confirmed: ['delivering', 'cancelled'],
    delivering: ['done', 'cancelled'],
    done: [], cancelled: [],
};
export default function AdminOrders() {
    return _jsx(Body, {});
}
function Body() {
    const { t, showToast } = useStore();
    const a = useAdmin();
    const [err, setErr] = React.useState('');
    const [filter, setFilter] = React.useState('new');
    const [q, setQ] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [cancelO, setCancelO] = React.useState(null);
    const [cancelNote, setCancelNote] = React.useState('');
    const [openId, setOpenId] = React.useState(null);
    const [cashO, setCashO] = React.useState(null);
    const [muted, setMuted] = React.useState(isSoundMuted());
    const cached = a.data?.orders || [];
    const maxIdRef = React.useRef(Math.max(0, ...cached.map((o) => Number(o.id) || 0)));
    const firstRef = React.useRef(cached.length === 0);
    const orders = a.data?.orders || [];
    const parseItems = (raw) => {
        if (Array.isArray(raw))
            return raw;
        try {
            const v = JSON.parse(String(raw || '[]'));
            return Array.isArray(v) ? v : [];
        }
        catch {
            return [];
        }
    };
    const aRef = React.useRef(a);
    aRef.current = a;
    const load = React.useCallback(async () => {
        const A = aRef.current;
        if (!A.ready)
            return;
        const myMax = maxIdRef.current;
        try {
            const r = await fetch('/api/admin?action=orders', { headers: A.h() });
            if (r.status === 401) {
                setErr('auth');
                return;
            }
            const j = await r.json();
            if (!j?.ok) {
                setErr('x');
                return;
            }
            const list = j.orders || [];
            setErr('');
            const top = list.reduce((m, o) => Math.max(m, Number(o.id) || 0), 0);
            A.update({ orders: list, risk: j.risk || {} });
            if (!list.some((o) => o.status === 'new'))
                stopAlertLoop();
            if (top > myMax) {
                if (!firstRef.current) {
                    startAlertLoop();
                    haptic('heavy');
                    showToast(t.aNewOrderA);
                }
                maxIdRef.current = top;
                firstRef.current = false;
            }
        }
        catch {
            setErr('x');
        }
    }, []);
    React.useEffect(() => {
        if (!a.ready)
            return;
        load();
        const iv = setInterval(load, 3000);
        return () => { clearInterval(iv); stopAlertLoop(); };
    }, [load, a.ready]);
    const toggleMute = () => {
        const v = !muted;
        setMuted(v);
        setSoundMuted(v);
        haptic();
        if (v)
            stopAlertLoop();
        else if (orders.some(o => o.status === 'new'))
            startAlertLoop();
    };
    async function setStatus(id, status, note) {
        setBusy(true);
        try {
            const r = await fetch('/api/admin', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
                body: JSON.stringify({ action: 'status', id, status, note }),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                a.update({ orders: (a.data?.orders || []).map(o => o.id === id ? { ...o, status, status_note: note || o.status_note, status_at: new Date().toISOString() } : o) });
                haptic('success');
            }
            else {
                showToast(j?.error || t.orderFail);
                haptic('error');
            }
        }
        catch {
            showToast(t.orderFail);
        }
        setBusy(false);
    }
    const counts = { all: orders.length };
    for (const o of orders)
        counts[o.status] = (counts[o.status] || 0) + 1;
    let shown = filter === 'all' ? orders : orders.filter(o => o.status === filter);
    if (q.trim()) {
        const s = q.trim().toLowerCase();
        shown = shown.filter(o => String(o.id).includes(s) || String(o.phone || '').toLowerCase().includes(s) || String(o.name || '').toLowerCase().includes(s));
    }
    const Chip = ({ s }) => (_jsx("span", { className: `text-[10.5px] font-extrabold px-2 py-0.5 rounded-lg whitespace-nowrap ${ST_CLS[s] || 'bg-navy-soft text-navy-ink'}`, children: t['st_' + s] }));
    const nextBtn = (o, s, compact) => s === 'cancelled' ? (_jsx(Btn, { kind: "danger", small: true, disabled: busy, onClick: () => { setCancelO(o); setCancelNote(''); }, children: t.aCancelA }, s)) : (_jsxs(Btn, { kind: s === 'confirmed' ? 'primary' : 'soft', small: true, disabled: busy, onClick: () => {
            if (s === 'confirmed' && o.payment === 'cash') {
                setCashO(o);
                return;
            }
            setStatus(o.id, s);
        }, children: [s === 'confirmed' ? t.aConfirmA : s === 'delivering' ? t.aOnWay : t.aDeliveredA, compact ? '' : ''] }, s));
    const detail = (o) => {
        const items = parseItems(o.items);
        return (_jsxs("div", { className: "grid lg:grid-cols-2 gap-5", children: [_jsx("div", { className: "space-y-1.5", children: items.map((it, i) => (_jsxs("div", { className: "flex items-center gap-2 text-[12.5px]", children: [_jsx("span", { className: "w-6 h-6 rounded-lg bg-navy-soft text-navy-ink grid place-items-center text-[11px] font-extrabold", children: it.q ?? it.qty ?? 1 }), _jsx("span", { className: "flex-1 font-semibold truncate", children: it.title || it.name || '—' }), _jsx("span", { className: "font-bold", children: fmt((Number(it.price) || 0) * (Number(it.q) || 1)) })] }, i))) }), _jsxs("div", { className: "space-y-1.5 text-[12.5px] font-medium text-[var(--mut3)]", children: [o.address && _jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83D\uDCCD" }), _jsx("span", { children: o.address })] }), o.delivery_time && _jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83D\uDD52" }), _jsx("span", { children: o.delivery_time })] }), o.note && _jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83D\uDCAC" }), _jsx("span", { children: o.note })] }), o.promo_code && _jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83C\uDF81" }), _jsxs("span", { children: [o.promo_code, " \u00B7 \u2212", fmt(o.discount || 0), " UZS"] })] }), (() => {
                            const dd = (typeof o.delivery_data === 'string'
                                ? (() => { try {
                                    return JSON.parse(o.delivery_data);
                                }
                                catch {
                                    return {};
                                } })()
                                : o.delivery_data) || {};
                            const car = [dd.car_mark, dd.car_model, dd.car_color, dd.car_gosnomer].filter(Boolean).join(' ');
                            const crew = [dd.driver_name, car].filter(Boolean).join(' · ');
                            const cc = dd.crew_coords;
                            const mapUrl = cc && cc.lat != null && cc.lon != null ? `https://maps.google.com/?q=${cc.lat},${cc.lon}` : null;
                            return (_jsxs(_Fragment, { children: [o.delivery_type !== 'pickup' && o.delivery_status && (_jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83D\uDEF5" }), _jsxs("span", { children: [o.delivery_status, o.delivery_provider && o.delivery_provider !== 'own' ? ` · ${o.delivery_provider}` : ''] })] })), crew && (_jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83D\uDE95" }), _jsxs("span", { children: [crew, dd.driver_phone ? _jsxs(_Fragment, { children: [" \u00B7 ", _jsx("a", { href: `tel:${dd.driver_phone}`, className: "underline", children: dd.driver_phone })] }) : null] })] })), mapUrl && (_jsxs("div", { className: "flex gap-1.5", children: [_jsx("span", { children: "\uD83D\uDDFA" }), _jsx("a", { href: mapUrl, target: "_blank", rel: "noreferrer", className: "underline", children: "map" })] }))] }));
                        })(), o.payment === 'online' && (_jsxs("div", { className: "text-[11.5px] font-semibold text-[var(--mut)]", children: ["To\u02BBlov holati: ", o.payment_status || 'pending', o.payment_url && o.payment_status !== 'paid' ? ' · havola mavjud' : ''] })), o.status_note && _jsx("div", { className: "text-[11.5px] font-semibold text-[var(--mut)]", children: o.status_note }), o.iiko_error && _jsxs("div", { className: "text-[11.5px] font-semibold text-red-600", children: ["iiko: ", o.iiko_error] }), o.iiko_order_id && _jsxs("div", { className: "text-[11px] font-semibold text-emerald-700", children: ["iiko \u2713 ", String(o.iiko_order_id).slice(0, 8)] })] })] }));
    };
    const bellOn = (_jsxs("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" }), _jsx("path", { d: "M10.3 21a1.94 1.94 0 0 0 3.4 0" }), _jsx("path", { d: "M2 2l20 20" })] }));
    const bellOff = (_jsxs("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" }), _jsx("path", { d: "M10.3 21a1.94 1.94 0 0 0 3.4 0" })] }));
    return (_jsxs("div", { className: "pb-28 lg:pb-10", children: [_jsx(AdminTopBar, { title: t.aTabO, right: _jsx("button", { onClick: toggleMute, "aria-label": muted ? t.aSoundOn : t.aSoundOff, title: muted ? t.aSoundOn : t.aSoundOff, className: `press w-9 h-9 rounded-xl grid place-items-center border transition-colors ${muted ? 'bg-[var(--panel)] border-navy-line text-[var(--ink3)]' : 'bg-[var(--btn)] text-[var(--btn-ink)] border-[var(--btn)] shadow-[0_6px_14px_-6px_rgba(15,30,154,.5)]'}`, children: muted ? bellOn : bellOff }) }), _jsx("div", { className: "px-4 mt-3 lg:max-w-[1200px] lg:mx-auto lg:px-8", children: _jsx("input", { value: q, onChange: e => setQ(e.target.value), placeholder: t.aSearchO, className: "w-full bg-[var(--panel)] border border-navy-line rounded-2xl py-2.5 px-4 text-[13.5px] font-medium outline-none focus:border-[var(--btn)] placeholder:text-[var(--ink3)]" }) }), _jsxs("div", { className: "flex gap-2 px-4 mt-3 overflow-x-auto no-scrollbar lg:max-w-[1200px] lg:mx-auto lg:px-8 lg:flex-wrap", children: [_jsxs("button", { onClick: () => setFilter('all'), className: `press shrink-0 px-3.5 py-2 rounded-xl text-[12.5px] font-extrabold transition-all ${filter === 'all' ? 'bg-[var(--btn)] text-[var(--btn-ink)]' : 'bg-[var(--panel)] text-[var(--mut)] border border-navy-line'}`, children: [t.all, " ", counts.all || 0] }), STATUSES.map(s => (_jsxs("button", { onClick: () => setFilter(s), className: `press shrink-0 px-3.5 py-2 rounded-xl text-[12.5px] font-extrabold transition-all ${filter === s ? 'bg-[var(--btn)] text-[var(--btn-ink)] shadow-[0_6px_14px_-6px_rgba(15,30,154,.5)]' : 'bg-[var(--panel)] text-[var(--mut)] border border-navy-line'}`, children: [t['st_' + s], " ", counts[s] || 0] }, s)))] }), err === 'auth' ? _jsx("div", { className: "px-4 mt-8 text-center text-[13.5px] font-bold a-bad-text", children: t.wrongPass }) :
                shown.length === 0 ? (_jsxs("div", { className: "px-4 mt-10 text-center text-[14px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.aNoOrdersA, " \u2014"] })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "lg:hidden px-4 mt-3 space-y-2.5", children: shown.map(o => {
                                const open = openId === o.id;
                                const nx = NEXT[o.status] || [];
                                return (_jsxs("article", { className: `anim-up bg-[var(--panel)] border rounded-[20px] overflow-hidden transition-colors ${o.status === 'new' ? 'border-[rgba(245,158,11,.45)] shadow-[0_8px_20px_-10px_rgba(180,120,0,.25)]' : 'border-navy-line'}`, children: [_jsxs("button", { onClick: () => { setOpenId(open ? null : o.id); haptic(); }, className: "w-full text-left px-4 pt-3.5 pb-3", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("span", { className: "text-[13.5px] font-extrabold", children: ["#", o.id] }), _jsx(Chip, { s: o.status }), (a.data?.risk?.[String(o.phone)] || 0) >= 2 && (_jsxs("span", { className: "text-[10px] font-extrabold px-2 py-0.5 rounded-lg a-bad", children: ["\u26A0 ", a.data.risk[String(o.phone)], " cancelled"] })), _jsx("span", { className: "flex-1" }), _jsx("span", { className: "text-[11px] font-semibold text-[var(--mut)]", children: fmtDT(o.created_at) }), _jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "var(--mut)", strokeWidth: "2.4", strokeLinecap: "round", className: `transition-transform duration-200 ${open ? 'rotate-180' : ''}`, children: _jsx("path", { d: "m6 9 6 6 6-6" }) })] }), _jsxs("div", { className: "mt-1.5 flex items-center gap-2 text-[13px] font-bold", children: [_jsx("span", { className: "truncate", children: o.name }), _jsx("span", { className: "text-[var(--mut)] font-medium", children: "\u00B7" }), _jsx("a", { href: `tel:${o.phone}`, onClick: e => e.stopPropagation(), className: "text-[var(--btn)] underline decoration-[var(--btn)] underline-offset-2 whitespace-nowrap", children: o.phone })] }), _jsxs("div", { className: "mt-1 flex items-center gap-2", children: [_jsxs("span", { className: "text-[15px] font-extrabold tracking-tight", children: [fmt(o.total), " UZS"] }), _jsxs("span", { className: "text-[11px] font-semibold text-[var(--mut)]", children: [o.delivery_type === 'pickup' ? t.pickup : t.deliveryMode, " \u00B7 ", o.payment === 'transfer' || o.payment === 'card' ? t.cardTransfer : t.cash, o.change_amount ? ` · ${t.changeLabel} ${fmt(o.change_amount)}` : ''] })] })] }), open && (_jsxs("div", { className: "px-4 pb-4 border-t border-[var(--line)] pt-3", children: [detail(o), _jsx("div", { className: "mt-3.5 flex flex-wrap gap-2", children: nx.map(s => nextBtn(o, s)) })] }))] }, o.id));
                            }) }), _jsx("div", { className: "hidden lg:block px-8 mt-4 max-w-[1200px] mx-auto", children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[22px] overflow-hidden shadow-[0_2px_14px_-8px_rgba(15,30,154,.15)]", children: [_jsxs("div", { className: "grid grid-cols-[110px_minmax(0,1.1fr)_minmax(0,1.3fr)_110px_120px_250px] gap-4 px-5 py-3 border-b border-navy-line bg-paper text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--mut)]", children: [_jsx("div", { children: t.aColNo }), _jsx("div", { children: t.aColCust }), _jsx("div", { children: t.aColItems }), _jsx("div", { className: "text-right", children: t.aColTotal }), _jsx("div", { children: t.aColStatus }), _jsx("div", { className: "text-right", children: t.aColAct })] }), shown.map(o => {
                                        const open = openId === o.id;
                                        const nx = NEXT[o.status] || [];
                                        const items = parseItems(o.items);
                                        const sum = items.slice(0, 2).map((it) => `${it.q ?? it.qty ?? 1}× ${it.title || it.name || '—'}`).join(', ') + (items.length > 2 ? ` +${items.length - 2}` : '');
                                        return (_jsxs(React.Fragment, { children: [_jsxs("div", { onClick: () => { setOpenId(open ? null : o.id); }, className: `grid grid-cols-[110px_minmax(0,1.1fr)_minmax(0,1.3fr)_110px_120px_250px] gap-4 px-5 py-3.5 border-b border-[var(--line)] items-center cursor-pointer transition-colors hover:bg-[var(--bg)] ${o.status === 'new' ? 'bg-[rgba(245,158,11,.08)]' : ''}`, children: [_jsxs("div", { children: [_jsxs("div", { className: "text-[13.5px] font-extrabold", children: ["#", o.id] }), _jsx("div", { className: "text-[10.5px] font-semibold text-[var(--mut)] mt-0.5", children: fmtDT(o.created_at) })] }), _jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-[13px] font-bold truncate", children: o.name }), _jsx("a", { href: `tel:${o.phone}`, onClick: e => e.stopPropagation(), className: "text-[11.5px] font-semibold text-[var(--btn)] underline decoration-[var(--btn)] underline-offset-2", children: o.phone }), _jsxs("div", { className: "text-[10.5px] font-semibold text-[var(--mut)] mt-0.5", children: [o.delivery_type === 'pickup' ? t.pickup : t.deliveryMode, " \u00B7 ", o.payment === 'transfer' || o.payment === 'card' ? t.cardTransfer : t.cash, o.change_amount ? ` · ${t.changeLabel} ${fmt(o.change_amount)}` : ''] })] }), _jsx("div", { className: "text-[12px] font-semibold text-[var(--mut3)] truncate", children: sum }), _jsx("div", { className: "text-right text-[14px] font-extrabold tracking-tight whitespace-nowrap", children: fmt(o.total) }), _jsxs("div", { className: "flex items-center gap-1.5", children: [_jsx(Chip, { s: o.status }), (a.data?.risk?.[String(o.phone)] || 0) >= 2 && _jsx("span", { className: "text-[10px] font-extrabold px-1.5 py-0.5 rounded-lg a-bad", children: "\u26A0" })] }), _jsxs("div", { onClick: e => e.stopPropagation(), className: "flex flex-wrap gap-2 justify-end", children: [nx.map(s => nextBtn(o, s)), !nx.length && _jsx("span", { className: "text-[11px] font-semibold text-[var(--ink3)] self-center", children: "\u2014" })] })] }), open && (_jsx("div", { className: "px-5 py-4 border-b border-[var(--line)] bg-[var(--bg)]", children: detail(o) }))] }, o.id));
                                    })] }) })] })), _jsxs(Modal, { open: !!cancelO, onClose: () => setCancelO(null), title: t.aCancelQ, children: [_jsxs("div", { className: "text-[13px] font-semibold text-[var(--mut3)]", children: ["#", cancelO?.id, " \u00B7 ", cancelO?.name] }), _jsx("textarea", { value: cancelNote, onChange: e => setCancelNote(e.target.value), rows: 2, placeholder: t.aCancelReason, className: "mt-2.5 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium outline-none focus:border-[var(--btn)]" }), _jsxs("div", { className: "mt-3 flex gap-2", children: [_jsx(Btn, { kind: "ghost", onClick: () => setCancelO(null), children: t.aCloseX }), _jsx(Btn, { kind: "danger", disabled: busy, onClick: () => { const id = cancelO.id; setCancelO(null); setStatus(id, 'cancelled', cancelNote || undefined); }, children: t.aCancelA })] })] }), _jsxs(Modal, { open: !!cashO, onClose: () => setCashO(null), title: t.aCashQ, children: [_jsxs("div", { className: "text-[13px] font-semibold text-[var(--mut3)]", children: ["#", cashO?.id, " \u00B7 ", cashO?.name, " \u00B7 ", cashO?.phone] }), _jsx("div", { className: "mt-2 a-warn-box rounded-xl px-3 py-2.5 text-[12px] font-semibold leading-snug", children: t.aCashRisk }), (a.data?.risk?.[String(cashO?.phone)] || 0) >= 1 && (_jsxs("div", { className: "mt-2 text-[12.5px] font-extrabold a-bad-text", children: ["\u26A0 ", a.data.risk[String(cashO?.phone || '')], " cancelled orders from this number"] })), cashO?.change_amount ? _jsxs("div", { className: "mt-2 text-[13px] font-bold", children: [t.changeLabel, " ", fmt(cashO.change_amount), " UZS"] }) : null, _jsxs("div", { className: "mt-3 flex gap-2", children: [_jsx(Btn, { kind: "ghost", onClick: () => setCashO(null), children: t.aCloseX }), _jsx(Btn, { kind: "primary", disabled: busy, onClick: () => { const id = cashO.id; setCashO(null); setStatus(id, 'confirmed'); }, children: t.aConfirmA })] })] })] }));
}
