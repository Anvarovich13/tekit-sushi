/* Mijoz qurilmasidagi xatolar serverga (u yerdan muammolar guruhiga) yuboriladi.
   Shaxsiy ma'lumot yuborilmaydi: faqat xato matni, sahifa va qurilma turi. */
let sent = 0
const seen = new Set<string>()
/* Bizning xato emas: internet uzilishi, brauzer kengaytmalari, begona skriptlar */
const NOISE = /^Script error\.?$|ResizeObserver|Failed to fetch|Load failed|NetworkError|network connection|AbortError|aborted|The operation was|timed? ?out|View transition|Transition was skipped/i

export function reportError(e: unknown, extra = '') {
  try {
    const err = e as any
    const msg = String(err?.message || err || '').slice(0, 400)
    const stack = String(err?.stack || '').slice(0, 1500)
    if (!msg || NOISE.test(msg) || /AbortError/.test(String(err?.name)) || /-extension:\/\//.test(stack)) return
    if (sent >= 5 || seen.has(msg)) return
    seen.add(msg); sent++
    const tg = (window as any).Telegram?.WebApp
    const js = document.querySelector('script[src*="/assets/index-"]')?.getAttribute('src')?.split('/').pop() || 'dev'
    fetch('/api/client-error', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        msg: extra ? `${extra}: ${msg}` : msg, stack, path: location.pathname,
        platform: tg?.initData ? tg.platform : '', tg: tg?.initData ? tg.version : '',
        lang: (localStorage.getItem('tk-lang') || '').replace(/\W/g, ''), ver: js,
      }),
    }).catch(() => {})
  } catch { /* hisobot xatosi ilovaga ta'sir qilmaydi */ }
}

export function initReport() {
  window.addEventListener('error', (e) => { if (e.error) reportError(e.error) })
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason))
}
