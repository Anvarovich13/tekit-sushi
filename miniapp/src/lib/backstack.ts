import { useEffect, useRef, useState } from 'react'

/* ---------- Bitta umumiy "orqaga stek" (back stack) ----------
   Ochiq qatlamlar (modal, varaq, xarita, login, mahsulot popapi) shu
   ro'yxatga yoziladi. Telegramning native orqaga tugmasi FAQAT eng
   yuqoridagi qatlamni yopadi: bir bosishda ikki narsa yopilishi yoki
   sahifa ham orqaga qaytib ketishi mumkin emas.
   Sahifa darajasidagi orqaga (ichki sahifalar) faqat stek BO'SH bo'lganda
   ishlaydi. Qatlamning z-index'i stekdagi joyidan keladi: keyin ochilgan
   qatlam doim oldinda ko'rinadi (masalan "Qaysi xaritada ochamiz?"
   ro'yxati Filiallar oynasining USTIDA turadi). */

type Layer = { id: number; close: () => void }

let seq = 0
const layers: Layer[] = []
let pageBack: (() => void) | null = null

function bb(): any {
  return (window as any)?.Telegram?.WebApp?.BackButton
}
function versionOk(): boolean {
  const v = String((window as any)?.Telegram?.WebApp?.version || '')
  const m = v.match(/(\d+)(?:\.(\d+))?/)
  if (!m) return false
  const major = Number(m[1])
  const minor = Number(m[2] || 0)
  return major > 6 || (major === 6 && minor >= 1)
}

function syncBB() {
  const b = bb()
  if (!b?.show || !versionOk()) return
  const need = layers.length > 0 || !!pageBack
  try { need ? b.show() : b.hide() } catch {}
}

export function backDepth(): number { return layers.length }

export function pushBackLayer(close: () => void): { id: number; z: number } {
  const id = ++seq
  layers.push({ id, close })
  const z = 80 + layers.length * 6
  syncBB()
  return { id, z }
}

export function popBackLayer(id: number) {
  const i = layers.findIndex((l) => l.id === id)
  if (i >= 0) layers.splice(i, 1)
  syncBB()
}

/* Sahifa darajasidagi orqaga (ichki sahifalar). TopBar/AdminTopBar o'rnatadi. */
export function setPageBack(f: (() => void) | null) {
  pageBack = f
  syncBB()
}

/* Sahifadan orqaga: ilova ichida oldingi sahifa bo'lsa tarix bo'yicha qaytadi.
   Sahifa to'g'ridan-to'g'ri ochilgan bo'lsa (havola, sahifa yangilangan,
   to'lovdan qaytish) tarixda orqaga joy yo'q — history.back() hech narsa
   qilmas yoki ilovadan chiqarib yuborar edi; bunday holatda bosh sahifaga o'tiladi.
   (React Router har yozuvga history.state.idx tartib raqamini qo'yadi.) */
export function goBackOr(fallback: () => void) {
  const idx = (window.history.state as any)?.idx
  if (typeof idx === 'number' && idx > 0) window.history.back()
  else fallback()
}

/* Telegram barcha ro'yxatdan o'tgan handlerlarni BIR bosishda chaqiradi,
   shuning uchun butun ilovada FAQAT bitta handler bo'ladi (App ildizida). */
export function dispatchBack() {
  const top = layers[layers.length - 1]
  if (top) { top.close(); return }
  pageBack?.()
}

export function initBackButton() {
  const b = bb()
  if (!b?.show || !versionOk()) return
  try { b.offClick?.(dispatchBack); b.onClick(dispatchBack) } catch {}
}

/* Qatlam komponenti uchun hook: ochiq bo'lsa stekga yoziladi va o'z z
   qiymatini qaytaradi (0 = yopiq). close eng so'nggi renderdagi funksiya
   ishlatiladi, shuning uchun onClose prop o'zgarsa ham yangi holat turadi. */
export function useBackLayer(open: boolean, close: () => void): number {
  const ref = useRef(close)
  ref.current = close
  const [z, setZ] = useState(0)
  useEffect(() => {
    if (!open) { setZ(0); return }
    const { id, z: zz } = pushBackLayer(() => ref.current())
    setZ(zz)
    return () => { popBackLayer(id); setZ(0) }
  }, [open])
  return z
}
