import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore, pImg } from '../../lib/store';
import { fmt } from '../../lib/money';
import { AdminTopBar, Toggle, useAdmin } from './common';
import { haptic } from '../../lib/tg';
export default function AdminMenu() {
    return _jsx(Body, {});
}
function Body() {
    const nav = useNavigate();
    const { t, lang } = useStore();
    const a = useAdmin();
    const { cat: catParam } = useParams();
    const [q, setQ] = React.useState('');
    const [syncing, setSyncing] = React.useState(false);
    const [syncMsg, setSyncMsg] = React.useState('');
    const lastSync = a.data?.iikoLastSync;
    const items = a.data?.items || [];
    const cats = a.data?.cats || [];
    const catsWith = cats.filter(c => c.active || (items.filter(i => i.cat === c.slug).length > 0));
    const cur = catParam && cats.some(c => c.slug === catParam) ? catParam : catsWith[0]?.slug;
    let shown = items.filter(i => i.cat === cur);
    if (q.trim()) {
        const s = q.trim().toLowerCase();
        shown = items.filter(i => String(i.name_uz || i.t_uz || '').toLowerCase().includes(s) || String(i.slug || '').includes(s));
    }
    const countIn = (slug) => items.filter(i => i.cat === slug).length;
    async function doSync() {
        setSyncing(true);
        setSyncMsg('');
        try {
            const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() }, body: JSON.stringify({ action: 'iiko_sync' }) });
            const j = await r.json();
            if (j.ok && Array.isArray(j.results)) {
                setSyncMsg(j.results.map((x) => `${x.name}: ${x.items} ta taom, ${x.modifierOptions} ta qo'shimcha${x.note ? ' — ' + x.note : ''}`).join(' | '));
                a.refresh();
                haptic();
            }
            else
                setSyncMsg('xato: ' + (j.error || r.status));
        }
        catch {
            setSyncMsg('xato: tarmoq');
        }
        finally {
            setSyncing(false);
        }
    }
    async function toggleItem(it) {
        a.update({ items: items.map(x => x.id === it.id ? { ...x, active: !x.active } : x) });
        const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() }, body: JSON.stringify({ action: 'menu_toggle', id: it.id }) });
        if (!r.ok) {
            a.refresh();
            haptic('error');
        }
        else
            haptic();
    }
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aMenuM, right: _jsxs("div", { className: "flex gap-2", children: [_jsx("button", { onClick: doSync, disabled: syncing, className: "press h-9 rounded-full bg-[var(--panel)] border border-navy-line px-3 text-[12.5px] font-extrabold grid place-items-center active:scale-95 transition-transform disabled:opacity-50", children: syncing ? '…' : '⟳ iiko' }), _jsx("button", { onClick: () => nav('/admin/cats'), className: "press w-9 h-9 rounded-full bg-[var(--panel)] border border-navy-line grid place-items-center text-[15px] active:scale-90 transition-transform", children: "\uD83D\uDDC2" })] }) }), _jsx("div", { className: "px-4 mt-3", children: _jsx("input", { value: q, onChange: e => setQ(e.target.value), placeholder: t.aSearchI, className: "w-full bg-[var(--panel)] border border-navy-line rounded-2xl py-2.5 px-4 text-[13.5px] font-medium outline-none focus:border-[var(--btn)] placeholder:text-[var(--ink3)]" }) }), lastSync && lastSync.ok === false && (_jsx("div", { className: "mx-4 mt-3 rounded-2xl border border-amber-400/60 bg-amber-100 px-4 py-3 text-[12px] font-semibold text-amber-900", children: '\u26a0\ufe0f iiko bilan aloqa yo\'q (' + new Date(lastSync.at).toLocaleString('ru-RU') + '). Menyu eski ma\'lumotlarni ko\'rsatmoqda.' })), syncMsg && _jsx("div", { className: "mt-1 text-[11px] text-[var(--mut)] px-1", children: syncMsg }), !q.trim() && (_jsx("div", { className: "flex gap-2 px-4 mt-3 overflow-x-auto no-scrollbar", children: catsWith.map(c => (_jsxs("button", { onClick: () => nav(`/admin/menu/${c.slug}`), className: `press shrink-0 px-3.5 py-2 rounded-xl text-[12.5px] font-extrabold transition-all ${cur === c.slug ? 'bg-[var(--btn)] text-[var(--btn-ink)] shadow-[0_6px_14px_-6px_rgba(15,30,154,.5)]' : 'bg-[var(--panel)] text-[var(--mut)] border border-navy-line'}`, children: [c['title_' + lang] || c.title_uz, " \u00B7 ", countIn(c.slug), c.sale_active && c.sale_percent > 0 && _jsx("span", { className: "ml-1 text-[10px]", children: "%" })] }, c.slug))) })), !a.ready && items.length === 0 ? (_jsx("div", { className: "px-4 mt-3 space-y-2", children: [0, 1, 2, 3].map(i => _jsx("div", { className: "h-[68px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) })) : shown.length === 0 ? (_jsxs("div", { className: "px-4 mt-10 text-center text-[14px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.aNoItems, " \u2014"] })) : (_jsx("div", { className: "px-4 mt-3 space-y-2", children: shown.map(it => {
                    const onSale = it.sale_active && (it.sale_percent > 0 || (it.sale_price && it.sale_price < it.price));
                    const eff = it.sale_active && it.sale_price > 0 && it.sale_price < it.price ? it.sale_price
                        : it.sale_active && it.sale_percent > 0 ? Math.round(it.price * (100 - it.sale_percent) / 100 / 1000) * 1000
                            : it.price;
                    return (_jsxs("article", { className: `anim-up bg-[var(--panel)] border border-navy-line rounded-[18px] p-2.5 flex items-center gap-3 ${!it.active ? 'opacity-55' : ''}`, children: [_jsxs("div", { className: "flex items-center gap-3 flex-1 min-w-0 text-left", children: [_jsx("img", { src: pImg(it), alt: "", className: "w-[52px] h-[52px] rounded-xl object-cover bg-navy-soft shrink-0", loading: "lazy" }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13.5px] font-extrabold leading-snug line-clamp-1", children: it.name_uz || it.t_uz }), _jsxs("div", { className: "mt-0.5 flex items-center gap-1.5 flex-wrap", children: [_jsx("span", { className: `text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md ${it.active ? 'a-ok' : 'bg-[var(--line2)] text-[var(--mut)]'}`, children: it.active ? t.aActiveA : t.aHidden }), onSale && _jsxs("span", { className: "text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md a-bad", children: ["\uD83D\uDD25 ", t.aSaleA, it.sale_price > 0 && it.sale_price < it.price ? '' : ` −${it.sale_percent}%`] }), it.hit && _jsx("span", { className: "text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-navy-soft text-navy-ink", children: t.hit })] }), _jsxs("div", { className: "mt-0.5 text-[13px] font-extrabold", children: [fmt(eff), " ", _jsx("span", { className: "text-[10px] text-[var(--mut)]", children: "UZS" }), onSale && _jsx("span", { className: "ml-1.5 text-[11px] font-bold text-[var(--mut)] line-through", children: fmt(it.price) })] })] })] }), _jsxs("div", { className: "flex flex-col gap-1.5 items-center", children: [_jsx("button", { onClick: () => nav('/admin/item/' + it.id), "aria-label": "Tahrirlash", className: "press w-9 h-9 rounded-full bg-[var(--panel)] border border-navy-line grid place-items-center text-[13px] active:scale-90 transition-transform", children: "\u270F\uFE0F" }), _jsx(Toggle, { on: !!it.active, onChange: () => toggleItem(it) })] })] }, it.id));
                }) }))] }));
}
