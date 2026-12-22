import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { AdminTopBar, Btn, Field, Toggle, inputCls, Modal, useAdmin } from './common';
import { haptic } from '../../lib/tg';
const blank = { slug: '', title_uz: '', title_ru: '', title_en: '', active: true, sale_active: false, sale_percent: 0 };
export default function AdminCats() {
    return _jsx(Body, {});
}
function Body() {
    const { t, showToast, lang } = useStore();
    const a = useAdmin();
    const [cats, setCats] = React.useState([]);
    const [counts, setCounts] = React.useState({});
    const [edit, setEdit] = React.useState(null);
    const [isNew, setIsNew] = React.useState(false);
    const [f, setF] = React.useState({ ...blank });
    const [busy, setBusy] = React.useState(false);
    const [del, setDel] = React.useState(null);
    const [moveTo, setMoveTo] = React.useState('');
    const [delBusy, setDelBusy] = React.useState(false);
    React.useEffect(() => {
        if (!a.data)
            return;
        setCats(a.data.cats || []);
        const m = {};
        for (const it of a.data.items || [])
            m[it.cat] = (m[it.cat] || 0) + 1;
        setCounts(m);
    }, [a.data]);
    const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
    function openEdit(c) { setEdit(c); setIsNew(false); setF({ ...blank, ...c }); }
    async function save() {
        setBusy(true);
        try {
            const r = await fetch('/api/admin', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
                body: JSON.stringify({ action: isNew ? 'cat_add' : 'cat_save', ...f }),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                showToast(t.aSavedA);
                haptic('success');
                setEdit(null);
                a.refresh();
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
    async function setSale(c, on, pct) {
        const r = await fetch('/api/admin', {
            method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
            body: JSON.stringify({ action: 'aksiya', mode: 'cat', slug: c.slug, sale_active: on, sale_percent: pct }),
        });
        if (r.ok) {
            haptic('success');
            a.refresh();
        }
        else {
            haptic('error');
        }
    }
    async function move(c, dir) {
        const r = await fetch('/api/admin', {
            method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
            body: JSON.stringify({ action: 'cat_sort', slug: c.slug, dir }),
        });
        if (r.ok) {
            haptic();
            a.refresh();
        }
        else {
            haptic('error');
        }
    }
    function askDelete(c) { setDel(c); setMoveTo(''); }
    const delCount = (del && (counts[del.slug] || 0)) || 0;
    async function doDelete() {
        if (!del)
            return;
        setDelBusy(true);
        try {
            const body = { action: 'cat_del', slug: del.slug };
            if (delCount > 0)
                body.move_to = moveTo;
            const r = await fetch('/api/admin', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
                body: JSON.stringify(body),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                showToast(t.aCatDelOk);
                haptic('success');
                setDel(null);
                a.refresh();
            }
            else {
                showToast(j?.error || t.orderFail);
                haptic('error');
            }
        }
        catch {
            showToast(t.orderFail);
        }
        setDelBusy(false);
    }
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aCatsM, back: true }), _jsx("div", { className: "px-4 mt-3 space-y-2", children: cats.map((c, i) => (_jsxs("article", { className: `bg-[var(--panel)] border border-navy-line rounded-[18px] p-3 flex items-center gap-2.5 ${!c.active ? 'opacity-55' : ''}`, children: [_jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[14px] font-extrabold leading-tight", children: c['title_' + lang] || c.title_uz }), _jsxs("div", { className: "mt-0.5 flex items-center gap-1.5 flex-wrap", children: [_jsxs("span", { className: "text-[11px] font-semibold text-[var(--mut)]", children: [counts[c.slug] || 0, " ", t.aCatItems] }), !c.active && _jsx("span", { className: "text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-[var(--line2)] text-[var(--mut)]", children: t.aHidden }), c.sale_active && c.sale_percent > 0 && _jsxs("span", { className: "text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md a-bad", children: ["\u2212", c.sale_percent, "%"] })] })] }), _jsxs("div", { className: "flex items-center gap-1.5 shrink-0", children: [_jsx("button", { onClick: () => move(c, 'up'), disabled: i === 0, "aria-label": "up", className: "press w-8 h-9 rounded-lg bg-navy-soft grid place-items-center active:scale-90 transition-transform disabled:opacity-35", children: _jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", style: { stroke: 'var(--btn)' }, strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M6 15l6-6 6 6" }) }) }), _jsx("button", { onClick: () => move(c, 'down'), disabled: i === cats.length - 1, "aria-label": "down", className: "press w-8 h-9 rounded-lg bg-navy-soft grid place-items-center active:scale-90 transition-transform disabled:opacity-35", children: _jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", style: { stroke: 'var(--btn)' }, strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M6 9l6 6 6-6" }) }) }), _jsx("button", { onClick: () => openEdit(c), className: "press w-9 h-9 rounded-xl bg-navy-soft grid place-items-center active:scale-90 transition-transform", children: _jsxs("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", style: { stroke: 'var(--btn)' }, strokeWidth: "2.2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M12 20h9" }), _jsx("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" })] }) }), _jsx("button", { onClick: () => askDelete(c), className: "press w-9 h-9 rounded-xl bg-[rgba(239,68,68,.12)] grid place-items-center active:scale-90 transition-transform", children: _jsxs("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "#DC2626", strokeWidth: "2.2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M3 6h18" }), _jsx("path", { d: "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" }), _jsx("path", { d: "M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6" }), _jsx("path", { d: "M10 11v6M14 11v6" })] }) })] })] }, c.slug))) }), _jsx(Modal, { open: !!del, onClose: () => setDel(null), title: t.aCatDelT, children: delCount > 0 ? (_jsxs("div", { className: "space-y-3", children: [_jsx("p", { className: "text-[13px] font-semibold text-[var(--mut3)] leading-snug", children: t.aCatMoveN }), _jsx(Field, { label: t.aCategoryF, children: _jsxs("select", { value: moveTo, onChange: e => setMoveTo(e.target.value), className: inputCls, children: [_jsx("option", { value: "", children: "\u2014" }), cats.filter(x => x.slug !== del?.slug).map(x => (_jsxs("option", { value: x.slug, children: [x['title_' + lang] || x.title_uz, " (", counts[x.slug] || 0, ")"] }, x.slug)))] }) }), _jsx("div", { className: "mt-4", children: _jsx(Btn, { onClick: doDelete, disabled: delBusy || !moveTo, children: delBusy ? '…' : t.aCatMoveBtn }) })] })) : (_jsxs("div", { children: [_jsx("p", { className: "text-[13px] font-semibold text-[var(--mut3)] leading-snug", children: t.aCatDelQ }), _jsx("div", { className: "mt-4", children: _jsx(Btn, { onClick: doDelete, disabled: delBusy, children: delBusy ? '…' : t.aDelete }) })] })) }), _jsxs(Modal, { open: !!edit, onClose: () => setEdit(null), title: isNew ? t.aAddCat : t.aEditCat, children: [_jsxs("div", { className: "space-y-3 max-h-[60dvh] overflow-y-auto pr-1", children: [_jsx(Field, { label: t.aNameF, children: _jsx("input", { value: f.title_uz, onChange: e => set('title_uz', e.target.value), placeholder: "O'zbekcha", className: inputCls }) }), _jsxs(Field, { label: t.aNameF + ' (RU / EN)', children: [_jsx("input", { value: f.title_ru, onChange: e => set('title_ru', e.target.value), placeholder: "\u0420\u0443\u0441\u0441\u043A\u0438\u0439", className: inputCls }), _jsx("input", { value: f.title_en, onChange: e => set('title_en', e.target.value), placeholder: "English", className: `${inputCls} mt-2` })] }), _jsxs("div", { className: "flex items-center justify-between bg-[var(--line)] rounded-xl px-3.5 py-2.5", children: [_jsx("span", { className: "text-[13px] font-extrabold", children: t.aActiveA }), _jsx(Toggle, { on: !!f.active, onChange: v => set('active', v) })] }), _jsxs("div", { className: `rounded-xl p-3.5 ${f.sale_active ? 'bg-[rgba(239,68,68,.12)] border border-[rgba(239,68,68,.3)]' : 'bg-[var(--line)]'}`, children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("div", { children: [_jsx("div", { className: "text-[13px] font-extrabold", children: t.aCatSale }), _jsx("div", { className: "text-[10.5px] font-semibold text-[var(--mut)]", children: t.aAppliedAll })] }), _jsx(Toggle, { on: !!f.sale_active, onChange: v => { set('sale_active', v); if (v && !f.sale_percent)
                                                    set('sale_percent', 10); } })] }), f.sale_active && (_jsx("div", { className: "mt-2.5", children: _jsx(Field, { label: t.aSalePct, children: _jsx("input", { value: f.sale_percent || '', onChange: e => set('sale_percent', Math.min(90, Number(e.target.value.replace(/\D/g, '')) || 0)), inputMode: "numeric", className: inputCls }) }) }))] })] }), _jsx("div", { className: "mt-4", children: _jsx(Btn, { onClick: save, disabled: busy || !f.title_uz, children: busy ? '…' : t.aSave }) })] })] }));
}
