import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import Modal from './Modal';
import { useStore } from '../lib/store';
import { custOtpRequest, custOtpVerify } from '../lib/api';
const fmtPhone = (d) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
/* Telefonni SMS kod bilan tasdiqlash oynasi. Xarid paytida yoki profilga
   kirishda bir marta so'raladi; tasdiqlangach 180 kun qayta so'ralmaydi. */
export default function OtpModal({ open, onClose, phoneD, name, onVerified }) {
    const { t } = useStore();
    const [code, setCode] = React.useState('');
    const [wait, setWait] = React.useState(0);
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState('');
    const [dev, setDev] = React.useState('');
    React.useEffect(() => {
        if (!wait)
            return;
        const tm = setInterval(() => setWait((w) => (w > 0 ? w - 1 : 0)), 1000);
        return () => clearInterval(tm);
    }, [wait]);
    /* Oyna ochilishi bilan kod yuboriladi */
    React.useEffect(() => {
        if (!open || phoneD.length !== 9)
            return;
        setCode('');
        setErr('');
        setDev('');
        setBusy(false);
        let dead = false;
        (async () => {
            try {
                const j = await custOtpRequest(phoneD);
                if (dead)
                    return;
                setWait(j.wait || 60);
                if (j.dev_code)
                    setDev(j.dev_code);
            }
            catch {
                if (!dead)
                    setErr(t.otpFail);
            }
        })();
        return () => { dead = true; };
    }, [open, phoneD]);
    async function verify() {
        if (code.length !== 6 || busy)
            return;
        setBusy(true);
        setErr('');
        try {
            const c = await custOtpVerify(phoneD, code, name);
            setCode('');
            setDev('');
            setBusy(false);
            onVerified(c);
        }
        catch (e) {
            setErr(e?.code === 'wrong_code' || e?.code === 'expired' || e?.code === 'no_code' ? t.otpWrong : t.otpFail);
            setBusy(false);
        }
    }
    return (_jsxs(Modal, { open: open, onClose: () => { onClose(); setErr(''); }, title: t.otpTitle, width: 420, children: [_jsx("p", { className: "text-[13.5px] text-[var(--mut2)] font-medium", children: t.otpSub.replace('{phone}', '+998 ' + fmtPhone(phoneD)) }), _jsx("input", { "data-autofocus": true, value: code, onChange: (e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6)), inputMode: "numeric", autoComplete: "one-time-code", placeholder: "\u2013\u2013\u2013\u2013\u2013\u2013", className: "mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[18px] font-extrabold tracking-[8px] text-center outline-none focus:border-navy" }), dev ? _jsx("p", { className: "mt-2 text-[12px] font-bold text-[var(--mut2)]", children: t.otpDevCode.replace('{code}', dev) }) : null, err ? _jsx("p", { className: "mt-2 text-[12.5px] font-bold text-red-600", children: err }) : null, _jsx("button", { disabled: busy || code.length !== 6, onClick: verify, className: "mt-4 w-full bg-[var(--acc-on-dark)] text-white text-[14.5px] font-extrabold rounded-xl py-3 disabled:opacity-50 cursor-pointer disabled:cursor-default", children: busy ? '…' : t.otpVerifyBtn }), _jsx("button", { disabled: wait > 0 || busy, onClick: async () => {
                    if (phoneD.length !== 9)
                        return;
                    setErr('');
                    setDev('');
                    try {
                        const j = await custOtpRequest(phoneD);
                        setWait(j.wait || 60);
                        if (j.dev_code)
                            setDev(j.dev_code);
                    }
                    catch {
                        setErr(t.otpFail);
                    }
                }, className: "mt-3 w-full text-center text-[12.5px] font-bold text-[var(--mut2)] disabled:opacity-50 cursor-pointer disabled:cursor-default", children: wait > 0 ? t.otpResendIn.replace('{s}', String(wait)) : t.otpResend })] }));
}
