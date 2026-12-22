import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { AdminTopBar, useAdmin } from './common';
import { haptic } from '../../lib/tg';
/* QR sharhlar: HAVOLALAR (doimiy Telegram + brauzer havolalari, eski kodlar) va KELGAN FIKRLAR.
   Doimiy havolalar QR qutilarga chop etiladi — hech qachon o'zgarmaydi; ochildi soni ko'rsatiladi. */
export default function AdminReviews() {
    return _jsx(Body, {});
}
const TG_LINK = 'https://tekit.uz/review_telegram';
const WEB_LINK = 'https://tekit.uz/review';
const botLinkOf = (code) => `https://t.me/tekitsushi_bot?start=${code}`;
/* Clipboard Telegram WebView'da odatda bloklangan: xavfsiz nusxalash */
async function copyText(text) {
    try {
        await navigator.clipboard?.writeText(text);
        return true;
    }
    catch { /* keyingi usul */ }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    }
    catch {
        return false;
    }
}
async function qrDataUrl(link, width = 360) {
    const QR = (await import('qrcode')).default;
    return QR.toDataURL(link, { width, margin: 2, color: { dark: '#101821', light: '#ffffff' } });
}
function dl(name, url) {
    const el = document.createElement('a');
    el.href = url;
    el.download = `${name}.png`;
    el.click();
}
function Body() {
    const { t, showToast } = useStore();
    const a = useAdmin();
    const reviews = a.data?.reviews || [];
    const codes = a.data?.review_codes || [];
    const clicks = a.data?.clicks || {};
    const [delArmed, setDelArmed] = React.useState(null);
    /* doimiy havola QR modali */
    const [popKind, setPopKind] = React.useState(null);
    const [popQr, setPopQr] = React.useState(null);
    async function openLinkQr(kind) {
        setPopKind(kind);
        setPopQr(null);
        try {
            setPopQr(await qrDataUrl(kind === 'tg' ? TG_LINK : WEB_LINK, 560));
        }
        catch { }
    }
    /* eski kod QR modali (faqat Telegram QR) */
    const [qrFor, setQrFor] = React.useState(null);
    const [qrUrl, setQrUrl] = React.useState(null);
    async function openQr(code) {
        setQrFor(code);
        setQrUrl(null);
        try {
            setQrUrl(await qrDataUrl(botLinkOf(code), 560));
        }
        catch { }
    }
    async function del(code) {
        if (delArmed !== code) {
            setDelArmed(code);
            setTimeout(() => setDelArmed(v => (v === code ? null : v)), 4000);
            return;
        }
        setDelArmed(null);
        try {
            const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() }, body: JSON.stringify({ action: 'review_delete', code }) });
            const j = await r.json().catch(() => null);
            if (r.ok && j?.ok) {
                haptic('success');
                showToast(t.aRevDeleted);
                a.refresh();
            }
            else {
                showToast(j?.error || t.aCustErr);
                haptic('error');
            }
        }
        catch {
            showToast(t.aCustErr);
        }
    }
    async function copyBot(code) {
        const ok = await copyText(botLinkOf(code));
        if (ok) {
            showToast(t.aRevCopied);
            haptic('success');
        }
        else {
            await openQr(code);
            showToast(t.aRevNoCopied);
        }
    }
    function shareBot() {
        if (!qrFor)
            return;
        const u = `https://t.me/share/url?url=${encodeURIComponent(botLinkOf(qrFor))}`;
        const tg = window.Telegram?.WebApp;
        if (tg?.openTelegramLink)
            tg.openTelegramLink(u);
        else
            window.open(u, '_blank');
    }
    const day = (d) => { try {
        return new Date(d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
    }
    catch {
        return '';
    } };
    const stars = (n) => '★★★★★'.slice(0, Math.max(0, Math.min(5, n))) + '☆☆☆☆☆'.slice(0, Math.max(0, 5 - n));
    const fmtPhone = (p) => {
        const d = String(p || '').replace(/\D/g, '');
        if (d.length === 12 && d.startsWith('998'))
            return `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
        return d ? `+${d}` : '';
    };
    const statLine = (c) => (c ? `${t.aRevOpens}: ${c.total ?? 0} · ${t.aRevToday}: ${c.today ?? 0}` : '');
    const miniBtn = 'h-[42px] px-3 rounded-[14px] border text-[12px] font-extrabold whitespace-nowrap';
    const permRow = (chip, label, link, kind) => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-2.5", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--btn)] border border-[var(--btn)] rounded-full px-2 py-0.5 shrink-0", children: chip }), _jsx("span", { className: "flex-1 truncate text-[13px] font-extrabold text-[var(--ink)]", children: label }), _jsx("button", { onClick: async () => { if (await copyText(link)) {
                            showToast(t.aRevCopied);
                            haptic('success');
                        } }, className: "text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap", children: t.aRevCopy }), _jsx("button", { onClick: () => openLinkQr(kind), className: "text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap", children: t.aRevQr })] }), _jsx("div", { className: "mt-0.5 text-[10.5px] font-bold text-[var(--mut3)]", children: statLine(clicks[kind]) })] }));
    return (_jsxs("div", { className: "pb-28", children: [_jsx(AdminTopBar, { title: t.aTabR }), _jsxs("div", { className: "px-4 mt-4", children: [_jsx("div", { className: "text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--mut)] px-1", children: t.aRevLinks }), _jsxs("div", { className: "mt-2 space-y-2", children: [permRow('TG', t.aRevBot, TG_LINK, 'tg'), permRow('WEB', t.aRevWeb, WEB_LINK, 'web'), codes.length > 0 && _jsx("div", { className: "pt-2 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--mut3)] px-1", children: t.aRevLegacy }), !a.ready && codes.length === 0 ? [0].map(i => _jsx("div", { className: "h-[56px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) :
                                codes.map(c => (_jsxs("div", { className: "flex items-center gap-2 bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 h-[56px]", children: [_jsx("span", { className: "font-mono font-bold text-[13.5px] text-[var(--ink)] flex-1 truncate", children: c.code }), !!c.used_at && _jsx("span", { className: "text-[10px] font-extrabold text-[var(--mut)] border border-navy-line rounded-full px-2 py-0.5", children: "\u2713" }), _jsx("span", { className: "text-[11px] font-bold text-[var(--mut3)] whitespace-nowrap", children: day(c.created_at) }), _jsx("button", { onClick: () => copyBot(c.code), className: "text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap", children: t.aRevCopy }), _jsx("button", { onClick: () => openQr(c.code), className: "text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap", children: t.aRevQr }), _jsx("button", { onClick: () => del(c.code), className: `${delArmed === c.code ? 'text-[#e5484d]' : 'text-[var(--mut)]'} text-[11px] font-extrabold px-1.5 py-1 whitespace-nowrap`, children: delArmed === c.code ? t.aRevDelQ : '\u2715' })] }, c.code)))] })] }), _jsxs("div", { className: "px-4 mt-5", children: [_jsx("div", { className: "text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--mut)] px-1", children: t.aRevReviews }), _jsx("div", { className: "mt-2 space-y-2", children: !a.ready && reviews.length === 0 ? [0, 1].map(i => _jsx("div", { className: "h-[88px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" }, i)) :
                            reviews.length === 0 ? (_jsxs("div", { className: "mt-3 text-center text-[14px] font-semibold text-[var(--mut)]", children: ["\u2014 ", t.aRevNoRev, " \u2014"] })) : reviews.map(r => (_jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "text-amber-400 text-[15px] leading-none tracking-[0.08em]", children: stars(r.rating) }), _jsx("span", { className: "ml-auto text-[11px] font-bold text-[var(--mut3)] whitespace-nowrap", children: day(r.created_at) })] }), _jsxs("div", { className: "mt-1.5 flex items-center gap-2 flex-wrap", children: [_jsx("span", { className: "text-[13px] font-extrabold text-[var(--ink)] truncate max-w-[60%]", children: r.name || '—' }), !!fmtPhone(r.phone) && _jsx("a", { href: `tel:${String(r.phone).replace(/\D/g, '')}`, className: "text-[12px] font-bold text-[var(--btn)] font-mono", children: fmtPhone(r.phone) })] }), !!r.text && _jsx("p", { className: "mt-1.5 text-[13.5px] font-semibold text-[var(--ink2)] leading-snug", children: r.text }), _jsx("div", { className: "mt-1 text-[10.5px] font-bold text-[var(--mut3)] font-mono", children: r.code || '—' })] }, r.id))) })] }), popKind && (_jsx("div", { className: "fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center px-4 pb-6", onClick: () => setPopKind(null), children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[22px] p-5 w-full max-w-[420px]", onClick: e => e.stopPropagation(), children: [_jsx("div", { className: "text-center text-[16px] font-extrabold text-[var(--ink)]", children: popKind === 'tg' ? t.aRevBot : t.aRevWeb }), popQr
                            ? _jsx("img", { src: popQr, alt: "QR", className: "mx-auto mt-4 w-[256px] h-[256px] rounded-[16px]" })
                            : _jsx("div", { className: "mx-auto mt-4 w-[256px] h-[256px] rounded-[16px] bg-white/60 animate-pulse" }), _jsx("div", { className: "mt-3 text-center text-[12px] font-semibold text-[var(--mut)] break-all select-text", children: popKind === 'tg' ? TG_LINK : WEB_LINK }), _jsxs("div", { className: "mt-4 grid grid-cols-2 gap-2", children: [_jsx("button", { onClick: async () => { if (await copyText(popKind === 'tg' ? TG_LINK : WEB_LINK)) {
                                        showToast(t.aRevCopied);
                                        haptic('success');
                                    } }, className: `${miniBtn} bg-transparent text-[var(--mut)] border-navy-line`, children: t.aRevCopy }), _jsx("button", { onClick: () => { if (popQr)
                                        dl(popKind === 'tg' ? 'tekit-review-telegram' : 'tekit-review', popQr); }, disabled: !popQr, className: `${miniBtn} bg-[var(--btn)] text-[var(--btn-ink)] border-transparent disabled:opacity-40`, children: t.aRevDownload })] })] }) })), qrFor && (_jsx("div", { className: "fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center px-4 pb-6", onClick: () => setQrFor(null), children: _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[22px] p-5 w-full max-w-[420px]", onClick: e => e.stopPropagation(), children: [_jsx("div", { className: "text-center font-mono font-extrabold text-[15px] text-[var(--ink)]", children: qrFor }), _jsxs("div", { className: "mt-4 bg-[var(--bg)] border border-navy-line rounded-[16px] p-4", children: [_jsx("div", { className: "text-center text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--mut)]", children: t.aRevTg }), qrUrl
                                    ? _jsx("img", { src: qrUrl, alt: "QR", className: "mx-auto mt-3 w-[256px] h-[256px] rounded-[14px]" })
                                    : _jsx("div", { className: "mx-auto mt-3 w-[256px] h-[256px] rounded-[14px] bg-white/60 animate-pulse" }), _jsx("div", { className: "mt-3 text-center text-[11.5px] font-semibold text-[var(--mut)] break-all select-text", children: botLinkOf(qrFor) }), _jsxs("div", { className: "mt-4 grid grid-cols-3 gap-2", children: [_jsx("button", { onClick: async () => { if (await copyText(botLinkOf(qrFor))) {
                                                showToast(t.aRevCopied);
                                                haptic('success');
                                            } }, className: `${miniBtn} bg-transparent text-[var(--mut)] border-navy-line`, children: t.aRevCopy }), _jsx("button", { onClick: () => { if (qrUrl)
                                                dl(qrFor, qrUrl); }, disabled: !qrUrl, className: `${miniBtn} bg-transparent text-[var(--mut)] border-navy-line disabled:opacity-40`, children: t.aRevDownload }), _jsx("button", { onClick: shareBot, className: `${miniBtn} bg-[var(--btn)] text-[var(--btn-ink)] border-transparent`, children: t.aRevShare })] })] })] }) }))] }));
}
