import { useEffect, useState } from 'react';
import { adjacent, symbols, type Draw, type Turn } from './game';

export const tempo = { slow: 1.6, normal: 1, fast: .55 };
export const spinTime = 1250;

export function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
    sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
    muted: 'M3 9h4l5-5v16l-5-5H3zM17 9l5 6M22 9l-5 6',
    help: 'M7.6 8.2a4.5 4.5 0 1 1 6.2 4.1c-1.4.6-1.8 1.4-1.8 3M12 20v.1',
    close: 'M6 6l12 12M18 6 6 18',
    pause: 'M8 5v14M16 5v14',
    play: 'M7 4v16l13-8z',
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    book: 'M12 6Q6 3 2 5v14q5-2 10 1 5-3 10-1V5q-4-2-10 1v14',
    replay: 'M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l4 2',
    stop: 'M6 6h12v12H6z',
    spark: 'M10 3Q10 12 2 13Q10 13 10 22Q11 13 19 13Q11 12 10 3ZM19 2v6m-3-3h6',
  };
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Sky() {
  return <div className="sky" aria-hidden="true">
    <svg width="100%" height="100%" viewBox="0 0 1280 856" preserveAspectRatio="none"><use href="#land" /></svg>
    <div className="northern" /><div className="rain" />
    <div className="meteor" />
    {Array.from({ length: 41 }, (_, index) => <i key={index} style={{ left: `${(index * 31) % 99}%`, top: `${(index * 37) % 82}%`, animationDelay: `-${index * .77}s`, animationDuration: `${3 + index % 5}s` }} />)}
  </div>;
}

const resting: Draw = ['cherries', 'moon', 'moth'];
export function Cabinet({ turn, spinning = false, pace = 1, paused = false }: { turn?: Turn; spinning?: boolean; pace?: number; paused?: boolean }) {
  const reels = turn?.reels ?? resting;
  const [landed, setLanded] = useState(0);
  useEffect(() => {
    if (!spinning) {
      setLanded(0);
      return;
    }
    if (paused) return;
    const first = window.setTimeout(() => setLanded(1), (spinTime - 500) * pace);
    const second = window.setTimeout(() => setLanded(2), (spinTime - 250) * pace);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
    };
  }, [spinning, paused, pace]);
  const winning = turn && turn.prize > turn.stake && !spinning;
  return <svg className={`cabinet ${winning ? 'winning' : ''}`} viewBox="-360 -175 720 330" role="img" aria-label={spinning ? 'Spinning the reels' : reels.join(', ')}>
    <use href="#machine" />
    <g clipPath="url(#window)">
      {reels.map((symbol, slot) => {
        const kept = turn?.kept.includes(slot);
        const lock = spinning ? kept : turn?.locked.includes(slot);
        const changed = turn?.changed === slot && !spinning;
        return <g key={slot} transform={`translate(${(slot - 1) * 203} 0)`}>
          {spinning && slot >= landed && !kept ? <g className={`rolling roll-${slot}`}>
            {symbols.concat(symbols).map((name, index) => <use key={index} href={`#${name}`} y={(index - 8) * 159} />)}
          </g> : <g className={kept ? '' : changed ? 'transformed' : 'landed'}>
            <use href={`#${adjacent(symbol, -1)}`} opacity=".56" y="-153" />
            <use href={`#${adjacent(symbol)}`} opacity=".56" y="154" />
            <use href={`#${symbol}`} transform={`translate(0 ${lock || changed ? -6 : 0}) scale(1.08)`} />
          </g>}
          {changed && <g transform="translate(0 94)" className="power-label"><rect x="-49" y="-13" width="98" height="27" rx="13"/><text textAnchor="middle" y="5">{turn.action?.toUpperCase()}</text></g>}
        </g>;
      })}
    </g>
    <use href="#shine" />
    {(spinning ? turn?.kept : turn?.locked)?.map(slot => <use key={slot} href="#held" x={(slot - 1) * 203} />)}
    <use href="#frame" />
    <g className="glints" fill="#fff8de"><use href="#spark" x="-302" y="-130"/><use href="#spark" x="263" y="138"/><use href="#spark" x="147" y="-138"/></g>
    {winning && <g className="winnings" fill="#ffe19a">{Array.from({ length: 18 }, (_, index) => <use href="#spark" key={index} x={index * 37 - 310} y={index % 2 === 0 ? -105 : 137} style={{ animationDelay: `${index % 5 * .11}s` }} />)}</g>}
  </svg>;
}
