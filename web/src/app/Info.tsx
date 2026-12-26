import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { CRITERIA, type Key } from '../../../shared/texts.ts';
import { api } from './net.ts';
import { Band } from './Scene.tsx';
import { haptic, share } from './tg.ts';
import { date, type P } from './types.ts';

export function List({ s, t }: P) {
  if (!s.list.length) return null;
  return <section><h2>{t(s.phase === 'done' ? 'winners' : 'finalists')}</h2><ul className="people">{s.list.map((x, i) => <li key={i}><b>{x.title}</b><span>{x.name}</span><span className="soft small">{x.faculty}</span></li>)}</ul></section>;
}
export function Contest(p: P) {
  const { s, t, top } = p, now = ['open', 'review', 'final', 'done'].indexOf(s.phase);
  const sub = [t('s1p', { date: date(s.closeAt) }), `${t(s.finalists.rule === 'overall' ? 's2o' : 's2p', { n: s.finalists.n })}. ${s.announceAt && now < 2 ? `${t('s2d', { date: date(s.announceAt + 60_000).slice(0, 10) })}.` : ''}`, now < 2 ? (s.videoUntil ? t('s3d', { date: date(s.videoUntil) }) : t('s3p')) : t('s3d', { date: date(s.finalCloseAt) }), t('s4p')];
  return <><Band title={t('tContest')} top={top} /><div className="page"><h2>{t('howT')}</h2>
    <ol className="path">{sub.map((x, i) => <li key={i} style={{ '--n': i } as CSSProperties} className={i < now ? 'past' : ''} aria-current={i === now ? 'step' : undefined}><b>{t(`s${i + 1}` as Key)}</b><span>{x}</span></li>)}</ol>
    <List {...p} />
    <section><h2>{t('scoreT')}</h2><div className="hundred" aria-hidden="true">{CRITERIA.map((c, i) => <i key={c.key} className={`k${i}`} style={{ flexGrow: c.max }} />)}</div>
      <ul className="weights">{CRITERIA.map((c, i) => <li key={c.key}><i className={`k${i}`} aria-hidden="true" /><span className="grow">{t(`k_${c.key}`)}</span><b className="num">{c.max}</b></li>)}</ul></section>
    {s.bot && s.phase === 'open' && <button className="btn" onClick={() => { haptic.tap(); share(s.bot, t('inviteText')); }}>{t('invite')}</button>}</div></>;
}
export function Help({ t, fail, say, top }: P) {
  const [l, setL] = useState<{ id: number; text: string; answer: string | null }[]>([]), [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/questions').then(setL).catch(() => {}), []);
  useEffect(() => { void load(); }, [load]);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget, text = String(new FormData(el).get('text'));
    setBusy(true);
    try { await api('/question', { text }); el.reset(); haptic.ok(); say(t('questionSent')); await load(); } catch (x) { fail(x); } finally { setBusy(false); }
  };
  return <><Band title={t('tHelp')} top={top} /><div className="page"><section><h2>{t('faqT')}</h2><div className="faq">{[1, 2, 3, 4].map((n) => <details key={n}><summary>{t(`fq${n}` as Key)}</summary><p>{t(`fa${n}` as Key)}</p></details>)}</div></section>
    <section><h2 id="ask">{t('askT')}</h2><form className="form" onSubmit={send}><textarea name="text" aria-labelledby="ask" rows={3} required minLength={3} maxLength={1000} /><button className="btn primary" disabled={busy}>{t('askSend')}</button></form>
      {!!l.length && <ul className="people">{l.map((q) => <li key={q.id}><b className="pre">{q.text}</b><span className={q.answer ? 'pre' : 'soft'}>{q.answer ?? t('waiting')}</span></li>)}</ul>}</section></div></>;
}
