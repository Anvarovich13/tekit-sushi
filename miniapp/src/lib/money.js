export const fmt = (n) => Number(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
export const sum = (n) => `${fmt(n)} so'm`;
export const uzs = (n) => `${fmt(n)} UZS`;
/* Vazn matni: iiko bazada ikki xilda yozilgan — gunkan/rollar grammda
   (260, 350), to'plamlar (setlar) esa kilogrammda (1.8, 2, 3) va ayrimlari
   umuman 0. Shuning uchun: 10 dan kichik musbat qiymat KG deb o'qiladi
   (Set Tuna 1.8 -> 1800 g), 0 va manimsiz qiymat umuman KO'RSATILMAYDI
   ("2 g"/"0 g" xato ko'rsatkichlari shu tufayli edi). 999 dan katta
   grammlar kilogrammga o'tkaziladi (1200 -> "1,2 kg"). */
export const fmtWeight = (w) => {
    const s = (w || '').trim();
    if (!s)
        return '';
    const n = parseFloat(s.replace(',', '.'));
    if (!isFinite(n) || n <= 0)
        return '';
    const kg = (v) => `${v.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} kg`;
    if (n < 10)
        return kg(n);
    if (n > 999)
        return kg(n / 1000);
    return `${Math.round(n)} g`;
};
