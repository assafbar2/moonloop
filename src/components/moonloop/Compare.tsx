import { useEffect, useMemo, useRef, useState } from 'react';
import { Cabinet, Icon } from './Cabinet';
import { names, outcome, type Run } from './game';
import { chips, explainRound, relative, reviewReplay, type Replay } from './replay';
import { rules } from './words';

type Navigation = { review: Replay; index: number; select: (index: number) => void };

function BalanceChart({ review, index, select }: Navigation) {
  const { original, rounds } = review;
  const chart = useMemo(() => {
    const points = [{ original: original.start, alternate: original.start }, ...rounds];
    const balances = points.flatMap(point => [point.original, point.alternate]);
    const low = Math.min(...balances);
    const high = Math.max(...balances);
    const height = (balance: number) => high === low ? 40 : 74 - (balance - low) / (high - low) * 68;
    const position = (number: number) => number * 800 / rounds.length;
    const line = (key: 'original' | 'alternate') => points.map((point, number) => `${position(number)},${height(point[key])}`).join(' ');
    return { high, low, height, position, original: line('original'), alternate: line('alternate') };
  }, [original.start, rounds]);
  const selected = rounds[index];
  const cursor = chart.position(index + 1);
  return <div className="balance-history">
    <div className="chart-caption">
      <b>Chip balance</b>
      <span className="original-line">Original</span><span className="alternate-line">What if</span>
    </div>
    <div className="chart-body">
      <div aria-hidden="true" className="chart-scale">{chart.high === chart.low ? <span>{chart.low}</span> : <><span>{chart.high}</span><span>{chart.low}</span></>}</div>
      <div className="chart-track">
        <svg viewBox="0 0 800 80" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 6H800 M0 40H800 M0 74H800" className="gridlines" />
          <path d={`M${cursor} 0V80`} className="cursor" />
          <polyline className="original-line" points={chart.original} />
          <polyline className="alternate-line" points={chart.alternate} />
        </svg>
        {(['original', 'alternate'] as const).map(key => <i key={key} className={`${key}-line`} style={{ left: `${cursor / 8}%`, top: `${chart.height(selected[key]) * 1.25}%` }} />)}
        <input type="range" min={1} max={rounds.length} value={index + 1} aria-label="Explore chip balances by round"
          style={{ width: `calc(${100 - 100 / rounds.length}% + 14px)` }}
          aria-valuetext={`Round ${index + 1}. Original ${chips(selected.original)}, What if ${chips(selected.alternate)}`}
          onChange={event => select(event.target.valueAsNumber - 1)}/>
      </div>
      <div className="chart-axis" aria-hidden="true"><span>Start · {original.start}</span><span>Round {rounds.length}</span></div>
    </div>
  </div>;
}

function RoundPicker({ review, index, select }: Navigation) {
  const { rounds } = review;
  const strip = useRef<HTMLDivElement>(null);
  const start = Math.max(0, Math.min(index - 5, rounds.length - 11));
  useEffect(() => {
    const container = strip.current!;
    const active = container.querySelector<HTMLElement>('[aria-pressed=true]')!;
    container.scrollLeft = active.offsetLeft - (container.clientWidth - active.offsetWidth) / 2;
  }, [index]);
  return <div className="round-picker" role="group" aria-label="Replay rounds">
    <button type="button" aria-label="Previous round" disabled={!index} onClick={() => select(index - 1)}><Icon name="arrow" /></button>
    <div ref={strip} className="steps">
      {rounds.slice(start, start + 11).map((round, offset) => {
        const number = start + offset;
        return <button type="button" key={number} className="circle" aria-label={`See round ${number + 1}`}
          aria-description={round.decision ? 'Different decisions' : undefined} data-decision={round.decision}
          aria-pressed={index === number} onClick={() => select(number)}>{number + 1}</button>;
      })}
    </div>
    <button type="button" aria-label="Next round" disabled={index === rounds.length - 1} onClick={() => select(index + 1)}><Icon name="arrow" /></button>
  </div>;
}

export function Compare({ original, alternate, edit }: { original: Run; alternate: Run; edit: () => void }) {
  const review = useMemo(() => reviewReplay(original, alternate), [original, alternate]);
  const [index, select] = useState(review.initial);
  const { rounds, first, firstReason, gap } = review;
  const selected = rounds[index];
  const navigation = { review, index, select };
  return <div className="comparison">
    <p className="kicker">Free replay · round {index + 1} of {rounds.length}</p>
    <h2>Same luck. <em>Different words.</em></h2>
    <div className="replay-summary">
      <div><strong>{gap ? `The replay finished ${relative(gap)}` : 'Both strategies finished level'}</strong>
        <div>{first < 0 ? 'Both strategies made the same decisions on these draws.' : `Round ${first + 1}: ${firstReason}`}</div>
      </div>
      {first >= 0 && rounds.length > 1 && <button type="button" onClick={() => select(first)}><Icon name="replay"/>Jump to first difference</button>}
    </div>
    <div className="twins">
      {[original, alternate].map((run, position) => {
        const turn = run.turns[index];
        const balance = position ? selected.alternate : selected.original;
        return <div key={position}>
          <h3 className={position ? 'alternate-line' : 'original-line'}>{position ? 'What if' : 'Original'} · {chips(balance)}</h3>
          <div className="replay-rules">{names[run.plan.goal]} · {rules(run.plan)}</div>
          {turn ? <>
            <Cabinet key={index} turn={turn} />
            <div className="round-pay">{turn.stake} staked · {turn.prize} paid · <b>{turn.prize > turn.stake && '+'}{turn.prize - turn.stake} net</b></div>
          </> : <div className="stopped-replay">Stopped in round {run.turns.length}<br/>No further stakes</div>}
        </div>;
      })}
    </div>
    <div className="round-evidence" aria-live="polite" aria-atomic="true">
      <strong>Round {index + 1}</strong> {explainRound(review, index)}
    </div>
    {rounds.length > 1 && <>
      <BalanceChart {...navigation} />
      <RoundPicker {...navigation} />
      {first >= 0 && <div className="decision-key">Different decisions</div>}
    </>}
    <div className="replay-footer">
      <div className="totals">Full loop: {outcome(original)} vs. {outcome(alternate)}. <span>No chips spent.</span>
        <small>One sequence of draws. Another loop could favor a different strategy.</small>
      </div>
      <button type="button" className="gold" onClick={edit}>Try another rule <Icon name="arrow" /></button>
    </div>
  </div>;
}
