import React from 'react'
import { useStore } from '../../lib/store'
import { AdminTopBar, useAdmin } from './common'
import { haptic } from '../../lib/tg'

/* QR sharhlar: HAVOLALAR (doimiy Telegram + brauzer havolalari, eski kodlar) va KELGAN FIKRLAR.
   Doimiy havolalar QR qutilarga chop etiladi — hech qachon o'zgarmaydi; ochildi soni ko'rsatiladi. */
export default function AdminReviews() {
  return <Body />
}

const TG_LINK = 'https://tekit.uz/review_telegram'
const WEB_LINK = 'https://tekit.uz/review'
const botLinkOf = (code: string) => `https://t.me/tekitsushi_bot?start=${code}`

/* Clipboard Telegram WebView'da odatda bloklangan: xavfsiz nusxalash */
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard?.writeText(text); return true } catch { /* keyingi usul */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta)
    ta.focus(); ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch { return false }
}

async function qrDataUrl(link: string, width = 360): Promise<string> {
  const QR = (await import('qrcode')).default
  return QR.toDataURL(link, { width, margin: 2, color: { dark: '#101821', light: '#ffffff' } })
}

function dl(name: string, url: string) {
  const el = document.createElement('a')
  el.href = url; el.download = `${name}.png`; el.click()
}

function Body() {
  const { t, showToast } = useStore()
  const a = useAdmin()
  const reviews: any[] = a.data?.reviews || []
  const codes: any[] = a.data?.review_codes || []
  const clicks: any = a.data?.clicks || {}
  const [delArmed, setDelArmed] = React.useState<string | null>(null)

  /* doimiy havola QR modali */
  const [popKind, setPopKind] = React.useState<'tg' | 'web' | null>(null)
  const [popQr, setPopQr] = React.useState<string | null>(null)
  async function openLinkQr(kind: 'tg' | 'web') {
    setPopKind(kind); setPopQr(null)
    try { setPopQr(await qrDataUrl(kind === 'tg' ? TG_LINK : WEB_LINK, 560)) } catch {}
  }

  /* eski kod QR modali (faqat Telegram QR) */
  const [qrFor, setQrFor] = React.useState<string | null>(null)
  const [qrUrl, setQrUrl] = React.useState<string | null>(null)
  async function openQr(code: string) {
    setQrFor(code); setQrUrl(null)
    try { setQrUrl(await qrDataUrl(botLinkOf(code), 560)) } catch {}
  }

  async function del(code: string) {
    if (delArmed !== code) {
      setDelArmed(code)
      setTimeout(() => setDelArmed(v => (v === code ? null : v)), 4000)
      return
    }
    setDelArmed(null)
    try {
      const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', ...a.h() }, body: JSON.stringify({ action: 'review_delete', code }) })
      const j = await r.json().catch(() => null)
      if (r.ok && j?.ok) { haptic('success'); showToast(t.aRevDeleted); a.refresh() }
      else { showToast(j?.error || t.aCustErr); haptic('error') }
    } catch { showToast(t.aCustErr) }
  }

  async function copyBot(code: string) {
    const ok = await copyText(botLinkOf(code))
    if (ok) { showToast(t.aRevCopied); haptic('success') }
    else { await openQr(code); showToast(t.aRevNoCopied) }
  }

  function shareBot() {
    if (!qrFor) return
    const u = `https://t.me/share/url?url=${encodeURIComponent(botLinkOf(qrFor))}`
    const tg = (window as any).Telegram?.WebApp
    if (tg?.openTelegramLink) tg.openTelegramLink(u)
    else window.open(u, '_blank')
  }

  const day = (d: any) => { try { return new Date(d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) } catch { return '' } }
  const stars = (n: number) => '★★★★★'.slice(0, Math.max(0, Math.min(5, n))) + '☆☆☆☆☆'.slice(0, Math.max(0, 5 - n))
  const fmtPhone = (p: any) => {
    const d = String(p || '').replace(/\D/g, '')
    if (d.length === 12 && d.startsWith('998')) return `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`
    return d ? `+${d}` : ''
  }
  const statLine = (c?: any) => (c ? `${t.aRevOpens}: ${c.total ?? 0} · ${t.aRevToday}: ${c.today ?? 0}` : '')

  const miniBtn = 'h-[42px] px-3 rounded-[14px] border text-[12px] font-extrabold whitespace-nowrap'
    const permRow = (chip: string, label: string, link: string, kind: 'tg' | 'web') => (
    <div className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-2.5">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--btn)] border border-[var(--btn)] rounded-full px-2 py-0.5 shrink-0">{chip}</span>
        <span className="flex-1 truncate text-[13px] font-extrabold text-[var(--ink)]">{label}</span>
        <button onClick={async () => { if (await copyText(link)) { showToast(t.aRevCopied); haptic('success') } }} className="text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap">{t.aRevCopy}</button>
        <button onClick={() => openLinkQr(kind)} className="text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap">{t.aRevQr}</button>
      </div>
      <div className="mt-0.5 text-[10.5px] font-bold text-[var(--mut3)]">{statLine(clicks[kind])}</div>
    </div>
  )

  return (
    <div className="pb-28">
      <AdminTopBar title={t.aTabR} />
      <div className="px-4 mt-4">
        <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--mut)] px-1">{t.aRevLinks}</div>
        <div className="mt-2 space-y-2">
          {permRow('TG', t.aRevBot, TG_LINK, 'tg')}
          {permRow('WEB', t.aRevWeb, WEB_LINK, 'web')}
          {codes.length > 0 && <div className="pt-2 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--mut3)] px-1">{t.aRevLegacy}</div>}
          {!a.ready && codes.length === 0 ? [0].map(i => <div key={i} className="h-[56px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" />) :
            codes.map(c => (
              <div key={c.code} className="flex items-center gap-2 bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 h-[56px]">
                <span className="font-mono font-bold text-[13.5px] text-[var(--ink)] flex-1 truncate">{c.code}</span>
                {!!c.used_at && <span className="text-[10px] font-extrabold text-[var(--mut)] border border-navy-line rounded-full px-2 py-0.5">✓</span>}
                <span className="text-[11px] font-bold text-[var(--mut3)] whitespace-nowrap">{day(c.created_at)}</span>
                <button onClick={() => copyBot(c.code)} className="text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap">{t.aRevCopy}</button>
                <button onClick={() => openQr(c.code)} className="text-[11px] font-extrabold text-[var(--btn)] px-1.5 py-1 whitespace-nowrap">{t.aRevQr}</button>
                <button onClick={() => del(c.code)} className={`${delArmed === c.code ? 'text-[#e5484d]' : 'text-[var(--mut)]'} text-[11px] font-extrabold px-1.5 py-1 whitespace-nowrap`}>{delArmed === c.code ? t.aRevDelQ : '\u2715'}</button>
              </div>
            ))}
        </div>
      </div>

      <div className="px-4 mt-5">
        <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--mut)] px-1">{t.aRevReviews}</div>
        <div className="mt-2 space-y-2">
          {!a.ready && reviews.length === 0 ? [0, 1].map(i => <div key={i} className="h-[88px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" />) :
            reviews.length === 0 ? (
              <div className="mt-3 text-center text-[14px] font-semibold text-[var(--mut)]">— {t.aRevNoRev} —</div>
            ) : reviews.map(r => (
              <div key={r.id} className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-amber-400 text-[15px] leading-none tracking-[0.08em]">{stars(r.rating)}</span>
                  <span className="ml-auto text-[11px] font-bold text-[var(--mut3)] whitespace-nowrap">{day(r.created_at)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className="text-[13px] font-extrabold text-[var(--ink)] truncate max-w-[60%]">{r.name || '—'}</span>
                  {!!fmtPhone(r.phone) && <a href={`tel:${String(r.phone).replace(/\D/g, '')}`} className="text-[12px] font-bold text-[var(--btn)] font-mono">{fmtPhone(r.phone)}</a>}
                </div>
                {!!r.text && <p className="mt-1.5 text-[13.5px] font-semibold text-[var(--ink2)] leading-snug">{r.text}</p>}
                <div className="mt-1 text-[10.5px] font-bold text-[var(--mut3)] font-mono">{r.code || '—'}</div>
              </div>
            ))}
        </div>
      </div>

      {popKind && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center px-4 pb-6" onClick={() => setPopKind(null)}>
          <div className="bg-[var(--panel)] border border-navy-line rounded-[22px] p-5 w-full max-w-[420px]" onClick={e => e.stopPropagation()}>
            <div className="text-center text-[16px] font-extrabold text-[var(--ink)]">{popKind === 'tg' ? t.aRevBot : t.aRevWeb}</div>
            {popQr
              ? <img src={popQr} alt="QR" className="mx-auto mt-4 w-[256px] h-[256px] rounded-[16px]" />
              : <div className="mx-auto mt-4 w-[256px] h-[256px] rounded-[16px] bg-white/60 animate-pulse" />}
            <div className="mt-3 text-center text-[12px] font-semibold text-[var(--mut)] break-all select-text">{popKind === 'tg' ? TG_LINK : WEB_LINK}</div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={async () => { if (await copyText(popKind === 'tg' ? TG_LINK : WEB_LINK)) { showToast(t.aRevCopied); haptic('success') } }} className={`${miniBtn} bg-transparent text-[var(--mut)] border-navy-line`}>{t.aRevCopy}</button>
              <button onClick={() => { if (popQr) dl(popKind === 'tg' ? 'tekit-review-telegram' : 'tekit-review', popQr) }} disabled={!popQr} className={`${miniBtn} bg-[var(--btn)] text-[var(--btn-ink)] border-transparent disabled:opacity-40`}>{t.aRevDownload}</button>
            </div>
          </div>
        </div>
      )}

      {qrFor && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center px-4 pb-6" onClick={() => setQrFor(null)}>
          <div className="bg-[var(--panel)] border border-navy-line rounded-[22px] p-5 w-full max-w-[420px]" onClick={e => e.stopPropagation()}>
            <div className="text-center font-mono font-extrabold text-[15px] text-[var(--ink)]">{qrFor}</div>
            <div className="mt-4 bg-[var(--bg)] border border-navy-line rounded-[16px] p-4">
              <div className="text-center text-[10px] font-extrabold uppercase tracking-[0.12em] text-[var(--mut)]">{t.aRevTg}</div>
              {qrUrl
                ? <img src={qrUrl} alt="QR" className="mx-auto mt-3 w-[256px] h-[256px] rounded-[14px]" />
                : <div className="mx-auto mt-3 w-[256px] h-[256px] rounded-[14px] bg-white/60 animate-pulse" />}
              <div className="mt-3 text-center text-[11.5px] font-semibold text-[var(--mut)] break-all select-text">{botLinkOf(qrFor)}</div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <button onClick={async () => { if (await copyText(botLinkOf(qrFor))) { showToast(t.aRevCopied); haptic('success') } }} className={`${miniBtn} bg-transparent text-[var(--mut)] border-navy-line`}>{t.aRevCopy}</button>
                <button onClick={() => { if (qrUrl) dl(qrFor, qrUrl) }} disabled={!qrUrl} className={`${miniBtn} bg-transparent text-[var(--mut)] border-navy-line disabled:opacity-40`}>{t.aRevDownload}</button>
                <button onClick={shareBot} className={`${miniBtn} bg-[var(--btn)] text-[var(--btn-ink)] border-transparent`}>{t.aRevShare}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
