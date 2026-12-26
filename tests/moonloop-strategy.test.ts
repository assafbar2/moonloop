import { describe, expect, it } from 'vitest';
import { alternateRule, cost, simulate, startingLocks, symbols, type Draw, type Plan } from '../src/components/moonloop/game';
import { interpret } from '../src/components/moonloop/instructions';
import { decodeIntent, validateDecision } from '../src/components/moonloop/ollama';
import { reviewReplay } from '../src/components/moonloop/replay';
import { describePower, rules } from '../src/components/moonloop/words';

const prompt = 'play 7 turns, 2 coins to start and then double the coins each bet, hold any moon or butterfly until the end ';
const stakes = [2, 4, 8, 16, 32, 64, 128];
const tape: Draw[] = [
  ['star', 'star', 'bell'], ['bell', 'moon', 'seven'], ['moth', 'star', 'bell'],
  ['moon', 'star', 'moth'], ['bell', 'bell', 'bell'], ['moth', 'bell', 'moon'], ['star', 'bell', 'star'],
];

function read(text: string, base?: Plan) {
  const result = interpret(text, base);
  if ('error' in result) throw new Error(result.error);
  return result.plan;
}

describe('Multi-symbol holds and per-spin doubling', () => {
  it('validates an eight-turn single-symbol strategy and rejects the flat-stake substitute', () => {
    const text = 'play 8 turns, 2 coins to start and then double the coins each bet, hold any moon until the end';
    const intent = { action: 'play', rounds: 8, stake: 2, doubleEach: true, hold: 'moon', holdFor: 'loop' };
    const decision = validateDecision(text, false, decodeIntent(intent));
    if (decision.action !== 'play') throw new Error('Expected a playable plan');
    const { plan } = decision.result;
    expect(plan).toEqual(read(text));
    expect(cost(plan)).toBe(510);
    const run = simulate(plan, [...tape, ['bell', 'bell', 'bell']], 510, text);
    expect(run.turns.map(turn => turn.stake)).toEqual([2, 4, 8, 16, 32, 64, 128, 256]);
    expect(run.turns[2].locked).toEqual([1]);
    expect(run.turns[7].reels).toEqual(['moon', 'moon', 'bell']);
    expect(validateDecision(text, false, decodeIntent({ ...intent, doubleEach: false })).action).toBe('clarify');
  });

  it('executes the full seven-turn request, including refunds, a mixed hold and the final stake', () => {
    const plan = read(prompt);
    expect(cost(plan)).toBe(254);
    const run = simulate(plan, tape, 254, prompt);
    expect(run.turns.map(turn => turn.stake)).toEqual(stakes);
    expect(run.turns.map(turn => turn.locked)).toEqual([[], [1], [1, 0], [1, 0], [1, 0], [1, 0], [1, 0]]);
    expect(run.turns.slice(2).map(turn => turn.reels)).toEqual(tape.slice(2).map(row => ['moth', 'moon', row[2]]));
    expect(run.turns[2].note).toMatch(/moon.*moth|moth.*moon/);
    expect(run.turns.at(-1)?.balance).toBe(2 + 16 + 64);
    expect(describePower(plan, 'hold')).toMatch(/moons or moths.*end/);
    expect(rules(plan)).toMatch(/doubl/i);
    const replay = simulate(read(alternateRule(run), plan), tape, 254, '');
    expect(replay.turns.map(turn => turn.stake)).toEqual(stakes);
    expect(reviewReplay(run, replay).firstReason).not.toContain('undefined');
  });

  it.each([
    'Seven spins. Start with two chips and double every round. Hold moons or moths.',
    'Keep a moon or a butterfly until the end. Play 7 rounds at 2 chips. Double my stake each spin.',
    'When you see a moon or butterfly, hold it. Start at two coins, double each bet and play seven turns.',
  ])('accepts equivalent spoken and reordered clauses: %s', text => {
    expect(read(text)).toEqual(read(prompt));
  });

  it('takes no more than two matches, left to right, on a fresh or continued board', () => {
    for (const first of symbols) for (const second of symbols) {
      if (first === second) continue;
      const plan = read(`Hold any ${first} or ${second}`);
      const board: Draw = [second, first, second];
      expect(startingLocks(plan, board)).toEqual([0, 1]);
      const run = simulate(plan, [board, ...tape], 100, '');
      for (const turn of run.turns) expect(turn.reels.slice(0, 2)).toEqual([second, first]);
      expect(run.turns[0].locked).toEqual([0, 1]);
    }
  });

  it('keeps doubling independent of wins, caps and flat replay changes', () => {
    const plan = read('4 rounds at 3 coins. Double each turn.');
    const triples: Draw[] = Array.from({ length: 4 }, () => ['bell', 'bell', 'bell']);
    expect(simulate(plan, triples, 45, '').turns.map(turn => turn.stake)).toEqual([3, 6, 12, 24]);
    expect(cost(read('Flat bets', plan))).toBe(12);
    expect(cost(read('Hold stars', plan))).toBe(45);
    expect(interpret('Bet 2. Double each round until the first win.', { balance: 100 })).toMatchObject({ plan: { rounds: 5 } });
    expect(interpret(`${prompt}. Budget of 253 chips.`)).toMatchObject({ reason: 'invalid' });
    expect(interpret(`${prompt}. Budget of 254 chips.`)).toMatchObject({ plan: read(prompt) });
  });

  it.each(['Hold moons or lemons', 'Hold a moon or', 'Hold moons or moths until a triple',
    'Double each bet. Flat bets', 'Double every spin. Bet 3 after a hold', 'Double each turn. 10000 spins'])('rejects ambiguous or unsafe combinations: %s', text => {
    expect(interpret(text)).toHaveProperty('error');
  });

  it('validates both model fields and blocks partial interpretations of recognized clauses', () => {
    const intent = { action: 'play', rounds: 7, stake: 2, doubleEach: true, hold: ['moon', 'moth'] };
    expect(decodeIntent(intent)).toMatchObject({ action: 'play', result: { plan: read(prompt) } });
    for (const patch of [{ hold: ['moon', 'lemon'] }, { hold: ['moon', 'moon'] }, { hold: [] }, { doubleEach: 'true' }, { pairOnly: true }]) {
      expect(decodeIntent({ ...intent, ...patch }).action).toBe('clarify');
    }
    const freeform = `Give it a whirl. ${prompt}`;
    const literal = interpret(freeform);
    expect(literal).toMatchObject({ reason: 'unknown' });
    for (const patch of [{ hold: 'moon' }, { doubleEach: false }, { stake: 1 }, { rounds: 4 }, { holdFor: 1 }]) {
      expect(validateDecision(freeform, false, decodeIntent({ ...intent, ...patch })).action).toBe('clarify');
    }
    expect(validateDecision(freeform, false, decodeIntent(intent)).action).toBe('play');
  });
});
