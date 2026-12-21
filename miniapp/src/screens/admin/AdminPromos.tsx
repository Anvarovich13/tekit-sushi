import React from 'react'
import { useStore } from '../../lib/store'
import { AdminTopBar, useAdmin } from './common'

export default function AdminPromos() {
  return <Body />
}

// Promokodlar endi FAQQAT iikoWeb'da boshqariladi (iiko -> Chegirmalar).
// Bu ekran faqat KO'RISH uchun: qo'shish/tahrirlash tugmalari olib tashlandi,
// iiko'dagi chegirmalar sinxronda promos jadvaliga o'z ko'chib keladi
// (api/_iiko.js -> syncPromosFromIiko).
function Body() {
  const { t } = useStore()
  const a = useAdmin()
  const promos: any[] = a.data?.promos || []
  return (
    <div className="pb-28">
      <AdminTopBar title={t.aTabP} />
      <div className="px-4 mt-4">
        <div className="bg-[var(--panel)] border border-navy-line rounded-[20px] p-4 text-[13px] font-semibold text-[var(--mut)] leading-snug">
          {t.aPromoIiko}
        </div>
      </div>
      <div className="px-4 mt-3 space-y-2">
        {!a.ready && promos.length === 0 ? [0, 1].map(i => <div key={i} className="h-[64px] rounded-[18px] bg-[var(--panel)] border border-navy-line animate-pulse" />) :
          promos.length === 0 ? (
            <div className="mt-6 text-center text-[14px] font-semibold text-[var(--mut)]">— {t.aNoPromos} —</div>
          ) : promos.map(p => (
            <article key={p.code} className="bg-[var(--panel)] border border-navy-line rounded-[18px] p-3.5 flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl tekit-pattern text-white grid place-items-center text-[15px] font-extrabold shadow">🎁</div>
              <div className="flex-1 min-w-0">
                <div className="text-[14.5px] font-extrabold font-mono tracking-wider">{p.code}</div>
                <div className="text-[12px] font-bold text-[var(--mut)]">−{p.percent}% · {p.active ? t.aActiveA : t.aHidden}</div>
              </div>
            </article>
          ))}
      </div>
    </div>
  )
}
