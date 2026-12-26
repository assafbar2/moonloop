import { describe, expect, it } from 'vitest';
import { defaultPlan, demoPlan, opening, simulate, type Draw } from '../src/components/moonloop/game';
import { explainRound, reviewReplay } from '../src/components/moonloop/replay';

describe('What if? replay evidence', () => {
  it('traces a 38-chip lead back to Wild, not the identical refunds on round ten', () => {
    const bells: Draw = ['bell', 'bell', 'star'];
    const miss: Draw = ['moon', 'cherries', 'star'];
    const tape: Draw[] = [bells, bells, miss, bells, ['cherries', 'cherries', 'cherries'], miss, miss, miss, bells, ['moon', 'star', 'star']];
    const plan = { ...demoPlan, rounds: 10, holdFor: 2, lastStake: 4 };
    const original = simulate(plan, tape, 100, '');
    const alternate = simulate({ ...plan, wild: 'any' }, tape, 100, '');
    const snapshot = structuredClone([original, alternate]);
    const review = reviewReplay(original, alternate);
    expect(review.first).toBe(0);
    expect(review.gap).toBe(38);
    expect(review.rounds.map(round => round.decision)).toEqual([true, true, true, false, false, false, false, false, false, false]);
    expect(review.rounds[0]).toMatchObject({ decision: true, swing: 38 });
    expect(review.rounds[1].decision).toBe(true);
    expect(review.rounds[9]).toMatchObject({ decision: false, original: 112, alternate: 150, swing: 0, lastChange: 0 });
    expect(review.firstReason).toMatch(/held both bells.*Wild.*three bells/i);
    expect(explainRound(review, 9)).toMatch(/refund.*38.*round 1\b/i);
    expect([original, alternate]).toEqual(snapshot);
  });

  it('separates the first choice, the first payout change, and the later target hit', () => {
    const original = simulate(demoPlan, opening, 100, '');
    const alternate = simulate({ ...demoPlan, hold: 'moon' }, opening, 100, '');
    const review = reviewReplay(original, alternate);
    expect(review.first).toBe(0);
    expect(review.rounds.map(round => round.swing)).toEqual([0, -2, 0, 210, 0]);
    expect(review.rounds.map(round => round.decision)).toEqual([true, false, true, false, false]);
    expect(review.gap).toBe(208);
    expect(explainRound(review, 3)).toMatch(/held.*moons.*round 3.*210/i);
    expect(explainRound(review, 3)).toContain('from 2 chips behind to 208 chips ahead');
    expect(explainRound(review, 4)).toMatch(/208.*round 4/i);
  });

  it('marks a stake decision even on a refund, and reports ties and losses honestly', () => {
    const original = simulate(defaultPlan, opening.slice(0, 2), 50, '');
    const alternate = simulate({ ...defaultPlan, stake: 4 }, original.draws, 50, '');
    const review = reviewReplay(original, alternate);
    expect(review.rounds[0]).toMatchObject({ decision: true, swing: 0, original: 50, alternate: 50 });
    expect(review.firstReason).toMatch(/2 chips.*4 chips/);
    expect(review.gap).toBe(-2);
    expect(explainRound(review, 1)).toMatch(/2 chips behind/);
    const same = reviewReplay(original, original);
    expect(same.first).toBe(-1);
    expect(same.gap).toBe(0);
    expect(same.rounds.every(round => !round.decision)).toBe(true);
    expect(explainRound(same, 0)).not.toMatch(/ahead|behind|round 0/);
  });

  it('marks the decision to stop once and carries the final balance without inventing spins', () => {
    const tape: Draw[] = [['cherries', 'cherries', 'cherries'], ...opening.slice(0, 2)];
    const original = simulate(defaultPlan, tape, 100, '');
    const alternate = simulate({ ...defaultPlan, stopOnWin: true }, tape, 100, '');
    const review = reviewReplay(original, alternate);
    expect(review.first).toBe(0);
    expect(review.firstReason).toMatch(/stopped.*win/i);
    expect(review.rounds.map(round => round.decision)).toEqual([true, false, false]);
    expect(review.rounds.map(round => round.alternate)).toEqual([118, 118, 118]);
    expect(explainRound(review, 2)).toMatch(/stopped.*round 1/i);
    expect(review.gap).toBe(2);
  });

  it('distinguishes the target result from a decision and never invents a target bonus', () => {
    const tape: Draw[] = [opening[0], ['moon', 'moon', 'moon']];
    const original = simulate(defaultPlan, tape, 100, '');
    const alternate = simulate({ ...defaultPlan, goal: 'bell' }, tape, 100, '');
    const review = reviewReplay(original, alternate);
    expect(review).toMatchObject({ first: -1, gap: 0, initial: 1 });
    expect(explainRound(review, 1)).toMatch(/target.*no bonus/i);
  });

  it('tracks a carried hold even if its first payout equals the unheld payout', () => {
    const from: Draw = ['bell', 'moon', 'bell'];
    const original = simulate(defaultPlan, opening, 55, '', from);
    const alternate = simulate({ ...defaultPlan, hold: 'bell', holdFor: 'loop' }, opening, 55, '', from);
    const review = reviewReplay(original, alternate);
    expect(review.rounds[0]).toMatchObject({ decision: true, swing: 0 });
    expect(explainRound(review, 1)).toMatch(/both bells before round 1/);
    expect(review.rounds[1].decision).toBe(false);
  });

  it('explains a lost lead and a later tie without counting a past balance gap as a decision', () => {
    const tape: Draw[] = [opening[0], opening[1], opening[2], opening[1]];
    const original = simulate({ ...defaultPlan, rounds: 4, stake: 3 }, tape, 100, '');
    const alternate = simulate({ ...defaultPlan, rounds: 4, stake: 2, lastStake: 4 }, tape, 100, '');
    const review = reviewReplay(original, alternate);
    expect(review.rounds.map(round => round.gap)).toEqual([0, 1, 1, 0]);
    expect(review.rounds.map(round => round.swing)).toEqual([0, 1, 0, -1]);
    expect(review.gap).toBe(0);
    expect(explainRound(review, 3)).toMatch(/1 chip ahead.*tie/);
  });

  it('does not inspect hidden draws after a manual stop', () => {
    const full = simulate(defaultPlan, opening, 100, '');
    const stopped = { ...full, turns: full.turns.slice(0, 1) };
    const alternate = simulate({ ...defaultPlan, wild: 'any' }, stopped.draws.slice(0, 1), 100, '');
    const review = reviewReplay(stopped, alternate);
    expect(review.rounds).toHaveLength(1);
    expect(review).toMatchObject({ first: 0, initial: 0, gap: 18 });
  });
});
