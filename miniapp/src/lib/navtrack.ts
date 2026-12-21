/* Sahifa almashinuvida header balandligi silliq o'zgarishi uchun kichik
   yordamchi: oldingi sahifa headeri o'z o'lchovlarini qoldiradi, yangisi esa
   shu o'lchovlardan hozirgilariga silliq o'tadi.
   Ega qarori 2026-12-08: bosh sahifa headeri katta, ichki sahifalar kichkina —
   o'tishda sakramaslik uchun. Balandlik, tepki/pastki padding va qator
   balandligi BIRGA harakatlanadi, shuning uchun kontent ham sakramaydi. */
export type HdrMetrics = { h: number; pt: number; pb: number; rowH: number }

let prevPath = ''
let prev: HdrMetrics | null = null

export function peekPath(): string {
  return prevPath
}

export function peekMetrics(): HdrMetrics | null {
  return prev
}

export function note(path: string, m: HdrMetrics | null): void {
  prevPath = path
  prev = m
}

export function measureHdr(el: HTMLElement | null): HdrMetrics | null {
  if (!el) return null
  const row = el.querySelector<HTMLElement>('[data-hdr-row]')
  if (!row) return null
  const cs = getComputedStyle(el)
  return {
    h: el.offsetHeight,
    pt: parseFloat(cs.paddingTop) || 0,
    pb: parseFloat(cs.paddingBottom) || 0,
    rowH: row.offsetHeight,
  }
}

const HDR_EASING = 'cubic-bezier(.32,.72,0,1)'
const HDR_DURATION = 450

export function animateHdr(el: HTMLElement, from: HdrMetrics, duration: number = HDR_DURATION): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const row = el.querySelector<HTMLElement>('[data-hdr-row]')
  if (!row) return
  const cs = getComputedStyle(el)
  const to: HdrMetrics = {
    h: el.offsetHeight,
    pt: parseFloat(cs.paddingTop) || 0,
    pb: parseFloat(cs.paddingBottom) || 0,
    rowH: row.offsetHeight,
  }
  if (Math.abs(to.h - from.h) < 4) return
  el.animate(
    [
      { height: `${from.h}px`, paddingTop: `${from.pt}px`, paddingBottom: `${from.pb}px` },
      { height: `${to.h}px`, paddingTop: `${to.pt}px`, paddingBottom: `${to.pb}px` },
    ],
    { duration, easing: HDR_EASING },
  )
  row.animate([{ height: `${from.rowH}px` }, { height: `${to.rowH}px` }], { duration, easing: HDR_EASING })
}
