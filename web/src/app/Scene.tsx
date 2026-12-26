import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { haptic } from './tg.ts';
import { calm } from './motion.ts';
/** Ichan-Qal'a devori oldidagi minora: har tayyor javob bitta koshin halqa, bitmaguncha havoza turadi. */
const N = 8, H = 25, GROUND = 292, BASE = 150, TOP = 106, STEP = 85, FALL = 420;
const half = (h: number) => (BASE - ((BASE - TOP) * h) / (N * H)) / 2;
const css = (v: Record<string, string | number>) => v as CSSProperties;
/** Oxirgi ko'rsatilgan balandlik: qaytib kirganda faqat yangi halqa tushadi, eskilari joyida turadi. */
let seen = 0;

function Tier({ i }: { i: number }) {
  // Kechikish halqa paydo bo'lgan paytda belgilanadi, keyingi yangilanishlar uni qayta boshlamaydi.
  const [delay] = useState(() => (i >= seen ? (i - seen) * STEP : null));
  const b = GROUND - i * H, a = b - H, wb = half(i * H), wa = half((i + 1) * H), d = `M${-wa} ${a}Q0 ${a + 11} ${wa} ${a}L${wb} ${b}Q0 ${b + 11} ${-wb} ${b}Z`;
  return <><g className={delay === null ? undefined : 'tier'} style={delay === null ? undefined : css({ '--d': `${delay}ms` })}><path d={d} fill={`url(#t${i % 4})`} />{i === 0 && <path d={`M-10 ${b + 5}V${b - 9}Q-10 ${b - 15} 0 ${b - 20}Q10 ${b - 15} 10 ${b - 9}V${b + 5}Z`} fill="#14264a" stroke="#f5fafb" strokeWidth="2.5" />}
    <path d={d} fill="url(#round)" /><path d={`M${-wa} ${a}Q0 ${a + 11} ${wa} ${a}`} fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.5" /></g>
    {delay !== null && <g className="dust" style={css({ '--d': `${delay + FALL * 0.62}ms` })}><ellipse cx={-wb} cy={b + 2} rx="15" ry="5" /><ellipse className="r" cx={wb} cy={b + 2} rx="15" ry="5" /></g>}</>;
}
function Cap({ n, gold }: { n: number; gold: boolean }) {
  const [at, setAt] = useState(Math.min(seen, n));
  useEffect(() => { const x = setTimeout(() => setAt(n), 60); return () => clearTimeout(x); }, [n]);
  const [was] = useState(gold);
  return <g className="cap" style={{ transform: `translateY(${GROUND - at * H}px) scaleX(${half(at * H) / 75})`, transitionDuration: `${Math.max(1, n - seen) * STEP + 200}ms` }}><ellipse rx="75" ry="7" fill="var(--mortar)" />{gold && <ellipse className={was ? undefined : 'gild'} rx="75" ry="7" fill="#f2b632" />}</g>;
}
/** Havoza: g'oya yuborilganda ustunlar ikki yonga ag'dariladi, taxtalar tushadi. */
function Scaffold({ fall }: { fall: boolean }) {
  return (
    <g className={fall ? 'scaf fall' : 'scaf'} stroke="var(--wood)" strokeWidth="3" strokeLinecap="round" fill="none">
      {[0, 1, 2, 3].map((i) => { const a = GROUND - 26 - i * 54; return <g key={i} className="plank" style={css({ '--d': `${(3 - i) * 70}ms`, '--r': `${i % 2 ? 9 : -11}deg` })}><path d={`M-92 ${a}H92`} />{i < 3 && <path d={`M-86 ${a}L-60 ${a - 54}M86 ${a}L60 ${a - 54}`} />}</g>; })}
      {[-86, -60, 60, 86].map((x, i) => <path key={x} className="pole" style={css({ '--d': `${190 + (i % 3) * 60}ms`, '--r': `${Math.sign(x) * (74 + i * 5)}deg` })} d={`M${x} ${GROUND + 4}V${GROUND - N * H + 2}`} />)}
    </g>
  );
}
function Tower({ n, built }: { n: number; built: boolean }) {
  const [was] = useState(built);
  useEffect(() => {
    // Bitta halqa tushsa, telefon u yerga tekkan paytda yengil tebranadi.
    const x = n - seen === 1 && !calm() ? setTimeout(haptic.land, FALL * 0.62) : 0;
    seen = n;
    return () => clearTimeout(x);
  }, [n]);
  return <g><ellipse cx="-16" cy={GROUND + 9} rx="112" ry="8" fill="#0a1530" opacity=".13" />{!was && <Scaffold fall={built} />}
    <path d={`M${-BASE / 2 - 9} ${GROUND + 6}h${BASE + 18}v-9h${-BASE - 18}Z`} fill="var(--mortar)" />
    {Array.from({ length: n }, (_, i) => <Tier key={i} i={i} />)}<Cap n={n} gold={built} /></g>;
}
const Defs = () => <defs>
  <pattern id="t0" width="25" height="25" y={GROUND % 25} patternUnits="userSpaceOnUse"><rect width="25" height="25" fill="#0f8f93" /><path d="M12.5 4 21 12.5 12.5 21 4 12.5Z" fill="#fff" /><path d="M12.5 8.5 16.5 12.5 12.5 16.5 8.5 12.5Z" fill="#1d3f8f" /></pattern>
  <pattern id="t1" width="20" height="25" y={GROUND % 25} patternUnits="userSpaceOnUse"><rect width="20" height="25" fill="#2450b4" /><path d="M0 19 10 6 20 19" fill="none" stroke="#fff" strokeWidth="3.5" /><circle cx="10" cy="18.5" r="2.5" fill="#f2b632" /></pattern>
  <pattern id="t2" width="24" height="25" y={GROUND % 25} patternUnits="userSpaceOnUse"><rect width="24" height="25" fill="#f5fafb" /><path d="M0 12.5h24M12 0v25" stroke="#0f8f93" strokeWidth="4.5" /><rect x="7.5" y="8" width="9" height="9" fill="#1d3f8f" /></pattern>
  <pattern id="t3" width="16" height="25" y={GROUND % 25} patternUnits="userSpaceOnUse"><rect width="16" height="25" fill="#14a3a5" /><path d="M2 23 14 2" stroke="#fff" strokeWidth="3.5" /></pattern>
  <pattern id="wall" width="26" height="60" y="266" patternUnits="userSpaceOnUse"><path d="M0 60V9H4Q4 0 11 0T18 9H26V60Z" fill="var(--wall)" /><path d="M0 18H26M0 28H26M0 38H26M0 48H26M7 18V28M20 28V38M7 38V48M20 48V60" stroke="var(--mortar)" strokeOpacity=".4" fill="none" /></pattern>
  <pattern id="city" width="260" height="46" y="222" patternUnits="userSpaceOnUse"><path d="M0 46V30H18V24H46V30H60C60 15 74 12 78 3 82 12 96 15 96 30H110V20H140V30H160L162 5H170L172 30H186V26H200C200 16 209 13 212 7 215 13 224 16 224 26H236V32H260V46Z" fill="var(--far)" /></pattern>
  <linearGradient id="round"><stop offset="0" stopColor="#0a1530" stopOpacity=".32" /><stop offset=".3" stopColor="#fff" stopOpacity=".12" /><stop offset="1" stopColor="#0a1530" stopOpacity=".38" /></linearGradient>
</defs>;
/** Savollar oynasidagi kichik minora: javob saqlangach, halqa shu yerda tushadi. */
export const Mini = ({ n }: { n: number }) => <svg className="mini" viewBox="-98 80 196 222" aria-hidden="true"><Defs /><Tower n={n} built={false} /></svg>;

/** Koshin parchalari: gorizontal tekis, vertikal otilib tushadi. */
function Burst({ delay }: { delay: number }) {
  const [bits, setBits] = useState(() => (calm() ? [] : Array.from({ length: 34 }, (_, i) => ({ x: (Math.random() - 0.68) * 440, y: 14 + Math.random() * 40, r: (Math.random() - 0.5) * 900, s: 9 + Math.random() * 9, t: 1500 + Math.random() * 900, d: delay + Math.random() * 120, k: i % 5 }))));
  useEffect(() => { const a = setTimeout(haptic.ok, delay), b = setTimeout(() => setBits([]), delay + 2700); return () => { clearTimeout(a); clearTimeout(b); }; }, [delay]);
  return <div className="burst" aria-hidden="true">{bits.map((b, i) => <i key={i} style={css({ '--x': `${b.x}px`, '--t': `${b.t}ms`, '--d': `${b.d}ms` })}><b style={css({ '--y': `${-b.y}px` })}><u className={`k${b.k}`} style={css({ width: b.s, height: b.s, '--r': `${b.r}deg` })} /></b></i>)}</div>;
}
export function Scene({ n, built = false, cheer = false, tall = false, label, top, children }: { tall?: boolean; n: number; built?: boolean; cheer?: boolean; label: string; top?: ReactNode; children: ReactNode }) {
  const [was] = useState(built), [opening] = useState(seen === 0 && n > 1);
  return (
    <section className={`hero${opening ? ' opening' : ''}${tall ? ' tall' : ''}`}>
      <svg className="scene" role="img" aria-label={label}>
        <Defs />
        <g className="stars" fill="#eaf1fa">{[[22, 62, 1.3], [74, 84, 1], [128, 58, 1.5], [170, 92, 1], [46, 112, 1], [214, 70, 1.2]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>
        <svg x="100%" overflow="visible"><circle className="orb" cx="-146" cy="142" r="62" fill="var(--orb)" /></svg>
        <path className="cloud" d="M20 92a10 10 0 0 1 4-19 16 16 0 0 1 30-5 12 12 0 0 1 20 7 9 9 0 0 1 2 17Z" fill="#fff" />
        <rect y="222" width="100%" height="46" fill="url(#city)" /><rect y="266" width="100%" height="60" fill="url(#wall)" />
        <svg x="100%" overflow="visible"><g transform="translate(-98 0)"><Tower n={n} built={built} /></g></svg>
      </svg>
      {top}
      <div className="says">{children}</div>
      {((built && !was) || cheer) && <Burst delay={cheer ? 1150 : 1050} />}
    </section>
  );
}
/** Tanlov va Yordam bo'limlari tepasi: o'sha osmon va devor, minorasiz. */
export const Band = ({ title, top }: { title: string; top: ReactNode }) => <section className="hero band"><svg className="scene" aria-hidden="true"><Defs /><rect y="266" width="100%" height="60" fill="url(#wall)" /></svg>{top}<h1>{title}</h1></section>;
