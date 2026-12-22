import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store';
import { haptic } from '../lib/tg';
/* QR sharh ekrani: /review?code=rev_XXXXXX yoki universal /review (kodsiz, brauzer).
   Kodli havola bot orqali keladi va kod bo'yicha tekshiriladi;
   kodsiz brauzer havolasi hamma uchun bitta, ijtimoiy tarmoq/chop etilgan QR uchun. */
export default function Review() {
    const { t, showToast } = useStore();
    const [sp] = useSearchParams();
    const nav = useNavigate();
    const code = (sp.get('code') || '').trim();
    const isTg = !!window.Telegram?.WebApp?.initData;
    const [state, setState] = React.useState('load');
    const [rating, setRating] = React.useState(0);
    const [text, setText] = React.useState('');
    const [name, setName] = React.useState('');
    const [phone, setPhone] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => {
        let live = true;
        (async () => {
            /* Kod yo'q: universal brauzer havolasi — tekshiruvsiz forma */
            if (!code) {
                if (live)
                    setState('form');
                return;
            }
            if (!/^rev_[A-Za-z0-9]{4,16}$/.test(code)) {
                if (live)
                    setState('bad');
                return;
            }
            try {
                const r = await fetch(`/api/me?type=review-code&code=${encodeURIComponent(code)}`);
                const j = await r.json().catch(() => null);
                if (!live)
                    return;
                setState(j?.found ? ((j.used && j.once) ? 'used' : 'form') : 'bad');
            }
            catch {
                if (live)
                    setState('bad');
            }
        })();
        return () => { live = false; };
    }, [code]);
    async function send() {
        if (busy || rating < 1)
            return;
        setBusy(true);
        try {
            const r = await fetch('/api/me?type=review-submit', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'review-submit', code: code || undefined, rating, text: text.trim(), name: name.trim(), phone: phone.replace(/\D/g, '') }),
            });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                haptic('success');
                setState('done');
            }
            else {
                haptic('error');
                if (j?.error === 'code_used')
                    setState('used');
                else if (j?.error === 'bad_code')
                    setState('bad');
                else
                    showToast(t.orderFail);
            }
        }
        catch {
            showToast(t.orderFail);
        }
        setBusy(false);
    }
    const inp = 'w-full h-[48px] rounded-[16px] bg-[var(--bg)] border border-navy-line px-3.5 text-[14px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--btn)] placeholder:text-[var(--mut3)]';
    return (_jsxs("div", { className: "min-h-[100dvh] bg-[var(--bg)] flex flex-col pb-[calc(env(safe-area-inset-bottom)+10px)]", style: { paddingTop: 'var(--sat, 0px)' }, children: [_jsxs("div", { className: "px-4 pt-7 pb-1 text-center", children: [_jsx("div", { className: "text-[12px] font-extrabold uppercase tracking-[0.2em] text-[var(--mut2)]", children: "Tekit Sushi" }), _jsx("h1", { className: "mt-2 text-[24px] font-extrabold text-[var(--ink)]", children: state === 'done' ? t.revThanks : t.revTitle })] }), _jsxs("div", { className: "px-4 pb-10 pt-4 w-full max-w-[520px] mx-auto", children: [state === 'load' && (_jsxs("div", { className: "mt-4 bg-[var(--panel)] border border-navy-line rounded-[20px] p-5", children: [_jsx("div", { className: "h-6 w-40 rounded-full bg-[var(--soft)] animate-pulse" }), _jsx("div", { className: "mt-4 h-10 rounded-[14px] bg-[var(--soft)] animate-pulse" }), _jsx("div", { className: "mt-3 h-24 rounded-[16px] bg-[var(--soft)] animate-pulse" })] })), state === 'bad' && (_jsx("p", { className: "mt-10 text-center text-[15px] font-semibold text-[var(--mut)]", children: t.revInvalid })), state === 'used' && (_jsx("p", { className: "mt-10 text-center text-[15px] font-semibold text-[var(--mut)]", children: t.revUsed })), state === 'form' && (_jsxs("div", { className: "mt-2 bg-[var(--panel)] border border-navy-line rounded-[20px] p-5", children: [_jsx("p", { className: "text-[15.5px] font-extrabold text-[var(--ink)]", children: t.revQ }), _jsx("div", { className: "mt-2 flex gap-1.5", children: [1, 2, 3, 4, 5].map(n => (_jsx("button", { onClick: () => { haptic(); setRating(n); }, "aria-label": `${n}`, className: `text-[36px] leading-none transition-transform active:scale-90 ${n <= rating ? 'text-amber-400' : 'text-[var(--mut3)]'}`, children: "\u2605" }, n))) }), !isTg && (_jsxs("div", { className: "mt-3 grid grid-cols-[1fr_1.2fr] gap-2", children: [_jsx("input", { value: name, onChange: e => setName(e.target.value.slice(0, 60)), placeholder: t.revNamePh, className: inp }), _jsx("input", { value: phone, onChange: e => setPhone(e.target.value.replace(/[^\d+ ]/g, '')), inputMode: "tel", placeholder: t.revPhonePh, className: inp })] })), _jsx("textarea", { value: text, onChange: e => setText(e.target.value.slice(0, 800)), placeholder: t.revTextPh, className: "mt-3 w-full min-h-[110px] rounded-[16px] bg-[var(--bg)] border border-navy-line p-3.5 text-[14px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--btn)] placeholder:text-[var(--mut3)]" }), _jsx("button", { onClick: send, disabled: busy || rating < 1, className: "mt-3 w-full h-[52px] rounded-[16px] bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold disabled:opacity-40 active:scale-[0.99]", children: t.revSend })] })), state === 'done' && (_jsxs("div", { className: "mt-2 bg-[var(--panel)] border border-navy-line rounded-[20px] p-5 text-center", children: [_jsx("p", { className: "text-[15px] font-semibold text-[var(--mut)]", children: t.revThanksSub }), _jsx("button", { onClick: () => nav('/'), className: "mt-4 w-full h-[52px] rounded-[16px] bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold active:scale-[0.99]", children: t.revToMenu })] }))] })] }));
}
