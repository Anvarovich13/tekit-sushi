let prevPath = '';
let prev = null;
export function peekPath() {
    return prevPath;
}
export function peekMetrics() {
    return prev;
}
export function note(path, m) {
    prevPath = path;
    prev = m;
}
export function measureHdr(el) {
    if (!el)
        return null;
    const row = el.querySelector('[data-hdr-row]');
    if (!row)
        return null;
    const cs = getComputedStyle(el);
    return {
        h: el.offsetHeight,
        pt: parseFloat(cs.paddingTop) || 0,
        pb: parseFloat(cs.paddingBottom) || 0,
        rowH: row.offsetHeight,
    };
}
const HDR_EASING = 'cubic-bezier(.32,.72,0,1)';
const HDR_DURATION = 450;
export function animateHdr(el, from, duration = HDR_DURATION) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        return;
    const row = el.querySelector('[data-hdr-row]');
    if (!row)
        return;
    const cs = getComputedStyle(el);
    const to = {
        h: el.offsetHeight,
        pt: parseFloat(cs.paddingTop) || 0,
        pb: parseFloat(cs.paddingBottom) || 0,
        rowH: row.offsetHeight,
    };
    if (Math.abs(to.h - from.h) < 4)
        return;
    el.animate([
        { height: `${from.h}px`, paddingTop: `${from.pt}px`, paddingBottom: `${from.pb}px` },
        { height: `${to.h}px`, paddingTop: `${to.pt}px`, paddingBottom: `${to.pb}px` },
    ], { duration, easing: HDR_EASING });
    row.animate([{ height: `${from.rowH}px` }, { height: `${to.rowH}px` }], { duration, easing: HDR_EASING });
}
