import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../lib/store';
import { IcStar, BigButton } from './ui';
import Modal from './Modal';
import { haptic } from '../lib/tg';
/* Buyurtmani ilova ichidan baholash (1-5 yulduzcha + ixtiyoriy izoh).
   Botdagi baholash bilan bir xil `feedback` jadvaliga yoziladi:
   order_id UNIQUE — har buyurtmaga bir marta; admin Fikrlar bo'limida ko'rinadi.
   Baholangan buyurtmada bot qayta so'ramaydi (ON CONFLICT DO NOTHING). */
export function RateBadge({ rating }) {
    return (_jsxs("span", { className: "inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-600 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-full shrink-0", children: [_jsx(IcStar, { s: 11 }), rating] }));
}
export default function RateModal({ order, onClose }) {
    const { t, showToast, markRated, refreshOrders } = useStore();
    const [rating, setRating] = React.useState(0);
    const [text, setText] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const oid = order?.oid;
    React.useEffect(() => { setRating(0); setText(''); }, [oid]);
    async function send() {
        if (!order || busy || rating < 1)
            return;
        setBusy(true);
        try {
            const r = await fetch('/api/me?type=feedback-submit', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ order_id: order.oid, rating, text: text.trim() }),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                haptic('success');
                markRated(order.oid, rating);
                showToast(t.rateThanks);
                onClose();
                void refreshOrders();
            }
            else {
                haptic('error');
                showToast(t.orderFail);
            }
        }
        catch {
            showToast(t.orderFail);
        }
        setBusy(false);
    }
    return (_jsxs(Modal, { open: !!order, onClose: onClose, title: t.rateTitle, foot: _jsx(BigButton, { disabled: busy || rating < 1, onClick: send, children: t.rateSend }), children: [_jsx("p", { className: "text-[13.5px] font-semibold text-[var(--mut)]", children: t.rateSub }), _jsx("div", { className: "mt-4 flex items-center justify-center gap-2", children: [1, 2, 3, 4, 5].map(n => (_jsx("button", { onClick: () => { haptic(); setRating(n); }, "aria-label": String(n), className: "press p-1.5 rounded-xl active:scale-90 transition-transform", children: _jsx("span", { className: n <= rating ? 'text-amber-500' : 'text-[var(--mut3)]', children: _jsx(IcStar, { s: 30 }) }) }, n))) }), _jsx("textarea", { value: text, onChange: e => setText(e.target.value), rows: 3, maxLength: 800, placeholder: t.rateCommentPh, className: "mt-4 w-full rounded-[16px] bg-[var(--bg)] border border-navy-line px-3.5 py-3 text-[14px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--btn)] placeholder:text-[var(--mut3)] resize-none" })] }));
}
