import React from 'react'
import { useStore } from '../../lib/store'
import { fmt } from '../../lib/money'
import { API_BASE } from '../../lib/api'
import { AdminTopBar, Btn, Field, inputCls, useAdmin } from './common'
import { haptic } from '../../lib/tg'

/* Admin → Coinlar: balanslar, harakatlar tarixi va qo'l bilan berish/yechish.
   Coin = buyurtma summasining 1,5% (1 coin = 1 so'm), 20 000 dan oshsa ishlatiladi. */

const kindColor = (k: string) => (k === 'earn' ? 'text-emerald-600' : k === 'refund' ? 'text-emerald-600' : k === 'admin' ? 'text-[var(--acc)]' : 'text-rose-500')

export default function AdminCoins() {
  return <Body />
}

function Body() {
  const { t, showToast } = useStore()
  const a = useAdmin()
  const [users, setUsers] = React.useState<any[] | null>(null)
  const [txs, setTxs] = React.useState<any[]>([])
  const [stats, setStats] = React.useState<any>(null)
  const [q, setQ] = React.useState('')
  const [tgId, setTgId] = React.useState('')
  const [amt, setAmt] = React.useState('')
  const [note, setNote] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  const aRef = React.useRef(a); aRef.current = a
  React.useEffect(() => {
    if (!a.ready) return
    let dead = false
    fetch(`${API_BASE}/api/admin?action=coins`, { headers: aRef.current.h() })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (dead) return; if (j?.ok) { setUsers(j.users || []); setTxs(j.txs || []); setStats(j.stats || null) } })
      .catch(() => {})
    return () => { dead = true }
  }, [a.ready])

  async function adjust() {
    const v = Number(String(amt).trim().replace('−', '-'))
    if (busy || !tgId.trim() || !v) return
    setBusy(true)
    try {
      const r = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
        body: JSON.stringify({ action: 'coins_adjust', tg_id: tgId.trim(), amount: v, note: note.trim() || null }),
      })
      const j = await r.json().catch(() => null)
      if (r.ok && j?.ok) {
        showToast(t.aCoinsSaved); haptic('success')
        setTgId(''); setAmt(''); setNote('')
        const fr = await fetch(`${API_BASE}/api/admin?action=coins`, { headers: aRef.current.h() }).then(x => (x.ok ? x.json() : null)).catch(() => null)
        if (fr?.ok) { setUsers(fr.users || []); setTxs(fr.txs || []); setStats(fr.stats || null) }
      } else { showToast(j?.error || t.orderFail); haptic('error') }
    } catch { showToast(t.orderFail) }
    setBusy(false)
  }

  const search = q.trim().toLowerCase()
  const shownUsers = (users || []).filter(u => !search || String(u.name || '').toLowerCase().includes(search) || String(u.username || '').toLowerCase().includes(search) || String(u.tg_id).includes(search))

  return (
    <div className="pb-28">
      <AdminTopBar title={t.aTabCoins} />
      <div className="px-4 mt-4 adm:max-w-[1100px]">
        <div className="bg-navy-soft rounded-[20px] px-4 py-3 text-[13px] font-semibold text-[var(--mut2)] leading-snug">{t.aCoinsHint}</div>
        {stats && (
          <div className="grid grid-cols-3 gap-2.5 mt-2.5">
            {[[t.aCoinsEarned, stats.earned], [t.aCoinsSpent, stats.spent], [t.aCoinsOut, stats.outstanding]].map(([label, val], i) => (
              <div key={i} className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-3.5 py-3">
                <div className="text-[11px] font-bold text-[var(--mut2)] uppercase tracking-wide">{label}</div>
                <div className="text-[19px] font-extrabold leading-tight mt-0.5">{fmt(Number(val) || 0)}</div>
              </div>
            ))}
          </div>
        )}
        {/* Qo'l bilan berish / yechish */}
        <div className="bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 mt-2.5">
          <div className="text-[13.5px] font-extrabold">{t.aCoinsAdjust}</div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px_1fr_auto] items-end gap-2.5 mt-2.5">
            <Field label={t.aCoinsTgId}><input value={tgId} onChange={e => setTgId(e.target.value.replace(/\D/g, ''))} inputMode="numeric" className={inputCls} /></Field>
            <Field label={t.aCoinsAmount}><input value={amt} onChange={e => setAmt(e.target.value.replace(/[^\d−-]/g, ''))} inputMode="numeric" className={`${inputCls} text-center`} /></Field>
            <Field label={t.aCoinsNote}><input value={note} onChange={e => setNote(e.target.value)} className={inputCls} /></Field>
            <div className="flex items-end"><Btn onClick={adjust} disabled={busy || !tgId.trim() || !Number(String(amt).trim().replace('−', '-'))}>{t.aCoinsApply}</Btn></div>
          </div>
        </div>
      </div>
      <div className="px-4 mt-3 adm:max-w-[1100px]">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} className={`${inputCls} mb-2.5`} />
      </div>
      <div className="px-4 mt-2 adm:max-w-[1100px] space-y-2">
        <div className="text-[13px] font-extrabold text-[var(--mut2)] uppercase tracking-wide">{t.aCoinsUsers}</div>
        {users === null ? [0, 1, 2].map(i => <div key={i} className="h-[58px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" />) :
          shownUsers.length === 0 ? (
            <div className="mt-4 text-center text-[14px] font-semibold text-[var(--mut)]">— {t.aCoinsEmpty} —</div>
          ) : shownUsers.map(u => (
            <div key={u.tg_id} className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-extrabold truncate">{u.name || u.username || `TG ${u.tg_id}`}</div>
                <div className="text-[11px] font-semibold text-[var(--mut2)]">TG {u.tg_id} · {u.orders_done} {t.aCoinsDone}</div>
              </div>
              <div className="text-[16px] font-extrabold whitespace-nowrap">{fmt(Number(u.coins_balance) || 0)} <span className="text-[11px] font-bold text-[var(--mut2)]">coin</span></div>
            </div>
          ))}
      </div>
      {txs.length > 0 && (
        <div className="px-4 mt-4 adm:max-w-[1100px] space-y-2">
          <div className="text-[13px] font-extrabold text-[var(--mut2)] uppercase tracking-wide">{t.aCoinsTx}</div>
          {txs.map(x => (
            <div key={x.id} className="bg-[var(--panel)] border border-navy-line rounded-[16px] px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold truncate">{x.name || `TG ${x.tg_user_id}`}{x.order_id ? ` · #${x.order_id}` : ''}{x.note ? ` · ${x.note}` : ''}</div>
                <div className="text-[10.5px] font-semibold text-[var(--mut2)]">{(t as any)['coinsKind_' + x.kind] || x.kind} · {new Date(x.created_at).toLocaleDateString()}</div>
              </div>
              <div className={`text-[14px] font-extrabold whitespace-nowrap ${Number(x.amount) >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                {Number(x.amount) >= 0 ? '+' : '−'}{fmt(Math.abs(Number(x.amount)))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
