import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { leftText } from '../../../shared/left.ts';
import { Mini, Scene } from '../app/Scene.tsx';
import { ERR, Fail, api } from './ui.tsx';
import { flip, isDark } from './theme.ts';

export interface Me { role: 'admin' | 'judge'; name: string; bot: string; phase: 'open' | 'review' | 'final' | 'done'; closeAt: number; finalCloseAt: number; announceAt: number; videoUntil: number }
export const PHASE = { open: 'Qabul ochiq', review: 'Saralash', final: 'Final', done: "Natija e'lon qilingan" };
const ICON: Record<string, string> = {
  home: 'M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4Z',
  ideas: 'M9 21h6M10 17.5h4M12 3a6 6 0 0 0-3.6 10.8c.9.7 1.4 1.5 1.6 2.7h4c.2-1.2.7-2 1.6-2.7A6 6 0 0 0 12 3Z',
  judges: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6ZM19 7l-3 7h6Z',
  result: 'M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4c0 3 1 4.5 3.3 4.8M17 6h3c0 3-1 4.5-3.3 4.8M12 14v4M8 20.5h8',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.2M18 14.5c2.1.8 3.5 2.7 3.5 5.5',
  ask: 'M4 5h16v11H11l-5 4v-4H4V5ZM8 9h8M8 12.5h5',
  msg: 'm4 11 16-7-5 16-3.5-6.5ZM11.5 13.5 20 4',
  set: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  guide: 'M5 4h11l3 3v13H5ZM9 10h6M9 14h6M9 17.5h3',
};
export const Icon = ({ d }: { d: string }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
/** Ism bosh harflari. Rangi ismdan kelib chiqadi, shuning uchun har joyda bir xil. */
export function Ava({ name, big }: { name: string; big?: boolean }) {
  const h = [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 360, 7);
  return <span className={big ? 'ava big' : 'ava'} style={{ background: `hsl(${h} 45% 36%)` }} aria-hidden="true">{name.split(' ').slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>;
}

export function Shell({ me, tab, tabs, badge, out, children }: { me: Me; tab: string; tabs: [string, string][]; badge: Record<string, number>; out: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false), [dark, setDark] = useState(isDark()), admin = me.role === 'admin';
  const at = me.phase === 'final' ? me.finalCloseAt : me.closeAt, left = at - Date.now(), tiers = { open: 2, review: 4, final: 6, done: 8 }[me.phase];
  useEffect(() => { setOpen(false); }, [tab]);
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [open]);
  return (
    <div className="shell">
      <div className="bar-top"><button aria-label="Menyu" aria-expanded={open} onClick={() => setOpen(true)}><Icon d="M4 7h16M4 12h16M4 17h16" /></button><b>{tabs.find(([k]) => k === tab)?.[1] ?? 'Ideaton'}</b></div>
      {open && <div className="veil" onClick={() => setOpen(false)} />}
      <aside className={open ? 'side open' : 'side'}>
        <a className="brand" href={`#${tabs[0][0]}`}><i className="tile k0" /><span>Ideaton<small>{admin ? 'Admin paneli' : 'Hakam paneli'}</small></span></a>
        <nav aria-label="Bo'limlar">{tabs.map(([k, s]) => <a key={k} href={`#${k}`} aria-current={tab === k ? 'page' : undefined}><Icon d={ICON[k]} /><span>{s}</span>{!!badge[k] && <em className="num">{badge[k]}</em>}</a>)}</nav>
        <div className="where"><Mini n={tiers} /><p><b>{PHASE[me.phase]}</b>{me.phase !== 'done' && me.phase !== 'review' && <span>{left > 0 ? `${leftText(left, 'uz')} qoldi` : 'Muddat tugagan'}</span>}</p></div>
        <div className="foot"><span className="who">{me.name}</span><button aria-label={dark ? "Yorug' ko'rinish" : "Tungi ko'rinish"} title={dark ? "Yorug' ko'rinish" : "Tungi ko'rinish"} onClick={() => { flip(); setDark(isDark()); }}><Icon d={dark ? 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4' : 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z'} /></button>
          <button aria-label="Chiqish" title="Chiqish" onClick={out}><Icon d="M14 4H5v16h9M10 12h11M17.5 8.5 21 12l-3.5 3.5" /></button></div>
      </aside>
      <main key={tab}>{children}</main>
    </div>
  );
}

export function Login({ done, note }: { done: () => Promise<void>; note: string }) {
  const [err, setErr] = useState(note), [busy, setBusy] = useState(false), [see, setSee] = useState(false);
  useEffect(() => setErr(note), [note]);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setErr(''); setBusy(true);
    try { await api('/login', f); await done(); } catch (x) { setErr(ERR[x instanceof Fail ? x.message : 'network'] ?? "Xatolik yuz berdi. Qayta urinib ko'ring."); setBusy(false); }
  };
  return (
    <div className="gate"><Scene n={8} built label="Kalta Minor"><p className="logo"><i className="tile k0" />Ideaton</p><h1>G'oyalar shu yerda minoraga aylanadi.</h1></Scene>
      <form onSubmit={send}><h2>Panelga kirish</h2>
        <label className="field"><span>Login</span><input name="user" autoComplete="username" autoCapitalize="none" defaultValue="admin" required /></label>
        <label className="field"><span>Parol</span><span className="eye"><input name="password" type={see ? 'text' : 'password'} autoComplete="current-password" required autoFocus aria-invalid={!!err} /><button type="button" aria-label={see ? 'Parolni yashirish' : "Parolni ko'rsatish"} aria-pressed={see} onClick={() => setSee(!see)}><Icon d={see ? 'M4 4l16 16M9.9 5.4A10 10 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-3 4.2M6.2 7.2A13 13 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7a10 10 0 0 0 4-.8M10 10.2a2.8 2.8 0 0 0 3.9 3.9' : 'M2.5 12C3.5 9.5 7 5 12 5s8.5 4.5 9.5 7c-1 2.5-4.5 7-9.5 7s-8.5-4.5-9.5-7ZM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z'} /></button></span></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn primary" aria-busy={busy} disabled={busy}>Kirish</button>
        <p className="soft small">Hakammisiz? Botga <b>/hakam</b> yozing, parolsiz kirish tugmasi keladi.</p></form></div>
  );
}
