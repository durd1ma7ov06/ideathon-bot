// Bot profilidagi matnlar. Chegara: nom 64, qisqa tavsif 120, tavsif 512 belgi.
import type { Lang } from '../shared/texts.ts';
import type { Phase } from './stage.ts';

export function profileText(l: Lang, p: Phase, until: string): { name: string; short: string; about: string; start: string } {
  if (l === 'ru') return {
    name: 'Идеатон | УрГУ', start: 'Открыть меню',
    short: 'Онлайн-конкурс студенческих стартапов УрГУ. Отправьте идею, жюри оценит, победители получат сертификат.',
    about: `Есть идея? Доведите её до конца.\n\nИдеатон: онлайн-конкурс стартапов для студентов Ургенчского государственного университета.\n\n1. Опишите идею и загрузите презентацию\n2. Жюри оценит её по 100-балльной шкале\n3. Финалисты защищаются по видео, победители получают сертификат\n\nМожно одному или командой до 5 человек.\n\n${{ open: `Приём идей до ${until}`, review: 'Приём завершён, жюри оценивает идеи', final: 'Идёт онлайн-финал', done: 'Конкурс завершён, результаты в боте' }[p]}`,
  };
  if (l === 'en') return {
    name: 'Ideathon | UrSU', start: 'Open the menu',
    short: 'Online startup contest for UrSU students. Send your idea, get it scored by judges, win a certificate.',
    about: `Got an idea? Finish it.\n\nIdeathon is an online startup contest for students of Urgench State University.\n\n1. Describe your idea and upload a presentation\n2. Judges score it out of 100\n3. Finalists pitch by video, winners get a certificate\n\nEnter alone or in a team of up to 5.\n\n${{ open: `Submissions open until ${until}`, review: 'Submissions closed, judging in progress', final: 'The online final is on', done: 'The contest is over, results are in the bot' }[p]}`,
  };
  return {
    name: 'Ideaton | UrDU', start: 'Menyuni ochish',
    short: "UrDU talabalari uchun onlayn startap tanlovi. G'oyangizni yuboring, hakamlar baholaydi, g'oliblarga sertifikat.",
    about: `G'oyangiz bormi? Chala qolmasin.\n\nIdeaton: Urganch davlat universiteti talabalari uchun onlayn startap tanlovi.\n\n1. G'oyangizni yozib, taqdimotni yuklaysiz\n2. Hakamlar 100 ballik mezon bilan baholaydi\n3. Finalchilar video himoya qiladi, g'oliblar sertifikat oladi\n\nYakka yoki 5 kishigacha jamoa bo'lib qatnashasiz.\n\n${{ open: `G'oyalar qabuli: ${until} gacha`, review: "Qabul tugadi, hakamlar baholayapti", final: 'Onlayn final ketyapti', done: "Tanlov yakunlandi, natijalar botda" }[p]}`,
  };
}
