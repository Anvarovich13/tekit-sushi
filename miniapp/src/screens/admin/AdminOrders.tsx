import React from 'react'
import { useStore } from '../../lib/store'
import { fmt } from '../../lib/money'
import { AdminTopBar, Btn, Modal, useAdmin } from './common'
import { fmtDT, startAlertLoop, stopAlertLoop, isSoundMuted, setSoundMuted } from '../../lib/admin'
import { haptic } from '../../lib/tg'

const STATUSES = ['new', 'confirmed', 'delivering', 'done', 'cancelled'] as const
const ST_CLS: Record<string, string> = {
  new: 'a-warn', confirmed: 'a-info',
  delivering: 'a-indigo', done: 'a-ok', cancelled: 'a-bad',
}
const NEXT: Record<string, string[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['delivering', 'cancelled'],
  delivering: ['done', 'cancelled'],
  done: [], cancelled: [],
}

type O = any

export default function AdminOrders() {
  return <Body />
}

function Body() {
  const { t, showToast } = useStore()
  const a = useAdmin()
  const [err, setErr] = React.useState('')
  const [filter, setFilter] = React.useState<string>('new')
  const [q, setQ] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [cancelO, setCancelO] = React.useState<O | null>(null)
  const [cancelNote, setCancelNote] = React.useState('')
  const [openId, setOpenId] = React.useState<number | null>(null)
  const [cashO, setCashO] = React.useState<O | null>(null)
  const [muted, setMuted] = React.useState(isSoundMuted())
  const cached = a.data?.orders || []
  const maxIdRef = React.useRef(Math.max(0, ...cached.map((o: O) => Number(o.id) || 0)))
  const firstRef = React.useRef(cached.length === 0)
  const orders: O[] = a.data?.orders || []

  const parseItems = (raw: any): any[] => {
    if (Array.isArray(raw)) return raw
    try { const v = JSON.parse(String(raw || '[]')); return Array.isArray(v) ? v : [] } catch { return [] }
  }

  const aRef = React.useRef(a); aRef.current = a
  const load = React.useCallback(async () => {
    const A = aRef.current
    if (!A.ready) return
    const myMax = maxIdRef.current
    try {
      const r = await fetch('/api/admin?action=orders', { headers: A.h() })
      if (r.status === 401) { setErr('auth'); return }
      const j = await r.json()
      if (!j?.ok) { setErr('x'); return }
      const list: O[] = j.orders || []
      setErr('')
      const top = list.reduce((m, o) => Math.max(m, Number(o.id) || 0), 0)
      A.update({ orders: list, risk: j.risk || {} })
      if (!list.some((o: O) => o.status === 'new')) stopAlertLoop()
      if (top > myMax) {
        if (!firstRef.current) {
          startAlertLoop()
          haptic('heavy')
          showToast(t.aNewOrderA)
        }
        maxIdRef.current = top
        firstRef.current = false
      }
    } catch { setErr('x') }
  }, [])

  React.useEffect(() => {
    if (!a.ready) return
    load()
    const iv = setInterval(load, 3000)
    return () => { clearInterval(iv); stopAlertLoop() }
  }, [load, a.ready])

  const toggleMute = () => {
    const v = !muted
    setMuted(v); setSoundMuted(v); haptic()
    if (v) stopAlertLoop()
    else if (orders.some(o => o.status === 'new')) startAlertLoop()
  }

  async function setStatus(id: number, status: string, note?: string) {
    setBusy(true)
    try {
      const r = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() },
        body: JSON.stringify({ action: 'status', id, status, note }),
      })
      const j = await r.json().catch(() => null)
      if (r.ok && j?.ok) {
        a.update({ orders: (a.data?.orders || []).map(o => o.id === id ? { ...o, status, status_note: note || o.status_note, status_at: new Date().toISOString() } : o) })
        haptic('success')
      } else {
        showToast(j?.error || t.orderFail); haptic('error')
      }
    } catch { showToast(t.orderFail) }
    setBusy(false)
  }

  const counts: Record<string, number> = { all: orders.length }
  for (const o of orders) counts[o.status] = (counts[o.status] || 0) + 1

  let shown = filter === 'all' ? orders : orders.filter(o => o.status === filter)
  if (q.trim()) {
    const s = q.trim().toLowerCase()
    shown = shown.filter(o =>
      String(o.id).includes(s) || String(o.phone || '').toLowerCase().includes(s) || String(o.name || '').toLowerCase().includes(s))
  }

  const Chip = ({ s }: { s: string }) => (
    <span className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-lg whitespace-nowrap ${ST_CLS[s] || 'bg-navy-soft text-navy-ink'}`}>{t['st_' + s]}</span>
  )
  const nextBtn = (o: O, s: string, compact?: boolean) => s === 'cancelled' ? (
    <Btn key={s} kind="danger" small disabled={busy} onClick={() => { setCancelO(o); setCancelNote('') }}>{t.aCancelA}</Btn>
  ) : (
    <Btn key={s} kind={s === 'confirmed' ? 'primary' : 'soft'} small disabled={busy}
      onClick={() => {
        if (s === 'confirmed' && o.payment === 'cash') { setCashO(o); return }
        setStatus(o.id, s)
      }}>
      {s === 'confirmed' ? t.aConfirmA : s === 'delivering' ? t.aOnWay : t.aDeliveredA}
      {compact ? '' : ''}
    </Btn>
  )
  const detail = (o: O) => {
    const items = parseItems(o.items)
    return (
      <div className="grid adm:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          {items.map((it: any, i: number) => (
            <div key={i} className="flex items-center gap-2 text-[12.5px]">
              <span className="w-6 h-6 rounded-lg bg-navy-soft text-navy-ink grid place-items-center text-[11px] font-extrabold">{it.q ?? it.qty ?? 1}</span>
              <span className="flex-1 font-semibold truncate">{it.title || it.name || '—'}</span>
              <span className="font-bold">{fmt((Number(it.price) || 0) * (Number(it.q) || 1))}</span>
            </div>
          ))}
        </div>
        <div className="space-y-1.5 text-[12.5px] font-medium text-[var(--mut3)]">
          {o.address && <div className="flex gap-1.5"><span>📍</span><span>{o.address}</span></div>}
          {o.delivery_time && <div className="flex gap-1.5"><span>🕒</span><span>{o.delivery_time}</span></div>}
          {o.note && <div className="flex gap-1.5"><span>💬</span><span>{o.note}</span></div>}
          {o.promo_code && <div className="flex gap-1.5"><span>🎁</span><span>{o.promo_code} · −{fmt(o.discount || 0)} UZS</span></div>}
          {(() => {
            const dd = (typeof o.delivery_data === 'string'
              ? (() => { try { return JSON.parse(o.delivery_data) } catch { return {} } })()
              : o.delivery_data) || {}
            const car = [dd.car_mark, dd.car_model, dd.car_color, dd.car_gosnomer].filter(Boolean).join(' ')
            const crew = [dd.driver_name, car].filter(Boolean).join(' · ')
            const cc = dd.crew_coords
            const mapUrl = cc && cc.lat != null && cc.lon != null ? `https://maps.google.com/?q=${cc.lat},${cc.lon}` : null
            return (
              <>
                {o.delivery_type !== 'pickup' && o.delivery_status && (
                  <div className="flex gap-1.5"><span>🛵</span>
                    <span>{o.delivery_status}{o.delivery_provider && o.delivery_provider !== 'own' ? ` · ${o.delivery_provider}` : ''}{o.delivery_provider && o.delivery_provider !== 'own' && o.delivery_external_id ? ` · taxi ${o.delivery_external_id}` : ''}</span>
                  </div>
                )}
                {dd.taxi_error && !o.delivery_external_id && (
                  <div className="flex gap-1.5 text-red-600 font-bold"><span>🚫</span><span>Taksi chaqirilmadi: {dd.taxi_error}</span></div>
                )}
                {crew && (
                  <div className="flex gap-1.5"><span>🚕</span>
                    <span>{crew}{dd.driver_phone ? <> · <a href={`tel:${dd.driver_phone}`} className="underline">{dd.driver_phone}</a></> : null}</span>
                  </div>
                )}
                {mapUrl && (
                  <div className="flex gap-1.5"><span>🗺</span>
                    <a href={mapUrl} target="_blank" rel="noreferrer" className="underline">map</a>
                  </div>
                )}
              </>
            )
          })()}
          {o.payment === 'online' && (
            <div className="text-[11.5px] font-semibold text-[var(--mut)]">
              Toʻlov holati: {o.payment_status || 'pending'}{o.payment_url && o.payment_status !== 'paid' ? ' · havola mavjud' : ''}
            </div>
          )}
          {o.status_note && <div className="text-[11.5px] font-semibold text-[var(--mut)]">{o.status_note}</div>}
          {o.iiko_error && <div className="text-[11.5px] font-semibold text-red-600">iiko: {o.iiko_error}</div>}
          {o.iiko_order_id && (['sending', 'sent', 'late'].includes(o.iiko_status)
            ? <div className="text-[11px] font-semibold text-amber-700">iiko: kassa javobi kutilmoqda…</div>
            : <div className="text-[11px] font-semibold text-emerald-700">iiko ✓ {String(o.iiko_order_id).slice(0, 8)}</div>)}
        </div>
      </div>
    )
  }

  const bellOn = (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /><path d="M2 2l20 20" /></svg>
  )
  const bellOff = (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
  )

  return (
    <div className="pb-28 adm:pb-10">
      <AdminTopBar title={t.aTabO} right={
        <button onClick={toggleMute} aria-label={muted ? t.aSoundOn : t.aSoundOff} title={muted ? t.aSoundOn : t.aSoundOff}
          className={`press w-9 h-9 rounded-xl grid place-items-center border transition-colors ${muted ? 'bg-[var(--panel)] border-navy-line text-[var(--ink3)]' : 'bg-[var(--btn)] text-[var(--btn-ink)] border-[var(--btn)] shadow-[0_6px_14px_-6px_rgba(15,30,154,.5)]'}`}>
          {muted ? bellOn : bellOff}
        </button>
      } />

      <div className="px-4 mt-3 adm:max-w-[1200px] adm:mx-auto adm:px-8">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t.aSearchO}
          className="w-full bg-[var(--panel)] border border-navy-line rounded-2xl py-2.5 px-4 text-[13.5px] font-medium outline-none focus:border-[var(--btn)] placeholder:text-[var(--ink3)]" />
      </div>
      <div className="flex gap-2 px-4 mt-3 overflow-x-auto no-scrollbar adm:max-w-[1200px] adm:mx-auto adm:px-8 adm:flex-wrap">
        <button onClick={() => setFilter('all')}
          className={`press shrink-0 px-3.5 py-2 rounded-xl text-[12.5px] font-extrabold transition-all ${filter === 'all' ? 'bg-[var(--btn)] text-[var(--btn-ink)]' : 'bg-[var(--panel)] text-[var(--mut)] border border-navy-line'}`}>
          {t.all} {counts.all || 0}
        </button>
        {STATUSES.map(s => (
          <button key={s} onClick={() => setFilter(s)}
            className={`press shrink-0 px-3.5 py-2 rounded-xl text-[12.5px] font-extrabold transition-all ${filter === s ? 'bg-[var(--btn)] text-[var(--btn-ink)] shadow-[0_6px_14px_-6px_rgba(15,30,154,.5)]' : 'bg-[var(--panel)] text-[var(--mut)] border border-navy-line'}`}>
            {t['st_' + s]} {counts[s] || 0}
          </button>
        ))}
      </div>

      {err === 'auth' ? <div className="px-4 mt-8 text-center text-[13.5px] font-bold a-bad-text">{t.wrongPass}</div> :
        shown.length === 0 ? (
          <div className="px-4 mt-10 text-center text-[14px] font-semibold text-[var(--mut)]">— {t.aNoOrdersA} —</div>
        ) : (
          <>
            {/* Mobile: accordion cards */}
            <div className="adm:hidden px-4 mt-3 space-y-2.5">
              {shown.map(o => {
                const open = openId === o.id
                const nx = NEXT[o.status] || []
                return (
                  <article key={o.id} className={`anim-up bg-[var(--panel)] border rounded-[20px] overflow-hidden transition-colors ${o.status === 'new' ? 'border-[rgba(245,158,11,.45)] shadow-[0_8px_20px_-10px_rgba(180,120,0,.25)]' : 'border-navy-line'}`}>
                    <button onClick={() => { setOpenId(open ? null : o.id); haptic() }} className="w-full text-left px-4 pt-3.5 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] font-extrabold">#{o.id}</span>
                        <Chip s={o.status} />
                        {(a.data?.risk?.[String(o.phone)] || 0) >= 2 && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg a-bad">⚠ {a.data.risk[String(o.phone)]} cancelled</span>
                        )}
                        <span className="flex-1" />
                        <span className="text-[11px] font-semibold text-[var(--mut)]">{fmtDT(o.created_at)}</span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--mut)" strokeWidth="2.4" strokeLinecap="round" className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6" /></svg>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2 text-[13px] font-bold">
                        <span className="truncate">{o.name}</span>
                        <span className="text-[var(--mut)] font-medium">·</span>
                        <a href={`tel:${o.phone}`} onClick={e => e.stopPropagation()} className="text-[var(--btn)] underline decoration-[var(--btn)] underline-offset-2 whitespace-nowrap">{o.phone}</a>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-[15px] font-extrabold tracking-tight">{fmt(o.total)} UZS</span>
                        <span className="text-[11px] font-semibold text-[var(--mut)]">
                          {o.delivery_type === 'pickup' ? t.pickup : t.deliveryMode} · {o.payment === 'transfer' || o.payment === 'card' ? t.cardTransfer : t.cash}{o.change_amount ? ` · ${t.changeLabel} ${fmt(o.change_amount)}` : ''}
                        </span>
                      </div>
                    </button>
                    {open && (
                      <div className="px-4 pb-4 border-t border-[var(--line)] pt-3">
                        {detail(o)}
                        <div className="mt-3.5 flex flex-wrap gap-2">
                          {nx.map(s => nextBtn(o, s))}
                        </div>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>

            {/* Desktop / tablet: table */}
            <div className="hidden adm:block px-8 mt-4 max-w-[1200px] mx-auto">
              <div className="bg-[var(--panel)] border border-navy-line rounded-[22px] overflow-hidden shadow-[0_2px_14px_-8px_rgba(15,30,154,.15)]">
                <div className="grid grid-cols-[110px_minmax(0,1.1fr)_minmax(0,1.3fr)_110px_120px_250px] gap-4 px-5 py-3 border-b border-navy-line bg-paper text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--mut)]">
                  <div>{t.aColNo}</div>
                  <div>{t.aColCust}</div>
                  <div>{t.aColItems}</div>
                  <div className="text-right">{t.aColTotal}</div>
                  <div>{t.aColStatus}</div>
                  <div className="text-right">{t.aColAct}</div>
                </div>
                {shown.map(o => {
                  const open = openId === o.id
                  const nx = NEXT[o.status] || []
                  const items = parseItems(o.items)
                  const sum = items.slice(0, 2).map((it: any) => `${it.q ?? it.qty ?? 1}× ${it.title || it.name || '—'}`).join(', ') + (items.length > 2 ? ` +${items.length - 2}` : '')
                  return (
                    <React.Fragment key={o.id}>
                      <div onClick={() => { setOpenId(open ? null : o.id) }}
                        className={`grid grid-cols-[110px_minmax(0,1.1fr)_minmax(0,1.3fr)_110px_120px_250px] gap-4 px-5 py-3.5 border-b border-[var(--line)] items-center cursor-pointer transition-colors hover:bg-[var(--bg)] ${o.status === 'new' ? 'bg-[rgba(245,158,11,.08)]' : ''}`}>
                        <div>
                          <div className="text-[13.5px] font-extrabold">#{o.id}</div>
                          <div className="text-[10.5px] font-semibold text-[var(--mut)] mt-0.5">{fmtDT(o.created_at)}</div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold truncate">{o.name}</div>
                          <a href={`tel:${o.phone}`} onClick={e => e.stopPropagation()} className="text-[11.5px] font-semibold text-[var(--btn)] underline decoration-[var(--btn)] underline-offset-2">{o.phone}</a>
                          <div className="text-[10.5px] font-semibold text-[var(--mut)] mt-0.5">
                            {o.delivery_type === 'pickup' ? t.pickup : t.deliveryMode} · {o.payment === 'transfer' || o.payment === 'card' ? t.cardTransfer : t.cash}{o.change_amount ? ` · ${t.changeLabel} ${fmt(o.change_amount)}` : ''}
                          </div>
                        </div>
                        <div className="text-[12px] font-semibold text-[var(--mut3)] truncate">{sum}</div>
                        <div className="text-right text-[14px] font-extrabold tracking-tight whitespace-nowrap">{fmt(o.total)}</div>
                        <div className="flex items-center gap-1.5">
                          <Chip s={o.status} />
                          {(a.data?.risk?.[String(o.phone)] || 0) >= 2 && <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-lg a-bad">⚠</span>}
                        </div>
                        <div onClick={e => e.stopPropagation()} className="flex flex-wrap gap-2 justify-end">
                          {nx.map(s => nextBtn(o, s))}
                          {!nx.length && <span className="text-[11px] font-semibold text-[var(--ink3)] self-center">—</span>}
                        </div>
                      </div>
                      {open && (
                        <div className="px-5 py-4 border-b border-[var(--line)] bg-[var(--bg)]">
                          {detail(o)}
                        </div>
                      )}
                    </React.Fragment>
                  )
                })}
              </div>
            </div>
          </>
        )}

      <Modal open={!!cancelO} onClose={() => setCancelO(null)} title={t.aCancelQ}>
        <div className="text-[13px] font-semibold text-[var(--mut3)]">#{cancelO?.id} · {cancelO?.name}</div>
        <textarea value={cancelNote} onChange={e => setCancelNote(e.target.value)} rows={2} placeholder={t.aCancelReason}
          className="mt-2.5 w-full bg-[var(--panel)] border border-navy-line rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium outline-none focus:border-[var(--btn)]" />
        <div className="mt-3 flex gap-2">
          <Btn kind="ghost" onClick={() => setCancelO(null)}>{t.aCloseX}</Btn>
          <Btn kind="danger" disabled={busy} onClick={() => { const id = cancelO.id; setCancelO(null); setStatus(id, 'cancelled', cancelNote || undefined) }}>{t.aCancelA}</Btn>
        </div>
      </Modal>

      <Modal open={!!cashO} onClose={() => setCashO(null)} title={t.aCashQ}>
        <div className="text-[13px] font-semibold text-[var(--mut3)]">#{cashO?.id} · {cashO?.name} · {cashO?.phone}</div>
        <div className="mt-2 a-warn-box rounded-xl px-3 py-2.5 text-[12px] font-semibold leading-snug">{t.aCashRisk}</div>
        {(a.data?.risk?.[String(cashO?.phone)] || 0) >= 1 && (
          <div className="mt-2 text-[12.5px] font-extrabold a-bad-text">⚠ {a.data.risk[String(cashO?.phone || '')]} cancelled orders from this number</div>
        )}
        {cashO?.change_amount ? <div className="mt-2 text-[13px] font-bold">{t.changeLabel} {fmt(cashO.change_amount)} UZS</div> : null}
        <div className="mt-3 flex gap-2">
          <Btn kind="ghost" onClick={() => setCashO(null)}>{t.aCloseX}</Btn>
          <Btn kind="primary" disabled={busy} onClick={() => { const id = cashO.id; setCashO(null); setStatus(id, 'confirmed') }}>{t.aConfirmA}</Btn>
        </div>
      </Modal>
    </div>
  )
}
