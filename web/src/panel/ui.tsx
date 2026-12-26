import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export const ERR: Record<string, string> = {
  bad_login: "Login yoki parol noto'g'ri, yoki havola eskirgan.", too_many: "Juda ko'p urinish. 15 daqiqadan keyin qayta kiring.", network: "Serverga ulanib bo'lmadi.",
  bad_name: "Ism va familiya kamida ikki so'z bo'lsin, faqat harflar.", bad_score: 'Hamma mezonga butun son qo\'ying, chegarasidan oshmasin.', bad_date: "Vaqt kelajakda bo'lsin (final uchun kamida 1 soat keyin).", bad_reason: 'Sababni yozing (3 dan 500 tagacha belgi).',
  bad_question: "Matn 3 dan 1000 tagacha belgi bo'lsin.", bad_request: "Hamma maydonni to'g'ri to'ldiring.", wrong_stage: "Tanlovning hozirgi bosqichida bu amalni bajarib bo'lmaydi.", has_scores: "Hakamlar baholashni boshlagan, qabulni qayta ochib bo'lmaydi.",
  unscored: "Baholanmagan g'oyalar bor. Avval hammasi kamida bitta hakamdan ball olsin.", unpitched: "Himoyasi baholanmagan finalchilar bor.", final_open: 'Hamma finalchi video yubormagan va muddat hali tugamagan.', no_entries: "E'lon qiladigan loyiha yo'q.", no_video: 'Bu finalchi hali video yubormagan.', no_bot: 'Bot ulanmagan. .env fayliga BOT_TOKEN yozing.', not_found: 'Topilmadi.',
};
export class Fail extends Error {}
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch('/api/panel' + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Fail('network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(d.error ?? 'server');
  return d;
}
export const date = (ms: number) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms).replace(',', '');
/** <input type="datetime-local"> qiymati har doim Toshkent vaqti: kompyuter soat mintaqasiga bog'liq emas. */
export const toInput = (ms: number) => new Date(ms + 5 * 3600_000).toISOString().slice(0, 16);
export const fromInput = (s: string) => Date.parse(`${s}:00+05:00`);
export const Ui = createContext<{ say: (m: string, bad?: boolean) => void; fail: (e: unknown) => void }>(null!);
export const useUi = () => useContext(Ui);
export function useLoad<T = any>(path: string, every = 0) {
  const { fail } = useUi(), [d, setD] = useState<T | null>(null), seq = useRef(0);
  const load = useCallback(async () => { const n = ++seq.current; try { const r = await api<T>(path); if (n === seq.current) setD(r); } catch (e) { fail(e); } }, [path, fail]);
  useEffect(() => { void load(); if (!every) return; const i = setInterval(() => { if (!document.hidden) void load(); }, every); return () => clearInterval(i); }, [load, every]);
  return [d, load] as const;
}
/** Tugma: bosilganda ish tugaguncha qayta bosilmaydi, xato bo'lsa xabar chiqadi. */
export function Act({ run, children, className = 'btn', ask, disabled }: { run: () => Promise<unknown>; children: ReactNode; className?: string; ask?: string; disabled?: boolean }) {
  const { fail } = useUi(), [busy, setBusy] = useState(false);
  return <button type="button" className={className} disabled={busy || disabled} onClick={async () => { if (ask && !confirm(ask)) return; setBusy(true); try { await run(); } catch (e) { fail(e); } finally { setBusy(false); } }}>{children}</button>;
}
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => <label className="field"><span>{label}</span>{children}{hint && <small className="soft">{hint}</small>}</label>;
