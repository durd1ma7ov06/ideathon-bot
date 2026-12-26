# Ideaton: talabalar startap tanlovi boti

Telegram bot, Mini App va veb panel (admin va hakamlar uchun).

## Ishga tushirish (kompyuterda)
1. `.env` faylini oching:
   - `BOT_TOKEN`: @BotFather bergan token (shu tanlov uchun yangi bot oching)
   - `ADMIN_IDS`: Telegram ID raqamingiz (botga `/id` yozsangiz ko'rsatadi)
   - `ADMIN_PASSWORD`: panel paroli (tasodifiy parol yozilgan)
2. `start.bat` ni ikki marta bosing.
3. Ilova: http://localhost:3200, panel: http://localhost:3200/panel

`.env` o'zgarsa, dasturni yopib qayta oching. Uni hech kimga yubormang.

Mini App Telegram ichida faqat `https://` manzilda ochiladi. `start.bat` buning uchun kompyuterdagi `cloudflared` bilan vaqtincha manzil ochadi va botga o'zi ulaydi. Manzil har ishga tushganda yangilanadi, shuning uchun eski xabarlardagi tugma ishlamay qolsa, botga `/start` yozing. Doimiy ish uchun server va domen kerak (`PUBLIC_URL`).

Mini App rejimida namunaviy talabalar (`DEV_LOGIN`) o'chadi. Ularni ko'rish uchun: `npm run local`.

Serverda `PUBLIC_URL=https://...` bo'lsa, bot Mini App tugmasini menyuga o'zi qo'yadi, BotFather'da alohida sozlash shart emas. Mini App kodi `web/src/app` da, minora manzarasi `Scene.tsx` da.

## Tanlov tartibi
Jadval (Toshkent vaqti): qabul 02.01.2027 23:59 gacha, finalchilar 04.01.2027 da e'lon qilinadi, 10 ta finalchi videoni 05.01.2027 23:59 gacha yuboradi. Qabul muddati panelda "Umumiy" da, qolganlari "Sozlamalar" da o'zgaradi.

1. **Qabul.** Talaba ro'yxatdan o'tadi, g'oyasini botda yoki ilovada to'ldirib yuboradi. Muddatgacha o'zgartira oladi. 24 va 3 soat qolganda yubormaganlarga eslatma boradi.
2. **Saralash.** Panelda "Hakamlar" bo'limida hakam qo'shib, taklif havolasini yuborasiz. Qabul yopilgach, ular 4 mezon bo'yicha (85 ball) baholaydi. Hamma g'oya kamida bitta hakamdan ball olgach, "Natija" bo'limida finalchilarni e'lon qilasiz.
3. **Final.** Finalchilar 3 daqiqagacha video yoki havola yuboradi, hakamlar savol beradi va himoyaga 15 ballgacha qo'yadi.
4. **Natija.** G'oliblarni e'lon qilasiz, sertifikatlar (jamoa a'zolariniki ham) botga boradi.

Hakamlar bir-birining ballarini ko'rmaydi. Teng ballda MVP bali yuqori loyiha oldinda. Videosiz finalchi g'olib bo'lmaydi. Baholash boshlangach qabulni qayta ochib bo'lmaydi.

## Fayllar
Taqdimot (PPTX, PDF) 20 MB gacha, video (MP4, MOV, WEBM) ilovadan 200 MB gacha. Telegram botlarga 20 MB dan katta faylni yuklab olishga ruxsat bermaydi: chatga yuborilgan bunday videoni hakam panelda "Telegramda olish" tugmasi bilan o'z chatida ko'radi.

## Ma'lumotlar
Kompyuterda baza `data/pg`, fayllar `data/fayllar` papkasida. Zaxira: dasturni yopib, `data` papkasini nusxalang. Serverda `DATABASE_URL` ga PostgreSQL manzili yoziladi, `DEV_LOGIN=0` qilinadi.

## Buyruqlar
`npm run local` yig'adi va ishga tushiradi, `npm test` testlar, `npm run check` tiplarni tekshiradi.

## Server
Bot serverda ishlaydi: https://ideathon.ursu.uz (panel: `/panel` yoki `/admin`). Node, PostgreSQL va Caddy (https). Sozlamalar serverdagi `/etc/ideaton.env` da, fayllar `/opt/ideaton/data` da, baza nusxasi har kecha `/var/backups/ideaton` ga olinadi (14 kunlik).

Yangi nusxani joylash (Git Bash): `bash ops/joylash.sh <kalit.pem> ubuntu@98.82.19.47`. Yangisi yonmasa, eskisiga o'zi qaytadi.

Domen Cloudflare DNS'da serverning IP raqamiga yo'naltirilgan (A yozuv, DNS only). Server to'xtatib yoqilsa IP o'zgaradi, shuning uchun AWS'da Elastic IP biriktiring va A yozuvni shunga almashtiring.

Kompyuterdagi `.env` da token o'chirib qo'yilgan: bitta tokenda ikki nusxa ishlay olmaydi. Sinash uchun BotFather'dan alohida sinov boti oching.
