import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useStore } from '../../lib/store';
import { tgUser, haptic, hasNativeBack } from '../../lib/tg';
import { setPageBack, goBackOr } from '../../lib/backstack';
import { adminSession } from '../../lib/api';
import { adminKeyGet, adminKeySet, adminKeyClear, adminOkGet, adminOkSet, adminDataGet, adminDataSet, migrateLegacyAdminStorage } from '../../lib/adminkey';
import { authHeaders, tgOAuthStart, tgOAuthConfigured, tgOAuthFinish, tgOAuthStartUser, startSessionWatch } from '../../lib/admin';
import { ThemeToggle } from '../../components/ui';
const EMPTY_DATA = { orders: [], stats: null, cats: [], items: [], promos: [], reviews: [], review_codes: [] };
const ACtx = React.createContext(null);
export const useAdmin = () => React.useContext(ACtx);
export function AdminGate({ children, tabs }) {
    const { role, showToast } = useStore();
    const uid = tgUser()?.id;
    const [key, setKey] = React.useState(() => { migrateLegacyAdminStorage(); return adminKeyGet(); });
    const [wasOk] = React.useState(() => adminOkGet());
    const { roleReady } = useStore();
    const [phoneLogin, setPhoneLogin] = React.useState(false);
    const [phone, setPhone] = React.useState('');
    const [ppass, setPpass] = React.useState('');
    const [pbusy, setPbusy] = React.useState(false);
    const [perr, setPerr] = React.useState('');
    const { t } = useStore();
    const [sessOk, setSessOk] = React.useState(false);
    const [oauthOk, setOauthOk] = React.useState(tgOAuthConfigured());
    const [tgState, setTgState] = React.useState('');
    const [tgErr, setTgErr] = React.useState(null);
    const [checking, setChecking] = React.useState(true);
    const [data, setData] = React.useState(() => adminDataGet());
    const roleOk = !!uid && role === 'admin';
    React.useEffect(() => { startSessionWatch(); }, []);
    /* Build'da VITE_TELEGRAM_LOGIN_CLIENT_ID bo'lmasa ham tugma chiqsin:
       server botinfo orqali botning raqamli id'ini beradi (oauth.telegram.org
       client_id sifatida aynan raqamli id oladi). */
    React.useEffect(() => {
        if (tgOAuthConfigured() || tgUser())
            return;
        let alive = true;
        fetch('/api/auth?action=botinfo').then(r => r.ok ? r.json() : null).then(j => {
            if (alive && j?.ok && j.id)
                setOauthOk(true);
        }).catch(() => { });
        return () => { alive = false; };
    }, []);
    const verify = React.useCallback(async (k) => {
        if (!k)
            return false;
        try {
            const r = await fetch('/api/admin?action=promos', { headers: { 'X-Admin-Key': k } });
            if (r.ok) {
                adminKeySet(k);
                adminOkSet();
                return true;
            }
            return false;
        }
        catch {
            return false;
        }
    }, []);
    React.useEffect(() => {
        if (roleOk) {
            adminOkSet();
            return;
        }
        if (!key)
            return;
        verify(key).then(ok => { if (!ok) {
            adminKeyClear();
            setKey('');
        } });
    }, [roleOk, key, verify]);
    // Telefon bilan kirish: bazada telefon raqami bor admin bormi — serverdan so'raymiz
    React.useEffect(() => {
        let alive = true;
        fetch('/api/admin?type=phone-auth').then(r => r.ok ? r.json() : null).then(j => {
            if (alive && j?.ok && j.phone_login)
                setPhoneLogin(true);
        }).catch(() => { });
        return () => { alive = false; };
    }, []);
    const phoneLoginSubmit = React.useCallback(async () => {
        setPbusy(true);
        setPerr('');
        try {
            const r = await fetch('/api/admin?type=phone-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, password: ppass }) });
            const j = await r.json().catch(() => null);
            if (j?.ok) {
                setSessOk(true);
                haptic('success');
            }
            else {
                setPerr(t.aPhoneErr);
                haptic('error');
            }
        }
        catch {
            setPerr(t.aPhoneErr);
        }
        finally {
            setPbusy(false);
        }
    }, [phone, ppass, t]);
    // Brauzer sessiyasi (Telegram Login cookie) va OAuth qaytishi
    React.useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const res = await tgOAuthFinish();
                if (!alive)
                    return;
                if (res?.status === 'ok')
                    setSessOk(true);
                else if (res) {
                    setTgState(res.status);
                    if (res.status === 'fail')
                        setTgErr(res.error || null);
                }
            }
            catch { }
            try {
                if (await adminSession()) {
                    if (alive)
                        setSessOk(true);
                }
            }
            catch { }
            if (alive)
                setChecking(false);
        })();
        return () => { alive = false; };
    }, []);
    const update = React.useCallback((patch) => {
        setData(d => {
            const n = { ...(d || EMPTY_DATA), ...patch };
            adminDataSet(n);
            return n;
        });
    }, []);
    const refresh = React.useCallback(async () => {
        try {
            const r = await fetch('/api/admin?action=bootstrap', { headers: authHeaders(key, role, uid) });
            if (!r.ok)
                return;
            const j = await r.json();
            if (j?.ok) {
                const n = { orders: j.orders || [], stats: j.stats || null, cats: j.cats || [], items: j.items || [], promos: j.promos || [], reviews: j.reviews || [], review_codes: j.review_codes || [] };
                setData(n);
                adminDataSet(n);
            }
        }
        catch { }
    }, [key, role, uid]);
    React.useEffect(() => {
        if (!(!!key || roleOk))
            return;
        refresh();
    }, [refresh]);
    React.useEffect(() => {
        if (sessOk)
            refresh();
    }, [sessOk, refresh]);
    const H = React.useCallback(() => (sessOk && !key && !roleOk ? {} : authHeaders(key, role, uid)), [sessOk, key, role, uid]);
    const refreshSess = React.useCallback(async () => {
        try {
            const r = await fetch('/api/admin?action=bootstrap', { headers: H() });
            if (!r.ok)
                return;
            const j = await r.json();
            if (j?.ok) {
                const n = { orders: j.orders || [], stats: j.stats || null, cats: j.cats || [], items: j.items || [], promos: j.promos || [], reviews: j.reviews || [], review_codes: j.review_codes || [] };
                setData(n);
                adminDataSet(n);
            }
        }
        catch { }
    }, [H]);
    const ctx = {
        key, roleOk, uid,
        h: H,
        ready: !!key || roleOk || sessOk,
        data: data || EMPTY_DATA,
        update, refresh: sessOk ? refreshSess : refresh,
        refreshRole: () => { },
    };
    /* wasOk faqat tekshiruv tugaguncha: tirik sessiyasiz eski kesh bilan
       admin ochilib qolmasin. */
    const authed = !!key || roleOk || sessOk || (wasOk && checking);
    if (!authed) {
        return (_jsx("div", { className: "min-h-[100dvh] flex items-center justify-center px-4 py-10", children: _jsxs("div", { className: "w-full max-w-[400px]", children: [_jsxs("div", { className: "flex items-center justify-center -space-x-3", children: [_jsx("span", { className: "relative z-10 w-16 h-16 rounded-full bg-[#229ED9] grid place-items-center text-white shadow-lg", children: _jsx(IcPlane, { s: 26 }) }), _jsx("span", { className: "w-16 h-16 rounded-full tekit-pattern grid place-items-center text-[30px] shadow-lg", children: "\uD83D\uDD10" })] }), _jsx("h1", { className: "mt-4 text-center text-[19px] font-extrabold", children: t.aTgLogin }), _jsx("p", { className: "mt-1.5 text-center text-[13px] font-medium text-[var(--mut2)] leading-relaxed", children: t.aTgSub }), (tgOAuthConfigured() || oauthOk) && !tgUser() && (_jsx(_Fragment, { children: _jsxs("button", { onClick: () => tgOAuthStart(), className: "press mt-5 w-full py-3.5 rounded-full bg-[#229ED9] text-white text-[15px] font-extrabold shadow-[0_10px_22px_-8px_rgba(34,158,217,.7)] active:scale-[.98] transition-transform flex items-center justify-center gap-2.5", children: [_jsx(IcPlane, { s: 18 }), t.aTgLogin] }) })), tgState === 'pending' && _jsx("div", { className: "mt-3 text-center text-[12.5px] font-bold", children: t.aTgPending }), tgState === 'fail' && _jsx("div", { className: "mt-2 text-center text-[12.5px] font-bold a-bad-text", children: tgFailText(tgErr, t) }), _jsxs("a", { href: "https://t.me/tekitsushi_bot", target: "_blank", rel: "noreferrer", className: "mt-3 block text-center text-[12.5px] font-bold text-[#229ED9] hover:underline", children: [t.aTgOpenBot, " \u00B7 @tekitsushi_bot"] }), _jsxs("div", { className: "mt-5 flex items-center gap-3 text-[11px] font-bold text-[var(--mut)]", children: [_jsx("span", { className: "h-px flex-1 bg-[var(--line2)]" }), _jsx("span", { children: "yoki" }), _jsx("span", { className: "h-px flex-1 bg-[var(--line2)]" })] }), phoneLogin && (_jsxs(_Fragment, { children: [_jsx("p", { className: "mt-4 text-center text-[13px] font-semibold text-[var(--mut3)]", children: t.aPhone }), _jsx("input", { value: phone, onChange: e => setPhone(e.target.value), type: "tel", inputMode: "numeric", className: "mt-2.5 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium outline-none focus:border-[var(--btn)]", placeholder: "+998 90 123 45 67" }), _jsx("input", { value: ppass, onChange: e => setPpass(e.target.value), type: "password", className: "mt-2.5 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium outline-none focus:border-[var(--btn)]", placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" }), _jsx("button", { onClick: () => { void phoneLoginSubmit(); }, disabled: pbusy, className: "press mt-3 w-full py-3.5 rounded-2xl bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold shadow-[0_10px_22px_-8px_rgba(15,30,154,.6)] active:scale-[.98] transition-transform disabled:opacity-60", children: t.login }), perr && _jsx("div", { className: "mt-2 text-center text-[12.5px] font-bold a-bad-text", children: perr })] }))] }) }));
    }
    return _jsxs(ACtx.Provider, { value: ctx, children: [children, tabs && _jsx(AdminTabBar, {})] });
}
/* Telegram kuchi: rasmiy paper-plane belgisi */
function IcPlane({ s = 22 }) {
    return (_jsx("svg", { width: s, height: s, viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true", children: _jsx("path", { d: "M9.04 15.51 8.9 19.1c.36 0 .52-.16.71-.35l1.7-1.63 3.53 2.59c.65.36 1.11.17 1.28-.6l2.32-10.9c.21-.98-.35-1.37-.99-1.13L4.09 11.4c-.95.37-.93.9-.16 1.14l3.5 1.09 8.13-5.13c.38-.25.73-.11.44.14z" }) }));
}
/* Telegram Login (yangi OIDC oqimi): popup widget o'rniga to'liq sahifa yo'naltirish.
   scope 'user': mijoz sifatida kirish (Onboarding). Admin oqimi tgOAuthStart bilan. */
export function TelegramWidget({ onResult, scope, label, phoneLabel }) {
    React.useEffect(() => {
        if (scope !== 'user')
            return;
        const handler = (e) => {
            const j = (e.detail || {});
            onResult(j.ok ? 'ok' : (j.pending ? 'pending' : 'fail'), j);
        };
        window.addEventListener('tk-tg-oidc', handler);
        return () => window.removeEventListener('tk-tg-oidc', handler);
    }, []);
    if (scope !== 'user')
        return null;
    return (_jsxs("div", { children: [_jsxs("button", { onClick: () => { void tgOAuthStartUser(); }, className: "press w-full py-3.5 rounded-full bg-[#229ED9] text-white text-[14.5px] font-extrabold shadow-[0_10px_22px_-8px_rgba(34,158,217,.7)] active:scale-[.98] transition-transform flex items-center justify-center gap-2.5", children: [_jsx(IcPlane, { s: 17 }), label || 'Telegram orqali kirish'] }), phoneLabel && (_jsxs("button", { onClick: () => { void tgOAuthStartUser(); }, className: "press w-full pt-2.5 pb-0.5 text-[12.5px] font-bold text-[#229ED9] flex items-center justify-center gap-1", children: [phoneLabel, _jsx("span", { className: "text-[14px] leading-none font-extrabold", children: "\u203A" })] }))] }));
}
export function AdminTopBar({ title, right, back }) {
    React.useEffect(() => {
        setPageBack(!!back && hasNativeBack() ? () => goBackOr(() => { window.location.assign('/admin'); }) : null);
        return () => setPageBack(null);
    }, [back]);
    return (_jsx("header", { className: "sticky top-0 z-30 bg-paper border-b border-navy-line", style: { paddingTop: 'calc(10px + var(--sat))' }, children: _jsxs("div", { className: "grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 px-4 pb-2.5", children: [_jsx("div", {}), _jsx("div", { className: "text-[16.5px] font-extrabold truncate text-center", children: title }), _jsx("div", { className: "flex items-center justify-end gap-2", children: right })] }) }));
}
export function Toggle({ on, onChange }) {
    return (_jsx("button", { onClick: e => { e.stopPropagation(); onChange(!on); haptic(); }, className: `press relative w-[46px] h-[28px] rounded-full transition-colors duration-200 ${on ? 'bg-[var(--chip-on)]' : 'bg-[var(--line2)]'}`, children: _jsx("span", { className: `absolute top-[3px] w-[22px] h-[22px] rounded-full bg-[var(--chip-on-ink)] shadow transition-all duration-200 ${on ? 'left-[21px]' : 'left-[3px]'}` }) }));
}
export function Field({ label, children }) {
    return (_jsxs("label", { className: "block", children: [_jsx("div", { className: "text-[11.5px] font-extrabold uppercase tracking-wide text-[var(--mut)] mb-1.5", children: label }), children] }));
}
export const inputCls = "w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-3 text-[14px] font-medium outline-none focus:border-[var(--btn)] focus:ring-2 focus:ring-[rgba(41,168,224,.3)] placeholder:text-[var(--ink3)]";
export function Btn({ children, onClick, kind = 'primary', disabled, small }) {
    const cls = {
        primary: 'bg-[var(--btn)] text-[var(--btn-ink)] shadow-[0_8px_18px_-8px_rgba(15,30,154,.55)]',
        ghost: 'bg-[var(--panel)] text-navy-ink border border-navy-line',
        soft: 'bg-navy-soft text-navy-ink',
        danger: 'bg-[rgba(239,68,68,.12)] a-bad-text border border-[rgba(239,68,68,.35)]',
    }[kind];
    return (_jsx("button", { onClick: onClick, disabled: disabled, className: `press ${small ? 'px-3 py-2 text-[12.5px] rounded-xl' : 'w-full py-3.5 text-[14.5px] rounded-2xl'} font-extrabold ${cls} disabled:opacity-40 active:scale-[.97] transition-all`, children: children }));
}
export function Modal({ open, onClose, title, children }) {
    React.useEffect(() => {
        if (!open)
            return;
        const onKey = (e) => { if (e.key === 'Escape')
            onClose(); };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
    }, [open, onClose]);
    if (!open)
        return null;
    return createPortal(_jsxs("div", { className: "fixed inset-0 z-50", role: "dialog", "aria-modal": "true", "aria-label": title, children: [_jsx("div", { className: "absolute inset-0 bg-black/45 backdrop-blur-[2px]", onClick: onClose }), _jsx("div", { className: "absolute inset-0 flex items-end lg:items-center lg:justify-center pointer-events-none px-0 lg:px-4", children: _jsxs("div", { className: "anim-sheet pointer-events-auto w-full lg:w-[440px] bg-paper rounded-t-[26px] lg:rounded-[26px] px-5 pt-3 shadow-[0_-18px_40px_-20px_rgba(15,30,154,.35)] lg:shadow-[0_24px_60px_rgba(15,30,154,.28)]", style: { paddingBottom: 'calc(20px + var(--sab))' }, children: [_jsx("div", { className: "mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--line2)] lg:hidden" }), _jsx("div", { className: "text-[17px] font-extrabold", children: title }), _jsx("div", { className: "mt-3", children: children })] }) })] }), document.body);
}
export function StatTile({ label, value, accent, sub }) {
    return (_jsxs("div", { className: `rounded-[20px] p-4 ${accent ? 'tekit-pattern text-white shadow-[0_12px_28px_-12px_rgba(15,30,154,.5)]' : 'bg-[var(--panel)] border border-navy-line'}`, children: [_jsx("div", { className: `text-[11.5px] font-bold uppercase tracking-wide ${accent ? 'text-white/75' : 'text-[var(--mut)]'}`, children: label }), _jsx("div", { className: "mt-1.5 text-[21px] font-extrabold tracking-tight leading-none", children: value }), sub && _jsx("div", { className: `mt-1 text-[11.5px] font-semibold ${accent ? 'text-white/75' : 'text-[var(--mut)]'}`, children: sub })] }));
}
const TAB_ICON = {
    orders: _jsxs("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M8 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-2" }), _jsx("rect", { x: "8", y: "2", width: "8", height: "4", rx: "1" }), _jsx("path", { d: "M8 11h8M8 15h5" })] }),
    menu: _jsxs("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "3", y: "3", width: "7", height: "7", rx: "2" }), _jsx("rect", { x: "14", y: "3", width: "7", height: "7", rx: "2" }), _jsx("rect", { x: "3", y: "14", width: "7", height: "7", rx: "2" }), _jsx("rect", { x: "14", y: "14", width: "7", height: "7", rx: "2" })] }),
    promos: _jsxs("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "3", y: "8", width: "18", height: "4", rx: "1" }), _jsx("path", { d: "M12 8v13" }), _jsx("path", { d: "M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" }), _jsx("path", { d: "M7.5 8a2.5 2.5 0 0 1 0-5C9.5 3 11 5 12 8c1-3 2.5-5 4.5-5a2.5 2.5 0 0 1 0 5" })] }),
    customers: _jsxs("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }), _jsx("circle", { cx: "9", cy: "7", r: "4" }), _jsx("path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }), _jsx("path", { d: "M16 3.13a4 4 0 0 1 0 7.75" })] }),
    dash: _jsxs("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M4 20V10" }), _jsx("path", { d: "M10 20V4" }), _jsx("path", { d: "M16 20v-7" }), _jsx("path", { d: "M22 20H2" })] }),
    access: _jsx("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }) }),
    fikrlar: _jsx("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" }) }),
    coins: _jsxs("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("circle", { cx: "12", cy: "12", r: "9" }), _jsx("path", { d: "M12 6.5v11M9 9c0-1.4 1.3-2.5 3-2.5s3 1.1 3 2.5c0 2.7-6 1.8-6 4.5 0 1.4 1.3 2.5 3 2.5s3-1.1 3-2.5" })] }),
    reviews: _jsx("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" }) }),
};
/* Telegram kirish xatosini tushunarli qilib ko'rsatish. */
function tgFailText(err, t) {
    if (err === 'invalid_client')
        return t.aTgErrClient;
    if (err === 'state')
        return t.aTgErrState;
    if (err === 'rate')
        return t.aTgErrRate;
    if (err && err !== 'unknown')
        return `${t.aTgErr} (${err})`;
    return t.aTgErr;
}
export function AdminShell({ children }) {
    return (_jsxs(AdminGate, { tabs: true, children: [_jsx(AdminSidebar, {}), _jsx("div", { className: "tk-admin lg:pl-[248px]", style: { paddingTop: 'var(--sat, 0px)' }, children: children })] }));
}
function AdminSidebar() {
    const nav = useNavigate();
    const loc = useLocation();
    const { t } = useStore();
    const a = useAdmin();
    const pending = (a.data?.orders || []).filter((o) => o.status === 'new').length;
    const items = [
        { id: 'orders', to: '/admin', label: t.aTabO, icon: TAB_ICON.orders },
        { id: 'menu', to: '/admin/menu', label: t.aTabM, icon: TAB_ICON.menu },
        { id: 'fikrlar', to: '/admin/fikrlar', label: t.aTabF, icon: TAB_ICON.fikrlar },
        { id: 'coins', to: '/admin/coins', label: t.aTabCoins, icon: TAB_ICON.coins },
        { id: 'promos', to: '/admin/promos', label: t.aTabP, icon: TAB_ICON.promos },
        { id: 'reviews', to: '/admin/reviews', label: t.aTabR, icon: TAB_ICON.reviews },
        { id: 'dash', to: '/admin/dash', label: t.aTabD, icon: TAB_ICON.dash },
        { id: 'customers', to: '/admin/customers', label: t.aTabC, icon: TAB_ICON.customers },
        { id: 'access', to: '/admin/access', label: t.aTabA, icon: TAB_ICON.access },
    ];
    const on = (to) => to === '/admin' ? loc.pathname === '/admin' || loc.pathname === '/admin/orders' : loc.pathname.startsWith(to);
    return (_jsxs("aside", { className: "hidden lg:flex fixed left-0 top-0 bottom-0 w-[248px] z-40 bg-[var(--panel)] border-r border-navy-line flex-col", children: [_jsxs("div", { className: "px-5 pt-5 pb-6 flex items-center justify-between gap-2", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("img", { src: "/logo.png", className: "w-10 h-10 rounded-xl bg-navy-soft", alt: "" }), _jsxs("div", { children: [_jsx("div", { className: "text-[15px] font-extrabold text-[var(--btn)] leading-tight", children: "Tekit" }), _jsx("div", { className: "text-[10px] font-extrabold text-[var(--mut)] uppercase tracking-[0.18em] mt-0.5", children: "Admin panel" })] })] }), _jsx(ThemeToggle, {})] }), _jsx("nav", { className: "flex-1 px-3 space-y-1", children: items.map(it => {
                    const act = on(it.to);
                    return (_jsxs("button", { onClick: () => { if (!act) {
                            haptic();
                            nav(it.to);
                        } }, className: `w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-[13.5px] font-extrabold transition-colors ${act ? 'bg-[var(--btn)] text-[var(--btn-ink)] shadow-[0_8px_18px_-8px_rgba(15,30,154,.55)]' : 'text-[var(--mut3)] hover:bg-navy-soft'}`, children: [_jsx("span", { className: act ? 'text-[var(--btn-ink)]' : 'text-[var(--mut)]', children: it.icon }), _jsx("span", { className: "flex-1 text-left", children: it.label }), it.id === 'orders' && !!pending && (_jsx("span", { className: "min-w-[19px] h-[19px] px-1 rounded-full bg-red-600 text-white text-[10.5px] font-extrabold grid place-items-center leading-none", children: pending }))] }, it.id));
                }) }), _jsx("div", { className: "px-5 py-4 text-[10.5px] font-bold text-[var(--ink3)]", children: "Tekit Sushi \u00B7 v1.0" })] }));
}
function AdminTabBar() {
    const nav = useNavigate();
    const loc = useLocation();
    const { t } = useStore();
    const a = useAdmin();
    const pending = (a.data?.orders || []).filter((o) => o.status === 'new').length;
    const tabs = [
        { id: 'orders', to: '/admin', label: t.aTabO, icon: 'orders' },
        { id: 'menu', to: '/admin/menu', label: t.aTabM, icon: 'menu' },
        { id: 'promos', to: '/admin/promos', label: t.aTabP, icon: 'promos' },
        { id: 'reviews', to: '/admin/reviews', label: t.aTabR, icon: 'reviews' },
        { id: 'dash', to: '/admin/dash', label: t.aTabD, icon: 'dash' },
        { id: 'customers', to: '/admin/customers', label: t.aTabC, icon: 'customers' },
        { id: 'access', to: '/admin/access', label: t.aTabA, icon: 'access' },
    ];
    const on = (to) => to === '/admin' ? loc.pathname === '/admin' || loc.pathname === '/admin/orders' : loc.pathname.startsWith(to);
    const onIdx = tabs.findIndex(tb => on(tb.to));
    /* Mijoz taraf Navbar bilan bir xil dizayn (faol tab: ikonka + matn pillasi) */
    return (_jsx("nav", { className: "tk-tabbar lg:hidden", "aria-label": "admin", children: _jsxs("div", { className: "tk-tab-pill tk-tab-pill-7", children: [_jsx("span", { className: "tk-tab-ind", "aria-hidden": "true", style: { transform: `translateX(${Math.max(onIdx, 0) * 100}%)`, opacity: onIdx < 0 ? 0 : 1 } }), tabs.map(tb => {
                    const act = on(tb.to);
                    return (_jsxs("button", { onClick: () => { if (!act) {
                            haptic();
                            nav(tb.to);
                        } }, className: `tk-tab-btn ${act ? 'is-on' : ''}`, children: [_jsxs("span", { className: "tk-tab-ico relative", children: [TAB_ICON[tb.id], tb.id === 'orders' && !!pending && (_jsx("span", { className: "absolute -top-1.5 -right-2 min-w-[16px] h-[16px] rounded-full bg-[#E8462B] text-white text-[9.5px] font-extrabold grid place-items-center leading-none px-1", children: pending }))] }), _jsx("span", { className: "tk-tab-lbl", children: tb.label })] }, tb.id));
                })] }) }));
}
