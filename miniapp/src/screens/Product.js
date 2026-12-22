import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore, pName, pImg, pDesc } from '../lib/store';
import { fmt, fmtWeight } from '../lib/money';
import { haptic } from '../lib/tg';
import { TopBar, Qty, IcScale, IcSauce, NutritionPanel, IcMinus, IcPlus } from '../components/ui';
export default function Product() {
    const { id } = useParams();
    const { products, lang, t, add, setQty, cart } = useStore();
    const nav = useNavigate();
    const p = products.find(x => x.id === id);
    const [q, setQ] = React.useState(1);
    const [mods, setMods] = React.useState({});
    const pId = p?.id;
    React.useEffect(() => {
        const prod = products.find(x => x.id === pId);
        if (!prod)
            return;
        const init = {};
        for (const g of (prod.mods || [])) {
            if (g.min > 0) {
                init[g.id] = {};
                for (const o of g.options)
                    if (o.default)
                        init[g.id][o.id] = (init[g.id][o.id] || 0) + 1;
                if (!Object.keys(init[g.id]).length && g.options[0])
                    init[g.id][g.options[0].id] = 1;
            }
        }
        setMods(init);
    }, [pId]);
    const sauces = products.filter(x => x.cat === 'sous' && x.id !== id && x.active !== false);
    const qtyOf = (sid) => cart.find(l => l.id === sid)?.q || 0;
    if (!p)
        return _jsx("div", { className: "pb-28", children: _jsx(TopBar, { title: "\u2026" }) });
    const modQ = (gid, oid) => mods[gid]?.[oid] || 0;
    const groupQ = (gid) => Object.values(mods[gid] || {}).reduce((a, b) => a + b, 0);
    const modsPrice = (p.mods || []).reduce((sum, g) => sum + g.options.reduce((s, o) => s + modQ(g.id, o.id) * o.price, 0), 0);
    const missingGroups = (p.mods || []).filter(g => g.min > 0 && groupQ(g.id) < g.min);
    const modsPayload = () => {
        const out = [];
        for (const g of (p.mods || []))
            for (const o of g.options) {
                const qm = modQ(g.id, o.id);
                if (qm > 0)
                    out.push({ group_id: g.id, option_id: o.id, q: qm });
            }
        return out;
    };
    const hasKbju = [p.kcal, p.protein, p.fat, p.carbs].some(v => v != null && v > 0);
    return (_jsxs("div", { className: "pb-32", children: [_jsx(TopBar, { title: pName(p, lang) }), _jsxs("div", { className: "lg:max-w-[1240px] lg:mx-auto lg:grid lg:grid-cols-2 lg:gap-10 lg:items-start lg:px-8 lg:pt-6", children: [_jsxs("div", { className: "relative lg:rounded-[26px] lg:overflow-hidden", children: [_jsx("img", { src: pImg(p) || undefined, alt: pName(p, lang), className: "w-full aspect-square object-cover bg-navy-soft" }), p.pcs ? _jsxs("span", { className: "absolute bottom-3 left-4 bg-[var(--panel)] border border-navy-line text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg shadow-sm", children: [p.pcs, " ", t.pcs] }) : null] }), _jsxs("div", { className: "px-4 mt-4 lg:px-0 lg:mt-0", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsx("h1", { className: "text-[21px] font-extrabold leading-tight flex-1", children: pName(p, lang) }), _jsxs("div", { className: "text-[20px] font-extrabold tracking-tight whitespace-nowrap", children: [fmt(p.price), _jsx("span", { className: "text-[12px] text-[var(--mut2)]", children: " UZS" })] })] }), p.weight ? (_jsxs("div", { className: "mt-3 flex items-center gap-1.5 bg-[var(--panel)] border border-navy-line rounded-xl px-3 py-2.5 w-fit", children: [_jsx("span", { className: "text-[var(--acc)]", children: _jsx(IcScale, {}) }), _jsx("span", { className: "text-[13px] font-bold", children: fmtWeight(p.weight) })] })) : null, hasKbju && (_jsx(NutritionPanel, { className: "mt-3 bg-[var(--panel)] border border-navy-line rounded-2xl px-3.5 py-3", items: [[t.nKcal, p.kcal, 'kkal'], [t.nProt, p.protein, 'g'], [t.nFat, p.fat, 'g'], [t.nCarb, p.carbs, 'g']]
                                    .filter(([, v]) => v != null && v > 0), per100: t.per100 })), _jsx("p", { className: "mt-3 text-[14px] leading-relaxed text-[var(--mut2)] font-medium whitespace-pre-line", children: pDesc(p, lang) }), (p.mods || []).length > 0 && (_jsx("div", { className: "mt-4 space-y-3", children: (p.mods || []).map(g => (_jsxs("div", { className: "bg-navy-soft/60 rounded-3xl p-3.5", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("div", { className: "text-[13.5px] font-extrabold text-[var(--acc)] leading-tight", children: g.title }), g.min > 0 && _jsx("span", { className: "text-[10.5px] font-bold text-[var(--mut2)]", children: "majburiy" })] }), _jsx("div", { className: "mt-3 flex flex-col gap-1", children: g.options.map(o => {
                                                const qm = modQ(g.id, o.id);
                                                return (_jsxs("div", { className: 'flex items-center gap-2.5 rounded-2xl bg-[var(--panel)] border py-1 pl-3 pr-1.5 ' + (qm > 0 ? 'border-[var(--chip-on)] shadow-[0_4px_12px_-4px_rgba(0,0,0,.3)]' : 'border-navy-line'), children: [_jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13px] font-extrabold leading-tight truncate", children: o.name }), o.price > 0 && _jsxs("div", { className: "text-[11px] font-bold text-[var(--mut2)] mt-0.5 leading-none", children: ["+", fmt(o.price), " UZS"] })] }), qm > 0 ? (_jsxs("span", { className: "flex items-center gap-1 shrink-0", children: [_jsx("button", { onClick: () => setMods(m => { const g2 = { ...(m[g.id] || {}) }; const nq = (g2[o.id] || 0) - 1; if (nq <= 0)
                                                                        delete g2[o.id];
                                                                    else
                                                                        g2[o.id] = nq; return { ...m, [g.id]: g2 }; }), "aria-label": "minus", className: "press w-8 h-8 rounded-full bg-[var(--soft)] border border-navy-line text-[var(--ink)] grid place-items-center active:scale-90 transition-transform", children: _jsx(IcMinus, { s: 14 }) }), _jsx("span", { className: "min-w-[18px] text-center text-[13.5px] font-extrabold tabular-nums", children: qm }), _jsx("button", { onClick: () => setMods(m => {
                                                                        const cur = m[g.id] || {};
                                                                        if (g.max > 0 && groupQ(g.id) >= g.max && !cur[o.id])
                                                                            return m;
                                                                        return { ...m, [g.id]: { ...cur, [o.id]: (cur[o.id] || 0) + 1 } };
                                                                    }), "aria-label": "plus", className: "press w-8 h-8 rounded-full bg-[var(--btn)] text-[var(--btn-ink)] grid place-items-center shadow-[0_3px_8px_-3px_rgba(0,0,0,.35)] active:scale-90 transition-transform", children: _jsx(IcPlus, { s: 14 }) })] })) : (_jsx("button", { onClick: () => setMods(m => {
                                                                const cur = m[g.id] || {};
                                                                if (g.max > 0 && groupQ(g.id) >= g.max)
                                                                    return m;
                                                                return { ...m, [g.id]: { ...cur, [o.id]: 1 } };
                                                            }), "aria-label": "add", className: "press w-8 h-8 rounded-full bg-[var(--btn)] text-[var(--btn-ink)] grid place-items-center shadow-[0_3px_8px_-3px_rgba(0,0,0,.35)] active:scale-90 transition-transform shrink-0", children: _jsx(IcPlus, { s: 14 }) }))] }, o.id));
                                            }) })] }, g.id))) })), p.cat !== 'sous' && sauces.length > 0 && (_jsxs("div", { className: "mt-4 bg-navy-soft/60 rounded-3xl p-3.5", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "w-8 h-8 rounded-full bg-[var(--panel)] border border-navy-line grid place-items-center text-[var(--acc)] shrink-0", children: _jsx(IcSauce, {}) }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13.5px] font-extrabold text-[var(--acc)] leading-tight", children: t.sAsk }), _jsx("div", { className: "text-[10.5px] font-semibold text-[var(--mut2)] leading-tight mt-0.5", children: t.sSub })] })] }), _jsx("div", { className: "mt-3 flex flex-col gap-1", children: sauces.map(s => {
                                            const sq = qtyOf(s.id);
                                            return (_jsxs("div", { className: 'flex items-center gap-2.5 rounded-2xl bg-[var(--panel)] border py-1 pl-1.5 pr-1.5 ' + (sq > 0 ? 'border-[var(--chip-on)] shadow-[0_4px_12px_-4px_rgba(0,0,0,.3)]' : 'border-navy-line'), children: [_jsx("img", { src: pImg(s) || undefined, alt: pName(s, lang), loading: "lazy", className: "w-10 h-10 rounded-full object-cover bg-navy-soft shrink-0" }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13px] font-extrabold leading-tight truncate", children: pName(s, lang) }), _jsxs("div", { className: "text-[11px] font-bold text-[var(--mut2)] mt-0.5 leading-none", children: [fmt(s.price), " ", _jsx("span", { className: "text-[9.5px]", children: "UZS" })] })] }), sq > 0 ? (_jsxs("span", { className: "flex items-center gap-1 shrink-0", children: [_jsx("button", { onClick: () => { setQty(s.id, sq - 1); haptic(); }, "aria-label": "minus", className: "press w-8 h-8 rounded-full bg-[var(--soft)] border border-navy-line text-[var(--ink)] grid place-items-center active:scale-90 transition-transform", children: _jsx(IcMinus, { s: 14 }) }), _jsx("span", { className: "min-w-[18px] text-center text-[13.5px] font-extrabold tabular-nums", children: sq }), _jsx("button", { onClick: () => { setQty(s.id, sq + 1); haptic(); }, "aria-label": "plus", className: "press w-8 h-8 rounded-full bg-[var(--btn)] text-[var(--btn-ink)] grid place-items-center shadow-[0_3px_8px_-3px_rgba(0,0,0,.35)] active:scale-90 transition-transform", children: _jsx(IcPlus, { s: 14 }) })] })) : (_jsx("button", { onClick: () => { add(s.id, 1); haptic('light'); }, "aria-label": "add", className: "press w-8 h-8 rounded-full bg-[var(--btn)] text-[var(--btn-ink)] grid place-items-center shadow-[0_3px_8px_-3px_rgba(0,0,0,.35)] active:scale-90 transition-transform shrink-0", children: _jsx(IcPlus, { s: 14 }) }))] }, s.id));
                                        }) })] }))] })] }), _jsx("div", { className: "fixed left-0 right-0 bottom-0 z-40 bg-[var(--bg)] border-t border-[var(--line)] px-4 pt-3 lg:left-[220px]", style: { paddingBottom: 'calc(12px + var(--sab))' }, children: _jsxs("div", { className: "lg:max-w-[1240px] lg:mx-auto", children: [_jsxs("div", { className: "flex items-center justify-between gap-3 mb-2.5", children: [_jsx(Qty, { q: q, onInc: () => { setQ(v => v + 1); haptic(); }, onDec: () => { if (q > 1) {
                                        setQ(v => v - 1);
                                        haptic();
                                    } } }), _jsx("div", { className: "text-right min-w-0", children: _jsxs("div", { className: "text-[17px] font-extrabold tracking-tight whitespace-nowrap tabular-nums leading-tight", children: [fmt((p.price + modsPrice) * q), _jsx("span", { className: "text-[11px] text-[var(--mut2)] font-bold", children: " UZS" })] }) })] }), missingGroups.length > 0 && (_jsxs("div", { className: "text-[11.5px] font-bold text-amber-600 text-center mb-1", children: ["Majburiy variantlarni tanlang: ", missingGroups.map(g => g.title).join(', ')] })), _jsx("button", { onClick: () => { if (missingGroups.length)
                                return; add(p.id, q, modsPayload()); haptic('medium'); nav(-1); }, className: 'press w-full py-3.5 rounded-2xl text-[15px] font-extrabold flex items-center justify-center active:scale-[.98] transition-transform ' + (missingGroups.length ? 'bg-[var(--soft)] text-[var(--mut2)] border border-navy-line' : 'bg-[var(--btn)] text-[var(--btn-ink)]'), children: t.addCart })] }) })] }));
}
