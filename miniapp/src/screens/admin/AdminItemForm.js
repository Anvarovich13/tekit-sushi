import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../../lib/store';
import { fmt } from '../../lib/money';
import { AdminTopBar, Btn, Field, Toggle, inputCls, Modal, useAdmin } from './common';
import { pImg } from '../../lib/store';
import { haptic } from '../../lib/tg';
const blank = {
    id: '', slug: '', cat: 'set', price: 0, img: '',
    t_uz: '', t_ru: '', t_en: '', d_uz: '', d_ru: '', d_en: '',
    name_uz: '', name_en: '', source: '',
    pcs: 0, weight: '', hit: false, active: true,
    kcal: '', protein: '', fat: '', carbs: '',
    sale_active: false, sale_percent: 0, sale_price: 0,
};
export default function AdminItemForm() {
    return _jsx(Body, {});
}
function Body() {
    const nav = useNavigate();
    const { t, showToast, lang } = useStore();
    const a = useAdmin();
    const { id } = useParams();
    const isNew = !id;
    const [f, setF] = React.useState({ ...blank, cat: id ? '' : 'set' });
    const [cats, setCats] = React.useState([]);
    const [busy, setBusy] = React.useState(false);
    const [loaded, setLoaded] = React.useState(!id);
    const [delOpen, setDelOpen] = React.useState(false);
    const [imgPreview, setImgPreview] = React.useState('');
    // iiko taomi: faqat til nomlari va rasm tahrirlanadi (iiko maydonlariga tegilmaydi)
    const isIiko = !isNew && f.source === 'iiko';
    const iikoImgs = Array.isArray((a.data?.items || []).find((x) => x.id === id)?.iiko_images)
        ? (a.data?.items || []).find((x) => x.id === id)?.iiko_images
        : [];
    React.useEffect(() => {
        if (!a.data)
            return;
        setCats((a.data.cats || []).filter((c) => c.active));
        if (id) {
            const it = (a.data.items || []).find((x) => x.id === id);
            if (it)
                setF({ ...blank, ...it, sale_price: it.sale_price || 0 });
            setLoaded(true);
        }
    }, [a.data, id]);
    const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const effPreview = (() => {
        if (!f.sale_active)
            return f.price;
        if (f.sale_price > 0 && f.sale_price < f.price)
            return f.sale_price;
        if (f.sale_percent > 0)
            return Math.round(f.price * (100 - f.sale_percent) / 100 / 1000) * 1000;
        return f.price;
    })();
    async function save() {
        if (busy)
            return;
        setBusy(true);
        try {
            const payload = isIiko
                ? { action: 'menu_langs', id, name_uz: f.name_uz || '', name_en: f.name_en || '', img: f.img || '' }
                : { action: isNew ? 'menu_add' : 'menu_save', ...f };
            const r = await fetch('/api/admin', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
                body: JSON.stringify(payload),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                a.refresh();
                showToast(t.aSavedA);
                haptic('success');
                nav(`/admin/menu/${f.cat}`, { replace: true });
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
    async function del() {
        setBusy(true);
        try {
            const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() }, body: JSON.stringify({ action: 'menu_del', id }) });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                a.refresh();
                showToast(t.aDeletedA);
                haptic('medium');
                nav(`/admin/menu/${f.cat}`, { replace: true });
            }
            else
                showToast(j?.error || t.orderFail);
        }
        catch {
            showToast(t.orderFail);
        }
        setBusy(false);
    }
    if (!loaded)
        return _jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aEditItem }), _jsx("div", { className: "px-4 mt-4 h-64 rounded-[20px] bg-[var(--panel)] border border-navy-line animate-pulse" })] });
    // iiko taomi: til nomlari (o'zbekcha/inglizcha) va rasm. iiko nomi, narxi
    // va qolgan maydonlari paneldan o'zgarmaydi — har sinxron iiko'dan qaytadi.
    if (isIiko)
        return (_jsxs("div", { className: "pb-32", children: [_jsx(AdminTopBar, { title: t.aEditItem, back: true }), _jsx("div", { className: "px-4 mt-4 space-y-3.5", children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 space-y-3", children: [_jsxs("div", { className: "text-[11px] font-semibold text-[var(--mut)] leading-snug", children: ["iiko nomi: ", _jsx("span", { className: "text-[var(--ink)] font-extrabold", children: f.t_uz }), ' ', "\u2014 iiko'dan kelgan ma'lumotlar bu yerda o'zgarmaydi."] }), _jsxs("div", { className: "flex gap-3", children: [_jsx("div", { className: "w-[72px] h-[72px] rounded-2xl bg-navy-soft overflow-hidden shrink-0 grid place-items-center", children: imgPreview || f.img ? _jsx("img", { src: imgPreview || pImg(f), onError: () => setImgPreview(''), alt: "", className: "w-full h-full object-cover" }) : _jsx("span", { className: "text-[22px]", children: "\uD83C\uDF63" }) }), _jsx("div", { className: "flex-1", children: _jsx(Field, { label: t.aImageF, children: iikoImgs.length > 0 ? (_jsx("div", { className: "flex gap-2 overflow-x-auto no-scrollbar py-0.5", children: iikoImgs.map((u) => (_jsx("button", { type: "button", onClick: () => { haptic(); set('img', u); setImgPreview(u); }, className: `press shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 ${f.img === u ? 'border-[var(--btn)]' : 'border-transparent'} active:scale-95 transition-all`, children: _jsx("img", { src: u, alt: "", className: "w-full h-full object-cover" }) }, u))) })) : (_jsx("div", { className: "text-[12px] font-semibold text-[var(--mut)]", children: "iiko rasm yubormagan" })) }) })] }), _jsx(Field, { label: "Nomi (o'zbekcha)", children: _jsx("input", { value: f.name_uz || '', onChange: e => set('name_uz', e.target.value), placeholder: "bo'sh: iiko nomi ko'rinadi", className: inputCls }) }), _jsx(Field, { label: "Nomi (inglizcha)", children: _jsx("input", { value: f.name_en || '', onChange: e => set('name_en', e.target.value), placeholder: "bo'sh: iiko nomi ko'rinadi", className: inputCls }) }), _jsx("div", { className: "text-[10.5px] text-[var(--mut)]", children: "Rasm ham bu yerda almashtirilsa, sinxron uni saqlab qoladi." })] }) }), _jsx("div", { className: "fixed left-0 right-0 bottom-0 z-40 bg-[var(--panel)] border-t border-navy-line px-4 pt-3", style: { paddingBottom: 'calc(12px + var(--sab))' }, children: _jsx(Btn, { onClick: save, disabled: busy, children: busy ? '…' : t.aSave }) })] }));
    return (_jsxs("div", { className: "pb-32", children: [_jsx(AdminTopBar, { title: isNew ? t.aAddItem : t.aEditItem, back: true }), _jsxs("div", { className: "px-4 mt-4 space-y-3.5", children: [_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 space-y-3", children: [_jsxs("div", { className: "flex gap-3", children: [_jsx("div", { className: "w-[72px] h-[72px] rounded-2xl bg-navy-soft overflow-hidden shrink-0 grid place-items-center", children: imgPreview || f.img ? _jsx("img", { src: imgPreview || pImg(f), onError: () => setImgPreview(''), alt: "", className: "w-full h-full object-cover" }) : _jsx("span", { className: "text-[22px]", children: "\uD83C\uDF63" }) }), _jsx("div", { className: "flex-1", children: _jsx(Field, { label: t.aImageF, children: iikoImgs.length > 0 ? (_jsx("div", { className: "flex gap-2 overflow-x-auto no-scrollbar py-0.5", children: iikoImgs.map((u) => (_jsx("button", { type: "button", onClick: () => { haptic(); set('img', u); setImgPreview(u); }, className: `press shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 ${f.img === u ? 'border-[var(--btn)]' : 'border-transparent'} active:scale-95 transition-all`, children: _jsx("img", { src: u, alt: "", className: "w-full h-full object-cover" }) }, u))) })) : (_jsx("div", { className: "text-[12px] font-semibold text-[var(--mut)]", children: "iiko rasm yubormagan" })) }) })] }), _jsxs(Field, { label: t.aNameF, children: [_jsx("input", { value: f.t_uz, onChange: e => set('t_uz', e.target.value), placeholder: "O'zbekcha", className: inputCls }), _jsx("input", { value: f.t_ru, onChange: e => set('t_ru', e.target.value), placeholder: "\u0420\u0443\u0441\u0441\u043A\u0438\u0439", className: `${inputCls} mt-2` }), _jsx("input", { value: f.t_en, onChange: e => set('t_en', e.target.value), placeholder: "English", className: `${inputCls} mt-2` })] }), _jsxs(Field, { label: t.aDescF, children: [_jsx("textarea", { value: f.d_uz, onChange: e => set('d_uz', e.target.value), rows: 2, placeholder: "O'zbekcha", className: inputCls }), _jsx("textarea", { value: f.d_ru, onChange: e => set('d_ru', e.target.value), rows: 2, placeholder: "\u0420\u0443\u0441\u0441\u043A\u0438\u0439", className: `${inputCls} mt-2` }), _jsx("textarea", { value: f.d_en, onChange: e => set('d_en', e.target.value), rows: 2, placeholder: "English", className: `${inputCls} mt-2` })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: t.aPriceF, children: _jsx("input", { value: f.price || '', onChange: e => set('price', Number(e.target.value.replace(/\D/g, '')) || 0), inputMode: "numeric", className: inputCls }) }), _jsx(Field, { label: t.aPcsF, children: _jsx("input", { value: f.pcs || '', onChange: e => set('pcs', Number(e.target.value.replace(/\D/g, '')) || 0), inputMode: "numeric", className: inputCls }) })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: t.aKcalF, children: _jsx("input", { value: f.kcal ?? '', onChange: e => set('kcal', e.target.value.replace(/\D/g, '').slice(0, 5)), inputMode: "numeric", placeholder: "\u2014", className: inputCls }) }), _jsx(Field, { label: t.aProtF, children: _jsx("input", { value: f.protein ?? '', onChange: e => set('protein', e.target.value.replace(/\D/g, '').slice(0, 3)), inputMode: "numeric", placeholder: "\u2014", className: inputCls }) })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: t.aFatF, children: _jsx("input", { value: f.fat ?? '', onChange: e => set('fat', e.target.value.replace(/\D/g, '').slice(0, 3)), inputMode: "numeric", placeholder: "\u2014", className: inputCls }) }), _jsx(Field, { label: t.aCarbF, children: _jsx("input", { value: f.carbs ?? '', onChange: e => set('carbs', e.target.value.replace(/\D/g, '').slice(0, 3)), inputMode: "numeric", placeholder: "\u2014", className: inputCls }) })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: t.aWeightF, children: _jsx("input", { value: f.weight || '', onChange: e => set('weight', e.target.value), placeholder: "320 g", className: inputCls }) }), _jsx(Field, { label: t.aCategoryF, children: _jsx("select", { value: f.cat, onChange: e => set('cat', e.target.value), className: inputCls, children: cats.map(c => _jsx("option", { value: c.slug, children: c['title_' + lang] || c.title_uz }, c.slug)) }) })] }), _jsxs("div", { className: "flex items-center justify-between bg-[var(--line)] rounded-xl px-3.5 py-2.5", children: [_jsx("span", { className: "text-[13px] font-extrabold", children: t.aHitF }), _jsx(Toggle, { on: !!f.hit, onChange: v => set('hit', v) })] }), _jsxs("div", { className: "flex items-center justify-between bg-[var(--line)] rounded-xl px-3.5 py-2.5", children: [_jsx("span", { className: "text-[13px] font-extrabold", children: t.aActiveA }), _jsx(Toggle, { on: !!f.active, onChange: v => set('active', v) })] })] }), _jsxs("div", { className: `bg-[var(--panel)] border rounded-[20px] p-4 space-y-3 ${f.sale_active ? 'border-[rgba(239,68,68,.35)]' : 'border-navy-line'}`, children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "text-[15px]", children: "\uD83D\uDD25" }), _jsxs("div", { children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: t.aSaleA }), _jsx("div", { className: "text-[10.5px] font-semibold text-[var(--mut)]", children: t.aSaleHint })] })] }), _jsx(Toggle, { on: !!f.sale_active, onChange: v => { set('sale_active', v); if (v && !f.sale_percent && !f.sale_price)
                                            set('sale_percent', 10); } })] }), f.sale_active && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: t.aSalePct, children: _jsx("input", { value: f.sale_percent || '', onChange: e => set('sale_percent', Math.min(90, Number(e.target.value.replace(/\D/g, '')) || 0)), inputMode: "numeric", className: inputCls }) }), _jsx(Field, { label: t.aSaleFixed, children: _jsx("input", { value: f.sale_price || '', onChange: e => set('sale_price', Number(e.target.value.replace(/\D/g, '')) || 0), inputMode: "numeric", placeholder: "\u2014", className: inputCls }) })] }), _jsxs("div", { className: "flex items-center gap-2 bg-[rgba(239,68,68,.12)] border border-[rgba(239,68,68,.3)] rounded-xl px-3.5 py-2.5", children: [_jsx("span", { className: "text-[12px] font-bold text-[var(--mut)] line-through", children: fmt(f.price) }), _jsxs("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "#E23B52", strokeWidth: "2.4", strokeLinecap: "round", children: [_jsx("path", { d: "M5 12h14" }), _jsx("path", { d: "m12 5 7 7-7 7" })] }), _jsxs("span", { className: "text-[15px] font-extrabold a-bad-text", children: [fmt(effPreview), " UZS"] }), f.sale_percent > 0 && _jsxs("span", { className: "ml-auto text-[11px] font-extrabold bg-red-600 text-white rounded-lg px-2 py-0.5", children: ["\u2212", f.sale_percent, "%"] })] })] }))] }), !isNew && (_jsxs("button", { onClick: () => setDelOpen(true), className: "press w-full py-3 rounded-2xl bg-[var(--panel)] border border-[rgba(239,68,68,.35)] a-bad-text text-[13.5px] font-extrabold active:scale-[.98] transition-transform", children: ["\uD83D\uDDD1 ", t.aDelete] }))] }), _jsx("div", { className: "fixed left-0 right-0 bottom-0 z-40 bg-[var(--panel)] border-t border-navy-line px-4 pt-3", style: { paddingBottom: 'calc(12px + var(--sab))' }, children: _jsx(Btn, { onClick: save, disabled: busy || !f.t_uz || !f.price, children: busy ? '…' : t.aSave }) }), _jsxs(Modal, { open: delOpen, onClose: () => setDelOpen(false), title: t.aDelete, children: [_jsxs("div", { className: "text-[13px] font-semibold text-[var(--mut3)]", children: ["\"", f.t_uz, "\" \u2014 ", t.aDeleteQ] }), _jsxs("div", { className: "mt-3 flex gap-2", children: [_jsx(Btn, { kind: "ghost", onClick: () => setDelOpen(false), children: t.aCloseX }), _jsx(Btn, { kind: "danger", disabled: busy, onClick: del, children: t.aDelete })] })] })] }));
}
