// Ro'yxatdan o'tish: bot va ilova bitta qoralama (users.draft) ustida ishlaydi, birida boshlab ikkinchisida tugatsa bo'ladi.
import { AppError, faculties, getUser, one, run, tx, type User } from './db.ts';
import { config } from './config.ts';
import { submitClosed } from './stage.ts';
import { clean, validName } from './util.ts';

export const FIELDS = ['name', 'faculty', 'direction', 'grp', 'course', 'phone'] as const;
export type Field = (typeof FIELDS)[number];
export type Draft = Partial<{ name: string; faculty: string; direction: string; grp: string; course: number; phone: string }>;
export const draftOf = (u: User) => JSON.parse(u.draft ?? '{}') as Draft;
export const directionsOf = (d: Draft) => faculties().find((f) => f.name === d.faculty)?.directions ?? [];
/** To'ldirilmagan birinchi savol; hammasi tayyor bo'lsa "confirm". */
export const nextStep = (d: Draft): Field | 'confirm' => FIELDS.find((f) => d[f] === undefined) ?? 'confirm';
/** Telegramdan kirganlar raqamni faqat "raqamni yuborish" tugmasi bilan beradi: birovning raqamini yozib bo'lmaydi. */
export const phoneByContact = (u: User) => !!u.tg_id && config.https;

export const setFields = (uid: number, answers: Partial<Record<Field, unknown>>) => tx(async () => {
  if (submitClosed()) throw new AppError('submit_closed');
  const d = draftOf((await one<User>('SELECT * FROM users WHERE id = ? FOR UPDATE', uid))!);
  for (const f of FIELDS) if (answers[f] !== undefined) apply(d, f, answers[f]);
  await run('UPDATE users SET draft = ?, step = ? WHERE id = ? AND registered_at IS NULL', JSON.stringify(d), nextStep(d), uid);
  return d;
});
function apply(d: Draft, field: Field, raw: unknown) {
  const s = clean(raw);
  const need = (ok: boolean) => { if (!ok) throw new AppError(`bad_${field}`); };
  if (field === 'name') { need(validName(s)); d.name = s; }
  else if (field === 'course') { need(/^[1-6]$/.test(s)); d.course = Number(s); }
  else if (field === 'phone') { const n = s.replace(/\D/g, ''); need(n.length >= 9 && n.length <= 15); d.phone = '+' + n; }
  else if (field === 'grp') { need(s.length >= 2 && s.length <= 20 && !s.startsWith('/')); d.grp = s; }
  else if (field === 'faculty') {
    need(faculties().some((f) => f.name === s));
    if (d.faculty !== s) delete d.direction;
    d.faculty = s;
  } else { need(directionsOf(d).includes(s) || (/\p{L}{3}/u.test(s) && s.length <= 80 && !s.startsWith('/'))); d.direction = s; }
}
export const finish = (uid: number): Promise<User> => tx(async () => {
  const u = (await one<User>('SELECT * FROM users WHERE id = ? FOR UPDATE', uid))!;
  if (u.registered_at) return u;
  if (submitClosed()) throw new AppError('submit_closed');
  const d = draftOf(u), miss = nextStep(d);
  if (miss !== 'confirm') throw new AppError(`bad_${miss}`);
  await run('UPDATE users SET name = ?, faculty = ?, direction = ?, grp = ?, course = ?, phone = ?, registered_at = ?, step = NULL, draft = NULL WHERE id = ?',
    d.name!, d.faculty!, d.direction!, d.grp!, d.course!, d.phone!, Date.now(), uid);
  return (await getUser(uid))!;
});
