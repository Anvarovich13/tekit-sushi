/* Admin kaliti va panel keshi sessionStorage'da turadi (tab yopilganda o'chadi).
   Sahifaga zararli kod kirsa, localStorage'dagi abadiy nusxadan farqli ravishda
   kalit faqat ochiq tabda o'qiladi. Eskirgan localStorage nusxalari birinchi
   kirishda o'chiriladi (migratsiya). */
const K = 'tk-admin';
const OK = 'tk-admin-ok';
const DATA = 'tk-admin-data';
export function adminKeyGet() {
    try {
        return sessionStorage.getItem(K) || '';
    }
    catch {
        return '';
    }
}
export function adminKeySet(k) {
    try {
        sessionStorage.setItem(K, k);
    }
    catch { }
}
export function adminKeyClear() {
    try {
        sessionStorage.removeItem(K);
    }
    catch { }
}
export function adminOkGet() {
    try {
        return sessionStorage.getItem(OK) === '1';
    }
    catch {
        return false;
    }
}
export function adminOkSet() {
    try {
        sessionStorage.setItem(OK, '1');
    }
    catch { }
}
export function adminOkClear() {
    try {
        sessionStorage.removeItem(OK);
    }
    catch { }
}
export function adminDataGet() {
    try {
        const v = sessionStorage.getItem(DATA);
        return v ? JSON.parse(v) : null;
    }
    catch {
        return null;
    }
}
export function adminDataSet(v) {
    try {
        sessionStorage.setItem(DATA, JSON.stringify(v));
    }
    catch { }
}
export function adminDataClear() {
    try {
        sessionStorage.removeItem(DATA);
    }
    catch { }
}
/* Eskirgan localStorage nusxalari: kalit sessionStorage'ga ko'chiriladi,
   qolganlari o'chiriladi. */
export function migrateLegacyAdminStorage() {
    try {
        const k = localStorage.getItem(K);
        if (k && !sessionStorage.getItem(K))
            sessionStorage.setItem(K, k);
        localStorage.removeItem(K);
        localStorage.removeItem(OK);
        localStorage.removeItem(DATA);
    }
    catch { }
}
