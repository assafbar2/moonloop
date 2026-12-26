import { describe, expect, it, vi } from 'vitest';
import { cost, requiredChips, simulate, type Draw, type Plan } from '../src/components/moonloop/game';
import { interpret } from '../src/components/moonloop/instructions';
import { decodeIntent, validateDecision } from '../src/components/moonloop/ollama';
import { reviewReplay } from '../src/components/moonloop/replay';
import { compareMachines, sessions } from '../src/components/moonloop/simulation';
import { rules, stakeSequence } from '../src/components/moonloop/words';

const prompt = 'play 8 turns, 1 coins to start and then double the coins each bet, unless there is no more fund at which case when you get to 90 you use 1 each time. hold any moon until the end';
const base = { action: 'play', rounds: 8, stake: 1, doubleEach: true, hold: 'moon', holdFor: 'loop' };
const combined = { ...base, switchAtTotal: 90, ifUnaffordable: true, fallbackStake: 1 };
const miss: Draw = ['moon', 'star', 'bell'];
const refund: Draw = ['moon', 'bell', 'bell'];
const win: Draw = ['moon', 'moon', 'moon'];
const tape = (draw: Draw) => Array<Draw>(8).fill(draw);
const expected = [1, 2, 4, 8, 16, 32, 1, 1];

function read(text: string, context?: Plan) {
  const result = interpret(text, context);
  if ('error' in result) throw new Error(result.error);
  return result.plan;
}

describe('Conditional stake fallback', () => {
  it('does not accept a partial model response that would quote 255 chips', () => {
    for (const intent of [base, { ...combined, switchAtTotal: undefined }, { ...combined, ifUnaffordable: false },
      { ...combined, switchAtTotal: 91 }, { ...combined, fallbackStake: 2 }]) {
      const wire = JSON.parse(JSON.stringify(intent));
      expect(validateDecision(prompt, false, decodeIntent(wire)).action).toBe('clarify');
    }
  });

  it('executes the original request without a refill or a lost hold', () => {
    const decision = validateDecision(prompt, false, decodeIntent(combined));
    if (decision.action !== 'play') throw new Error('Expected a full model plan');
    const { plan } = decision.result;
    expect(read(prompt)).toEqual(plan);
    expect(cost(plan)).toBe(65);
    expect(requiredChips(plan)).toBeLessThanOrEqual(100);
    expect(stakeSequence(plan)).toBe(expected.join(' → '));
    expect(rules(plan)).toMatch(/90.*balance/i);
    for (const draw of [miss, refund, win]) {
      const run = simulate(plan, tape(draw), 100, prompt);
      expect(run.turns.map(turn => turn.stake)).toEqual(expected);
      expect(run.turns[6].note).toMatch(/63.*64.*90/);
      expect(run.turns[7].kept).toContain(0);
    }
  });

  it('switches before exceeding a cumulative threshold, not at equality or based on net losses', () => {
    const plan = read('Play 8 spins at 1 chip. Double each bet until I have spent 63 chips, then switch to 1 chip.');
    expect(plan.ifUnaffordable).toBeFalsy();
    expect(requiredChips(plan)).toBe(65);
    expect(simulate(plan, tape(refund), 100, '').turns.map(turn => turn.stake)).toEqual(expected);
    expect(cost({ ...plan, switchAtTotal: 62 })).toBe(34);
    expect(interpret('8 spins. Bet 1. Double each bet. Spend at most 90 chips.')).toHaveProperty('error');
    expect(interpret(`${prompt}. Spend at most 64 chips.`)).toHaveProperty('error');
  });

  it('checks the live balance after payouts, not the initial balance or the total staked', () => {
    const plan = read('8 rounds at 1 chip. Double each bet. If I can’t afford the next bet, switch to 1 chip for the rest.');
    expect(plan.switchAtTotal).toBeUndefined();
    expect(requiredChips(plan)).toBe(1);
    expect(simulate(plan, tape(miss), 100, '').turns.map(turn => turn.stake)).toEqual(expected);
    expect(simulate(plan, tape(refund), 64, '').turns.map(turn => turn.stake)).toEqual([1, 2, 4, 8, 16, 32, 64, 1]);
    expect(simulate(plan, tape(win), 100, '').turns.map(turn => turn.stake)).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
    const recovery = simulate(plan, [miss, miss, win, ...tape(win)], 6, '');
    expect(recovery.turns.map(turn => turn.stake)).toEqual([1, 2, 1, 1, 1, 1, 1, 1]);
    expect(recovery.turns[2].note).toMatch(/balance/i);
  });

  it('uses the earlier trigger, persists through replay edits and never spends missing chips', () => {
    const plan = read(prompt);
    const run = simulate(plan, tape(miss), 35, '');
    expect(run.turns.map(turn => turn.stake)).toEqual([1, 2, 4, 8, 16, 1, 1, 1]);
    expect(run.turns.at(-1)?.balance).toBe(1);
    expect(read('No hold', plan).switchAtTotal).toBe(90);
    expect(read('Flat bets', plan).fallbackStake).toBeUndefined();
    const stopped = simulate(plan, tape(miss), 7, '');
    expect(stopped.turns.map(turn => turn.stake)).toEqual([1, 2, 4]);
    expect(stopped.turns.at(-1)?.balance).toBe(0);
    expect(stopped.stoppedForFunds).toBe(true);
    const replay = simulate({ ...plan, switchAtTotal: 3 }, tape(miss), 7, '');
    expect(replay.turns).toHaveLength(6);
    expect(reviewReplay(replay, stopped).firstReason).toMatch(/balance|funds|chips left/i);
  });

  it('runs strategy comparisons with the actual starting balance, not the maximum schedule', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => {
      for (let index = 0; index < bytes.length; index++) bytes[index] = [0, 40, 80][index % 3];
      return bytes;
    } });
    try {
      const plan = read('8 spins. Start at 1. Double each bet. If I have insufficient funds switch to 1.');
      const sample = [...compareMachines(plan, undefined, 35)].at(-1)!;
      for (const total of sample.totals) expect(total.staked).toBe(34 * sessions);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('distinguishes the cumulative trigger from a remaining-balance trigger', () => {
    const condition = 'If the next bet would push total stakes over 90, switch to 1.';
    const plan = read(`8 turns at 1 coin. Double each bet. ${condition}`);
    expect(plan.switchAtTotal).toBe(90);
    expect(validateDecision('Double each bet. When my balance drops below 90, switch to 1.', false, decodeIntent(combined)).action).toBe('clarify');
  });

  it('keeps threshold quotes and paid stakes consistent across amounts, limits and durations', () => {
    for (const stake of [1, 2, 5]) for (const rounds of [1, 2, 7, 8, 16, 64]) for (const limit of [1, 7, 62, 63, 64, 90, 127, 255]) {
      const plan = { ...read(prompt), stake, rounds, switchAtTotal: limit };
      const maximum = cost(plan);
      const run = simulate(plan, Array<Draw>(rounds).fill(miss), maximum, '');
      let spent = 0;
      let switched = false;
      expect(run.turns).toHaveLength(rounds);
      for (const [index, turn] of run.turns.entries()) {
        const bet = stake * 2 ** index;
        switched ||= spent + bet > limit;
        expect(turn.stake).toBe(switched ? 1 : bet);
        spent += turn.stake;
        expect(turn.balance).toBe(maximum - spent);
      }
      expect(spent).toBe(maximum);
    }
  });

  it('requires a supported trigger and an explicit valid fallback stake', () => {
    for (const patch of [{ fallbackStake: 1 }, { switchAtTotal: 90 }, { ifUnaffordable: true },
      { switchAtTotal: -1, fallbackStake: 1 }, { ifUnaffordable: 'yes', fallbackStake: 1 },
      { ifUnaffordable: true, fallbackStake: 0 }, { switchAtTotal: 90, fallbackStake: 1.5 }]) {
      expect(decodeIntent({ ...base, ...patch }).action).toBe('clarify');
    }
    expect(validateDecision('Double each bet unless I lose twice, then switch to 1 chip.', false, decodeIntent(base)).action).toBe('clarify');
  });
});
