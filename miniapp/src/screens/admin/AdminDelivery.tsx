import React from 'react'
import { useStore } from '../../lib/store'
import { fmt } from '../../lib/money'
import { API_BASE } from '../../lib/api'
import { AdminTopBar, useAdmin } from './common'

/* Admin → Kuryer kuzatuvi. Taksi chaqirilgan, lekin kuryer hali qabul qilmagan
   buyurtmalar ro'yxati. Server tomonda noDriverWatchdog (har 30 s) ishlaydi:
   MILLENNIUM_NO_DRIVER_NOTIFY_MIN (default 10) daqiqada adminga Telegram xabari
   ketadi (bir marta), MILLENNIUM_NO_DRIVER_REORDER_MIN (default 15) daqiqada
   taksi avtomatik qayta chaqiriladi. Bu sahifada qo'lda ham qayta chaqirish
   mumkin (delivery_reorder). Ro'yxat 15 soniyada avtomatik yangilanadi. */

export default function AdminDelivery() {
  return <Body />
}

function Body() {
  const { t } = useStore()
  const a = useAdmin()
  const [data, setData] = React.useState<any | null>(null)
  const [err, setErr] = React.useState(false)
  const [busy, setBusy] = React.useState<number | null>(null)
  const [msg, setMsg] = React.useState('')

  const aRef = React.useRef(a); aRef.current = a
  const load = React.useCallback(() => {
    fetch(`${API_BASE}/api/admin?action=delivery_watch`, { headers: aRef.current.h() })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (j?.ok) { setData(j); setErr(false) } else setErr(true) })
      .catch(() => setErr(true))
  }, [])

  React.useEffect(() => {
    if (!a.ready) return
    load()
    const iv = setInterval(load, 15000)
    return () => clearInterval(iv)
  }, [a.ready, load])

  /* Qo'lda qayta chaqirish: serverda delivery_reorder — reorderAbortedTaxi
     ('no_driver' sababi) ishlatiladi, reorders limiti shu yerda ham oshmaydi. */
  const reorder = async (id: number) => {
    setBusy(id); setMsg('')
    try {
      const r = await fetch(`${API_BASE}/api/admin`, {
        method: 'POST',
        headers: { ...aRef.current.h(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delivery_reorder', id }),
      })
      const j = await r.json().catch(() => null)
      setMsg(j?.ok && j.reordered ? t.aDelReordered : (j?.error || t.orderFail))
    } catch { setMsg(t.orderFail) }
    setBusy(null)
    load()
  }

  const rows = data?.pending || []
  const notifyMin = data?.notify_min ?? 10
  const reorderMin = data?.reorder_min ?? 15

  return (
    <div className="pb-28">
      <AdminTopBar title={t.aTabDel} />
      <div className="px-4 mt-4 adm:max-w-[1100px]">
        <div className="bg-navy-soft rounded-[20px] px-4 py-3 text-[13px] font-semibold text-[var(--mut2)] leading-snug">
          {t.aDelHint.replace('{n}', String(notifyMin)).replace('{r}', String(reorderMin))}
        </div>
      </div>
      {msg ? (
        <div className="px-4 mt-2.5 adm:max-w-[860px]">
          <div className="bg-navy-soft rounded-[16px] px-4 py-2.5 text-[13px] font-bold">{msg}</div>
        </div>
      ) : null}
      <div className="px-4 mt-3 space-y-2.5 adm:max-w-[860px]">
        {!a.ready || data === null ? [0, 1].map(i => (
          <div key={i} className="h-[120px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" />
        )) : err ? (
          <div className="mt-6 text-center text-[14px] font-semibold text-[var(--mut)]">{t.orderFail}</div>
        ) : rows.length === 0 ? (
          <div className="mt-6 text-center text-[14px] font-semibold text-[var(--mut)]">— {t.aDelEmpty} —</div>
        ) : rows.map((o: any) => (
          <div key={o.id} className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-extrabold">#{o.id}</span>
              <span className="text-[11px] font-semibold text-[var(--mut2)] whitespace-nowrap">{t.aDelAge.replace('{m}', String(o.age_min))}</span>
            </div>
            <div className="mt-1 text-[12px] font-semibold text-[var(--mut2)] truncate">
              {o.name || '—'}{o.phone ? ` · ${o.phone}` : ''} · {fmt(Number(o.total) || 0)} UZS
            </div>
            {o.address ? <div className="mt-0.5 text-[12px] font-semibold text-[var(--mut2)] truncate">{o.address}</div> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {o.notified ? <span className="px-2.5 py-1 rounded-full bg-[rgba(239,168,37,.15)] text-[11px] font-extrabold">{t.aDelNotified}</span> : null}
              {o.auto_in_min != null ? <span className="px-2.5 py-1 rounded-full bg-navy-soft text-[11px] font-extrabold text-[var(--mut2)]">{t.aDelAuto.replace('{m}', String(o.auto_in_min))}</span> : null}
              {o.reorders > 0 ? <span className="px-2.5 py-1 rounded-full bg-navy-soft text-[11px] font-extrabold text-[var(--mut2)]">{t.aDelTry} {o.reorders}</span> : null}
              {o.external_id ? <span className="px-2.5 py-1 rounded-full bg-navy-soft text-[11px] font-extrabold text-[var(--mut2)]">{t.aDelMillennium}{o.external_id}</span> : null}
            </div>
            <div className="mt-3">
              <button onClick={() => reorder(o.id)} disabled={busy === o.id}
                className="w-full py-2.5 text-[13.5px] rounded-xl font-extrabold bg-[var(--btn)] text-[var(--btn-ink)] disabled:opacity-40 active:scale-[.97] transition-all">
                {busy === o.id ? '…' : t.aDelReorder}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
