import React from 'react'
import { useStore } from '../../lib/store'
import { fmt } from '../../lib/money'
import { API_BASE } from '../../lib/api'
import { AdminTopBar, useAdmin } from './common'

/* Admin → Fikrlar: mijozlar yulduzcha bahosi va izohlari.
   Baholash botda, buyurtma 'done' bo'lgach so'raladi (har buyurtmaga bir marta). */

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n)

export default function AdminFeedback() {
  return <Body />
}

function Body() {
  const { t } = useStore()
  const a = useAdmin()
  const [rows, setRows] = React.useState<any[] | null>(null)
  const [stats, setStats] = React.useState<any>(null)
  const [err, setErr] = React.useState(false)

  const aRef = React.useRef(a); aRef.current = a
  React.useEffect(() => {
    if (!a.ready) return
    let dead = false
    setErr(false)
    fetch(`${API_BASE}/api/admin?action=feedback`, { headers: aRef.current.h() })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (dead) return; if (j?.ok) { setRows(j.feedback || []); setStats(j.stats || null) } else setErr(true) })
      .catch(() => { if (!dead) setErr(true) })
    return () => { dead = true }
  }, [a.ready])

  const fb = rows || []
  const statRows: [string, any][] = stats ? [[t.aFbAvg, stats.avg], [t.aFbCount, stats.n], [t.aFbFives, stats.fives], [t.aFbLows, stats.lows]] : []

  return (
    <div className="pb-28">
      <AdminTopBar title={t.aTabF} />
      <div className="px-4 mt-4 adm:max-w-[1100px]">
        <div className="bg-navy-soft rounded-[20px] px-4 py-3 text-[13px] font-semibold text-[var(--mut2)] leading-snug">{t.aFbHint}</div>
        {statRows.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-2.5">
            {statRows.map(([label, val], i) => (
              <div key={i} className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-3.5 py-3">
                <div className="text-[11px] font-bold text-[var(--mut2)] uppercase tracking-wide">{label}</div>
                <div className="text-[19px] font-extrabold leading-tight mt-0.5">{String(val)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="px-4 mt-3 space-y-2.5 adm:max-w-[860px]">
        {!a.ready || rows === null ? [0, 1, 2].map(i => <div key={i} className="h-[86px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" />) :
          err ? (
            <div className="mt-6 text-center text-[14px] font-semibold text-[var(--mut)]">{t.orderFail}</div>
          ) : fb.length === 0 ? (
            <div className="mt-6 text-center text-[14px] font-semibold text-[var(--mut)]">— {t.aFbEmpty} —</div>
          ) : fb.map(f => (
            <div key={f.id} className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[15px] font-extrabold">#{f.order_id}</span>
                  <span role="img" aria-label={`${f.rating}/5`} className="text-[13px] font-extrabold text-amber-500 shrink-0">{stars(f.rating)}</span>
                </div>
                <span className="text-[11px] font-semibold text-[var(--mut2)] whitespace-nowrap">{new Date(f.created_at).toLocaleDateString()}</span>
              </div>
              <div className="mt-1 text-[12px] font-semibold text-[var(--mut2)] truncate">
                {f.name || `TG ${f.tg_user_id}`}{f.phone ? ` · ${f.phone}` : ''} · {fmt(Number(f.total) || 0)} UZS
              </div>
              {f.comment ? <div className="mt-2 text-[13.5px] leading-snug">{f.comment}</div> : <div className="mt-2 text-[12px] font-semibold text-[var(--mut)]">{t.aFbNoComment}</div>}
            </div>
          ))}
      </div>
    </div>
  )
}
