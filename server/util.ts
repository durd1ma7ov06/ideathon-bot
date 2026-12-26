export const HOUR = 3600_000, DAY = 86400_000;
export const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Toshkent vaqti: 10.01.2027 23:59 */
export const fmtDate = (ms: number) => { const d = new Date(ms + 5 * HOUR), p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
/** Shu matnning teskarisi; noto'g'ri yoki o'tib ketgan bo'lsa null. */
export function parseDate(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const at = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] - 5, +m[5]);
  return at > Date.now() && fmtDate(at) === `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${m[3]} ${m[4].padStart(2, '0')}:${m[5]}` ? at : null;
}
export const clean = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ');
export const validName = (s: string) => /^[\p{L}'ʻʼ’‘`-]{2,}(\s+[\p{L}'ʻʼ’‘`-]{2,}){1,4}$/u.test(s) && s.length <= 80;
