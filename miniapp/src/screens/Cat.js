import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useParams } from 'react-router-dom';
import { useStore, pName, inCat } from '../lib/store';
import { TopBar, CatalogNav, ProductCard, Empty } from '../components/ui';
export default function Cat() {
    const { cat = '' } = useParams();
    const { products, lang, cats } = useStore();
    const [q, setQ] = React.useState('');
    const c = cats.find(x => x.id === cat);
    let items = products.filter(p => inCat(p, cat));
    if (q.trim())
        items = items.filter(p => pName(p, lang).toLowerCase().includes(q.trim().toLowerCase()));
    return (_jsxs("div", { className: "pb-28 lg:pb-12", children: [_jsxs("div", { className: "sticky top-0 z-30 tk-hdr-blue tk-topbar-blue", style: { paddingTop: 'calc(6px + var(--sat))' }, children: [_jsx(TopBar, { flat: true, title: c?.[lang] || c?.uz || cat }), _jsx(CatalogNav, { q: q, setQ: setQ, chips: [], active: null, onSelect: () => { } })] }), _jsxs("div", { className: "lg:max-w-[1240px] lg:mx-auto", children: [_jsx("div", { className: "grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7 px-4 lg:px-6 mt-4", children: items.map((p, i) => _jsx(ProductCard, { p: p, i: i }, p.id)) }), items.length === 0 && _jsx("div", { className: "px-4", children: _jsx(Empty, { title: "Bo'sh" }) })] })] }));
}
export function CatFallback() { return _jsx("div", { className: "p-6" }); }
