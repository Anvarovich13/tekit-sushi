import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore, type Branch } from '../lib/store'
import LoginModal from '../components/LoginModal'
import { TGA, haptic } from '../lib/tg'
import { fmt } from '../lib/money'
import { MapLinksModal } from '../components/Fulfillment'
import { IcLogout, LogoutSheet } from '../components/Logout'
import { TopBar, IcPin, Sheet, IcTruck, IcInfo, IcMail, IcLock, IcChevR, ThemeToggle, FlagOf, LangSheet, IcMoon } from '../components/ui'
import { LANGS } from '../lib/i18n'
import MapPicker from '../components/MapPicker'

const ROW_ICON: Record<string, React.ReactNode> = {
  branches: <IcPin s={21} />,
  contacts: <IcMail s={21} />,
  delivery: <IcTruck s={21} />,
  about: <IcInfo s={21} />,
}

export default function Profile({ variant = 'page' }: { variant?: 'page' | 'panel' }) {
  const { t, lang, setLang, role, user, openOb, ff, cust, setCust, saveUser, showToast, coins, logout, coinCfg, deliveryCfg } = useStore()
  const kindLabel = (k: string) => (t as any)['coinsKind_' + k] || k
  /* Coin progressi: 20 000 coin chegarasiga (bepul yetkazib berish progressi uslubida) */
  const pct = coins ? Math.min(1, Math.max(0, coins.balance) / 20000) : 0
  const nav = useNavigate()
  const [sheet, setSheet] = React.useState<null | 'branches' | 'contacts' | 'delivery' | 'about'>(null)
  const [mapFor, setMapFor] = React.useState<Branch | null>(null)

  const rows = [
    { id: 'branches', label: t.pBranches },
    { id: 'contacts', label: t.pContacts },
    { id: 'delivery', label: t.pDeliveryPay },
    { id: 'about', label: t.pAbout },
  ] as const

  const infoRow = (k: string, v: React.ReactNode, sub?: boolean) => (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <span className={`text-[13.5px] font-semibold ${sub ? 'text-[var(--mut2)]' : 'text-[var(--mut2)]'}`}>{k}</span>
      <span className="text-[13.5px] font-extrabold text-right">{v}</span>
    </div>
  )

  const sheetBody = () => {
    switch (sheet) {
      case 'branches':
        return (
          <div className="space-y-2.5">
            {ff.branches.map(b => (
              <div key={b.id} className="bg-[var(--panel)] border border-navy-line rounded-[18px] p-4 flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-navy-soft grid place-items-center text-[var(--acc)] shrink-0"><IcPin s={19} /></span>
                <span className="min-w-0 flex-1">
                  <span className="text-[14.5px] font-extrabold leading-tight block">{(b.name as any)[lang] || b.name.uz}</span>
                  <span className="text-[12px] font-semibold text-[var(--mut2)] mt-0.5 block">
                    {b.hours_24_7 ? '24/7' : ''}{b.address ? ` · ${b.address}` : ''}
                  </span>
                </span>
                <button onClick={() => { haptic('light'); setMapFor(b) }}
                  className="press focus-ring flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--acc-soft15)] text-[var(--acc)] text-[12.5px] font-extrabold shrink-0 active:scale-95 transition-transform">
                  {t.mapOpen}
                </button>
              </div>
            ))}
          </div>
        )
      case 'contacts':
        return (
          <div className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 divide-y divide-navy-line">
            <a href="https://t.me/tekitsushi_bot" target="_blank" rel="noreferrer" className="flex items-center justify-between py-3.5">
              <span className="text-[13.5px] font-semibold text-[var(--mut2)]">{t.ctTg}</span>
              <span className="text-[13.5px] font-extrabold text-[var(--acc)]">{t.ctTgVal}</span>
            </a>
            <a href="tel:+998951550549" className="flex items-center justify-between py-3.5">
              <span className="text-[13.5px] font-semibold text-[var(--mut2)]">{t.ctPhone}</span>
              <span className="text-[13.5px] font-extrabold text-[var(--acc)]">{t.ctPhoneVal}</span>
            </a>
          </div>
        )
      case 'delivery':
        return (
          <div className="bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-1 divide-y divide-navy-line">
            {infoRow(t.dpDelivery, <span className="text-[var(--ok)]">{t.dpFree.replace('{x}', fmt(deliveryCfg?.threshold || 200000))}</span>)}
            {infoRow(t.dpTime, t.dpTimeVal)}
            {infoRow(t.dpPay, t.dpPayVal)}
            {infoRow(t.dpSoon, '', true)}
          </div>
        )
      case 'about':
        return <p className="text-[14px] leading-relaxed text-[var(--mut2)] font-medium bg-[var(--panel)] border border-navy-line rounded-[18px] p-4">{t.aboutText}</p>
      default:
        return null
    }
  }

  /* Webda profilga kirish: telefon SMS kod bilan tasdiqlanadi.
     Telegramda shaxs initData bilan tasdiqlangan — onboarding yetarli. */
  const [otpOpen, setOtpOpen] = React.useState(false)
  const [outOpen, setOutOpen] = React.useState(false)
  /* Til va mavzu: mobil headerdan profilga ko'chirildi (ega qarori 2026-12-08) */
  const [langOpen, setLangOpen] = React.useState(false)
  /* Yetkazib berish manzili qatorini bosganda xarita ochiladi */
  const [addrOpen, setAddrOpen] = React.useState(false)
  const inTg = !!(TGA as any)?.initData
  const titles: Record<string, string> = { branches: t.pBranches, contacts: t.pContacts, delivery: t.pDeliveryPay, about: t.pAbout }

  const panel = variant === 'panel'
  return (
    <div className={panel ? 'pb-4' : 'pb-[calc(160px+var(--sab))] lg:pb-28'}>
      {!panel && <TopBar title={t.tabProfile} />}
      <div className={panel ? 'px-4 mt-2 pb-2' : 'px-4 mt-4 lg:max-w-[760px] lg:mx-auto'}>
        <div className="tekit-pattern rounded-[18px] p-4 flex items-center gap-3.5 shadow-lg">
          <img src="/logo-light.png" className="w-14 h-14 object-contain" alt="" />
          <div className="text-white flex-1">
            <div className="text-[16px] font-extrabold">{user?.name || cust?.name || t.brand}</div>
            <div className="text-[12px] text-white/75 font-medium">{user ? (user.phone || user.addr || t.brand) : (cust ? '+998 ' + String(cust.phone).replace(/^998/, '').replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4') : inTg ? t.guest : t.guestWeb)}</div>
          </div>
          <button onClick={() => { if (inTg || cust) openOb(); else setOtpOpen(true) }} className="press bg-white/15 border border-white/25 text-white text-[12px] font-bold px-3.5 py-2 rounded-xl">
            {(inTg ? user : cust) ? t.obEdit : t.obReg}
          </button>
        </div>
        {/* Coinlarim: har bajarilgan buyurtmadan 1,5% coin qaytadi (1 coin = 1 so'm).
            Balans 20 000 coin dan oshsa buyurtmada ishlatiladi. Modul doim ko'rinadi,
            bepul yetkazib berish progressi uslubidagi to'plash progressi bilan. */}
        {coins && (
          <div className="mt-2.5 bg-navy-soft border border-navy/20 rounded-[18px] px-4 py-3.5 mb-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11.5px] font-bold text-[var(--mut2)] uppercase tracking-wide">{t.coinsTitle}</div>
                <div className="text-[20px] font-extrabold leading-tight">{fmt(coins.balance)} <span className="text-[13px] font-bold text-[var(--mut2)]">coin</span></div>
              </div>
<div className="w-12 h-12 rounded-full grid place-items-center shrink-0" style={{ background: '#F2A93B', boxShadow: 'inset 0 0 0 2.5px rgba(255,255,255,.55)' }} aria-hidden>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              </div>
            </div>
            {/* 20 000 coin chegarasiga progress: faqat balans yetmasa mazmunli */}
            {!coins.can_spend && (<div className="mt-3 h-2 rounded-full bg-navy-line overflow-hidden" role="progressbar" aria-label={t.coinsTitle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}>
              <div className="h-full rounded-full bg-[var(--btn)] transition-[width] duration-500" style={{ width: `${Math.round(pct * 100)}%` }} />
            </div>) }
            <div className={(coins.can_spend ? 'mt-3' : 'mt-1.5') + ' text-[12px] font-bold text-[var(--ink2)]'}>
              {coins.can_spend ? t.coinsReady : t.coinsLeftToUse.replace('{n}', fmt(Math.max(0, coinCfg.min_balance - coins.balance)))}
            </div>
            <div className="mt-0.5 text-[12px] font-semibold text-[var(--mut2)]">{t.coinsHint.replace('{p}', String(coinCfg.rate_percent))}</div>
            {coins.history.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-navy-line pt-2.5">
                {coins.history.slice(0, 3).map((h, i) => (
                  <div key={i} className="flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold text-[var(--mut2)]">
                      {h.order_id ? `#${h.order_id} · ` : ''}{kindLabel(h.kind)}
                    </span>
                    <span className={`font-extrabold ${h.amount >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{h.amount >= 0 ? '+' : '−'}{fmt(Math.abs(h.amount))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="mt-2.5 bg-[var(--panel)] border border-navy-line rounded-[18px] overflow-hidden">
          {rows.map((r, i) => (
            <React.Fragment key={r.id}>
              {i > 0 && <div className="h-px bg-navy-line mx-4" />}
              <button onClick={() => setSheet(r.id)}
                className="w-full text-left px-4 py-3.5 flex items-center gap-3.5 active:bg-navy-soft transition-colors">
                <span className="text-[var(--mut2)]">{ROW_ICON[r.id]}</span>
                <span className="text-[14.5px] font-bold flex-1">{r.label}</span>
                <span style={{ color: "var(--ink3)", display: "grid" }}><IcChevR s={16} /></span>
              </button>
            </React.Fragment>
          ))}
        </div>

        {/* Til va mavzu: mobil headerdan profilga ko'chirildi (ega qarori 2026-12-08).
            Boshqa qatorlar bilan bir xil ro'yxat uslubi, yorliqlari aniq. */}
        <div className="mt-3 bg-[var(--panel)] border border-navy-line rounded-[18px] overflow-hidden">
          <button onClick={() => { haptic('light'); setLangOpen(true) }}
            className="w-full text-left px-4 py-3.5 flex items-center gap-3.5 active:bg-navy-soft transition-colors">
            <span className="text-[var(--mut2)] shrink-0"><FlagOf l={lang} s={20} /></span>
            <span className="text-[14.5px] font-bold flex-1">{t.language}</span>
            <span className="text-[13.5px] font-extrabold text-[var(--mut2)]">{lang.toUpperCase()}</span>
            <span style={{ color: "var(--ink3)", display: "grid" }}><IcChevR s={16} /></span>
          </button>
          <div className="h-px bg-navy-line mx-4" />
          <div className="px-4 py-3.5 flex items-center gap-3.5">
            <span className="text-[var(--mut2)] shrink-0"><IcMoon s={20} /></span>
            <span className="text-[14.5px] font-bold flex-1">{t.themeShort}</span>
            <ThemeToggle />
          </div>
        </div>
        <LangSheet open={langOpen} onClose={() => setLangOpen(false)} />

        {(cust || user) && (
          <button
            onClick={() => { haptic('light'); setOutOpen(true) }}
            className="mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3.5 flex items-center gap-3.5 active:bg-navy-soft transition-colors"
          >
            <span className="text-[var(--mut2)]"><IcLogout s={21} /></span>
            <span className="text-[14.5px] font-bold flex-1 text-left text-red-600">{t.logout}</span>
          </button>
        )}

        {role === 'admin' && (
          <button onClick={() => nav('/admin')}
            className="mt-3 w-full bg-[var(--panel)] border border-navy-line rounded-[18px] px-4 py-3.5 flex items-center gap-3.5 active:bg-navy-soft transition-colors">
            <span className="text-[var(--mut2)]">
              <IcLock s={21} />
            </span>
            <span className="text-[14.5px] font-bold flex-1 text-left">{t.admin}</span>
            <span style={{ color: "var(--ink3)", display: "grid" }}><IcChevR s={16} /></span>
          </button>
        )}

<div className="mt-5 text-center text-[11.5px] font-semibold text-[var(--mut2)]">
          Tekit Sushi · V 1.2.5
        </div>
      </div>

      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet ? titles[sheet] : ''}>
        {sheetBody()}
      </Sheet>
      <LogoutSheet open={outOpen} onClose={() => setOutOpen(false)} note={t.logoutNote} run={logout} onDone={() => showToast(t.logoutDone)} />
      <MapLinksModal branch={mapFor} onClose={() => setMapFor(null)} />

      {/* Manzilni xaritadan o'zgartirish: saqlanganda profilga yoziladi */}
      <MapPicker
        open={addrOpen}
        initial={user?.lat && user?.lon ? { lat: user.lat, lon: user.lon } : null}
        onPick={(addr, lat, lon) => { saveUser({ addr, lat: lat ?? undefined, lon: lon ?? undefined }); setAddrOpen(false); showToast(addr) }}
        onClose={() => setAddrOpen(false)}
        t={t}
      />

      {!inTg && (
        <LoginModal
          open={otpOpen}
          onClose={() => setOtpOpen(false)}
          initialPhoneD={(cust?.phone || '').replace(/^998/, '').slice(-9)}
          onVerified={(c) => { setCust(c); setOtpOpen(false); haptic('success') }}
        />
      )}
    </div>
  )
}
