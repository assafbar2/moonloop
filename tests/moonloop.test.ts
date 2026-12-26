import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alternateRule, cost, defaultPlan, demoPlan, demoPrompt, drawReels, opening, simulate, starter, symbols, type Draw, type Plan } from '../src/components/moonloop/game';
import { reviewReplay } from '../src/components/moonloop/replay';
import { abilities, editPower, interpret, quickRules, rules, symbolRule } from '../src/components/moonloop/words';

function read(text: string, base?: Plan) {
  const result = interpret(text, base);
  if ('error' in result) throw new Error(result.error);
  return result.plan;
}

describe('Moonloop instructions', () => {
  it.each(['run once', 'Play just once.', 'Spin once', 'Run a single round', 'One spin', 'Run 1 time'])('plays exactly one spin for “%s”', prompt => {
    const plan = read(prompt);
    expect(plan.rounds).toBe(1);
    expect(simulate(plan, drawReels(plan.rounds), 100, prompt).turns).toHaveLength(1);
  });

  it('distinguishes a loop count from power conditions, stakes and symbols', () => {
    expect(read('Play twice')).toMatchObject({ rounds: 2, stake: 2 });
    expect(read('Use a wild once.')).toMatchObject({ rounds: 5, wild: 'any' });
    expect(read('Play 7 rounds.')).toMatchObject({ rounds: 7, goal: 'moon', hold: 'off' });
    expect(read('Run for seven rounds at seven coins, hold stars.')).toMatchObject({ rounds: 7, stake: 7, hold: 'star', goal: 'moon' });
    expect(read('Play 1 coin each')).toMatchObject({ rounds: 5, stake: 1 });
  });

  it.each([
    'play for 7 rounds - 1 coin each - hold ONLY when you see a "seven"',
    'Play for seven rounds, one coin each, hold only when you see a seven.',
    '7 rounds — 1 coin each – hold only when you see a 7',
  ])('plays all seven rounds and waits for the seven: %s', prompt => {
    const plan = read(prompt);
    expect(plan).toMatchObject({ rounds: 7, stake: 1, hold: 'seven', holdSingle: true, goal: 'moon' });
    expect(cost(plan)).toBe(7);
    const draws: Draw[] = Array.from({ length: 7 }, () => ['bell', 'bell', 'star']);
    draws[1][1] = 'seven';
    draws[3][2] = 'seven';
    const run = simulate(plan, draws, 100, prompt);
    expect(run.turns.map(turn => turn.locked)).toEqual([[], [1], [1], [1, 2], [1, 2], [1, 2], [1, 2]]);
    expect(run.turns[6].reels).toEqual(['bell', 'seven', 'seven']);
  });

  it.each(['when you see a "7" hold it.', 'When you see a seven, hold it!', 'Hold a 7', 'Hold “7”', 'If a seven lands, keep it.', 'Hold sevens'])('binds a single seven to the hold: %s', prompt => {
    expect(read(prompt)).toMatchObject({ hold: 'seven', holdSingle: true, stake: 2, rounds: 5 });
  });

  it('keeps seven-chip amounts separate from the symbol and preserves pair rules', () => {
    expect(read('Play 4 spins at seven chips. Hold the first pair.')).toMatchObject({ stake: 7, goal: 'moon', hold: 'any' });
    expect(read('Bet 7.')).toMatchObject({ stake: 7, goal: 'moon', hold: 'off' });
    expect(read('Bet 7 chips and hold a 7.')).toMatchObject({ stake: 7, hold: 'seven', holdSingle: true });
    expect(read('Hold a pair of sevens.', read('Hold a 7.'))).toMatchObject({ hold: 'seven', holdSingle: false });
  });

  it('applies a clicked rule without losing the stake, weather or other powers', () => {
    const prompt = editPower(`${starter} Make it rain.`, 'hold', symbolRule('hold', 'seven'));
    expect(prompt).toBe('Play 5 rounds at 2 chips. Make it rain. Hold a 7.');
    expect(rules(read(prompt))).toBe('Hold: 7s · to end');
    const withWild = editPower(prompt, 'wild', 'Wild on the last spin');
    const withNudge = editPower(withWild, 'nudge', 'Nudge when possible');
    const updated = editPower(withNudge, 'hold', 'No hold');
    expect(updated).not.toContain('Hold a 7');
    expect(read(updated)).toMatchObject({ rounds: 5, stake: 2, sky: 'rain', hold: 'off', wild: 'last', nudge: 'any' });
  });

  it('round-trips every power option through the same interpreter used for speech', () => {
    for (const ability of abilities) {
      for (const symbol of symbols) {
        const command = symbolRule(ability, symbol);
        const clicked = read(editPower(starter, ability, command));
        expect(clicked[ability]).toBe(symbol);
        expect(clicked).toEqual(read(command));
        if (ability === 'hold') {
          expect(clicked.holdSingle).toBe(true);
          expect(read(symbolRule(ability, symbol, true))).toMatchObject({ hold: symbol, holdSingle: false });
        }
      }
      for (const option of quickRules[ability]) {
        expect(read(editPower(starter, ability, option))[ability]).toBe(option.startsWith('No ') ? 'off' : option.includes('last') ? 'last' : 'any');
      }
    }
  });

  it('reads the editable default and spoken numbers', () => {
    expect(read(starter)).toEqual(defaultPlan);
    expect(read('Play four slow rounds at three chips each. Only hold pairs of moons.')).toMatchObject({ rounds: 4, stake: 3, hold: 'moon', speed: 'slow' });
    expect(read('Chase diamonds for four rounds at two chips. Save the wild for the last spin. Make it rain.')).toMatchObject({ goal: 'diamond', hold: 'off', rounds: 4, stake: 2, wild: 'last', sky: 'rain' });
  });

  it('runs the README examples offline and edits only the requested rule on replay', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const examples = [...readme.matchAll(/^> (.+)$/gm)].map(match => match[1]);
    expect(examples).toHaveLength(5);
    expect(read(examples[0]).rounds).toBe(1);
    expect(read(examples[1])).toMatchObject({ rounds: 7, stake: 1, hold: 'seven', holdSingle: true });
    expect(read(examples[2])).toMatchObject({ rounds: 10, hold: 'any', releaseOnTriple: true });
    const plan = read(examples[3]);
    expect(plan).toMatchObject({
      machine: 'serenity', rounds: 25, speed: 'fast', stake: 1, goal: 'seven', hold: 'any', holdFor: 'loop',
      releaseOnTriple: true, nudge: 'any', wild: 'late', heldStake: 3, lastStake: 5, sky: 'rain',
    });
    expect(cost(plan)).toBe(31);
    expect(read(examples[4], plan)).toEqual({ ...plan, wild: 'off' });
    expect(read('What if I held the first pair until the end?', plan)).toEqual({ ...plan, releaseOnTriple: false });
  });

  it('separates the run length and trigger window', () => {
    expect(read('Play 5 spins. Nudge if you can. Save a wild for the last two spins.')).toMatchObject({ rounds: 5, nudge: 'any', wild: 'late' });
    expect(read('Save the wildcard for the final two rounds.')).toMatchObject({ rounds: 5, wild: 'late' });
    expect(read('Hold only cherries and never use a wild.')).toMatchObject({ hold: 'cherries', wild: 'off' });
    expect(read('No hold. Use a nudge.')).toMatchObject({ hold: 'off', nudge: 'any' });
    expect(read('Never nudge.', { ...defaultPlan, nudge: 'any' })).toMatchObject({ nudge: 'off' });
  });

  it('can vary the stake and respects a total budget', () => {
    expect(cost(read('Three rounds at two chips, double on the final round.'))).toBe(8);
    expect(cost(read('Bet 1, then 4 on the last spin.'))).toBe(8);
    expect(cost(read('Spend no more than 7 chips across 5 rounds.'))).toBe(5);
    expect(cost(read('Spend 4 chips per spin for 3 rounds.'))).toBe(12);
    expect(cost(read('Play 4 rounds at 3 chips. Double after a hold.'))).toBe(15);
    expect(interpret('Play 4 rounds at 3 chips. Double after a hold. Spend at most 14.')).toHaveProperty('error');
  });

  it('translates moods, but lets explicit instructions override them', () => {
    expect(read('Play like a jewel thief for four rounds. Bet 2, then 4 after a hold.')).toMatchObject({
      goal: 'diamond', hold: 'diamond', wild: 'late', rounds: 4, sky: 'rain', stake: 2, heldStake: 4,
    });
    expect(read('Be a dreamer. Make it rain. No powers.')).toMatchObject({ goal: 'star', hold: 'off', wild: 'off', sky: 'rain', speed: 'slow' });
    expect(read('Play it safe. Bet 3.')).toMatchObject({ stake: 3, hold: 'moon', wild: 'last' });
    expect(read('Never use a wild.', { ...defaultPlan, wild: 'any' })).toMatchObject({ wild: 'off' });
    expect(read('Use a wild on stars, but don’t hold pairs.')).toMatchObject({ wild: 'star', hold: 'off' });
    expect(read('What if I only held moons?', { ...defaultPlan, goal: 'bell' })).toMatchObject({ goal: 'bell', hold: 'moon' });
  });

  it('accepts full-chip bets and extended sessions beyond ten', () => {
    expect(read('Eleven spins')).toMatchObject({ rounds: 11 });
    expect(read('Bet eleven chips')).toMatchObject({ stake: 11 });
    expect(read('Play twenty-five rounds. Hold bells for twelve spins.')).toMatchObject({ rounds: 25, holdFor: 12 });
    expect(interpret('Play 3 chips until the first win', { balance: 79 })).toMatchObject({ plan: { rounds: 26, stake: 3 } });
    expect(interpret('Play 1 chip until the first win. Spend at most 22 chips.', { balance: 79 })).toMatchObject({ plan: { rounds: 22 } });
    expect(cost(read('Play 2 rounds at 22 chips. Double on the last spin.'))).toBe(66);
  });

  it.each([
    'Play 0 rounds.', '10001 spins', 'Play 0 chips per spin', 'Bet 9007199254740991 chips',
    'Play 7 rounds - bet -1 coin each', 'Bet - 1 coin', 'Play 7 rounds - 0.5 coin each',
    'Bet -3 chips', 'Bet 4.5 chips', 'Play forever', 'Teleport me to mars', 'Win real money',
    'Play five rounds at five chips each, but don’t spend more than 15.',
    'Double my stake after every loss', 'Hold only on the last spin', 'Spend at most two chips',
  ])('rejects ambiguous or impossible instructions: %s', text => {
    expect(interpret(text)).toHaveProperty('error');
  });
});

describe('Moonloop engine', () => {
  it('releases a symbol after one spin only when the instruction requests that duration', () => {
    const prompt = 'when you see a "7" hold it for one spin.';
    const draws: Draw[] = [['star', 'star', 'bell'], ['bell', 'seven', 'moon'], ['seven', 'bell', 'seven'], ['orange', 'moon', 'seven']];
    const run = simulate(read(prompt), draws, 100, prompt);
    expect(run.plan.rounds).toBe(5);
    expect(run.turns.map(turn => turn.locked)).toEqual([[], [1], [], []]);
    expect(run.turns[1].prize).toBe(0);
    expect(run.turns[2].kept).toEqual([1]);
    expect(run.turns[2].reels).toEqual(['seven', 'seven', 'seven']);
    expect(run.turns[2].prize).toBe(500);
    expect(run.turns[3].reels).toEqual(draws[3]);
    expect(draws[2][1]).toBe('bell');
  });

  it('holds a lone symbol next to a different pair, but waits for a requested pair', () => {
    const draws: Draw[] = [['bell', 'bell', 'seven'], ['seven', 'moon', 'seven'], ['bell', 'star', 'moth']];
    const single = simulate(read('Hold a 7'), draws, 100, '');
    expect(single.turns[0].locked).toEqual([2]);
    expect(single.turns[0].prize).toBe(2);
    const pairs = simulate(read('Only hold pairs of 7s.'), draws, 100, '');
    expect(pairs.turns[0].locked).toEqual([]);
    expect(pairs.turns[1].locked).toEqual([0, 2]);
  });

  it('explains a final-spin match when there is no next spin to hold for', () => {
    const draws: Draw[] = [['moon', 'bell', 'orange'], ['seven', 'moon', 'bell'], ['bell', 'moon', 'star']];
    const run = simulate(read('3 rounds. If you see a star, hold it.'), draws, 100, '');
    expect(run.turns[2].locked).toEqual([]);
    expect(run.turns[2].note).toMatch(/last spin/i);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 100, 10000])('draws exactly %i rows of three valid symbols', rounds => {
    const draws = drawReels(rounds);
    expect(draws).toHaveLength(rounds);
    expect(draws.every(row => row.length === 3 && row.every(symbol => symbols.includes(symbol)))).toBe(true);
  });

  it('shows the difference between a one-step Nudge and a Wild on any pair', () => {
    const draws: Draw[] = [['bell', 'bell', 'cherries'], ['bell', 'bell', 'moon']];
    expect(simulate(read('Nudge'), draws, 100, '').turns.map(turn => turn.action)).toEqual([undefined, 'nudge']);
    expect(simulate(read('Wild'), draws, 100, '').turns.map(turn => turn.action)).toEqual(['wild', undefined]);
    expect(simulate(read('Nudge and wild'), [...draws].reverse(), 100, '').turns.map(turn => turn.action)).toEqual(['nudge', 'wild']);
  });

  it('compares two rules against the same draws without changing the original', () => {
    expect(read(demoPrompt)).toEqual(demoPlan);
    const original = simulate(demoPlan, opening, 100, demoPrompt);
    const rule = alternateRule(original);
    const alternate = simulate(read(rule, original.plan), original.draws, original.start, rule);
    expect(original.turns[0].locked).toEqual([0, 1]);
    expect(original.turns[1].reels).toEqual(['cherries', 'cherries', 'diamond']);
    expect(original.turns[2].locked).toEqual([]);
    expect(original.turns[3].reels).toEqual(['star', 'moth', 'moon']);
    expect(alternate.turns[3].caught).toBe(true);
    expect(alternate.turns[3].prize).toBe(210);
    expect(alternate.turns[4].kept).toEqual([]);
    expect(alternate.turns.at(-1)?.balance).toBe(304);
    expect(original.turns.at(-1)?.balance).toBe(96);
    expect(original).toEqual(simulate(demoPlan, opening, 100, demoPrompt));
    expect(reviewReplay(original, alternate).initial).toBe(3);
  });

  it('executes one power per turn, once per loop, with no change to the underlying draw', () => {
    const draws: Draw[] = Array.from({ length: 5 }, () => ['cherries', 'diamond', 'cherries']);
    const run = simulate(read('Nudge, wild, hold the first pair.'), draws, 100, '');
    expect(run.turns.map(turn => turn.action)).toEqual(['nudge', 'wild', 'hold', undefined, undefined]);
    expect(run.turns[0].prize).toBe(20);
    expect(run.turns[2].locked).toEqual([0, 2]);
    expect(draws[0][1]).toBe('diamond');
  });

  it('reserves the wildcard for the final round and doubles only the last stake', () => {
    const run = simulate(read('3 rounds. No hold. Wild on the last spin. Double on the last spin.'), opening, 12, '');
    expect(run.turns.map(turn => turn.stake)).toEqual([2, 2, 4]);
    expect(run.turns.map(turn => turn.action)).toEqual([undefined, undefined, 'wild']);
    expect(run.turns[2].balance).toBe(426);
  });

  it('stakes extra only on a held spin, and never more than the reserved maximum', () => {
    const plan = read('Play 4 rounds at 2 chips. Double after a hold. Bet 3 on the last round.');
    expect(simulate(plan, opening, 20, '').turns.map(turn => turn.stake)).toEqual([2, 4, 2, 3]);
    const reserved = cost(plan);
    const lastHold = simulate({ ...plan, hold: 'moon' }, opening, 20, '');
    expect(lastHold.turns.map(turn => turn.stake)).toEqual([2, 2, 2, 3]);
    expect(reserved).toBe(11);
  });
});
