import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { fmt } from '../../lib/money';
import { API_BASE } from '../../lib/api';
import { AdminTopBar, Btn, Field, inputCls, useAdmin } from './common';
import { haptic } from '../../lib/tg';
/* Admin → Coinlar: balanslar, harakatlar tarixi va qo'l bilan berish/yechish.
   Coin = buyurtma summasining 1,5% (1 coin = 1 so'm), 20 000 dan oshsa ishlatiladi. */
const kindColor = (k) => (k === 'earn' ? 'text-emerald-600' : k === 'refund' ? 'text-emerald-600' : k === 'admin' ? 'text-[var(--acc)]' : 'text-rose-500');
export default function AdminCoins() {
    return _jsx(Body, {});
}
function Body() {
    const { t, showToast } = useStore();
    const a = useAdmin();
    const [users, setUsers] = React.useState(null);
    const [txs, setTxs] = React.useState([]);
    const [stats, setStats] = React.useState(null);
    const [q, setQ] = React.useState('');
    const [tgId, setTgId] = React.useState('');
    const [amt, setAmt] = React.useState('');
    const [note, setNote] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const aRef = React.useRef(a);
    aRef.current = a;
    React.useEffect(() => {
        if (!a.ready)
            return;
        let dead = false;
        fetch(`${API_BASE}/api/admin?action=coins`, { headers: aRef.current.h() })
            .then(r => (r.ok ? r.json() : null))
            .then(j => { if (dead)
            return; if (j?.ok) {
            setUsers(j.users || []);
            setTxs(j.txs || []);
            setStats(j.stats || null);
        } })
            .catch(() => { });
        return () => { dead = true; };
    }, [a.ready]);
    async function adjust() {
        const v = Number(String(amt).trim().replace('−', '-'));
        if (busy || !tgId.trim() || !v)
            return;
        setBusy(true);
        try {
            const r = await fetch('/api/admin', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
                body: JSON.stringify({ action: 'coins_adjust', tg_id: tgId.trim(), amount: v, note: note.trim() || null }),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                showToast(t.aCoinsSaved);
                haptic('success');
                setTgId('');
                setAmt('');
                setNote('');
                const fr = await fetch(`${API_BASE}/api/admin?action=coins`, { headers: aRef.current.h() }).then(x => (x.ok ? x.json() : null)).catch(() => null);
                if (fr?.ok) {
                    setUsers(fr.users || []);
                    setTxs(fr.txs || []);
                    setStats(fr.stats || null);
                }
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
    const search = q.trim().toLowerCase();
    const shownUsers = (users || []).filter(u => !search || String(u.name || '').toLowerCase().includes(search) || String(u.username || '').toLowerCase().includes(search) || String(u.tg_id).includes(search));
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aTabCoins }), _jsxs("div", { className: "px-4 mt-4 lg:max-w-[1100px]", children: [_jsx("div", { className: "bg-navy-soft rounded-[20px] px-4 py-3 text-[13px] font-semibold text-[var(--mut2)] leading-snug", children: t.aCoinsHint }), stats && (_jsx("div", { className: "grid grid-cols-3 gap-2.5 mt-2.5", children: [[t.aCoinsEarned, stats.earned], [t.aCoinsSpent, stats.spent], [t.aCoinsOut, stats.outstanding]].map(([label, val], i) => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-3.5 py-3", children: [_jsx("div", { className: "text-[11px] font-bold text-[var(--mut2)] uppercase tracking-wide", children: label }), _jsx("div", { className: "text-[19px] font-extrabold leading-tight mt-0.5", children: fmt(Number(val) || 0) })] }, i))) })), _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 mt-2.5", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: t.aCoinsAdjust }), _jsxs("div", { className: "grid grid-cols-1 sm:grid-cols-[1fr_170px_1fr_auto] items-end gap-2.5 mt-2.5", children: [_jsx(Field, { label: t.aCoinsTgId, children: _jsx("input", { value: tgId, onChange: e => setTgId(e.target.value.replace(/\D/g, '')), inputMode: "numeric", className: inputCls }) }), _jsx(Field, { label: t.aCoinsAmount, children: _jsx("input", { value: amt, onChange: e => setAmt(e.target.value.replace(/[^\d−-]/g, '')), inputMode: "numeric", className: `${inputCls} text-center` }) }), _jsx(Field, { label: t.aCoinsNote, children: _jsx("input", { value: note, onChange: e => setNote(e.target.value), className: inputCls }) }), _jsx("div", { className: "flex items-end", children: _jsx(Btn, { onClick: adjust, disabled: busy || !tgId.trim() || !Number(String(amt).trim().replace('−', '-')), children: t.aCoinsApply }) })] })] })] }), _jsx("div", { className: "px-4 mt-3 lg:max-w-[1100px]", children: _jsx("input", { value: q, onChange: e => setQ(e.target.value), placeholder: t.search, className: `${inputCls} mb-2.5` }) }), _jsxs("div", { className: "px-4 mt-2 lg:max-w-[1100px] space-y-2", children: [_jsx("div", { className: "text-[13px] font-extrabold text-[var(--mut2)] uppercase tracking-wide", children: t.aCoinsUsers }), users === null ? [0, 1, 2].map(i => _jsx("div", { className: "h-[58px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) :
                        shownUsers.length === 0 ? (_jsxs("div", { className: "mt-4 text-center text-[14px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.aCoinsEmpty, " \u2014"] })) : shownUsers.map(u => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3 flex items-center justify-between gap-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-[13.5px] font-extrabold truncate", children: u.name || u.username || `TG ${u.tg_id}` }), _jsxs("div", { className: "text-[11px] font-semibold text-[var(--mut2)]", children: ["TG ", u.tg_id, " \u00B7 ", u.orders_done, " ", t.aCoinsDone] })] }), _jsxs("div", { className: "text-[16px] font-extrabold whitespace-nowrap", children: [fmt(Number(u.coins_balance) || 0), " ", _jsx("span", { className: "text-[11px] font-bold text-[var(--mut2)]", children: "coin" })] })] }, u.tg_id)))] }), txs.length > 0 && (_jsxs("div", { className: "px-4 mt-4 lg:max-w-[1100px] space-y-2", children: [_jsx("div", { className: "text-[13px] font-extrabold text-[var(--mut2)] uppercase tracking-wide", children: t.aCoinsTx }), txs.map(x => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[16px] px-4 py-2.5 flex items-center justify-between gap-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "text-[12.5px] font-bold truncate", children: [x.name || `TG ${x.tg_user_id}`, x.order_id ? ` · #${x.order_id}` : '', x.note ? ` · ${x.note}` : ''] }), _jsxs("div", { className: "text-[10.5px] font-semibold text-[var(--mut2)]", children: [t['coinsKind_' + x.kind] || x.kind, " \u00B7 ", new Date(x.created_at).toLocaleDateString()] })] }), _jsxs("div", { className: `text-[14px] font-extrabold whitespace-nowrap ${Number(x.amount) >= 0 ? 'text-emerald-600' : 'text-rose-500'}`, children: [Number(x.amount) >= 0 ? '+' : '−', fmt(Math.abs(Number(x.amount)))] })] }, x.id)))] }))] }));
}
