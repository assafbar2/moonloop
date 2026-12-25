import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultPlan, drawReels, names, simulate, starter, symbols, type Draw } from '../src/components/moonloop/game';
import { interpret, menuCommand } from '../src/components/moonloop/instructions';
import { decodeIntent } from '../src/components/moonloop/ollama';
import { drawFromStops, machines, paytables, randomStops } from '../src/components/moonloop/paytable';
import { compareMachines, sessions } from '../src/components/moonloop/simulation';
import { editPower } from '../src/components/moonloop/words';

afterEach(() => vi.unstubAllGlobals());

const published = {
  serenity: { triples: 53626, pairs: 443922, losses: 502452, top: 100 },
  eclipse: { triples: 30952, pairs: 395544, losses: 573504, top: 250 },
  supernova: { triples: 23932, pairs: 375804, losses: 600264, top: 1000 },
};

describe('Weighted base game', () => {
  it.each(machines)('accounts for every stop combination and goal on %s', machine => {
    const table = paytables[machine];
    const boards = drawFromStops(machine, Uint8Array.from({ length: 300 }, (_, index) => Math.floor(index / 3)));
    const counts = new Map(symbols.map(symbol => [symbol, boards.filter(board => board.every(value => value === symbol)).length]));
    const pairs = new Map(symbols.map(symbol => [symbol, 0]));
    const triples = new Map(pairs);
    let paid = 0;
    let losses = 0;
    for (const first of symbols) for (const second of symbols) for (const third of symbols) {
      const draw: Draw = [first, second, third];
      const ways = counts.get(first)! * counts.get(second)! * counts.get(third)!;
      const pair = draw.find((symbol, index) => draw.indexOf(symbol) !== index);
      const triple = first === second && first === third;
      const award = triple ? table.rows.find(row => row.symbol === first)!.payout : pair ? 1 : 0;
      if (triple) triples.set(first, triples.get(first)! + ways);
      else if (pair) pairs.set(pair, pairs.get(pair)! + ways);
      else losses += ways;
      paid += ways * award;
      for (const goal of symbols) {
        const turn = simulate({ ...defaultPlan, machine, goal, rounds: 1, stake: 7 }, [draw], 100, '').turns[0];
        expect(turn.prize).toBe(award * 7);
        expect(turn.caught).toBe(triple && first === goal);
      }
    }
    for (const row of table.rows) {
      expect(row).toMatchObject({ weight: counts.get(row.symbol), pair: pairs.get(row.symbol), triple: triples.get(row.symbol) });
    }
    expect(table.rows).toHaveLength(8);
    expect(table.stops).toHaveLength(100);
    expect(table).toMatchObject({ outcomes: 1_000_000, rtp: 0.96, losses });
    expect({ triples: table.triples, pairs: table.pairs, losses, top: table.table.seven[1] }).toEqual(published[machine]);
    expect(paid).toBe(960_000);
  });

  it('raises payout variance as volatility rises without changing theoretical return', () => {
    const variances = machines.map(machine => {
      const table = paytables[machine];
      const secondMoment = table.rows.reduce((sum, row) => sum + row.triple * row.payout ** 2, table.pairs) / table.outcomes;
      return secondMoment - table.rtp ** 2;
    });
    expect(variances[0]).toBeLessThan(variances[1]);
    expect(variances[1]).toBeLessThan(variances[2]);
  });

  it('rejects the unmatched byte range, refills and maps each stop twice in a byte cycle', () => {
    let index = 0;
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => {
      expect(bytes.length).toBeLessThanOrEqual(65536);
      for (let offset = 0; offset < bytes.length; offset++) bytes[offset] = (index++ + 200) % 256;
      return bytes;
    } });
    expect([...randomStops(200)]).toEqual(Array.from({ length: 200 }, (_, position) => position % 100));
    expect(randomStops(70_000)).toHaveLength(70_000);
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(97) });
    expect(drawReels(1, 'eclipse')[0]).toEqual(['seven', 'seven', 'seven']);
    expect(drawReels(1, 'supernova')[0]).toEqual(['diamond', 'diamond', 'diamond']);
  });
});

describe('Machine and power selection', () => {
  it('requires a rule rather than a goal to activate a power', () => {
    for (const prompt of [starter, ...symbols.map(symbol => `Chase ${names[symbol]}`)]) {
      expect(interpret(prompt)).toMatchObject({ plan: { hold: 'off', nudge: 'off', wild: 'off' } });
    }
    const hold = editPower(starter, 'hold', 'Hold a 7');
    const two = editPower(hold, 'nudge', 'Nudge when possible');
    expect(interpret(two)).toMatchObject({ plan: { hold: 'seven', nudge: 'any', wild: 'off' } });
    expect(interpret(editPower(two, 'wild', 'Wild on the last spin'))).toMatchObject({ plan: { hold: 'seven', nudge: 'any', wild: 'last' } });
    const optIn = editPower('Play 3 rounds with no powers.', 'wild', 'Wild on the first pair');
    expect(optIn).toBe('Play 3 rounds. No nudge. No hold. Wild on the first pair.');
    expect(interpret(editPower(optIn, 'hold', 'Hold a 7'))).toMatchObject({ plan: { rounds: 3, hold: 'seven', nudge: 'off', wild: 'any' } });
  });

  it.each(machines)('keeps %s consistent across commands, model proposals, continuations and replays', machine => {
    const previous = simulate({ ...defaultPlan, machine }, [['orange', 'moon', 'bell']], 100, '');
    expect(menuCommand(`Switch to ${machine}.`)).toBe(machine);
    expect(menuCommand(`Play ${machine} for 3 spins`)).toBeUndefined();
    expect(interpret(`Play 3 spins on ${machine}`)).toMatchObject({ plan: { rounds: 3, machine } });
    expect(interpret('Run once', { machine })).toMatchObject({ plan: { rounds: 1, machine } });
    expect(interpret('Play 2 more rounds', { previous })).toMatchObject({ plan: { rounds: 2, machine } });
    expect(decodeIntent({ action: 'play', rounds: 3 }, previous, machine)).toMatchObject({ result: { plan: { machine } } });
    expect(decodeIntent({ action: 'play', machine, rounds: 4 })).toMatchObject({ result: { plan: { machine } } });
    expect(interpret('Wild', previous.plan)).toMatchObject({ plan: { machine, wild: 'any' } });
    for (const other of machines.filter(key => key !== machine)) {
      expect(interpret(`Play on ${machine} and ${other}`)).toHaveProperty('error');
      expect(interpret(`Play on ${other}`, previous.plan)).toMatchObject({ reason: 'conflict' });
      expect(decodeIntent({ action: 'replay', machine: other }, previous).action).toBe('clarify');
    }
  });

  it('recognizes read-only menu commands without turning them into plays', () => {
    for (const command of ['odds', 'show the paytable', 'what are the chances?']) expect(menuCommand(command)).toBe('odds');
    expect(menuCommand('Simulate my strategy over 10,000 sessions')).toBe('simulation');
    expect(menuCommand('Show me how my strategy would perform over 10,000 simulated sessions across all three machines')).toBe('simulation');
    expect(decodeIntent({ action: 'play', machine: 'invalid' }).action).toBe('clarify');
  });

  it('simulates 10,000 loops per machine using the actual locks, bets, pay scales and stop rule', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(99) });
    const plan = { ...defaultPlan, goal: 'seven' as const, hold: 'seven' as const, heldStake: 3, stopOnWin: true };
    const from: Draw = ['seven', 'seven', 'moth'];
    const sample = [...compareMachines(plan, from)].at(-1)!;
    expect(sample.completed).toBe(10_000);
    expect(sample.totals).toEqual(machines.map(machine => ({
      machine, ahead: sessions, goals: sessions, net: sessions * 3 * (published[machine].top - 1), staked: 3 * sessions,
    })));
    expect(from).toEqual(['seven', 'seven', 'moth']);
    expect(plan.machine).toBe('eclipse');
  });

  it('counts the last partial simulation batch exactly for longer plans', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(0) });
    const sample = [...compareMachines({ ...defaultPlan, rounds: 23, stake: 2 })].at(-1)!;
    expect(sample.completed).toBe(sessions);
    expect(sample.totals.map(result => result.staked)).toEqual(machines.map(() => sessions * 23 * 2));
  });
});
