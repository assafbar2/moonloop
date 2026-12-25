import { symbolNames } from './protocol.js';
import { defaultMachine, drawFromStops, paytables, randomStops, type Machine } from './paytable';

export type SymbolName = keyof typeof symbolNames;
export const symbols = Object.keys(symbolNames) as SymbolName[];
export const names = symbolNames;

export type Draw = [SymbolName, SymbolName, SymbolName];
export type Ability = 'hold' | 'nudge' | 'wild';
export type Rule = 'off' | 'any' | 'last' | 'late' | SymbolName;
export type Plan = Record<Ability, Rule> & {
  machine: Machine;
  holdSingle: boolean;
  holdFor: 'loop' | number;
  releaseOnTriple: boolean;
  stopOnWin: boolean;
  rounds: number;
  stake: number;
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
  rounds: 5, stake: 2, goal: 'moon', speed: 'normal', sky: 'dusk', stopOnWin: false,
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

export function cost(plan: Plan, from?: Draw) {
  if (plan.rounds === 1) return plan.lastStake ?? (startingLocks(plan, from).length ? plan.heldStake : undefined) ?? plan.stake;
  const extra = plan.hold === 'off' ? 0 : Math.max(0, (plan.heldStake ?? plan.stake) - plan.stake);
  return (plan.rounds - 1) * plan.stake + (plan.lastStake ?? plan.stake) + extra;
}

export function adjacent(symbol: SymbolName, offset = 1) {
  return symbols[(symbols.indexOf(symbol) + offset + symbols.length) % symbols.length];
}

export type Turn = {
  reels: Draw;
  kept: number[];
  locked: number[];
  released?: boolean;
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
};

function eligible(rule: Rule, match: SymbolName, left: number) {
  return rule === 'any' || rule === match || (rule === 'last' && left === 0) || (rule === 'late' && left < 2);
}

export function startingLocks(plan: Plan, from?: Draw) {
  if (!from) return [];
  if (plan.releaseOnTriple && from.every(symbol => symbol === from[0])) return [];
  const target = plan.hold === 'any' && plan.releaseOnTriple ? from.find((symbol, index) => from.indexOf(symbol) !== index) : plan.hold;
  const slots = [0, 1, 2].filter(slot => from[slot] === target);
  return plan.holdSingle || slots.length >= 2 ? slots.slice(0, 2) : [];
}

export function simulate(plan: Plan, draws: Draw[], start: number, prompt: string, from?: Draw): Run {
  const turns: Turn[] = [];
  const used = new Set<Ability>();
  const initial = startingLocks(plan, from);
  if (initial.length) used.add('hold');
  let holdStarted: number | undefined = initial.length ? -1 : undefined;
  let firstHold = holdStarted;
  for (const drawn of draws.slice(0, plan.rounds)) {
    const previous = turns.at(-1);
    const kept = previous?.locked ?? initial;
    const source = previous?.reels ?? from;
    const reels: Draw = [...drawn];
    if (source) for (const slot of kept) reels[slot] = source[slot];
    const index = turns.length;
    const left = plan.rounds - index - 1;
    const afterHold = firstHold !== undefined && index === firstHold + 1;
    const stake = !left && plan.lastStake ? plan.lastStake : afterHold && plan.heldStake ? plan.heldStake : plan.stake;
    const balance = (previous?.balance ?? start) - stake;
    const pair = reels.find((symbol, index) => reels.indexOf(symbol) !== index);
    const other = reels.findIndex(symbol => symbol !== pair);
    const continuing = plan.holdFor === 'loop' || (holdStarted !== undefined && index - holdStarted < plan.holdFor);
    const turn: Turn = {
      reels, kept, locked: continuing ? [...kept] : [], stake, balance, prize: 0, caught: false,
      note: 'No pair this time. All three reels are free.',
    };
    const matches = [0, 1, 2].filter(slot => reels[slot] === plan.hold && !kept.includes(slot));
    const collecting = plan.holdSingle && (holdStarted === undefined || (plan.holdFor === 'loop' && kept.length < 2));
    if (collecting && matches.length && left && !(plan.releaseOnTriple && other === -1)) {
      turn.action = 'hold';
      turn.locked.push(...matches.slice(0, 2 - kept.length));
    } else if (pair && other !== -1 && !kept.includes(other) && !(collecting && matches.includes(other))) {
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
      } else if (left && !used.has('hold') && symbols.includes(plan.hold as SymbolName)) {
        turn.note = `I let the ${names[pair]} go. I’m waiting for ${names[plan.hold as SymbolName]}.`;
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
      const slot = turn.locked[0];
      const target = reels[slot];
      const label = turn.locked.length === 2 ? `both ${names[target]}` : `the ${target === 'seven' ? '7' : target} on reel ${slot + 1}`;
      const duration = plan.releaseOnTriple ? 'until a triple' : plan.holdFor === 'loop' ? 'until the end' : plan.holdFor === 1 ? 'for the next spin' : `for up to ${plan.holdFor} spins`;
      turn.note = `I’m holding ${label} ${duration}.`;
    } else if (!turn.action && kept.length) {
      turn.note = !continuing ? 'That was the last spin of your hold.'
        : `Still holding ${kept.length === 1 ? `reel ${kept[0] + 1}` : 'both reels'}${left ? '.' : ' through the final spin.'}`;
    } else if (!left && collecting && matches.length) {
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
    turns.push(turn);
    if (plan.stopOnWin && turn.prize > turn.stake) break;
  }
  return { plan, from, draws, start, prompt, turns };
}

export function outcome(run: Run) {
  const change = run.turns.at(-1)!.balance - run.start;
  return `${change > 0 ? '+' : ''}${change} chips`;
}

export function highlightRound(original: Run, alternate: Run) {
  const shared = alternate.turns.slice(0, original.turns.length);
  const goal = shared.findIndex((turn, index) => turn.caught !== original.turns[index].caught);
  if (goal >= 0) return goal;
  const difference = shared.findIndex((turn, index) => {
    const before = original.turns[index];
    return turn.reels.join() !== before.reels.join() || turn.balance !== before.balance;
  });
  if (difference >= 0) return difference;
  return Math.max(0, shared.findIndex((turn, index) => turn.action !== original.turns[index].action));
}

export function alternateRule(run: Run): string {
  if (run.draws === opening && run.plan.hold === 'any') return 'Only hold pairs of moons.';
  if (run.plan.holdSingle && run.plan.holdFor === 'loop') return `Hold ${names[run.plan.hold as SymbolName]} for one spin.`;
  if (run.turns.some(turn => turn.action === 'wild')) return 'Never use a wild.';
  if (run.turns.some(turn => turn.action === 'nudge')) return 'Never nudge.';
  if (run.turns.some(turn => turn.action === 'hold')) return 'Use a wild on the first pair.';
  if (run.plan.hold === 'off' && run.turns.some(turn => turn.prize === turn.stake)) return 'Hold the first pair.';
  if (run.turns.every(turn => !turn.prize)) return `Bet ${run.plan.stake > 1 ? 1 : 2} chips each.`;
  if (run.plan.hold !== 'any') return 'Hold the first pair.';
  return 'Use a wild on the first pair.';
}
