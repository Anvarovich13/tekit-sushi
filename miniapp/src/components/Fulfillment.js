import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React, { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import { useStore } from '../lib/store';
import { API_BASE } from '../lib/api';
import { requestLocation, haptic, hasNativeBack } from '../lib/tg';
import MapPicker from './MapPicker';
import { IcLocate, IcPin, IcCheck, IcStore, IcChevL, IcChevR, IcTruck, IcClock, IcInfo, IcBolt } from './ui';
import { fmt } from '../lib/money';
/* ============ Filial manzili: qaysi xaritada ochish tanlovi ============ */
const MAP_APPS = [
    { id: 'google', label: 'Google Maps', url: (la, lo, nm) => `https://www.google.com/maps/search/?api=1&query=${la},${lo}` },
    { id: 'yandex', label: 'Yandex Maps', url: (la, lo) => `https://yandex.uz/maps/?ll=${lo},${la}&z=17&pt=${lo},${la}` },
    { id: '2gis', label: '2GIS', url: (la, lo) => `https://2gis.uz/tashkent/geo/${lo}%2C${la}` },
    { id: 'apple', label: 'Apple Maps', url: (la, lo, nm) => `https://maps.apple.com/?ll=${la},${lo}&q=${encodeURIComponent(nm)}` },
];
export function MapLinksModal({ branch, onClose }) {
    const { t, lang } = useStore();
    const b = branch;
    return (_jsx(Modal, { open: !!b, onClose: onClose, title: t.mapChoose, width: 420, children: _jsx("div", { className: "space-y-2.5", children: MAP_APPS.map(m => (_jsxs("a", { href: b && b.lat != null && b.lon != null ? m.url(b.lat, b.lon, b.name[lang] || b.name.uz) : '#', target: "_blank", rel: "noreferrer", onClick: () => haptic('light'), className: "press focus-ring flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] hover:border-[var(--acc-line50)] active:scale-[.99] transition-all", children: [_jsx("span", { className: "w-9 h-9 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0", children: _jsx(IcPin, { s: 17 }) }), _jsx("span", { className: "text-[14.5px] font-extrabold text-[var(--ink)]", children: m.label }), _jsx("span", { className: "ml-auto text-[var(--ink3)] grid", children: _jsx(IcChevR, { s: 16 }) })] }, m.id))) }) }));
}
/* ============ Filiallar va jadval ============
 * YAGONA manba: store.ff (server /api/branches dan keladi).
 * Bu faylga faqat UI tiplari kiradi; ixtiyoriy operatsion qiymat YOZILMAYDI. */
export function branchLabel(t, id, branches, lang) {
    if (!id)
        return '';
    const b = (branches || []).find(x => x.id === id);
    if (!b)
        return id;
    const n = b.name;
    return n[lang || 'uz'] || n.uz || id;
}
/* ---------- Toshkent vaqti (qurilma soati emas) ---------- */
const TZ = 'Asia/Tashkent';
function partsOf(d) {
    const p = new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(d);
    const g = (t) => p.find(x => x.type === t)?.value || '';
    return {
        ymd: `${g('year')}-${g('month')}-${g('day')}`,
        hm: `${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`,
    };
}
const ymdOf = (d) => partsOf(d).ymd;
const hmOf = (d) => partsOf(d).hm;
const minOf = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
function addDaysYmd(ymd, n) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
}
const dowOf = (ymd) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
/* Slotlarni kun qismlariga guruhlash: Tun / Ertalab / Kunduzi / Kechqurun */
function slotGroups(slots) {
    const bands = [
        { key: 'slotNight', from: 0, to: 6 },
        { key: 'slotMorning', from: 6, to: 12 },
        { key: 'slotDay', from: 12, to: 17 },
        { key: 'slotEvening', from: 17, to: 24 },
    ];
    return bands
        .map(b => ({ key: b.key, slots: slots.filter(x => { const h = Number(x.slice(0, 2)); return h >= b.from && h < b.to; }) }))
        .filter(g => g.slots.length > 0);
}
/* ===== Yuborilgan OLIB KETISH buyurtmalari ===== */
export function activePickupOrders(list) {
    return list
        .filter(o => o.mode === 'pickup' && !['done', 'cancelled'].includes(o.status))
        .sort((a, b) => String(a.when || '9999').localeCompare(String(b.when || '9999')) || b.oid - a.oid);
}
/* 'YYYY-MM-DD HH:MM' → 'Bugun, 18:30' / 'Ertaga, 12:00' / 'Ju · 21.11, 18:30'. Bo'sh bo'lsa ''. */
export function pickupWhenText(t, when) {
    const m = String(when || '').trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    if (!m)
        return '';
    const today = ymdOf(new Date());
    let day;
    if (m[1] === today)
        day = t.pickToday;
    else if (m[1] === addDaysYmd(today, 1))
        day = t.pickTomorrow;
    else {
        const [, mo, dd] = m[1].split('-');
        day = `${t['dow' + dowOf(m[1])]} · ${dd}.${mo}`;
    }
    return `${day}, ${m[2]}`;
}
/* Header chip xulosasi */
export function pickupOrderLine(t, o, branches, lang) {
    const parts = [`#${o.oid}`];
    const bl = branchLabel(t, o.branch, branches, lang);
    if (bl)
        parts.push(bl);
    const w = o.when ? pickupWhenText(t, o.when) : t.pickAsap;
    if (w)
        parts.push(w);
    return parts.join(' · ');
}
/* Header/Cart/Checkout uchun qisqa xulosa:
   "Sampi filiali · Imkon qadar tezroq" yoki "Sampi filiali · Bugun · 18:30". */
export function pickupSummary(t, p, branches, lang) {
    if (!p)
        return '';
    const bl = branchLabel(t, p.branch, branches, lang);
    if (!p.date || !p.time)
        return p.asap ? `${bl} · ${t.pickAsap}` : bl;
    const today = ymdOf(new Date());
    let day;
    if (p.date === today)
        day = t.pickToday;
    else if (p.date === addDaysYmd(today, 1))
        day = t.pickTomorrow;
    else {
        const [y, m, d] = p.date.split('-').map(Number);
        day = `${t['dow' + dowOf(p.date)]} · ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
    }
    return `${bl} · ${day} · ${p.time}`;
}
/* jadval slotlari: filiallar 24/7 — kun bo'ylab barcha slotlar;
   bugun bo'lsa hozir + lead dan keyingilar. Kechasi o'tish (midnight rollover)
   tkNow asosida hal qilinadi. */
function slotsFor(date, cfg) {
    const now = new Date();
    const today = ymdOf(now);
    const isToday = date === today;
    const from = isToday ? minOf(hmOf(now)) + cfg.prep_minutes : -1;
    const out = [];
    for (let h = 0; h < 24; h++) {
        for (let mm = 0; mm < 60; mm += cfg.slot_minutes) {
            const label = `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
            if (isToday && h * 60 + mm < from)
                continue;
            out.push(label);
        }
    }
    return { slots: out, isToday };
}
/* ============ YO'L XARITASI (qadamlar ko'rsatkichi) ============
 * Birinchi kirgan odam qayerda turganini va keyin nima bolishini oldindan koradi:
 * tugallangan qadam teksga aylanadi, hozirgi qadam ajratiladi. Gorizontal
 * ko'rinish 2 qadamli modallarga, vertikal ro'yxat 3 qadamli onboardingga. */
function StepTrail({ steps, current }) {
    return (_jsx("div", { className: "flex items-center mb-3.5", "aria-label": "steps", children: steps.map((s, i) => (_jsxs(React.Fragment, { children: [i > 0 && (_jsx("span", { "aria-hidden": "true", className: 'h-0.5 min-w-[10px] flex-1 rounded-full transition-colors ' + (i <= current ? 'bg-[var(--acc-line50)]' : 'bg-[var(--line2)]') })), _jsxs("div", { className: 'flex items-center gap-1.5 rounded-full pl-1 pr-2.5 py-1 border transition-colors shrink-0 '
                        + (i === current ? 'bg-[var(--acc-soft10)] border-[var(--acc)]' : 'bg-transparent border-transparent'), children: [_jsx("span", { className: 'w-[22px] h-[22px] rounded-full grid place-items-center shrink-0 transition-colors '
                                + (i <= current ? 'bg-[var(--acc)] text-white' : 'bg-[var(--soft)] text-[var(--mut2)]'), children: i < current ? _jsx(IcCheck, { s: 11 }) : _jsx("span", { className: "text-[11px] font-extrabold leading-none", children: i + 1 }) }), _jsx("span", { className: 'text-[12px] font-extrabold whitespace-nowrap leading-none '
                                + (i === current ? 'text-[var(--acc)]' : i < current ? 'text-[var(--ink2)]' : 'text-[var(--mut2)]'), children: s })] })] }, i))) }));
}
/* Vertikal yo'l xaritasi: 3 qadamli onboarding uchun (tor ekranlarga mos) */
function StepList({ steps, current }) {
    return (_jsx("ol", { className: "pt-3 mt-3.5 border-t border-[var(--line)]", "aria-label": "steps", children: steps.map((s, i) => (_jsxs("li", { className: "relative flex items-center gap-2.5", children: [i < steps.length - 1 && (_jsx("span", { "aria-hidden": "true", className: 'absolute left-[10px] top-[24px] bottom-0 w-0.5 rounded-full '
                        + (i < current ? 'bg-[var(--acc-line50)]' : 'bg-[var(--line2)]') })), _jsx("span", { className: 'relative z-[1] w-[21px] h-[21px] rounded-full grid place-items-center shrink-0 '
                        + (i <= current ? 'bg-[var(--acc)] text-white' : 'bg-[var(--soft)] text-[var(--mut2)]'), children: i < current ? _jsx(IcCheck, { s: 11 }) : _jsx("span", { className: "text-[10.5px] font-extrabold leading-none", children: i + 1 }) }), _jsx("span", { className: 'text-[13px] font-bold py-1.5 '
                        + (i === current ? 'text-[var(--acc)]' : i < current ? 'text-[var(--ink2)]' : 'text-[var(--mut2)]'), children: s })] }, i))) }));
}
/* ============ YETKAZIB BERISH MODALI ============ */
export function DeliveryModal({ open, onClose, switchTo }) {
    const { t, user, saveUser, setMode, cartSum } = useStore();
    const [view, setView] = useState('entry');
    const [draft, setDraft] = useState(null);
    const [mapOpen, setMapOpen] = useState(false);
    const [locating, setLocating] = useState(false);
    const [locFail, setLocFail] = useState(false);
    const [q, setQ] = useState(null);
    const qTimer = useRef(null);
    const qAbort = useRef(null);
    useEffect(() => {
        if (open) {
            setMapOpen(false);
            setLocFail(false);
            if (user?.addr) {
                const d = { addr: user.addr, lat: user.lat ?? null, lon: user.lon ?? null, verified: user.lat != null };
                setDraft(d);
                setView('review');
                fetchQuote(d);
            }
            else {
                setDraft(null);
                setView('entry');
                setQ(null);
            }
        }
        return () => {
            if (qTimer.current)
                clearTimeout(qTimer.current);
            qAbort.current?.abort();
        };
    }, [open]);
    function fetchQuote(d) {
        if (qTimer.current)
            clearTimeout(qTimer.current);
        qAbort.current?.abort();
        setQ({ loading: true, fee: null, free: false, coverage: 'unknown', eta_minutes: null });
        qTimer.current = setTimeout(() => {
            const ac = new AbortController();
            qAbort.current = ac;
            fetch('/api/delivery-quote', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: ac.signal,
                body: JSON.stringify({ address: d.addr, lat: d.lat ?? undefined, lon: d.lon ?? undefined, subtotal: cartSum }),
            })
                .then(r => (r.ok ? r.json() : null))
                .then(j => {
                if (!j?.ok) {
                    setQ(null);
                    return;
                }
                setQ({ loading: false, fee: j.fee == null ? null : Math.max(0, Math.round(Number(j.fee) || 0)), free: !!j.free, coverage: j.coverage || 'unknown', eta_minutes: j.eta_minutes ?? null });
            })
                .catch(() => { if (!ac.signal.aborted)
                setQ(null); });
        }, 450);
    }
    function setDraftQ(d) {
        setDraft(d);
        setView('review');
        fetchQuote(d);
    }
    async function detect() {
        if (locating)
            return;
        setLocating(true);
        setLocFail(false);
        const loc = await requestLocation();
        if (!loc || !loc.lat) {
            setLocating(false);
            setLocFail(true);
            return;
        }
        let addr = `${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)}`;
        let verified = false;
        try {
            const r = await fetch(`${API_BASE}/api/geocode?lat=${loc.lat}&lon=${loc.lon}`);
            const j = await r.json();
            if (j?.ok && j.addr) {
                addr = j.addr;
                verified = true;
            }
        }
        catch { /* geokodlanmadi — kordinata ko'rsatiladi */ }
        setLocating(false);
        setDraftQ({ addr, lat: loc.lat, lon: loc.lon, verified });
    }
    function confirm() {
        if (!draft)
            return;
        haptic('medium');
        saveUser({ addr: draft.addr, ...(draft.lat != null ? { lat: draft.lat, lon: draft.lon } : { lat: undefined, lon: undefined }) });
        setMode('delivery');
        onClose();
    }
    const opt = 'press focus-ring w-full flex items-center gap-3.5 px-4 py-4 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] hover:border-[var(--acc-line50)] text-left transition-colors active:scale-[.99]';
    /* 1-usul (avtomatik aniqlash) ajratilgan ko'rinishda: birinchi kirgan odam eng tez yo'lni birinchi koradi */
    const optPrimary = 'press focus-ring w-full flex items-center gap-3.5 px-4 py-4 rounded-2xl bg-[var(--acc-soft10)] border border-[var(--acc)] text-left transition-colors active:scale-[.99]';
    const optTitle = 'text-[15.5px] font-extrabold text-[var(--ink)] leading-tight';
    const optSub = 'text-[13.5px] font-medium text-[var(--mut2)] leading-snug mt-0.5';
    const outside = q && !q.loading && q.coverage === 'outside';
    /* Telegramning orqaga tugmasi: ko'rib chiqish (review) bosqichida orqaga
       tahrirga qaytadi, boshqa paytda modalni yopadi. */
    const backClose = () => {
        if (view === 'review') {
            setDraft(null);
            setView('entry');
            setQ(null);
            return;
        }
        onClose();
    };
    return (_jsxs(_Fragment, { children: [_jsxs(Modal, { open: open, onClose: backClose, title: t.delTitle, width: 480, foot: view === 'review' && draft ? (_jsxs("div", { className: "flex gap-2.5", children: [_jsx("button", { onClick: () => setMapOpen(true), className: "press focus-ring flex-1 py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[15px] font-extrabold active:scale-[.98] transition-transform", children: t.delAdj }), _jsx("button", { onClick: confirm, disabled: !!outside, "data-autofocus": true, className: "press focus-ring flex-1 py-3.5 rounded-2xl bg-navy text-white text-[15px] font-extrabold shadow-[0_10px_22px_-8px_rgba(15,30,154,.6)] active:scale-[.98] transition-transform disabled:opacity-40", children: t.delConfirm })] })) : switchTo ? (_jsx("button", { onClick: switchTo, className: "press focus-ring w-full py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[15px] font-extrabold active:scale-[.98] transition-transform", children: t.delSwitchPickup })) : undefined, children: [_jsx(StepTrail, { steps: [t.stepAddress, t.stepConfirm], current: view === 'review' ? 1 : 0 }), view === 'review' && draft ? (_jsxs("div", { className: "space-y-3", children: [!hasNativeBack() && (_jsxs("button", { onClick: () => { setDraft(null); setView('entry'); setQ(null); }, className: "press focus-ring flex items-center gap-2 text-[14px] font-bold text-[var(--mut2)] hover:text-[var(--ink)] px-1 -mt-1", children: [_jsx(IcChevL, { s: 16 }), " ", t.delChange] })), _jsxs("div", { className: "flex items-start gap-3 bg-[var(--panel)] border border-[var(--line2)] rounded-2xl px-4 py-3.5", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0 mt-0.5", children: _jsx(IcPin, { s: 18 }) }), _jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-[15.5px] font-extrabold text-[var(--ink)] leading-snug break-words", children: draft.addr }), !draft.verified && (_jsx("div", { className: "text-[12.5px] font-semibold text-[var(--mut2)] mt-1", children: t.delCoords }))] })] }), _jsx("div", { className: "bg-[var(--panel)] border border-[var(--line2)] rounded-2xl px-4 py-3.5 space-y-2.5", children: q?.loading ? (_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { className: "w-5 h-5 border-[3px] border-[var(--line2)] border-t-[var(--acc)] rounded-full animate-spin shrink-0" }), _jsx("span", { className: "text-[14px] font-semibold text-[var(--mut2)]", children: "\u2026" })] })) : q ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0", children: _jsx(IcTruck, { s: 16 }) }), _jsxs("span", { className: "text-[15px] font-extrabold text-[var(--ink)]", children: [t.delFeeLine, ":"] }), _jsx("span", { className: 'text-[15px] font-extrabold ml-auto ' + (q.free ? 'text-emerald-500' : q.fee == null ? 'text-[var(--mut2)] text-[13.5px] font-semibold' : 'text-[var(--ink)]'), children: q.free ? t.freeDelivery : q.fee == null ? t.delFeeCheckout : fmt(q.fee) + ' UZS' })] }), _jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0", children: _jsx(IcClock, { s: 16 }) }), _jsx("span", { className: "text-[14px] font-semibold text-[var(--mut2)] leading-snug", children: q.eta_minutes != null ? t.delEtaIn.replace('{n}', String(q.eta_minutes)) : t.delEtaUnknown })] })] })) : (_jsx("div", { className: "text-[14px] font-semibold text-[var(--mut2)] leading-snug", children: t.delCoverageUnknown })) }), outside && (_jsxs("div", { className: "flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3.5", children: [_jsx("span", { className: "text-amber-500 shrink-0 mt-0.5", children: _jsx(IcPin, { s: 17 }) }), _jsx("div", { className: "text-[14px] font-semibold text-[var(--ink)] leading-snug", children: t.delCoverageOut })] })), !outside && q && !q.loading && q.coverage === 'unknown' && (_jsxs("div", { className: "flex items-start gap-2.5 bg-[var(--panel)] border border-[var(--line2)] rounded-2xl px-4 py-3", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0 mt-0.5", children: _jsx(IcInfo, { s: 16 }) }), _jsx("div", { className: "text-[13px] font-medium text-[var(--mut2)] leading-snug", children: t.delCoverageUnknown })] })), switchTo && (_jsx("button", { onClick: switchTo, className: "press focus-ring w-full py-3 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[14.5px] font-extrabold active:scale-[.98] transition-transform", children: t.delSwitchPickup }))] })) : (_jsx("div", { className: "space-y-2.5", children: locating ? (_jsxs("div", { className: "py-10 flex flex-col items-center gap-4", children: [_jsx("span", { className: "w-8 h-8 border-[3px] border-[var(--line2)] border-t-[var(--acc)] rounded-full animate-spin" }), _jsx("div", { className: "text-[15px] font-bold text-[var(--ink2)]", children: t.delLocating })] })) : (_jsxs(_Fragment, { children: [user?.addr && (_jsxs("button", { className: opt, "data-autofocus": true, onClick: () => setDraftQ({ addr: user.addr, lat: user.lat ?? null, lon: user.lon ?? null, verified: user.lat != null }), children: [_jsx("span", { className: "w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0", children: _jsx(IcCheck, { s: 19 }) }), _jsxs("span", { className: "min-w-0", children: [_jsx("span", { className: optTitle + ' block', children: t.delSaved }), _jsx("span", { className: optSub + ' block truncate', children: user.addr })] })] })), _jsxs("button", { onClick: detect, className: optPrimary, children: [_jsx("span", { className: "w-11 h-11 rounded-xl bg-[var(--acc)] text-white grid place-items-center shrink-0", children: _jsx(IcLocate, { s: 19 }) }), _jsxs("span", { className: "min-w-0", children: [_jsx("span", { className: optTitle + ' block', children: t.delDetect }), _jsx("span", { className: optSub + ' block', children: t.delDetectSub })] })] }), _jsxs("button", { className: opt, onClick: () => setMapOpen(true), children: [_jsx("span", { className: "w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0", children: _jsx(IcLocate, { s: 19 }) }), _jsxs("span", { className: "min-w-0", children: [_jsx("span", { className: optTitle + ' block', children: t.delMapPick }), _jsx("span", { className: optSub + ' block', children: t.delMapSub })] })] }), _jsxs("div", { className: "flex items-start gap-2 pt-1.5 px-1 text-[13px] font-medium text-[var(--mut2)] leading-snug", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0 mt-0.5", children: _jsx(IcPin, { s: 14 }) }), t.cityNote] }), locFail && (_jsxs("div", { className: "flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3.5", children: [_jsx("span", { className: "text-amber-500 shrink-0 mt-0.5", children: _jsx(IcPin, { s: 17 }) }), _jsx("div", { className: "text-[14px] font-semibold text-[var(--ink)] leading-snug", children: t.delLocFail })] }))] })) }))] }), _jsx(MapPicker, { open: mapOpen, initial: draft?.lat != null && draft?.lon != null ? { lat: draft.lat, lon: draft.lon } : (user?.lat != null && user?.lon != null ? { lat: user.lat, lon: user.lon } : null), onPick: (a, lat, lon) => { setMapOpen(false); setDraftQ({ addr: a, lat, lon, verified: lat != null }); }, onClose: () => setMapOpen(false), t: t })] }));
}
/* ============ OLIB KETISH MODALI ============ */
export function PickupModal({ open, onClose, switchTo }) {
    const { t, lang, pickup, setPickup, setMode, ff } = useStore();
    const cfg = ff.pickup_cfg;
    /* Jadval admin'da yozilmagan bo'lsa ham vaqt tanlash ishlaydi: standart 1 soatlik qadamlar */
    const effCfg = cfg || { slot_minutes: 60, prep_minutes: 0, days_ahead: 6 };
    const [branch, setBranch] = useState(null);
    const [mapFor, setMapFor] = useState(null);
    const [asap, setAsap] = useState(true);
    const [date, setDate] = useState(null);
    const [time, setTime] = useState(null);
    useEffect(() => {
        if (open) {
            /* Bitta filial bo'lsa darhol tanlanadi */
            setBranch(pickup?.branch ?? (ff.branches.length === 1 ? ff.branches[0].id : null));
            if (pickup?.date && pickup?.time) {
                setAsap(false);
                setDate(pickup.date);
                setTime(pickup.time);
            }
            else {
                setAsap(true);
                setDate(null);
                setTime(null);
            }
        }
    }, [open]);
    const days = Array.from({ length: Math.max(1, effCfg.days_ahead || 6) + 1 }, (_, i) => addDaysYmd(ymdOf(new Date()), i));
    const eff = { slot_minutes: effCfg.slot_minutes || 30, prep_minutes: effCfg.prep_minutes || 0 };
    /* Tanlangan kunning bo'sh vaqtlari: native vaqt oynasidan kelayotgan
       qiymat FAQAT shularga tekislanadi, yopiq vaqt tanlab olish mumkin emas. */
    const slots = React.useMemo(() => (date ? slotsFor(date, eff).slots : []), [date, eff.slot_minutes, eff.prep_minutes]);
    /* Kun tanlansa: shu kunning birinchi bo'sh vaqti darhol tanlanadi */
    const setDay = (d) => {
        setDate(d);
        const s = slotsFor(d, eff).slots;
        setTime(s.length ? s[0] : null);
    };
    const timeBoxRef = useRef(null);
    /* Segmentga o'tganda yangi qadam silliq ochiladi va korinadigan joyga suriladi */
    const openTime = () => {
        setAsap(false);
        haptic('light');
        if (!date) {
            for (const d of days) {
                if (slotsFor(d, eff).slots.length) {
                    setDay(d);
                    break;
                }
            }
        }
        window.setTimeout(() => {
            timeBoxRef.current?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                block: 'nearest',
            });
        }, 260);
    };
    /* Native oynadan kelgan vaqt AYNAN saqlanadi (14:27 tanlansa 14:27 qoladi).
       Faqat tanlangan kun uchun eng erta mumkin vaqtdan oldin bo'lsa, o'sha
       eng erta vaqtga suriladi (bugun: hozirgi vaqt + tayyorlash). */
    const onNativeTime = (hm) => {
        if (!hm || !slots.length)
            return;
        const target = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
        const earliest = minOf(slots[0]);
        setTime(target < earliest ? slots[0] : hm);
        haptic('light');
    };
    function confirm() {
        if (!branch)
            return;
        haptic('medium');
        const p = asap || !date || !time
            ? { branch, asap: true }
            : { branch, asap: false, date, time };
        setPickup(p);
        setMode('pickup');
        onClose();
    }
    const chipBase = 'press focus-ring px-3.5 py-2 rounded-xl text-[14px] font-extrabold border transition-colors ';
    const chipOn = 'bg-navy text-white border-navy shadow-[0_6px_14px_-6px_rgba(15,30,154,.55)]';
    const chipOff = 'bg-[var(--panel)] text-[var(--ink2)] border-[var(--line2)] hover:border-[var(--acc-line50)]';
    const ready = branch && (asap || (date && time));
    /* Tayyor tanlov xulosasi: foydalanuvchi nimani tasdiqlayotganini oldindan koradi */
    const sel = branch
        ? (asap || !date || !time ? { branch, asap: true } : { branch, asap: false, date, time })
        : null;
    return (_jsxs(_Fragment, { children: [_jsxs(Modal, { open: open, onClose: onClose, title: t.pickTitle, width: 480, foot: _jsxs("div", { className: "flex gap-2.5", children: [switchTo && (_jsx("button", { onClick: switchTo, className: "press focus-ring flex-1 py-3.5 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] text-[var(--ink)] text-[15px] font-extrabold active:scale-[.98] transition-transform", children: t.fcDel })), _jsx("button", { onClick: confirm, disabled: !ready, "data-autofocus": true, className: "press focus-ring flex-1 py-3.5 rounded-2xl bg-navy text-white text-[15px] font-extrabold shadow-[0_10px_22px_-8px_rgba(15,30,154,.6)] active:scale-[.98] transition-transform disabled:opacity-40", children: t.delConfirm })] }), children: [_jsx(StepTrail, { steps: [t.stepBranch, t.stepTime], current: branch ? 1 : 0 }), _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx("div", { className: "text-[13px] font-extrabold uppercase tracking-wide text-[var(--mut2)] mb-2 px-1", children: t.pickBranch }), _jsx("div", { className: "space-y-2.5", children: ff.branches.map(b => {
                                            const sel = branch === b.id;
                                            return (_jsxs("button", { onClick: () => { setBranch(b.id); haptic('light'); }, className: 'press focus-ring w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-left transition-colors active:scale-[.99] border '
                                                    + (sel ? 'bg-[var(--acc-soft10)] border-[var(--acc)]' : 'bg-[var(--panel)] border-[var(--line2)] hover:border-[var(--acc-line50)]'), children: [_jsx("span", { className: 'w-10 h-10 rounded-xl grid place-items-center shrink-0 ' + (sel ? 'bg-[var(--acc)] text-white' : 'bg-[var(--acc-soft15)] text-[var(--acc)]'), children: _jsx(IcStore, { s: 18 }) }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "text-[15.5px] font-extrabold text-[var(--ink)] leading-tight block", children: b.name[lang] || b.name.uz }), _jsxs("span", { className: "text-[13px] font-bold text-[var(--mut2)] mt-0.5 block", children: [b.hours_24_7 ? '24/7' : '', b.address ? ` · ${b.address}` : ''] })] }), _jsx("span", { role: "button", "aria-label": t.mapOpen, tabIndex: -1, onClick: (e) => { e.stopPropagation(); haptic('light'); setMapFor(b); }, className: "press w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-[var(--acc-soft15)] text-[var(--acc)] active:scale-95 transition-transform", children: _jsx(IcPin, { s: 17 }) })] }, b.id));
                                        }) })] }), branch && (_jsxs("div", { children: [_jsx("div", { className: "text-[13px] font-extrabold uppercase tracking-wide text-[var(--mut2)] mb-2 px-1", children: t.pickTiming }), _jsxs("div", { className: "flex p-1 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] gap-1", children: [_jsxs("button", { onClick: () => { setAsap(true); setTime(null); setDate(null); haptic('light'); }, className: 'press focus-ring flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors '
                                                    + (asap ? chipOn : 'text-[var(--mut2)]'), children: [_jsx(IcBolt, { s: 15 }), " ", t.segAsap] }), _jsxs("button", { onClick: openTime, className: 'press focus-ring flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-colors '
                                                    + (!asap ? chipOn : 'text-[var(--mut2)]'), children: [_jsx(IcClock, { s: 15 }), " ", t.pickSchedTitle] })] }), _jsx("div", { className: "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", style: { gridTemplateRows: !asap ? '1fr' : '0fr' }, "aria-hidden": asap, children: _jsx("div", { className: "min-h-0 overflow-hidden", children: _jsxs("div", { ref: timeBoxRef, className: "mt-2.5 space-y-2.5", children: [_jsx("div", { className: "flex gap-2 overflow-x-auto pb-0.5 -mx-0.5 px-0.5", children: days.map(d => {
                                                            const isToday = d === ymdOf(new Date());
                                                            const isTom = d === addDaysYmd(ymdOf(new Date()), 1);
                                                            const label = isToday ? t.pickToday : isTom ? t.pickTomorrow : `${t['dow' + dowOf(d)]} · ${d.slice(8, 10)}.${d.slice(5, 7)}`;
                                                            return (_jsx("button", { onClick: () => { setDay(d); haptic('light'); }, className: chipBase + (date === d ? chipOn : chipOff) + ' shrink-0', children: label }, d));
                                                        }) }), date && (slots.length === 0 ? (_jsx("div", { className: "text-[13.5px] font-semibold text-[var(--mut2)] px-1 py-1.5", children: t.slotNone })) : (
                                                    /* Telefonning o'z vaqt oynasi (native) ochiladi: iOSda tizim
                                                       g'ildiragi, Androidda soat. Tanlangan vaqt daqiqalari bilan
                                                       aynan saqlanadi; faqat juda erta vaqt eng erta
                                                       mumkin vaqtga suriladi. */
                                                    _jsxs("div", { className: "relative press focus-ring flex items-center gap-3 px-3.5 py-3 rounded-xl bg-[var(--panel)] border border-[var(--line2)] active:scale-[.99] transition-colors", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0", children: _jsx(IcClock, { s: 17 }) }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "text-[11px] font-extrabold uppercase tracking-wide text-[var(--mut2)] block leading-tight", children: t.pickSchedTitle }), _jsx("span", { className: "text-[17px] font-extrabold text-[var(--ink)] tabular-nums leading-tight", children: time || '--:--' })] }), _jsxs("span", { className: "text-[12.5px] font-extrabold text-[var(--acc)] flex items-center gap-0.5 shrink-0", children: [t.pickChange, _jsx(IcChevR, { s: 13 })] }), _jsx("input", { type: "time", value: time || '', onChange: e => onNativeTime(e.target.value), "aria-label": t.pickSchedTitle, className: "absolute inset-0 w-full h-full opacity-0 cursor-pointer lg:hidden" }), _jsxs("select", { value: time || '', onChange: e => onNativeTime(e.target.value), "aria-label": t.pickSchedTitle, className: "absolute inset-0 w-full h-full opacity-0 cursor-pointer hidden lg:block", children: [_jsx("option", { value: "", children: time || '--:--' }), slots.map(s => _jsx("option", { value: s, children: s }, s))] })] })))] }) }) })] })), ready && sel && (_jsxs("div", { className: "flex items-start gap-3 bg-[var(--acc-soft10)] border border-[var(--line2)] rounded-2xl px-4 py-3.5", children: [_jsx("span", { className: "text-[var(--acc)] shrink-0 mt-0.5", children: _jsx(IcStore, { s: 17 }) }), _jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-[11.5px] font-extrabold uppercase tracking-wide text-[var(--mut2)]", children: t.pickWhen }), _jsx("div", { className: "text-[14.5px] font-extrabold text-[var(--ink)] leading-snug mt-0.5 break-words", children: pickupSummary(t, sel, ff.branches, lang) }), sel.asap && cfg?.prep_minutes ? (_jsx("div", { className: "text-[12.5px] font-semibold text-[var(--mut2)] mt-1", children: t.pickPrepIn.replace('{n}', String(cfg.prep_minutes)) })) : null] })] }))] })] }), _jsx(MapLinksModal, { branch: mapFor, onClose: () => setMapFor(null) })] }));
}
/* ============ BOSHLANG'ICH TANLOV MODALI ============
 * Birinchi kirgan odam uchun yo'l xaritasi: har bir kartada nima bolishi va
 * keyingi qadam nima ekanligi korinadi; pastda umumiy yo'l xaritasi turadi. */
export function InitialChoiceModal({ open, onClose, onPick }) {
    const { t, setMode } = useStore();
    /* Tanlov: rejim ornasiladi, modal yopiladi va mos modal (manzil/filial)
       ochiladi — avval modal ozida qolib ketib, ilova bloklanib turardi. */
    const choose = (m) => { haptic('medium'); setMode(m); onPick?.(m); };
    const card = 'press focus-ring w-full flex items-start gap-3.5 px-4 py-4 rounded-2xl bg-[var(--panel)] border border-[var(--line2)] hover:border-[var(--acc-line50)] text-left transition-colors active:scale-[.99]';
    return (_jsx(Modal, { open: open, onClose: onClose, title: t.fcTitle, width: 440, children: _jsxs("div", { className: "space-y-2.5", children: [_jsx("div", { className: "text-[13.5px] font-semibold text-[var(--mut2)] px-1 leading-snug", children: t.fcLead }), _jsxs("button", { onClick: () => choose('delivery'), "data-autofocus": true, className: card, children: [_jsx("span", { className: "w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0", children: _jsx(IcTruck, { s: 21 }) }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "text-[16px] font-extrabold text-[var(--ink)] block leading-tight", children: t.fcDel }), _jsx("span", { className: "text-[13.5px] font-medium text-[var(--mut2)] mt-0.5 block leading-snug", children: t.fcDelSub }), _jsxs("span", { className: "flex items-center gap-1.5 mt-2 flex-wrap", children: [_jsx("span", { className: "text-[11.5px] font-extrabold px-2 py-1 rounded-full bg-[var(--acc-soft10)] text-[var(--acc)]", children: t.dpFree }), _jsx("span", { className: "text-[11.5px] font-extrabold px-2 py-1 rounded-full bg-[var(--acc-soft10)] text-[var(--acc)]", children: t.dpTimeVal })] }), _jsx("span", { className: "text-[12.5px] font-extrabold text-[var(--acc)] mt-2 block", children: t.fcNextDel })] })] }), _jsxs("button", { onClick: () => choose('pickup'), className: card, children: [_jsx("span", { className: "w-11 h-11 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] grid place-items-center shrink-0", children: _jsx(IcStore, { s: 21 }) }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "text-[16px] font-extrabold text-[var(--ink)] block leading-tight", children: t.fcPick }), _jsx("span", { className: "text-[13.5px] font-medium text-[var(--mut2)] mt-0.5 block leading-snug", children: t.fcPickSub }), _jsx("span", { className: "text-[12.5px] font-extrabold text-[var(--acc)] mt-2 block", children: t.fcNextPick })] })] }), _jsx(StepList, { steps: [t.road1, t.road2, t.road3], current: 0 })] }) }));
}
