import { useEffect, useState } from 'react';
import { checksBalance, cost, names, requiredChips, startingLocks, type Draw, type Plan } from './game';
import { machines, paytables, type Machine } from './paytable';
import { compareMachines, sessions, type Sample } from './simulation';
import { rules, stakeSequence } from './words';

function percent(count: number, total: number, decimals = 4) {
  return `${(count * 100 / total).toFixed(decimals)}%`;
}

function Simulation({ plan, from, balance }: { plan: Plan; from?: Draw; balance: number }) {
  const [trial, setTrial] = useState(0);
  const [sample, setSample] = useState<Sample>();
  useEffect(() => {
    if (!trial) return;
    const comparison = compareMachines(plan, from, balance);
    function advance() {
      const result = comparison.next();
      if (result.done) return;
      setSample(result.value);
      if (result.value.completed < sessions) frame = requestAnimationFrame(advance);
    }
    let frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [plan, from, balance, trial]);
  const complete = sample?.completed === sessions;
  const running = trial > 0 && !complete;
  const locks = startingLocks(plan, from);
  const required = requiredChips(plan, from, balance);
  if (checksBalance(plan) && balance < required) return <p>Refill your play chips to cover the first bet before testing this strategy.</p>;
  const dynamic = plan.balanceBelow !== undefined || (plan.ifUnaffordable && balance < cost(plan, from));
  return <div className="strategy-test">
    <h3>{plan.stopOnWin || dynamic ? 'Up to ' : ''}{plan.rounds} {plan.rounds === 1 ? 'spin' : 'spins'} · {dynamic ? `${balance} chips available · first stake ${required}` : plan.doubleEach ? `${stakeSequence(plan)} chips` : `${plan.stake} ${plan.stake === 1 ? 'chip' : 'chips'} per spin`}</h3>
    <p>Target: {names[plan.goal]} · {rules(plan)}{plan.heldStake ? ` · ${plan.heldStake} after hold` : ''}{plan.lastStake ? ` · ${plan.lastStake} last` : ''}{locks.length ? ` · Start with ${locks.length} locked` : ''}</p>
    <p>Try this plan on all three machines with the same random stops. Each machine gets 10,000 independent loops. No chips spent.</p>
    <button className="gold" disabled={running} onClick={() => { setSample(undefined); setTrial(trial + 1); }}>
      {running ? `Testing… ${percent(sample?.completed ?? 0, sessions, 0)}` : complete ? 'Test again' : 'Simulate 10,000 loops'}
    </button>
    <div aria-live="polite">{complete && <>
      <h3>Estimated results · with your rules</h3>
      <table aria-label="Strategy simulation results">
        <thead><tr><th>Machine</th><th>Ahead</th><th>Target hit</th><th>Avg. net</th><th>Return</th></tr></thead>
        <tbody>{sample.totals.map(result => <tr key={result.machine}>
          <th scope="row">{paytables[result.machine].name}</th>
          <td>{percent(result.ahead, sessions, 2)}</td><td>{percent(result.goals, sessions, 2)}</td>
          <td>{result.net > 0 ? '+' : ''}{(result.net / sessions).toFixed(2)}</td><td>{percent(result.staked + result.net, result.staked, 1)}</td>
        </tr>)}</tbody>
      </table>
      <p>Ahead means finishing with more chips. Target hit means at least one target triple. Net is chips per loop; return is total payouts divided by total stakes.</p>
      <p>These are estimates, not predictions. Powers can push returns above 100%. Rare wins can swing the average even over 10,000 loops.</p>
    </>}</div>
  </div>;
}

type Props = {
  machine: Machine;
  balance: number;
  plan?: Plan;
  from?: Draw;
  choose?: (machine: Machine) => void;
  strategy: boolean;
};

export function Odds({ machine, plan, from, choose, strategy, balance }: Props) {
  const [view, setView] = useState(machine);
  const [testing, setTesting] = useState(strategy);
  const table = paytables[view];
  const chance = (count: number) => percent(count, table.outcomes);
  const jackpot = table.rows.find(row => row.symbol === 'seven')!;
  const frequency = table.outcomes / jackpot.triple;
  return <div className="odds">
    <p className="kicker">Mission Control</p>
    <h2>Odds <em>&amp; payouts</em></h2>
    <div className="odds-tabs" role="group" aria-label="Odds views">
      <button aria-pressed={!testing} onClick={() => setTesting(false)}>Base paytable</button>
      <button aria-pressed={testing} onClick={() => setTesting(true)}>Test strategy</button>
    </div>
    {testing ? plan ? <Simulation plan={plan} from={from} balance={balance} /> : <p>Finish your loop or enter a valid play instruction to test a strategy.</p> : <>
      <div className="machine-list" role="group" aria-label="View machine odds">
        {machines.map(key => <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>
          <strong>{paytables[key].name}</strong><small>{paytables[key].volatility} volatility</small>
        </button>)}
      </div>
      {view !== machine && (choose ? <button className="switch-machine" onClick={() => choose(view)}>Switch to {table.name} →</button>
        : <p>Switch machines after this loop or replay.</p>)}
      <div className="odds-stats">
        <span>Base RTP<strong>{percent(table.rtp, 1, 0)}</strong></span>
        <span>Win · triple<strong>{chance(table.triples)}</strong></span>
        <span>Refund · pair<strong>{chance(table.pairs)}</strong></span>
        <span>Loss · no match<strong>{chance(table.losses)}</strong></span>
      </div>
      <table aria-label={`${table.name} base odds and payouts`}>
        <thead><tr><th>Symbol</th><th>Per reel</th><th>Pair · 1×</th><th>Triple</th><th>Payout</th></tr></thead>
        <tbody>{table.rows.map(row => <tr key={row.symbol}>
          <th scope="row"><span><svg viewBox="-85 -85 170 170" aria-hidden="true"><use href={`#${row.symbol}`} /></svg>{names[row.symbol]}</span></th>
          <td>{row.weight}%</td><td>{chance(row.pair)}</td><td>{chance(row.triple)}</td><td>{row.payout}×</td>
        </tr>)}</tbody>
      </table>
      <div className="jackpot-odds"><strong>777 pays {jackpot.payout.toLocaleString('en-US')}×</strong> · {Number.isInteger(frequency) ? '' : 'about '}1 in {Math.round(frequency).toLocaleString('en-US')} base spins</div>
      <p><strong>Before powers.</strong> An exact pair refunds your stake. Three alike pay the listed multiple including the stake. Three different symbols pay nothing. The target adds no bonus.</p>
      <p>Each reel independently picks one of 100 equally likely stops. RTP is the long-run average return per chip staked, not a guarantee. Powers change these odds.</p>
    </>}
  </div>;
}
