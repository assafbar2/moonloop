import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Cabinet, Icon } from './Cabinet';
import { adjacent, highlightRound, maxRounds, names, opening, outcome, symbols, type Ability, type Plan, type Run, type SymbolName } from './game';
import { abilities, describePower, powerName, quickRules, rules, symbolRule } from './words';
import { paytables } from './paytable';

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} aria-label={title} onCancel={close} onClick={event => {
    if (event.target === event.currentTarget) close();
  }}>
    <div className="sheet">
      <button className="circle close" aria-label="Close" onClick={close}><Icon name="close" /></button>
      {children}
    </div>
  </dialog>;
}

const help = {
  hold: 'Pick a symbol to keep it through the final spin. The first two matches lock, leaving one reel free. Pair only holds a matching pair for one spin.',
  nudge: 'Two symbols match. Nudge moves the third reel forward one step, but only if that step makes all three match.',
  wild: 'Two symbols match. Wild copies them onto the third reel, no matter which symbol was there.',
};

function PowerExample({ ability }: { ability: 'nudge' | 'wild' }) {
  const nudge = ability === 'nudge';
  const third = nudge ? adjacent('bell', -1) : 'cherries';
  function row(symbol: SymbolName) {
    return <span>{['bell', 'bell', symbol].map((name, index) => <svg key={index} viewBox="-85 -85 170 170"><use href={`#${name}`}/></svg>)}</span>;
  }
  return <div className="power-example-board">
    <div aria-hidden="true">{row(third)} → {row('bell')}</div>
    <p>{nudge ? 'Two bells and a moon. A bell comes right after the moon, so Nudge makes three bells.' : 'Two bells and cherries. Wild turns the cherries into a bell. Nudge couldn’t do that in one step.'}</p>
  </div>;
}

export function PowerPicker({ ability, plan, choose }: { ability: Ability; plan: Plan; choose?: (instruction: string) => void }) {
  const [pair, setPair] = useState(false);
  return <div className="picker">
    <p className="kicker">{ability === 'hold' ? 'Lock your reels' : 'Once per loop'}</p>
    <h2>{powerName[ability]}</h2>
    <p>{help[ability]}</p>
    {ability === 'hold' ? <p>“Hold pairs until a triple” locks two matching reels, releases them after a triple, then looks for another pair.</p> : <PowerExample ability={ability} />}
    {!choose ? <p>Current rule: <strong>{describePower(plan, ability)}</strong>. You can change it after this loop.</p> : <>
      <h3>Type, say or tap a rule</h3>
      <div className="quick-rules">{quickRules[ability].map(option => <button key={option} onClick={() => choose(option)}>{option}</button>)}</div>
      {ability === 'hold' ? <div className="select-count" role="group" aria-label="When to hold">
        <button aria-pressed={!pair} onClick={() => setPair(false)}>Until the end</button>
        <button aria-pressed={pair} onClick={() => setPair(true)}>Pair only</button>
      </div> : <h3>Or wait for a specific pair</h3>}
      <div className="power-symbols">{symbols.map(symbol => {
        const command = symbolRule(ability, symbol, pair);
        return <button key={symbol} aria-label={command} title={command} onClick={() => choose(command)}>
          <svg viewBox="-85 -85 170 170" aria-hidden="true"><use href={`#${symbol}`}/></svg>
          {symbol === 'seven' ? '7' : names[symbol]}
        </button>;
      })}</div>
      <p className="power-example">Try saying “{symbolRule(ability, 'seven', pair)}”</p>
    </>}
  </div>;
}

export function Guide({ demo, children }: { demo?: () => void; children?: ReactNode }) {
  return <>
    <p className="kicker">Field guide</p>
    <h2>Let the reels <em>listen.</em></h2>
    <p>Give Mission Control a goal, a stake and a rule. Press Play or tap the mic. You can pause or stop at any time.</p>
    {children}
    <p className="sample">“Chase diamonds for four rounds at two chips. Save the wild for the last spin. Make it rain.”</p>
    {demo && <button className="gold" onClick={demo}>Play a scripted example <Icon name="arrow" /></button>}
    <h3>Three powers</h3>
    <p>Powers start off. Type, say or tap any combination, even all three. A check means selected, a glow means active and a dashed outline means used. A play style like “jewel thief” can select powers for you.</p>
    <p>Only one power can fire per spin. A named hold protects your symbol first. Otherwise I try Nudge, Wild, then Hold. Nudge and Wild can each fire once and can’t change a locked reel.</p>
    <ul>
      <li><strong>Nudge</strong> {help.nudge} With two bells and a moon it works because bell follows moon in the order below.</li>
      <li><strong>Wild</strong> {help.wild} With two bells and cherries, only Wild works. Choose both to save Wild when Nudge can do the job.</li>
      <li><strong>Hold</strong> keeps up to two matching symbols through the final spin. “Hold a 7 for one spin” sets a shorter duration. “Hold the first pair” keeps a pair for one spin by default. A hold needs at least one more spin.</li>
    </ul>
    <h3>Nudge order · diamonds wrap to cherries</h3>
    <div className="strip">{symbols.map(symbol => <div key={symbol}><svg viewBox="-85 -85 170 170" aria-hidden="true"><use href={`#${symbol}`}/></svg>{names[symbol]}</div>)}</div>
    <h3>The chip rules</h3>
    <p>“Play one chip until the first win” stops when a spin pays more than its stake. A pair is a refund. Without a spin count, I’ll use your starting chips to set a limit. You can always pause or stop.</p>
    <p>Try “play 25 rounds at 1 chip each” or “run once at 12 chips”. Use whole play chips. Your starting balance must cover the entire plan, up to {maxRounds.toLocaleString('en-US')} rounds. No purchases or cash value.</p>
    <p>“Hold pairs until a triple” unlocks the reels after each triple and repeats. “Hold the first pair until the end” keeps it even after a triple. “Bet 1, then 4 after a hold” changes the stake once, after the first lock. A final stake overrides that.</p>
    <h3>Choose a machine</h3>
    <p>Tap “Odds &amp; payouts” or say “show the paytable”. Serenity pays smaller triples more often. Supernova offers the rarest top prize. Eclipse sits in between. Try “play 4 rounds on Serenity” or “test my strategy”. A target is a challenge, not a payout bonus.</p>
    <h3>Continue or replay?</h3>
    <p>After a loop, “hold the seven and spin 5 more times” locks any visible 7 before the next spin. You get five fresh spins at the previous base stake unless you specify another. If no 7 is showing, I’ll wait for one to land.</p>
    <p>Fresh loops draw each symbol independently. After a loop, say “what if I had held only moons?” to test another plan on the same draws. Replays never change your balance. Changing your words can change decisions, not predict luck.</p>
    <h3>Talk to Moonloop</h3>
    <p>Try “play like a jewel thief”, “be a dreamer”, “play it safe” or “surprise me”. You can ask for eight symbols, three powers, stakes, speed and skies (dusk, rain or aurora). The mic sends one spoken command when you finish. Say “pause”, “resume” or “stop” while playing.</p>
    <p>Speech recognition depends on your browser and may use its online speech service. If unavailable, use keyboard dictation or type instead.</p>
  </>;
}

export function Journal({ run, compare }: { run: Run; compare: () => void }) {
  const unused = abilities.filter(ability => run.plan[ability] !== 'off' && !run.turns.some(turn => turn.action === ability || (ability === 'hold' && turn.kept.length > 0)));
  return <>
    <p className="kicker">{run.draws === opening ? 'Scripted example' : paytables[run.plan.machine].name} · {outcome(run)}</p>
    <h2>Your <em>decisions.</em></h2>
    <p className="sample">“{run.prompt}”</p>
    <p>{rules(run.plan)}. {unused.length ? `Never triggered: ${unused.join(', ')}.` : abilities.some(ability => run.plan[ability] !== 'off') ? 'All active rules ran.' : ''}</p>
    {run.turns.map((turn, index) => <div className="entry" key={index}>
      <span>{index + 1}</span>
      <div><strong>{turn.reels.map(symbol => names[symbol]).join(' · ')}</strong><p>{turn.note}</p><p>{turn.stake} staked · {turn.prize / turn.stake}× paid · {turn.balance} left</p></div>
      <span>{turn.prize > turn.stake && '+'}{turn.prize - turn.stake}</span>
    </div>)}
    <button className="gold" onClick={compare}>What if? <Icon name="replay" /></button>
  </>;
}

export function Compare({ original, alternate, edit }: { original: Run; alternate: Run; edit: () => void }) {
  const [index, setIndex] = useState(() => highlightRound(original, alternate));
  const first = original.turns[index];
  const second = alternate.turns[index];
  const switched = second && first.reels.some((symbol, slot) => second.reels[slot] !== symbol);
  const reason = !second ? `The alternate plan stopped on its first win in round ${alternate.turns.length}.` : switched
    ? first.kept.length || second.kept.length ? 'Same draw. A hold kept part of the previous spin.' : 'Same draw. A power changed the odd reel.'
    : first.locked.length !== second.locked.length ? 'Same symbols. A hold changes the next spin.'
      : first.balance !== second.balance ? 'Same symbols this round. Different chip totals.' : 'Both strategies led to the same symbols here.';

  return <div className="comparison">
    <p className="kicker">Free replay · round {index + 1} of {original.turns.length}</p>
    <h2>Same luck. <em>Different words.</em></h2>
    <div className="twins">
      {[original, alternate].map((run, position) => {
        const turn = run.turns[index] ?? run.turns.at(-1)!;
        const stopped = index >= run.turns.length;
        return <div key={position}>
          <h3>{position ? 'What if' : 'Original'} · {turn.balance} chips</h3>
          <p>{names[run.plan.goal]} · {rules(run.plan)} · {stopped ? 'Stopped' : `${turn.stake} staked`}</p>
          <Cabinet key={Math.min(index, run.turns.length - 1)} turn={turn} />
          <p>{stopped ? `No spin. Stopped in round ${run.turns.length}.` : turn.note}</p>
        </div>;
      })}
    </div>
    <div className="steps" style={{ flexWrap: 'wrap' }}>{original.turns.map((_, number) => <button key={number} className="circle" aria-label={`See round ${number + 1}`} aria-pressed={index === number} onClick={() => setIndex(number)}>{number + 1}</button>)}</div>
    <p aria-live="polite">{reason}</p>
    <p className="totals">Full loop: {outcome(original)} vs. {outcome(alternate)}. <span>No chips spent.</span></p>
    <button className="gold" onClick={edit}>Try another rule <Icon name="arrow" /></button>
  </div>;
}
