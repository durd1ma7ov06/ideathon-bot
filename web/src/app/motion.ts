/** Harakat yordamchilari. Bitta qoida: harakat nima o'zgarganini ko'rsatadi, kutdirmaydi. */
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Oynani yo'nalishi bilan almashtiradi. Eski telefonlarda yoki harakat o'chirilganda darhol almashadi. */
export function move(dir: 'next' | 'prev' | 'up' | 'down', change: () => void) {
  const d = document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void>; ready: Promise<void> } };
  const f = () => { flushSync(change); scrollTo(0, 0); };
  if (!d.startViewTransition || calm() || d.hidden) return f();
  d.documentElement.dataset.move = dir;
  const v = d.startViewTransition(f);
  // Tez-tez bosilganda oldingi o'tish bekor bo'ladi, bu xato emas.
  v.ready.catch(() => {}); v.finished.catch(() => {});
}
const mark = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return '1'; } }, set: (k: string) => { try { localStorage.setItem(k, '1'); } catch { /* xotira yopiq */ } } };
/** Shu telefonda bir martagina: g'alaba sahnasi har kirganda takrorlanmaydi. */
export function useFirst(key: string, on: boolean) { const [first] = useState(() => on && !mark.get(key)); useEffect(() => { if (first) mark.set(key); }, [first, key]); return first; }
/** Ball noldan yakuniy qiymatgacha sanaladi. */
export function useCount(to: number, on: boolean) {
  const [v, setV] = useState(on && !calm() ? 0 : to);
  useEffect(() => {
    if (!on || calm()) return setV(to);
    let id = 0; const from = performance.now() + 350;
    const step = (now: number) => { const p = Math.min(1, Math.max(0, (now - from) / 1100)); setV(p === 1 ? to : Math.round(to * (1 - (1 - p) ** 3))); if (p < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    // Oyna yashirin bo'lsa kadrlar to'xtaydi: qiymat baribir to'g'ri chiqsin.
    const end = setTimeout(() => setV(to), 2500);
    return () => { cancelAnimationFrame(id); clearTimeout(end); };
  }, [to, on]);
  return v;
}
