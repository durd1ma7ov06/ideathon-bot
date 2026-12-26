import type { ReactNode } from 'react';
import type { Lang, Tr } from '../../../shared/texts.ts';
export const PARTS = ['title', 'field', 'problem', 'solution', 'audience', 'team', 'deck', 'mvp'] as const;
export type Part = (typeof PARTS)[number];
export interface Entry { code: string; title: string | null; field: string | null; problem: string | null; solution: string | null; audience: string | null; team: string | null; mvp: string | null; deck: string | null; video: string | null; status: 'draft' | 'submitted' | 'rejected'; why: string | null; finalist: number; winner: number; select: number | null; final: number | null; missing: string[] }
export interface Reg { draft: Record<string, string | number | undefined>; faculties: { name: string; directions: string[] }[]; contact: boolean; next: string }
export interface State { id: number; bot: string; lang: Lang; registered: boolean; name: string | null; phase: 'open' | 'review' | 'final' | 'done'; closeAt: number; finalCloseAt: number; finalClosed: boolean; now: number; finalists: { rule: 'faculty' | 'overall'; n: number }; announceAt: number; videoUntil: number; reg: Reg | null; entry?: Entry; qa: { id: number; text: string; answer: string | null }[]; list: { name: string; faculty: string; title: string }[] }
export interface P { s: State; t: Tr; load: () => Promise<void>; set: (s: State) => void; fail: (e: unknown) => void; say: (m: string) => void; top: ReactNode }
export const isDone = (e: Entry | undefined, p: Part) => !!e && e[p] != null;
export const up = (x: string) => x[0].toUpperCase() + x.slice(1);
/** "23:59 gacha" muddati 00:00 da yopiladi, odamga 23:59 ko'rsatiladi (Toshkent). */
export const date = (at: number) => { const d = new Date(at - 60_000 + 5 * 3600_000), p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
