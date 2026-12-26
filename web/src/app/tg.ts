/** Telegram Mini App imkoniyatlari. Eski versiyada yoki oddiy brauzerda jim o'tib ketadi. */
import { useEffect, useRef } from 'react';
export const tg = (window as any).Telegram?.WebApp;
export const inTg = !!tg?.initData;
const has = (v: string) => inTg && tg.isVersionAtLeast(v);
export const haptic = {
  tap: () => { if (has('6.1')) tg.HapticFeedback.selectionChanged(); },
  /** Halqa joyiga tushganda. */
  land: () => { if (has('6.1')) tg.HapticFeedback.impactOccurred('medium'); },
  ok: () => { if (has('6.1')) tg.HapticFeedback.notificationOccurred('success'); },
  bad: () => { if (has('6.1')) tg.HapticFeedback.notificationOccurred('error'); },
};
/** Telegram sarlavhasi va pastki chizig'i ilova rangi bilan bir xil bo'ladi. */
export function paint() {
  const dark = inTg ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches, root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  const c = (n: string) => getComputedStyle(root).getPropertyValue(n).trim();
  if (has('6.9')) tg.setHeaderColor(c('--sky')); if (has('6.1')) tg.setBackgroundColor(c('--bg')); if (has('7.10')) tg.setBottomBarColor(c('--card'));
}
export function boot() {
  paint();
  if (!inTg) return void matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  // Tizimning o'z "orqaga" tugmasi bor joyda ichkisi yashiriladi (app.css).
  if (has('6.1')) document.documentElement.dataset.tg = '1';
  tg.ready(); tg.expand(); tg.onEvent('themeChanged', paint);
  // Uzun formani aylantirayotganda ilova yopilib ketmasin.
  if (has('7.7')) tg.disableVerticalSwipes();
}
/** Telegramning o'z "orqaga" tugmasi. Ustma-ust ochilgan oynalardan faqat eng ustkisi yopiladi. */
const backs: { f: () => void }[] = [];
const onBack = () => backs.at(-1)?.f();
export function useBack(on: () => void) {
  const f = useRef({ f: on }); f.current.f = on;
  useEffect(() => {
    if (!has('6.1')) return;
    const me = f.current;
    if (backs.push(me) === 1) { tg.BackButton.onClick(onBack); tg.BackButton.show(); }
    return () => { backs.splice(backs.indexOf(me), 1); if (!backs.length) { tg.BackButton.offClick(onBack); tg.BackButton.hide(); } };
  }, []);
}
export function useGuard(on: boolean) { useEffect(() => { if (!on || !has('6.2')) return; tg.enableClosingConfirmation(); return () => tg.disableClosingConfirmation(); }, [on]); }
export const canShareContact = has('6.9');
export function share(bot: string, text: string) {
  const url = `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/${bot}`)}&text=${encodeURIComponent(text)}`;
  if (has('6.1')) tg.openTelegramLink(url); else window.open(url, '_blank', 'noopener');
}
