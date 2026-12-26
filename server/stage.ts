// Tanlov bosqichi va muddatlari. Qabul -> saralash -> final -> natija.
import { AppError, getSetting, one, serial, setSetting } from './db.ts';
import { fmtDate } from './util.ts';

export type Phase = 'open' | 'review' | 'final' | 'done';
const num = (k: string) => Number(getSetting(k)) || 0;
export const closeAt = () => num('submit_close');
export const finalCloseAt = () => num('final_close');
export const submitClosed = (now = Date.now()) => getSetting('stage', 'select') !== 'select' || now >= closeAt();
export const finalClosed = (now = Date.now()) => now >= finalCloseAt();
export const phase = (): Phase => { const s = getSetting('stage', 'select'); return s === 'done' ? 'done' : s === 'final' ? 'final' : submitClosed() ? 'review' : 'open'; };
/** "23:59 gacha" degani 00:00 da yopiladi, odamlarga 23:59 ko'rsatiladi. */
export const label = (at: number) => fmtDate(at - 60_000);
/** Finalchilar qoidasi: umumiy reytingdan n ta yoki har fakultetdan n ta. */
export const finalists = () => (getSetting('finalist_rule') === 'faculty' ? { rule: 'faculty' as const, n: num('per_faculty') || 3 } : { rule: 'overall' as const, n: num('finalists_total') || 10 });
/** Rejadagi sanalar: ilovada ko'rsatiladi va panelda tayyor turadi, e'lonni admin o'zi bosadi. */
export const announceAt = () => num('announce_at');
export const videoUntil = () => num('video_until');

export const setCloseAt = (at: number) => serial(async () => {
  if (getSetting('stage', 'select') !== 'select') throw new AppError('wrong_stage');
  if (!Number.isFinite(at) || at < Date.now() - 5000) throw new AppError('bad_date');
  // Baholash boshlangan bo'lsa, qayta ochilgan qabulda o'zgargan ariza eski ball bilan qolib ketardi.
  if (at > Date.now() && (await one<{ n: number }>('SELECT count(*) n FROM scores'))!.n) throw new AppError('has_scores');
  await setSetting('submit_close', String(at));
});
export const setFinalCloseAt = (at: number) => serial(async () => {
  if (phase() !== 'final') throw new AppError('wrong_stage');
  if (!Number.isFinite(at) || at < Date.now() - 5000) throw new AppError('bad_date');
  await setSetting('final_close', String(at));
});
