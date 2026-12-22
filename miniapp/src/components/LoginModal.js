import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../lib/store';
import { lockPageScroll } from '../lib/scrolllock';
import { haptic } from '../lib/tg';
import { custOtpRequest, custOtpVerify } from '../lib/api';
import { useBackLayer } from '../lib/backstack';
import { IcChevL, IcX } from './ui';
const fmtD = (d) => {
    if (d.startsWith('998'))
        return [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean).join(' ');
    return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
};
const to9 = (d) => (d.length === 12 && d.startsWith('998') ? d.slice(3) : d);
const okPh = (d) => d.length === 9 || (d.length === 12 && d.startsWith('998'));
/* Veb uchun login popapi: to'liq ekran, orqa fon xiralashadi (blur). Ikki qadam:
   1) telefon raqam — maydon foydalanuvchi yozgan 998 ni O'CHIRMAYDI (998 bilan
      yozilsa ham qoladi, 9 xona bo'lsa ham qabul qilinadi);
   2) SMS kelgan 6 xonali kod (qayta yuborish taymeri bilan).
   Telegramda yopishni native BackButton bajaradi, brauzerda chapdagi orqaga tugmasi. */
export default function LoginModal({ open, onClose, initialPhoneD, onVerified }) {
    const { t } = useStore();
    const [step, setStep] = React.useState('phone');
    const [phone, setPhone] = React.useState('');
    const [code, setCode] = React.useState('');
    const [wait, setWait] = React.useState(0);
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState('');
    const stepRef = React.useRef(step);
    stepRef.current = step;
    /* Orqaga tugmasi: kod bosqichida raqamga qaytadi, boshqacha bo'lsa modalni yopadi */
    const goBack = () => { if (stepRef.current === 'code') {
        setStep('phone');
        setErr('');
    }
    else
        onClose(); };
    const zLogin = useBackLayer(open, goBack);
    /* Maydonlar nazor qilinmaydigan (uncontrolled) rejimda yuritiladi: ba'zi
       vebviewlar (masalan Telegram Desktop) controlled inputda kiritilgan
       belgilarni yutib yuboradi. Qiymat DOMda saqlanadi, holat faqat o'qish uchun. */
    const phRef = React.useRef(null);
    const codeRef = React.useRef(null);
    const onPhInput = () => {
        const el = phRef.current;
        if (!el)
            return;
        const digits = el.value.replace(/\D/g, '').slice(0, 12);
        setPhone(digits);
        setErr('');
        const f = fmtD(digits);
        if (el.value !== f) {
            el.value = f;
            try {
                el.setSelectionRange(f.length, f.length);
            }
            catch { }
        }
    };
    const onCodeInput = () => {
        const el = codeRef.current;
        if (!el)
            return;
        const digits = el.value.replace(/\D/g, '').slice(0, 6);
        setCode(digits);
        if (el.value !== digits) {
            el.value = digits;
            try {
                el.setSelectionRange(digits.length, digits.length);
            }
            catch { }
        }
    };
    /* Ochilish: saqlangan raqam bo'lsa darhol kod qadamiga o'tamiz va kod yuboramiz */
    React.useEffect(() => {
        if (!open)
            return;
        const has = !!(initialPhoneD && initialPhoneD.length === 9);
        setStep(has ? 'code' : 'phone');
        setPhone(has ? '998' + initialPhoneD : '');
        setCode('');
        setErr('');
        setBusy(false);
        setWait(0);
        if (!has)
            return;
        let dead = false;
        (async () => {
            try {
                const j = await custOtpRequest(initialPhoneD);
                if (!dead)
                    setWait(j.wait || 60);
            }
            catch {
                if (!dead)
                    setErr(t.otpFail);
            }
        })();
        return () => { dead = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    React.useEffect(() => {
        if (!wait)
            return;
        const tm = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000);
        return () => clearInterval(tm);
    }, [wait]);
    React.useEffect(() => {
        if (!open)
            return;
        /* prevScrollY qulf qo'yilishidan OLDIN olinadi: overflow:hidden scrollY'ni 0 ga qaytaradi */
        const prevScrollY = window.scrollY;
        const unlock = lockPageScroll();
        const onKey = (e) => { if (e.key === 'Escape')
            onClose(); };
        document.addEventListener('keydown', onKey);
        const id = window.setTimeout(() => {
            const el = document.querySelector('[data-autofocus]');
            el?.focus();
        }, 60);
        return () => {
            window.clearTimeout(id);
            unlock();
            document.removeEventListener('keydown', onKey);
            if (Math.abs(window.scrollY - prevScrollY) > 2)
                window.scrollTo(0, prevScrollY);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    async function sendCode() {
        if (!okPh(phone) || busy)
            return;
        setBusy(true);
        setErr('');
        try {
            const j = await custOtpRequest(to9(phone));
            setWait(j.wait || 60);
            setCode('');
            setStep('code');
            haptic('success');
        }
        catch {
            setErr(t.otpFail);
        }
        setBusy(false);
    }
    async function verify() {
        if (code.length !== 6 || busy)
            return;
        setBusy(true);
        setErr('');
        try {
            const c = await custOtpVerify(to9(phone), code);
            setCode('');
            setBusy(false);
            onVerified(c);
        }
        catch (e) {
            setErr(e?.code === 'wrong_code' || e?.code === 'expired' || e?.code === 'no_code' ? t.otpWrong : t.otpFail);
            setBusy(false);
        }
    }
    if (!open)
        return null;
    return createPortal(_jsxs("div", { className: "fixed inset-0 z-[90]", style: zLogin ? { zIndex: zLogin } : undefined, children: [_jsx("div", { className: "absolute inset-0 bg-black/55 backdrop-blur-md", onClick: onClose }), _jsx("div", { className: "absolute inset-0 grid place-items-center p-4 pointer-events-none", children: _jsxs("div", { role: "dialog", "aria-modal": "true", "aria-label": t.login, className: "pointer-events-auto relative w-[min(380px,92vw)] bg-[var(--sheet)] rounded-[24px] shadow-[0_40px_120px_rgba(4,10,40,.55)] p-5 anim-modal", children: [_jsx("button", { onClick: () => { if (step === 'code') {
                                setStep('phone');
                                setErr('');
                            }
                            else
                                onClose(); }, "aria-label": "back", className: "absolute top-4 left-4 w-9 h-9 rounded-full bg-[var(--panel)] border border-[var(--line2)] grid place-items-center text-[var(--mut2)] hover:text-[var(--ink)] active:scale-90 transition-all cursor-pointer", children: _jsx(IcChevL, { s: 16 }) }), _jsx("button", { onClick: onClose, "aria-label": "close", className: "absolute top-4 right-4 w-9 h-9 rounded-full bg-[var(--panel)] border border-[var(--line2)] grid place-items-center text-[var(--mut2)] hover:text-[var(--ink)] active:scale-90 transition-all cursor-pointer", children: _jsx(IcX, { s: 16 }) }), step === 'phone' ? (_jsxs("div", { children: [_jsx("div", { className: "text-[17px] font-extrabold text-center", children: t.login }), _jsx("div", { className: "mt-5 mb-1.5 text-[12px] font-bold text-[var(--mut2)]", children: t.phone }), _jsx("input", { "data-autofocus": true, ref: phRef, defaultValue: fmtD(phone), onInput: onPhInput, onChange: onPhInput, type: "tel", inputMode: "numeric", autoComplete: "tel-national", placeholder: "998 90 123 45 67", className: "w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[15px] font-semibold tracking-wide outline-none focus:border-navy" }), err ? _jsx("p", { className: "mt-2 text-[12.5px] font-bold text-red-600", children: err }) : null, _jsx("button", { disabled: !okPh(phone) || busy, onClick: sendCode, className: "mt-4 w-full bg-[var(--acc-on-dark)] text-white text-[14.5px] font-extrabold rounded-xl py-3 disabled:opacity-50 cursor-pointer disabled:cursor-default", children: busy ? '…' : t.obNext })] })) : (_jsxs("div", { children: [_jsx("div", { className: "text-[17px] font-extrabold text-center", children: t.otpTitle }), _jsx("p", { className: "mt-1.5 text-[13.5px] text-[var(--mut2)] font-medium text-center", children: t.otpSub.replace('{phone}', '+' + fmtD(phone)) }), _jsx("input", { "data-autofocus": true, ref: codeRef, defaultValue: "", onInput: onCodeInput, onChange: onCodeInput, inputMode: "numeric", autoComplete: "one-time-code", placeholder: "\u2013\u2013\u2013\u2013\u2013\u2013", className: "mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[18px] font-extrabold tracking-[8px] text-center outline-none focus:border-navy" }), err ? _jsx("p", { className: "mt-2 text-[12.5px] font-bold text-red-600", children: err }) : null, _jsx("button", { disabled: busy || code.length !== 6, onClick: verify, className: "mt-4 w-full bg-[var(--acc-on-dark)] text-white text-[14.5px] font-extrabold rounded-xl py-3 disabled:opacity-50 cursor-pointer disabled:cursor-default", children: busy ? '…' : t.otpVerifyBtn }), _jsx("button", { disabled: wait > 0 || busy, onClick: async () => {
                                        if (!okPh(phone) || busy)
                                            return;
                                        setErr('');
                                        try {
                                            const j = await custOtpRequest(to9(phone));
                                            setWait(j.wait || 60);
                                        }
                                        catch {
                                            setErr(t.otpFail);
                                        }
                                    }, className: "mt-3 w-full text-center text-[12.5px] font-bold text-[var(--mut2)] disabled:opacity-50 cursor-pointer disabled:cursor-default", children: wait > 0 ? t.otpResendIn.replace('{s}', String(wait)) : t.otpResend })] }))] }) })] }), document.body);
}
