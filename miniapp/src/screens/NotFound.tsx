import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../lib/store'
import { haptic } from '../lib/tg'

/* 404 sahifa (2026-12-22): mavjud bo'lmagan manzillar uchun (masalan
   tekit.uz/random). SPA catch-all route'i (App.tsx: path="*") shu ekranni
   ko'rsatadi, Telegram va oddiy brauzerda bir xil ishlaydi. Animatsiyalar:
   sushi havoda sekin suzadi, sahifa fadeUp bilan chiqadi;
   prefers-reduced-motion'da suzish o'chadi (index.css'dagi media query). */
export default function NotFound() {
  const { t } = useStore()
  const nav = useNavigate()
  return (
    <div className="min-h-[100dvh] bg-[var(--bg)] flex flex-col items-center justify-center text-center px-6" style={{ paddingTop: 'var(--sat, 0px)' }}>
      <div className="anim-up select-none" aria-hidden="true">
        <span className="nf-float inline-block text-[64px] leading-none">🍣</span>
        <span className="nf-wave inline-block text-[34px] leading-none align-baseline">🌊</span>
      </div>
      <div className="anim-up mt-3 text-[76px] font-black leading-none tracking-tight text-[var(--ink)]" style={{ animationDelay: '.08s' }}>404</div>
      <h1 className="anim-up mt-2 text-[17px] font-extrabold text-[var(--ink)]" style={{ animationDelay: '.14s' }}>{t.nfTitle}</h1>
      <p className="anim-up mt-1.5 text-[14px] font-semibold text-[var(--mut)] max-w-[340px]" style={{ animationDelay: '.2s' }}>{t.nfSub}</p>
      <button onClick={() => { haptic(); nav('/') }}
        className="anim-up mt-6 h-[52px] px-8 rounded-[16px] bg-[var(--btn)] text-[var(--btn-ink)] text-[15px] font-extrabold active:scale-[0.99]"
        style={{ animationDelay: '.26s' }}>{t.nfBtn}</button>
    </div>
  )
}
