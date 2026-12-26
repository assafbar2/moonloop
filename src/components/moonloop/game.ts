import { symbolNames } from './protocol.js';
import { defaultMachine, drawFromStops, paytables, randomStops, type Machine } from './paytable';

export type SymbolName = keyof typeof symbolNames;
export const symbols = Object.keys(symbolNames) as SymbolName[];
export const names = symbolNames;

export type Draw = [SymbolName, SymbolName, SymbolName];
export type Ability = 'hold' | 'nudge' | 'wild';
export type Rule = 'off' | 'any' | 'last' | 'late' | SymbolName;
export type Plan = Record<'nudge' | 'wild', Rule> & {
  machine: Machine;
  hold: Rule | SymbolName[];
  holdSingle: boolean;
  holdFor: 'loop' | number;
  releaseOnTriple: boolean;
  stopOnWin: boolean;
  rounds: number;
  stake: number;
  doubleEach: boolean;
  switchAtTotal?: number;
  balanceBelow?: number;
  ifUnaffordable?: boolean;
  fallbackStake?: number;
  lastStake?: number;
  heldStake?: number;
  goal: SymbolName;
  speed: 'slow' | 'normal' | 'fast';
  sky: 'dusk' | 'aurora' | 'rain';
};

export { maxRounds } from './protocol.js';
export const startingBalance = 100;
export const defaultPlan: Plan = {
  machine: defaultMachine,
  rounds: 5, stake: 2, doubleEach: false, goal: 'moon', speed: 'normal', sky: 'dusk', stopOnWin: false,
  hold: 'off', holdSingle: false, holdFor: 1, releaseOnTriple: false, nudge: 'off', wild: 'off',
};
export const starter = 'Play 5 rounds at 2 chips.';
export const demoPrompt = `${starter} Hold the first pair.`;
export const demoPlan: Plan = { ...defaultPlan, hold: 'any' };
export const opening: Draw[] = [
  ['cherries', 'cherries', 'star'], ['bell', 'orange', 'diamond'], ['moon', 'moon', 'moth'],
  ['star', 'moth', 'moon'], ['seven', 'bell', 'orange'],
];

export function drawReels(rounds = defaultPlan.rounds, machine = defaultMachine): Draw[] {
  return drawFromStops(machine, randomStops(rounds * 3));
}

function doublingTotal(plan: Plan, count: number) {
  return plan.stake * (2 ** count - 1);
}

function crossesTotal(plan: Plan, index: number) {
  return plan.switchAtTotal !== undefined && doublingTotal(plan, index + 1) > plan.switchAtTotal;
}

export function stakeAt(plan: Plan, index: number, afterHold = false) {
  if (plan.doubleEach) return crossesTotal(plan, index) ? plan.fallbackStake! : plan.stake * 2 ** index;
  if (index === plan.rounds - 1 && plan.lastStake) return plan.lastStake;
  return afterHold && plan.heldStake ? plan.heldStake : plan.stake;
}

export function cost(plan: Plan, from?: Draw) {
  if (plan.doubleEach) {
    if (!crossesTotal(plan, plan.rounds - 1)) return doublingTotal(plan, plan.rounds);
    let count = 0;
    while (!crossesTotal(plan, count)) count++;
    return doublingTotal(plan, count) + (plan.rounds - count) * plan.fallbackStake!;
  }
  if (plan.rounds === 1) return plan.lastStake ?? (startingLocks(plan, from).length ? plan.heldStake : undefined) ?? plan.stake;
  const extra = plan.hold === 'off' ? 0 : Math.max(0, (plan.heldStake ?? plan.stake) - plan.stake);
  return (plan.rounds - 1) * plan.stake + (plan.lastStake ?? plan.stake) + extra;
}

export function checksBalance(plan: Plan) {
  return plan.balanceBelow !== undefined || !!plan.ifUnaffordable;
}

function belowThreshold(plan: Plan, balance: number) {
  return plan.balanceBelow !== undefined && balance < plan.balanceBelow;
}

export function requiredChips(plan: Plan, from?: Draw, balance = startingBalance) {
  if (belowThreshold(plan, balance)) return plan.fallbackStake!;
  return checksBalance(plan) ? stakeAt(plan, 0) : cost(plan, from);
}

export function adjacent(symbol: SymbolName, offset = 1) {
  return symbols[(symbols.indexOf(symbol) + offset + symbols.length) % symbols.length];
}

export type Turn = {
  reels: Draw;
  kept: number[];
  locked: number[];
  released?: boolean;
  switched?: 'total' | 'balance' | 'threshold';
  action?: Ability;
  changed?: number;
  note: string;
  stake: number;
  prize: number;
  balance: number;
  caught: boolean;
};

export type Run = {
  plan: Plan;
  from?: Draw;
  draws: Draw[];
  prompt: string;
  start: number;
  turns: Turn[];
  stoppedForFunds?: boolean;
  unfundedStake?: number;
};

function matches(rule: Plan['hold'] | undefined, symbol: SymbolName) {
  return Array.isArray(rule) ? rule.includes(symbol) : rule === symbol;
}

export function holdNames(rule: Plan['hold']) {
  if (Array.isArray(rule)) return rule.map(symbol => names[symbol]).join(' or ');
  if (rule === 'off' || rule === 'any' || rule === 'last' || rule === 'late') return '';
  return names[rule];
}

export function heldSymbols(reels: Draw, slots: number[]) {
  const first = reels[slots[0]];
  const second = reels[slots[1]];
  if (slots.length === 1) return `the ${first === 'seven' ? '7' : first} on reel ${slots[0] + 1}`;
  if (first === second) return `both ${names[first]}`;
  return `the ${first} and the ${second}`;
}

function eligible(rule: Plan['hold'], match: SymbolName, left: number) {
  if (Array.isArray(rule)) return false;
  return rule === 'any' || rule === match || (rule === 'last' && left === 0) || (rule === 'late' && left < 2);
}

export function startingLocks(plan: Plan, from?: Draw) {
  if (!from) return [];
  if (plan.releaseOnTriple && from.every(symbol => symbol === from[0])) return [];
  const target = plan.hold === 'any' && plan.releaseOnTriple ? from.find((symbol, index) => from.indexOf(symbol) !== index) : plan.hold;
  const slots = [0, 1, 2].filter(slot => matches(target, from[slot]));
  return plan.holdSingle || slots.length >= 2 ? slots.slice(0, 2) : [];
}

export function simulate(plan: Plan, draws: Draw[], start: number, prompt: string, from?: Draw): Run {
  const turns: Turn[] = [];
  const used = new Set<Ability>();
  const initial = startingLocks(plan, from);
  if (initial.length) used.add('hold');
  let holdStarted: number | undefined = initial.length ? -1 : undefined;
  let firstHold = holdStarted;
  let onFallback = false;
  let staked = 0;
  let unfundedStake: number | undefined;
  for (const drawn of draws.slice(0, plan.rounds)) {
    const previous = turns.at(-1);
    const kept = previous?.locked ?? initial;
    const source = previous?.reels ?? from;
    const reels: Draw = [...drawn];
    if (source) for (const slot of kept) reels[slot] = source[slot];
    const index = turns.length;
    const left = plan.rounds - index - 1;
    const afterHold = firstHold !== undefined && index === firstHold + 1;
    const available = previous?.balance ?? start;
    const scheduled = stakeAt(plan, index, afterHold);
    const switched = onFallback ? undefined : crossesTotal(plan, index) ? 'total'
      : belowThreshold(plan, available) ? 'threshold'
      : plan.ifUnaffordable && scheduled > available ? 'balance' : undefined;
    if (switched) onFallback = true;
    const stake = onFallback ? plan.fallbackStake! : scheduled;
    if (checksBalance(plan) && stake > available) {
      unfundedStake = stake;
      break;
    }
    const balance = available - stake;
    const pair = reels.find((symbol, index) => reels.indexOf(symbol) !== index);
    const other = reels.findIndex(symbol => symbol !== pair);
    const continuing = plan.holdFor === 'loop' || (holdStarted !== undefined && index - holdStarted < plan.holdFor);
    const turn: Turn = {
      reels, kept, locked: continuing ? [...kept] : [], stake, balance, prize: 0, caught: false,
      note: 'No pair this time. All three reels are free.',
    };
    const candidates = [0, 1, 2].filter(slot => matches(plan.hold, reels[slot]) && !kept.includes(slot));
    const collecting = plan.holdSingle && (holdStarted === undefined || (plan.holdFor === 'loop' && kept.length < 2));
    if (collecting && candidates.length && left && !(plan.releaseOnTriple && other === -1)) {
      turn.action = 'hold';
      turn.locked.push(...candidates.slice(0, 2 - kept.length));
    } else if (pair && other !== -1 && !kept.includes(other) && !(collecting && candidates.includes(other))) {
      const can = (ability: Ability) => !used.has(ability) && eligible(plan[ability], pair, left);
      if (can('nudge') && adjacent(reels[other]) === pair) {
        turn.action = 'nudge';
        turn.note = `Nudge: ${names[pair]} came right after ${names[reels[other]]}. One step made a triple!`;
      } else if (can('wild')) {
        turn.action = 'wild';
        turn.note = `Wild replaced ${names[reels[other]]} to make three ${names[pair]}!`;
      } else if (left && can('hold')) {
        turn.action = 'hold';
        turn.locked = [0, 1, 2].filter(index => index !== other);
      } else if (left && !used.has('hold') && holdNames(plan.hold)) {
        turn.note = `I let the ${names[pair]} go. I’m waiting for ${holdNames(plan.hold)}.`;
      } else {
        turn.note = `Two ${names[pair]}. ${!left && plan.hold !== 'off' && !used.has('hold') ? 'No spin left to hold for.' : 'Your stake is back.'}`;
      }
      if (turn.action === 'nudge' || turn.action === 'wild') {
        turn.changed = other;
        reels[other] = pair;
      }
    }
    if (turn.action === 'hold') {
      holdStarted ??= index;
      firstHold ??= index;
      const label = heldSymbols(reels, turn.locked);
      const duration = plan.releaseOnTriple ? 'until a triple' : plan.holdFor === 'loop' ? 'until the end' : plan.holdFor === 1 ? 'for the next spin' : `for up to ${plan.holdFor} spins`;
      turn.note = `I’m holding ${label} ${duration}.`;
    } else if (!turn.action && kept.length) {
      turn.note = !continuing ? 'That was the last spin of your hold.'
        : `Still holding ${kept.length === 1 ? `reel ${kept[0] + 1}` : 'both reels'}${left ? '.' : ' through the final spin.'}`;
    } else if (!left && collecting && candidates.length) {
      turn.note = 'Your symbol landed on the last spin. There’s no next spin to hold for.';
    }
    if (turn.action) used.add(turn.action);
    if (pair && reels.every(symbol => symbol === pair)) {
      turn.caught = pair === plan.goal;
      turn.prize = paytables[plan.machine].table[pair][1] * stake;
      if (plan.releaseOnTriple && kept.length) {
        turn.locked = [];
        turn.released = true;
        holdStarted = undefined;
        used.delete('hold');
        turn.note = `${turn.action ? turn.note : `Three ${names[pair]}!`} Hold released.${left && !plan.stopOnWin ? ' All reels spin next.' : ''}`;
      } else if (!turn.action || turn.action === 'hold') turn.note = `Three ${names[pair]}!${turn.locked.length && left ? ' The hold stays in place.' : ''}`;
    } else if (pair) {
      turn.prize = stake;
    }
    turn.balance += turn.prize;
    if (switched) {
      turn.switched = switched;
      const reason = switched === 'total' ? `${staked} staked + ${plan.stake * 2 ** index} would exceed ${plan.switchAtTotal}`
        : switched === 'threshold' ? `Balance: ${available}, below ${plan.balanceBelow}`
        : `The next bet of ${scheduled} exceeds the balance of ${available}`;
      turn.note = `${reason}. Switched to ${stake} per spin. ${turn.note}`;
    }
    staked += stake;
    turns.push(turn);
    if (plan.stopOnWin && turn.prize > turn.stake) break;
  }
  return { plan, from, draws, start, prompt, turns, stoppedForFunds: unfundedStake !== undefined, unfundedStake };
}

export function fundsMessage(run: Run) {
  const remaining = run.turns.at(-1)?.balance ?? run.start;
  return `Stopped after ${run.turns.length} spins. The next bet needed ${run.unfundedStake} chips; ${remaining} remained.`;
}

export function outcome(run: Run) {
  const change = run.turns.at(-1)!.balance - run.start;
  return `${change > 0 ? '+' : ''}${change} chips`;
}

export function alternateRule(run: Run): string {
  if (run.draws === opening && run.plan.hold === 'any') return 'Only hold pairs of moons.';
  if (run.plan.holdSingle && run.plan.holdFor === 'loop') return `Hold ${holdNames(run.plan.hold)} for one spin.`;
  if (run.turns.some(turn => turn.action === 'wild')) return 'Never use a wild.';
  if (run.turns.some(turn => turn.action === 'nudge')) return 'Never nudge.';
  if (run.turns.some(turn => turn.action === 'hold')) return 'Use a wild on the first pair.';
  if (run.plan.hold === 'off' && run.turns.some(turn => turn.prize === turn.stake)) return 'Hold the first pair.';
  if (run.turns.every(turn => !turn.prize)) return `Bet ${run.plan.stake > 1 ? 1 : 2} chips each.`;
  if (run.plan.hold !== 'any') return 'Hold the first pair.';
  return 'Use a wild on the first pair.';
}
