import React from 'react'

/* Savat qatori: balandligi silliq ochiladi va yopiladi, pastdagi narsalar
   birdan sakramaydi. `pin` berilgan bo'lsa (pastdagi sous/ichimlik
   kartochkasi bosilganda) sahifa har kadrda shu elementga moslab suriladi:
   bosilgan kartochka barmoq ostidan qochmaydi, ro'yxat tepaga qarab o'sadi. */
const MS = 280
const ease = (p: number) => 1 - Math.pow(1 - p, 3)

function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p
  }
  return (document.scrollingElement || document.documentElement) as HTMLElement
}

export function SmoothRow({ open, animateIn, pin, onGone, children }: {
  open: boolean
  /* false: sahifa ochilganda allaqachon bor qatorlar animatsiyasiz chiqadi */
  animateIn: boolean
  pin: () => HTMLElement | null
  onGone: () => void
  children: React.ReactNode
}) {
  const box = React.useRef<HTMLDivElement>(null)
  const first = React.useRef(true)
  const gone = React.useRef(onGone)
  gone.current = onGone

  React.useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const mounting = first.current
    first.current = false
    if (mounting && open && !animateIn) return

    const anchor = pin()
    const sc = scrollerOf(el)
    const from = mounting ? 0 : el.offsetHeight
    let carry = 0
    let raf = 0
    /* Balandlik va scroll bitta kadrda o'zgaradi, shuning uchun titramaydi. */
    const paint = (h: number | null, o: number, follow = true) => {
      const before = anchor ? anchor.getBoundingClientRect().top : 0
      el.style.overflow = h === null ? '' : 'hidden'
      el.style.height = h === null ? '' : `${Math.round(h)}px`
      el.style.opacity = h === null ? '' : String(o)
      if (!anchor || !follow) return
      carry += anchor.getBoundingClientRect().top - before
      const s0 = sc.scrollTop
      sc.scrollTop = s0 + carry
      carry -= sc.scrollTop - s0
      if (Math.abs(carry) > 1) carry = 0 // sahifa chetiga yetdi: qolgani silliq suriladi
    }
    const finish = () => { if (open) paint(null, 1); else { paint(0, 0); gone.current() } }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (mounting) paint(0, 0, false)
      finish()
      return
    }
    const full = el.scrollHeight
    const o0 = mounting ? 0 : Number(el.style.opacity || 1)
    /* Yangi qator hali ekranga chizilmagan: 0 ga yig'ish scrollni surmasin */
    paint(from, o0, false)
    const t0 = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / MS))
      if (p >= 1) { finish(); return }
      const k = ease(p)
      paint(from + ((open ? full : 0) - from) * k, o0 + ((open ? 1 : 0) - o0) * k)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [open])

  return <div ref={box} aria-hidden={!open} className={open ? undefined : 'pointer-events-none'}>{children}</div>
}
