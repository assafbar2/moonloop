import { useEffect, useRef, useState } from 'react';
import { layout, prepare } from '@chenglou/pretext';
import { Cabinet, Icon, Sky, spinTime, tempo } from './Cabinet';
import { Guide, Journal, PowerPicker, Sheet } from './Journal';
import { Compare } from './Compare';
import { alternateRule, cost, defaultPlan, demoPlan, demoPrompt, drawReels, fundsMessage, names, opening, outcome, requiredChips, simulate, starter, startingBalance, startingLocks, type Ability, type Run } from './game';
import { Odds } from './Odds';
import { defaultMachine, machines, paytables, type Machine } from './paytable';
import { useChimes, useNarrator, useVoice } from './media';
import { menuCommand, type Resolved } from './instructions';
import { detectSource, needsConfirmation, readStrategy, type Decision, type ModelSource } from './ollama';
import { describePower, editPower, fallbackRule, interpret, matchedPhrase, powerName, rules, stakeSequence } from './words';

const powerHints = { hold: 'Keep a reel', nudge: 'One step to 3', wild: 'Any pair → 3' };
const powerIcons = { hold: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3', nudge: 'M4 17V7m5-1 6 6-6 6m6-12 6 6-6 6', wild: 'M10 3Q10 12 2 13Q10 13 10 22Q11 13 19 13Q11 12 10 3ZM19 2v6m-3-3h6' };

const suggestions = [
  'Play like a jewel thief for 4 rounds. Bet 1, then 3 after a hold.',
  'Play 5 spins. Nudge if you can. Save a wild for the last two spins.',
  'Play 3 slow rounds at 1 chip. Hold cherries. Make it rain.',
  'Chase stars for 5 rounds under the northern lights. Nudge stars.',
];
const moods = ['a jewel thief', 'a dreamer', 'a gentleman', 'a daring explorer'];
const replayWords = /\b(what if|same (?:game|luck|draws?|loop|spins?)|compare|instead|replay|rewind|original strategy|would have happened)\b/i;

function usePromptHeight(draft: string) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    const style = getComputedStyle(node);
    const prepared = prepare(draft || node.placeholder, `${style.fontSize} ${style.fontFamily}`, { whiteSpace: 'pre-wrap' });
    const resize = () => {
      const { lineCount } = layout(prepared, node.clientWidth, parseFloat(style.lineHeight));
      node.rows = Math.min(4, Math.max(1, lineCount));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, [draft]);
  return field;
}

export default function Moonloop() {
  const [draft, setDraft] = useState(starter);
  const [machine, setMachine] = useState<Machine>(defaultMachine);
  const [balance, setBalance] = useState(startingBalance);
  const [run, setRun] = useState<Run>();
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<'ready' | 'rolling' | 'settled' | 'done'>('ready');
  const [paused, setPaused] = useState(false);
  const [panel, setPanel] = useState<'guide' | 'journal' | 'compare' | 'odds' | 'simulation' | Ability>();
  const [alternate, setAlternate] = useState<Run>();
  const [error, setError] = useState('');
  const [idea, setIdea] = useState(0);
  const [mood, setMood] = useState(moods[0]);
  const [source, setSource] = useState<ModelSource>();
  const discovery = useRef<Promise<ModelSource> | null>(null);
  const [reading, setReading] = useState(false);
  const [proposal, setProposal] = useState<Resolved>();
  const request = useRef<AbortController | null>(null);
  const audio = useChimes();
  const active = stage === 'rolling' || stage === 'settled';
  const demo = run?.draws === opening;
  const voice = useVoice(submit, setError);
  const listening = voice.heard !== null;
  const waiting = paused || !!panel || listening;
  const input = usePromptHeight(draft);
  const menu = !active && menuCommand(draft);
  const replay = !!run && !active && !menu && replayWords.test(draft);
  const expand = (text: string) => text.replace(/\bsurprise me\b/i, `Play like ${mood}`);
  const preview = replay ? draft.replace(replayWords, '').trim().replace(/[?.!]+$/, '') || alternateRule(run) : draft;
  const parsed = proposal ?? interpret(expand(menu ? starter : preview), replay ? run.plan : { previous: run, machine, balance });
  const freeform = !active && !!draft && source !== 'offline' && 'error' in parsed;
  const needsInput = !active && !!draft && 'error' in parsed && (!freeform || !!error);
  const plan = (active || !draft || menu) && run ? run.plan : 'error' in parsed ? { ...defaultPlan, machine } : parsed.plan;
  const more = !active && !replay && 'plan' in parsed && parsed.more;
  const from = more ? parsed.from : undefined;
  const pins = startingLocks(plan, from);
  const current = run?.turns[index];
  const locked = (stage === 'rolling' ? current?.kept : current?.locked)?.length ?? 0;
  const goal = names[plan.goal];
  const done = stage === 'done' && run;
  const success = done && run.turns.some(turn => turn.caught);
  const isPlaying = active && !waiting;
  const pace = tempo[plan.speed];
  const highlight = stage === 'settled' && current?.action && run ? matchedPhrase(run.prompt, current.action) : undefined;
  const offset = highlight ? draft.indexOf(highlight) : -1;
  const resultText = done && !draft ? (run.stoppedForFunds
    ? `${fundsMessage(run)} ${outcome(run)}.`
    : run.plan.stopOnWin && current && current.prize > current.stake
    ? `First win on spin ${run.turns.length}. Stopped as requested. ${outcome(run)}.`
    : run.plan.stopOnWin && run.turns.length === run.plan.rounds
      ? `Reached the ${run.plan.rounds}-spin limit without a win. ${outcome(run)}.`
      : `${demo ? 'Demo' : 'Loop'} complete. ${outcome(run)}. What if you’d played it differently?`) : '';
  const stakeLabel = `${plan.stake} chip${plan.stake === 1 ? '' : 's'}${plan.doubleEach ? ' to start' : ''}`;
  const required = requiredChips(plan, from, balance);
  const maximum = cost(plan, from);
  const dynamic = plan.balanceBelow !== undefined || (plan.ifUnaffordable && maximum > balance);
  const shortfall = !active && !replay && !menu && !freeform && !needsInput && required > balance;
  const refill = Math.max(startingBalance, required);
  const confirmation = proposal ? `${rules(plan)}. ${dynamic ? 'Balance checked each spin' : `Up to ${maximum} chips`}. ${needsConfirmation(plan) ? 'Confirm' : 'Play'} or edit.` : '';
  const announcement = error || resultText || (proposal ? `${plan.rounds} spins, ${stakeLabel}. ${confirmation}`
    : stage === 'settled' && current?.released ? current.note
    : stage === 'settled' && current?.action ? `${current.action}. ${current.prize > current.stake ? 'Triple!' : current.locked.length === 1 ? 'One reel saved.' : 'Pair saved.'}`
    : stage === 'settled' && current?.caught ? 'Target matched!' : '');
  const narrator = useNarrator(waiting ? '' : announcement);

  useEffect(() => {
    let mounted = true;
    discovery.current = detectSource();
    void discovery.current.then(detected => { if (mounted) setSource(detected); });
    return () => {
      mounted = false;
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!run || !current || !isPlaying) return;
    const spinning = stage === 'rolling';
    const strikes = spinning && !current.kept.length ? [0, 1].map(slot => window.setTimeout(() => {
      audio.play([slot ? 493 : 392], .26, .022);
    }, (spinTime - 500 + slot * 250) * pace)) : [];
    const timer = window.setTimeout(() => {
      setError('');
      if (spinning) {
        if (!demo) setBalance(current.balance);
        setStage('settled');
        audio.play(current.prize > current.stake ? [440, 554, 659, 880] : current.action ? [392, 587] : [293], .82);
      } else if (index + 1 < run.turns.length) {
        setIndex(index + 1);
        setStage('rolling');
        audio.play([196, 293, 392], .28, .022);
      } else {
        setStage('done');
        setDraft('');
      }
    }, (spinning ? spinTime : 1850) * pace);
    return () => {
      window.clearTimeout(timer);
      strikes.forEach(window.clearTimeout.bind(window));
    };
  }, [stage, index, run, isPlaying, pace]);

  useEffect(() => {
    const pauseHidden = () => { if (document.hidden && active) setPaused(true); };
    document.addEventListener('visibilitychange', pauseHidden);
    return () => document.removeEventListener('visibilitychange', pauseHidden);
  }, [active]);

  function change(text: string) {
    request.current?.abort();
    request.current = null;
    setReading(false);
    setProposal(undefined);
    setError('');
    setDraft(text);
  }

  function begin(next: Run) {
    voice.cancel();
    setPanel(undefined);
    setPaused(false);
    change(next.prompt);
    setRun(next);
    setMachine(next.plan.machine);
    setMood(moods[Math.floor(Math.random() * moods.length)]);
    setIndex(0);
    setStage('rolling');
    input.current?.blur();
    audio.play([196, 293, 392], .3, .022);
  }

  function stop() {
    voice.cancel();
    setPaused(false);
    const played = stage === 'rolling' ? index : index + 1;
    if (run && played) {
      setRun({ ...run, turns: run.turns.slice(0, played), stoppedForFunds: false, unfundedStake: undefined });
      setIndex(played - 1);
      setStage('done');
      change('');
    } else {
      setStage('ready');
      setRun(undefined);
      change(starter);
    }
  }

  function compare(text?: string, interpreted?: Resolved) {
    if (!run) return;
    const rule = expand(text || alternateRule(run));
    const result = interpreted ?? interpret(rule, run.plan);
    if ('error' in result) return setError(result.error);
    if (result.plan.rounds !== run.plan.rounds) return setError('A replay needs the same number of rounds. Change a rule or start a fresh loop.');
    if (requiredChips(result.plan, run.from, run.start) > run.start) return setError('That replay needs more than the original starting balance. Lower the stake or add a fallback.');
    const next = simulate(result.plan, run.draws.slice(0, run.turns.length), run.start, rule, run.from);
    setAlternate(next);
    setPanel('compare');
    setError('');
  }

  function play(result: Resolved, text: string) {
    const required = requiredChips(result.plan, result.from, balance);
    if (required > balance) return setError(`No spins started. You need ${required} play chips and have ${balance}. Refill or edit the plan.`);
    begin(simulate(result.plan, drawReels(result.plan.rounds, result.plan.machine), balance, text, result.from));
  }

  function chooseMachine(next: Machine) {
    const prompt = (!menu && draft) || run?.prompt || starter;
    const named = new RegExp(`\\b(?:${machines.join('|')})\\b`, 'gi');
    setMachine(next);
    setPanel(undefined);
    change(prompt.replace(named, paytables[next].name));
    if (proposal) setProposal({ ...proposal, plan: { ...proposal.plan, machine: next } });
  }

  async function submit(text: string) {
    if (request.current) return;
    text = text.trim();
    setError('');
    const shortcut = menuCommand(text);
    if (shortcut === 'odds' || shortcut === 'simulation') {
      if (menu) change(run ? '' : starter);
      return setPanel(shortcut);
    }
    if (active) {
      const command = text.toLowerCase().replace(/^please\s+|[.!?]+$/g, '');
      if (['stop', 'end', 'cancel'].includes(command)) return stop();
      if (['pause', 'wait'].includes(command)) return setPaused(true);
      if (['resume', 'continue', 'go on'].includes(command)) return setPaused(false);
      return setError('While I play, say “pause”, “resume” or “stop”. Change my rules after the loop.');
    }
    if (shortcut) return chooseMachine(shortcut);
    if (/^(?:help|how to play|guide)[.!?]*$/i.test(text)) return setPanel('guide');
    if (run && /^(?:why|explain|journal|show my decisions)[.!?]*$/i.test(text)) return setPanel('journal');
    if (proposal) {
      if (text === draft.trim() || /^(?:yes|confirm|go|play|go ahead)[.!?]*$/i.test(text)) return play(proposal, draft);
      if (/^(?:no|cancel|stop)[.!?]*$/i.test(text)) return change('');
    }
    if (run && (!text || /^(?:again|play again|new loop)[.!?]*$/i.test(text))) {
      return play({ plan: run.plan, more: !!run.from, from: run.from ? run.turns.at(-1)!.reels : undefined }, run.prompt);
    }
    if (!text || text.length > 300) return setError('Enter a strategy of up to 300 characters.');
    text = expand(text);
    change(text);
    const comparing = replayWords.test(text);
    if (comparing && !run) return setError('Play your first loop before comparing strategies.');
    const rule = comparing ? text.replace(replayWords, '').trim().replace(/[?.!]+$/, '') : text;
    if (comparing && !rule) return compare();
    const controller = new AbortController();
    request.current = controller;
    setReading(source !== 'offline');
    const backend = source ?? await (discovery.current ??= detectSource());
    if (controller.signal.aborted || request.current !== controller) return;
    const timeout = window.setTimeout(() => controller.abort(), backend === 'openrouter' ? 23000 : 15000);
    let decision: Decision;
    try {
      decision = await readStrategy({ source: backend, text, replayRule: comparing ? rule : undefined, previous: run, machine, balance, signal: controller.signal });
    } catch {
      decision = { action: 'clarify', question: 'Mission Control lost the signal. No spins started. Retry or choose offline rules in Help.' };
    } finally {
      window.clearTimeout(timeout);
    }
    if (request.current !== controller) return;
    request.current = null;
    setReading(false);
    if (controller.signal.aborted || document.hidden) return setError('I stopped reading. No chips spent. Try again.');
    if (decision.action === 'clarify') return setError(decision.question);
    if (decision.action === 'journal') return run ? setPanel('journal') : setError('Play a loop first so I can explain it.');
    if (/\b(release|unlock|unhold|unfreeze)\b/i.test(text) && !decision.result.plan.releaseOnTriple) {
      return setError('I couldn’t match the release condition. Try “hold pairs until a triple”.');
    }
    if (decision.action === 'replay') return compare(rule, decision.result);
    if (backend !== 'offline' && (needsConfirmation(decision.result.plan) || requiredChips(decision.result.plan, decision.result.from, balance) > balance)) return setProposal(decision.result);
    play(decision.result, text);
  }

  function cycleIdea() {
    change(suggestions[idea]);
    setIdea((idea + 1) % suggestions.length);
  }

  function choosePower(ability: Ability, instruction: string) {
    const next = editPower(draft || run?.prompt || '', ability, instruction);
    setPanel(undefined);
    if (next.length > 300) return setError('Shorten the prompt to make room for this rule.');
    change(next);
  }

  const heading = success && !draft ? 'Caught three' : 'Catch three';
  const count = done && !draft ? run.turns.length : plan.rounds;
  const roundsLabel = `${(plan.stopOnWin || dynamic) && !(done && !draft) ? 'Up to ' : ''}${count}${more ? ' more' : ''} round${count === 1 ? '' : 's'}`;
  const stoppingRule = plan.stopOnWin ? 'I’ll stop on the first win. A pair just returns your stake.' : '';
  const headline = needsInput ? 'Check your prompt' : reading || freeform ? 'Mission Control'
    : active ? `${demo ? 'Demo · ' : ''}Round ${index + 1} of ${plan.rounds} · ${current?.stake} staked`
    : done && !draft ? `${roundsLabel} · ${demo ? 'Demo' : 'Results'}`
    : `${roundsLabel} · ${stakeLabel}${plan.heldStake && plan.heldStake !== plan.stake ? ` · ${plan.heldStake} held` : ''}${plan.lastStake && plan.lastStake !== plan.stake ? ` · ${plan.lastStake} last` : ''}`;
  const message = error || (listening ? voice.heard || 'Listening… Speak a rule, or tap again to cancel.'
    : reading ? 'Mission Control is checking your flight plan…'
    : shortfall && draft ? `This plan needs ${required} play chips. You have ${balance}. Refill or edit the plan.`
    : confirmation ? confirmation
    : active && paused ? 'Paused. I’ll wait right here.'
    : active && stage === 'rolling' ? current?.kept.length === 1 ? 'One held. Two reels to go…' : current?.kept.length ? 'Two held. Just one reel to go…' : 'Let’s see where the stars land…'
    : active && current ? current.note
    : resultText ? resultText
    : menu ? 'Open Mission Control. No chips will be spent.'
    : needsInput ? parsed.error
    : freeform ? 'Press Play to send your instructions to Mission Control.'
    : replay ? 'Same draws, new instructions. This replay is free.'
    : plan.fallbackStake ? `${fallbackRule(plan)}.`
    : stoppingRule ? stoppingRule
    : Array.isArray(plan.hold) ? 'I’ll keep the first two matching reels, even if their symbols differ.'
    : plan.doubleEach ? 'I’ll double the stake every spin, even after a win or refund.'
    : plan.releaseOnTriple ? 'I’ll hold until a triple, release the reels, then look for another match.'
    : plan.hold === 'any' && plan.holdFor === 'loop' ? 'I’ll lock the first pair through the final spin.'
    : pins.length ? `I’ll keep ${pins.length === 1 ? `reel ${pins[0] + 1}` : 'both matches'} locked from the first spin.`
    : more && plan.holdSingle ? 'No match showing. I’ll lock it when it lands.'
    : from ? 'I’ll continue with fresh spins at the stake shown.'
    : 'Tell me how to play. I’ll take it from here.');

  return <main className={`moonloop sky-${plan.sky}${waiting ? ' paused' : ''}`}>
    <Sky />
    <header>
      <div className="brand"><svg viewBox="-25 -25 50 50" aria-hidden="true"><use href="#crest"/></svg><div>Moonloop<small>Same luck. Different words.</small></div></div>
      <button className="odds-button" disabled={reading || listening} aria-haspopup="dialog" onClick={() => setPanel('odds')}>
        <strong>{paytables[plan.machine].name}</strong><span>Odds &amp; payouts</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>
      </button>
      <div className="controls">
        <span className="balance" title="Pretend chips · no cash value"><svg viewBox="-14 -14 28 28" aria-hidden="true"><use href="#coin"/></svg>{balance} <span>chips</span></span>
        <button className="circle" aria-label={audio.sound ? 'Mute sound' : 'Turn on sound'} aria-pressed={audio.sound} onClick={audio.toggle}><Icon name={audio.sound ? 'sound' : 'muted'}/></button>
        <button className="circle" aria-label="How to play" onClick={() => { voice.cancel(); if (reading) change(draft); setPanel('guide'); }}><Icon name="help"/></button>
      </div>
    </header>
    <section className="stage">
      <div className="kicker">{headline}</div>
      <h1>{heading} <em>{goal}</em></h1>
      <div className="machine">
        <Cabinet turn={current} spinning={stage === 'rolling'} pace={pace} paused={waiting} />
        {stage === 'settled' && current && current.prize > current.stake && <span key={index} className="prize">{current.prize / current.stake}× · {current.prize} paid</span>}
      </div>
      <div className="guide-star" aria-hidden="true"><svg viewBox="-25 -11 50 22"><use href="#spark" x="-30" transform="scale(.5)"/><use href="#spark"/><use href="#spark" x="30" transform="scale(.5)"/></svg></div>
      <p className={`message${error || needsInput ? ' error' : ''}`} id="agent-feedback" aria-live="polite">{message}</p>
      <div className="console">
        {!active && !!draft && !menu && plan.doubleEach && <div className="stake-path">
          {dynamic ? <strong>Starts at {required} · {plan.ifUnaffordable ? 'checks your balance before each bet' : 'stops if a bet is unaffordable'}</strong>
            : <><strong>{stakeSequence(plan)}</strong> · {plan.stopOnWin ? 'up to ' : ''}{maximum} chips</>}
        </div>}
        <form className={`composer${listening ? ' listening' : ''}`} aria-busy={reading} onSubmit={event => { event.preventDefault(); void submit(draft); }}>
          <button className="mic" type="button" disabled={reading} aria-label={listening ? 'Cancel voice input' : 'Speak a command'} aria-pressed={listening} title="Speak one command" onClick={voice.toggle}><Icon name={listening ? 'stop' : 'mic'}/></button>
          {active ? <div className="running-prompt sentry-mask">{highlight && offset >= 0 ? <>{draft.slice(0, offset)}<mark>{highlight}</mark>{draft.slice(offset + highlight.length)}</> : draft}</div> : <textarea
            ref={input} aria-label="Your strategy" aria-invalid={needsInput} aria-describedby="agent-feedback" className="sentry-mask" rows={1} value={draft} maxLength={300}
            placeholder={run ? 'What if I held only moons?' : 'Tell me how to play…'}
            onFocus={event => { if (draft === starter) event.target.select(); }}
            onChange={event => change(event.target.value)} disabled={listening}
            onKeyDown={event => {
              if (event.key === 'Escape' && (proposal || reading)) change(draft);
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit(draft);
              }
            }} />}
          {active ? <button className="gold play" type="button" disabled={listening} onClick={() => { setPaused(!paused); setError(''); }} aria-label={paused ? 'Resume' : 'Pause'}><Icon name={paused ? 'play' : 'pause'}/></button>
          : reading ? <button key="cancel" className="gold play" type="button" onClick={event => { event.preventDefault(); change(draft); }}>Cancel</button>
          : <button className="gold play" type="submit" disabled={listening}>{menu ? 'Open' : proposal && needsConfirmation(plan) ? 'Confirm' : replay ? 'Replay' : done && !draft ? 'Again' : 'Play'}<Icon name="arrow" /></button>}
        </form>
        <div className="power-heading">
          <div><strong>Powers</strong> · {!source ? 'Connecting…' : source === 'offline' ? 'Manual mode' : 'Mission Control'}</div>
          {active ? <button onClick={stop}><Icon name="stop"/>Stop</button> : <button onClick={cycleIdea} disabled={listening}><Icon name="spark"/>Try a prompt</button>}
        </div>
        <div className="powers" role="group" aria-label="Powers">
          {(['hold', 'nudge', 'wild'] as const).map(ability => {
            const reusable = ability === 'hold' && plan.releaseOnTriple && active;
            const used = !reusable && run && (active || !draft) ? run.turns.slice(0, stage === 'rolling' ? index : index + 1).findIndex(turn => turn.action === ability || (ability === 'hold' && turn.kept.length > 0)) : -1;
            const enabled = !needsInput && !freeform && plan[ability] !== 'off';
            const held = ability === 'hold' && active && locked > 0;
            const triggered = held || (stage === 'settled' && used === index);
            const status = held ? `${locked} locked` : reusable && stage === 'settled' && current?.released ? 'Released' : triggered ? 'Active now' : used >= 0 ? `Used · round ${used + 1}` : enabled ? describePower(plan, ability) : powerHints[ability];
            return <button key={ability} className="power" aria-haspopup="dialog" disabled={listening || reading}
              data-state={triggered ? 'triggered' : used >= 0 ? 'spent' : enabled ? 'ready' : 'off'}
              aria-label={`${powerName[ability]}: ${!enabled ? 'off, ' : used < 0 && !triggered ? 'selected, ' : ''}${status}`} onClick={() => setPanel(ability)}>
              <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d={powerIcons[ability]}/></svg>{powerName[ability]}</span>
              <small>{status}</small>
            </button>;
          })}
        </div>
        {done && !draft && <div className="shortcuts">
          <button onClick={() => compare()}><Icon name="replay"/>What if?</button>
          <button onClick={() => setPanel('journal')}><Icon name="book"/>Journal</button>
        </div>}
        {!active && !reading && (shortfall || balance < 50) && <button className="refill" onClick={() => { setBalance(shortfall ? refill : startingBalance); setError(''); }}>Refill to {shortfall ? refill : startingBalance} play chips</button>}
      </div>
    </section>
    {panel && <Sheet key={panel} title={panel === 'guide' ? 'How to play' : panel === 'journal' ? 'Loop journal' : panel === 'compare' ? 'Compare strategies' : panel === 'odds' || panel === 'simulation' ? 'Odds & payouts' : powerName[panel]} close={() => setPanel(undefined)}>
      {(panel === 'odds' || panel === 'simulation') && <Odds machine={plan.machine} strategy={panel === 'simulation'}
        balance={run && (replay || !draft || menu) ? run.start : balance}
        plan={active || needsInput || freeform ? undefined : plan} from={replay || !draft || menu ? run?.from : from}
        choose={active || replay ? undefined : chooseMachine} />}
      {(panel === 'hold' || panel === 'nudge' || panel === 'wild') && <PowerPicker ability={panel} plan={plan} choose={active ? undefined : instruction => choosePower(panel, instruction)} />}
      {panel === 'guide' && <Guide demo={active ? undefined : () => begin(simulate(demoPlan, opening, 100, demoPrompt))}>
        <details><summary>Mission Control · Privacy and processing</summary>
          <p>{!source ? 'Checking availability…' : source === 'openrouter' ? 'Each new strategy goes to OpenRouter and a free model provider. They receive the text or voice transcript and, if available, the last visible reels, goal, spin count and stake. Never include private information. Spins and controls stay local.' : source === 'local' ? 'Qwen3 4B runs on this computer via Ollama. It receives submitted text and the visible board, never future draws.' : 'Offline rules are active. Use simple commands or tap a power.'}</p>
        </details>
        {source !== 'offline' ? <button className="refill" onClick={() => setSource('offline')}>Use offline rules only</button> : <button className="refill" onClick={async () => {
          const available = await detectSource();
          setSource(available);
          setPanel(undefined);
          if (available === 'offline') setError('No AI is available here. Offline rules are still ready.');
        }}>Check for AI</button>}
        {narrator.available && <label className="narrator"><input type="checkbox" checked={narrator.enabled} onChange={event => narrator.setEnabled(event.target.checked)}/>Speak actions and results aloud</label>}
      </Guide>}
      {panel === 'journal' && run && <Journal run={run} compare={() => compare()} />}
      {panel === 'compare' && run && alternate && <Compare original={run} alternate={alternate} edit={() => {
        setPanel(undefined);
        change('What if I ');
        requestAnimationFrame(() => input.current?.focus());
      }} />}
    </Sheet>}
  </main>;
}
