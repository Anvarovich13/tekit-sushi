/* Sahifa skrollini qulflash/ochish.
   index.css'da html, body { overflow-x: clip } bor: shu sababli body'ning
   overflow'i ko'rinish oynasiga (viewport) uzatilmaydi va faqat
   body.style.overflow = 'hidden' yozish sahifa skrollini TO'XTATMAYDI, balki
   sticky header ham o'z o'rnida qotmay qoladi. Shuning uchun qulf ikkala
   elementga (html + body) birga qo'llanadi va tiklanishida ikkalasi ham
   eski holatiga qaytariladi.

   Qulf ICHMA-ICH qo'yilishi mumkin (masalan keng savat paneli + uning
   ichidagi Sheet). html'ga overflow:hidden yozilishi bilan brauzer scrollY'ni
   DARHO'LI 0 ga qaytaradi, shuning uchun ikkinchi qulf 0 ni "eski joy"
   deb eslab qolishi mumkin edi. Buning oldini olish uchun qulf hisoblagichli
   (refcount): birinchi qulf faqat bitta joy saqlaydi va suradi, qolganlari
   shunchaki hisoblagichni oshiradi; oxirgi qulf ochilganda hammasi tiklanadi.

   Safari/WebKit (Mac) esa boshqacha: html overflow:hidden bo'lsa ham scrollY
   joyida qoladi. O'shanda body top:-savedY siljishi ustiga eski scrollY ham
   qo'shilib kontent 2 barobar yuqoriga suriladi va ko'rinish hujjat
   oxiridan tashqariga chiqib OQ FONDA qoladi (Chrome'da bu yo'q, shu sababli
   Mac'da panel orqasidagi menyu "yo'qolib", yopilganda qaytardi).
   Yechim: surilishni doim scrollY bo'yicha hisoblaymiz — shift = savedY -
   scrollY (scroll hodisasida ham tuzatiladi). Chrome'da scrollY=0 bo'lgani
   uchun bu eski holat bilan bir xil, Safari'da esa to'g'ri qiymatga tushadi. */
let locks = 0;
let savedY = 0;
let savedStyles = null;
let fixScroll = null;
export function lockPageScroll() {
    if (locks === 0) {
        const de = document.documentElement;
        const b = document.body;
        savedY = window.scrollY;
        savedStyles = {
            de: de.style.overflow,
            bPos: b.style.position,
            bTop: b.style.top,
            bPadR: b.style.paddingRight,
        };
        /* html'ga overflow:hidden yozilsa brauzer scrollY'ni 0 ga qaytaradi.
           Sahifa joyida qotishi uchun html yashirin qilinadi, lekin body
           'relative' bo'lib prevY ga yuqoriga suriladi: ko'rinish bir xil
           qoladi, faqat skroll qulflanadi. Vertikal scrollbar yo'qolishini
           qoplaydi uchun body'ga shuncha padding-right qo'shiladi. */
        const sbw = window.innerWidth - de.clientWidth;
        de.style.overflow = 'hidden';
        b.style.position = 'relative';
        b.style.top = `-${savedY}px`;
        if (sbw > 0)
            b.style.paddingRight = `${sbw}px`;
        /* Ko'rinayotgan nuqta doim savedY bo'lishi kerak: shift = savedY - scrollY.
           Chrome scrollY'ni 0 ga qaytaradi (shift = savedY, eski xulq),
           Safari scrollY'ni qoldiradi (shift kichrayadi). Bir kadr o'tgach ham
           va skroll hodisasida ham tuzatib turamiz. */
        const correct = () => {
            if (!savedStyles)
                return;
            b.style.top = `-${Math.max(0, savedY - window.scrollY)}px`;
        };
        fixScroll = correct;
        window.addEventListener('scroll', fixScroll, { passive: true });
        requestAnimationFrame(correct);
    }
    locks++;
    return () => {
        if (--locks > 0)
            return;
        locks = 0;
        const de = document.documentElement;
        const b = document.body;
        if (fixScroll) {
            window.removeEventListener('scroll', fixScroll);
            fixScroll = null;
        }
        const s = savedStyles;
        savedStyles = null;
        de.style.overflow = s.de;
        b.style.position = s.bPos;
        b.style.top = s.bTop;
        b.style.paddingRight = s.bPadR;
        if (Math.abs(window.scrollY - savedY) > 2)
            window.scrollTo(0, savedY);
    };
}
