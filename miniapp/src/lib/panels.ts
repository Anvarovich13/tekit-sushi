import React from 'react'

/* ---------- Desktop savat paneli holati (lg+): FloatingCart ochadi,
   sahifa yo'nalishi o'zgarganda, overlay/Escape/BackButton bosilganda yopiladi. ---------- */
let cartPanelOpen = false
const cartPanelSubs = new Set<() => void>()
export function setCartPanelOpen(v: boolean) {
  if (v === cartPanelOpen) return
  cartPanelOpen = v
  cartPanelSubs.forEach(f => f())
}
export function useCartPanelOpen() {
  return React.useSyncExternalStore(
    (cb) => { cartPanelSubs.add(cb); return () => { cartPanelSubs.delete(cb) } },
    () => cartPanelOpen,
  )
}

/* ---------- Desktop buyurtmalar paneli holati (lg+): headerdagi
   "Buyurtmalar" tugmasi ochadi; overlay/Escape/BackButton bosilganda yopiladi. ---------- */
let ordersPanelOpen = false
const ordersPanelSubs = new Set<() => void>()
export function setOrdersPanelOpen(v: boolean) {
  if (v === ordersPanelOpen) return
  ordersPanelOpen = v
  ordersPanelSubs.forEach(f => f())
}
export function useOrdersPanelOpen() {
  return React.useSyncExternalStore(
    (cb) => { ordersPanelSubs.add(cb); return () => { ordersPanelSubs.delete(cb) } },
    () => ordersPanelOpen,
  )
}

/* ---------- Desktop profil paneli holati (lg+): headerdagi "Profil" tugmasi ochadi;
   overlay/Escape/BackButton bosilganda yopiladi. ---------- */
let profilePanelOpen = false
const profilePanelSubs = new Set<() => void>()
export function setProfilePanelOpen(v: boolean) {
  if (v === profilePanelOpen) return
  profilePanelOpen = v
  profilePanelSubs.forEach(f => f())
}
export function useProfilePanelOpen() {
  return React.useSyncExternalStore(
    (cb) => { profilePanelSubs.add(cb); return () => { profilePanelSubs.delete(cb) } },
    () => profilePanelOpen,
  )
}
