import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import React from 'react';
import { useStore } from '../../lib/store';
import { haptic } from '../../lib/tg';
import { AdminTopBar, useAdmin } from './common';
import { adminAccess, adminAccessDecide } from '../../lib/api';
import { fmtDT } from '../../lib/admin';
export default function AdminAccess() {
    const { t } = useStore();
    const a = useAdmin();
    const [list, setList] = React.useState(null);
    const [err, setErr] = React.useState(false);
    const [busy, setBusy] = React.useState(null);
    const load = React.useCallback(async () => {
        const l = await adminAccess();
        if (l) {
            setList(l);
            setErr(false);
        }
        else
            setErr(true);
    }, []);
    React.useEffect(() => { load(); }, [load]);
    const decide = async (tgId, approve) => {
        setBusy(tgId);
        try {
            await adminAccessDecide(tgId, approve);
            await load();
        }
        catch { }
        setBusy(null);
    };
    const sub = (u) => [u.username ? '@' + u.username : '', u.phone || ''].filter(Boolean).join(' · ') || `ID ${u.tg_id}`;
    return (_jsxs(_Fragment, { children: [_jsx(AdminTopBar, { title: t.aAccTitle, right: _jsx("button", { onClick: () => { haptic(); load(); }, "aria-label": "refresh", className: "press w-9 h-9 rounded-xl grid place-items-center text-[var(--mut2)] hover:bg-[var(--soft)] active:scale-95 transition-colors", children: _jsxs("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }), _jsx("path", { d: "M21 3v6h-6" })] }) }) }), _jsxs("div", { className: "px-4 pb-28", children: [err && _jsx("div", { className: "mt-4 text-[12.5px] font-bold a-bad-text", children: t.aCustErr }), _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 mt-3", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: t.aAccReqs }), !list && !err && _jsx("div", { className: "mt-2 text-[12.5px] font-semibold text-[var(--mut)]", children: t.aCustLoading }), list && list.requests.length === 0 && _jsx("div", { className: "mt-2 text-[12.5px] font-semibold text-[var(--mut)]", children: t.aAccNone }), list && list.requests.map((u) => (_jsxs("div", { className: "py-3 border-b border-[var(--line)] last:border-0", children: [_jsx("div", { className: "text-[13.5px] font-extrabold truncate", children: u.name || u.username || `ID ${u.tg_id}` }), _jsxs("div", { className: "text-[11.5px] font-semibold text-[var(--mut)] truncate", children: [sub(u), u.created_at ? ` · ${fmtDT(u.created_at)}` : ''] }), _jsxs("div", { className: "mt-2 flex gap-2", children: [_jsx("button", { disabled: busy === u.tg_id, onClick: () => decide(u.tg_id, true), className: "press px-4 py-2 rounded-xl bg-[var(--btn)] text-[var(--btn-ink)] text-[12.5px] font-extrabold disabled:opacity-40 active:scale-95 transition-all", children: t.aAccApprove }), _jsx("button", { disabled: busy === u.tg_id, onClick: () => decide(u.tg_id, false), className: "press px-4 py-2 rounded-xl bg-[rgba(239,68,68,.12)] a-bad-text border border-[rgba(239,68,68,.35)] text-[12.5px] font-extrabold disabled:opacity-40 active:scale-95 transition-all", children: t.aAccDeny })] })] }, u.tg_id)))] }), _jsxs("div", { className: "bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 mt-3", children: [_jsx("div", { className: "text-[13.5px] font-extrabold", children: t.aAccAdmins }), !list && !err && _jsx("div", { className: "mt-2 text-[12.5px] font-semibold text-[var(--mut)]", children: t.aCustLoading }), list && list.admins.map((u) => (_jsx("div", { className: "py-2.5 border-b border-[var(--line)] last:border-0", children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13.5px] font-extrabold truncate", children: u.name || u.username || `ID ${u.tg_id}` }), _jsx("div", { className: "text-[11.5px] font-semibold text-[var(--mut)] truncate", children: sub(u) })] }), _jsx("button", { onClick: () => { if (confirm(`${u.name || u.username || 'ID ' + u.tg_id} adminlikdan olib tashlanadi. Davom etamizmi?`))
                                                decide(u.tg_id, false); }, className: "press px-3 py-1.5 rounded-lg bg-[rgba(239,68,68,.1)] a-bad-text border border-[rgba(239,68,68,.3)] text-[11.5px] font-extrabold disabled:opacity-40 active:scale-95 transition-all", children: t.aAccRemove })] }) }, u.tg_id))), list && list.admins.length === 0 && _jsx("div", { className: "mt-2 text-[12.5px] font-semibold text-[var(--mut)]", children: t.aAccNone })] })] })] }));
}
