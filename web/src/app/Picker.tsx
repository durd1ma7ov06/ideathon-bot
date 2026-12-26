import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { haptic, useBack } from './tg.ts';
/** Pastdan chiqadigan oyna. Tutqichidan pastga tortib, orqa fonni yoki "orqaga"ni bosib yopiladi. */
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null), from = useRef<number | null>(null);
  const out = () => { const d = r.current; if (!d || d.classList.contains('bye')) return; d.classList.add('bye'); setTimeout(close, 190); };
  useBack(out);
  useEffect(() => { r.current?.showModal(); const y = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = y; }; }, []);
  const drag = (e: PointerEvent) => { if (from.current !== null) r.current!.style.translate = `0 ${Math.max(0, e.clientY - from.current)}px`; };
  const drop = (e: PointerEvent) => { if (from.current === null) return; const d = e.clientY - from.current; from.current = null; if (d > 80) out(); else r.current!.style.translate = ''; };
  return <dialog ref={r} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); out(); }} onClick={(e) => e.target === r.current && out()}>
    <div className="grip" onPointerDown={(e) => { from.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}><i aria-hidden="true" /><h2>{title}</h2></div>
    {children}</dialog>;
}
export interface Option { value: string; label: string }
export function Options({ list, value, pick, find }: { list: Option[]; value: string; pick: (v: string) => void; find?: string }) {
  const [q, setQ] = useState(''), low = q.trim().toLowerCase(), l = low ? list.filter((x) => x.label.toLowerCase().includes(low)) : list;
  return <>{find && list.length > 8 && <input type="search" placeholder={find} aria-label={find} value={q} onChange={(e) => setQ(e.target.value)} />}
    <div className="opts">{l.map((x) => <button type="button" key={x.value} aria-pressed={x.value === value} onClick={() => { haptic.tap(); pick(x.value); }}><span>{x.label}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.500L19 7.5" /></svg></button>)}</div></>;
}
/** Forma maydoni: ko'rinishi oddiy maydonday, bosilganda ro'yxat pastdan chiqadi. */
export function Picker({ name, title, list, value, pick, hint, find, disabled }: { name: string; title: string; list: Option[]; value: string; pick: (v: string) => void; hint: string; find: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false), now = list.find((x) => x.value === value);
  return <><button type="button" className={now ? 'pick' : 'pick empty'} disabled={disabled} aria-haspopup="dialog" aria-label={`${title}: ${now?.label ?? hint}`} onClick={() => { haptic.tap(); setOpen(true); }}><span>{now?.label ?? hint}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button><input type="hidden" name={name} value={value} />
    {open && <Sheet title={title} close={() => setOpen(false)}><Options list={list} value={value} find={find} pick={(v) => { pick(v); setOpen(false); }} /></Sheet>}</>;
}
