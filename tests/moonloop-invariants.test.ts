import { describe, expect, it } from 'vitest';
import { cost, defaultPlan, simulate, symbols, type Draw, type Plan } from '../src/components/moonloop/game';
import { reviewReplay } from '../src/components/moonloop/replay';
import { editPower, interpret, symbolRule } from '../src/components/moonloop/words';
import { decodeIntent } from '../src/components/moonloop/ollama';

const matrixRounds = 14;

function compile(prompt: string, base: Plan = defaultPlan) {
  const result = interpret(prompt, base);
  if ('error' in result) throw new Error(`${prompt}: ${result.error}`);
  return result.plan;
}

describe('Moonloop command contract', () => {
  it('keeps the first pair through the end of the requested turn, even through a triple', () => {
    const prompt = '10 rounds, 1 chips each, once you see a pair hold it until the end of the turn';
    const plan = compile(prompt);
    expect(plan).toMatchObject({ rounds: 10, stake: 1, hold: 'any', holdFor: 'loop' });
    expect(compile('What if I stopped after the first win?', plan)).toEqual({ ...plan, stopOnWin: true });
    const tape: Draw[] = Array.from({ length: 10 }, () => ['star', 'orange', 'moon']);
    tape[1] = ['bell', 'moon', 'bell'];
    tape[5][1] = 'bell';
    const run = simulate(plan, tape, 100, prompt);
    expect(run.turns).toHaveLength(10);
    expect(run.turns[1].locked).toEqual([0, 2]);
    for (const turn of run.turns.slice(2)) {
      expect(turn.kept).toEqual([0, 2]);
      expect(turn.reels).toEqual(['bell', expect.anything(), 'bell']);
    }
    expect(decodeIntent({ action: 'play', rounds: 10, stake: 1, hold: 'any', holdFor: 'loop' })).toMatchObject({ result: { plan } });
  });

  it('releases a completed pair, pays it and starts searching again without restarting the loop', () => {
    const prompt = 'run 10 times - hold 2 until the end of the turn - and once getting a seres of 3 - release those on hold and continue spinning';
    const plan = compile(prompt);
    expect(plan).toMatchObject({ rounds: 10, hold: 'any', holdFor: 'loop', releaseOnTriple: true, stopOnWin: false });
    const tape: Draw[] = [
      ['bell', 'star', 'bell'], ['orange', 'moon', 'moth'], ['moon', 'bell', 'moon'], ['diamond', 'star', 'moon'],
      ['cherries', 'cherries', 'seven'], ['star', 'moon', 'cherries'], ['orange', 'diamond', 'moon'],
      ['orange', 'bell', 'bell'], ['moon', 'moon', 'orange'], ['seven', 'seven', 'orange'],
    ];
    const run = simulate(plan, tape, 100, prompt);
    expect(run.turns.map(turn => turn.kept)).toEqual([[], [0, 2], [0, 2], [], [], [0, 1], [], [], [1, 2], [1, 2]]);
    expect(run.turns[2]).toMatchObject({ reels: ['bell', 'bell', 'bell'], locked: [], prize: 40, released: true });
    expect(run.turns[3].reels).toEqual(tape[3]);
    expect(run.turns[5]).toMatchObject({ locked: [], prize: 20, released: true });
    expect(run.turns[6].reels).toEqual(tape[6]);
    expect(simulate(compile(`${prompt}. Bet 4 after a hold.`), tape, 100, '').turns.map(turn => turn.stake)).toEqual([2,4,2,2,2,2,2,2,2,2]);
    expect(decodeIntent({ action: 'play', rounds: 10, hold: 'any', releaseOnTriple: true })).toMatchObject({ result: { plan } });
  });

  it.each(['Hold a pair until three of a kind', 'Hold two until a triple', 'Hold pairs. Release them when you get three matches', 'Hold 2. On a triple, unlock both and keep spinning'])('understands the same release policy in “%s”', prompt => {
    expect(compile(prompt)).toMatchObject({ hold: 'any', holdFor: 'loop', releaseOnTriple: true });
  });

  it.each(['Nudge', 'Wild'])('releases on a triple made by %s without restoring that power', power => {
    const plan = compile(`5 rounds. Hold pairs until a triple. ${power} on the last two spins.`);
    const tape: Draw[] = [
      ['bell', 'bell', 'star'], ['moon', 'bell', 'star'], ['seven', 'star', 'diamond'],
      ['star', 'seven', 'moon'], ['bell', 'bell', 'moon'],
    ];
    const run = simulate(plan, tape, 100, '');
    expect(run.turns[3]).toMatchObject({ action: power.toLowerCase(), released: true, locked: [], prize: 40 });
    expect(run.turns[4]).toMatchObject({ kept: [], prize: 2, reels: tape[4] });
  });

  it('releases and re-arms a carried hold for every target, leaving a completed board unlocked', () => {
    for (const target of symbols) {
      const [first, second] = symbols.filter(symbol => symbol !== target);
      const plan = compile(`4 spins. ${symbolRule('hold', target)} until a triple.`);
      const tape: Draw[] = [[first, target, target], [first, second, target], [target, first, second], [second, target, first]];
      const run = simulate(plan, tape, 100, '', [target, first, second]);
      expect(run.turns.map(turn => turn.kept)).toEqual([[0], [], [2], [2, 0]]);
      expect(run.turns.map(turn => !!turn.released)).toEqual([true, false, false, true]);
      expect(simulate(plan, tape, 100, '', [target, target, target]).turns[0].kept).toEqual([]);
    }
  });

  it('accepts a spoken chip correction without another confirmation or trading the stake for the count', () => {
    const prompt = 'play 1 copy until the 1st win and then stop';
    const result = interpret(prompt);
    expect(result).toMatchObject({ plan: { rounds: 100, stake: 1, stopOnWin: true } });
    expect(result).not.toHaveProperty('confirmChip');
    expect(compile('Play one coin until I win')).toEqual(compile(prompt));
    expect(compile('Play 4 rounds, stop after the first win at 1 chip')).toMatchObject({ rounds: 4, stake: 1, stopOnWin: true });
    expect(decodeIntent({ action: 'play', stake: 1, stopOnWin: true })).toMatchObject({ result: { plan: compile(prompt) } });
  });

  it.each(['spin 5 more times', 'spin five more times', '5 more spins', 'five more', 'another five rounds', 'play for 5 additional turns', '5 extra spins'])('treats “%s” as five new draws, not a total', count => {
    const previous = simulate(compile('7 rounds at 1 chip'), [['star', 'seven', 'bell']], 100, '');
    for (const text of [`hold the "seven" and ${count}`, `${count}, hold the 7`]) {
      expect(interpret(text, { previous })).toMatchObject({
        more: true, plan: { rounds: 5, stake: 1, hold: 'seven', holdSingle: true }, from: ['star', 'seven', 'bell'],
      });
    }
  });

  it('separates continuation counts from budgets, amounts and ambiguous instructions', () => {
    expect(interpret('spin once more')).toMatchObject({ more: true, plan: { rounds: 1 } });
    expect(interpret('7 more spins, bet 2 chips each')).toMatchObject({ more: true, plan: { rounds: 7, stake: 2, hold: 'off' } });
    expect(interpret('5 spins, spend no more than 5 chips')).toMatchObject({ more: false, plan: { rounds: 5, stake: 1 } });
    expect(interpret('11 more spins')).toMatchObject({ more: true, plan: { rounds: 11 } });
    for (const text of ['5 more chips', 'spin more times', '0 more spins', 'spin 5 more times and 2 more spins', 'spin 3 more times and teleport']) {
      expect(interpret(text), text).toHaveProperty('error');
    }
  });

  it('does not silently discard an incomplete last clause', () => {
    for (const fragment of ['and', 'hold a', 'hold a pair of', 'hold only when you see', 'bet', 'if you see a 7', 'hold it', 'use a', 'wild on', 'nudge if', 'after a hold']) {
      expect(interpret(`Play 5 rounds and ${fragment}`), fragment).toHaveProperty('error');
    }
    expect(compile('Play three quick spins with no powers')).toMatchObject({ hold: 'off', wild: 'off', nudge: 'off' });
  });

  it('rejects unrecognized text anywhere in an otherwise valid plan, including edits', () => {
    const original = compile('Play 7 rounds at 1 chip. Hold a 7.');
    const unchanged = { ...original };
    for (const unknown of ['hold lemons', 'teleport', 'if the moon is blue', 'halve on every loss', 'stop after a jackpot', 'use a superwild', 'unless I say otherwise', 'multiply by 99']) {
      for (const known of ['play 4 spins', 'bet 2', 'save a wild', 'make it rain']) {
        for (const prompt of [`${unknown} and ${known}`, `${known}, ${unknown}`, `${known} ${unknown} then nudge`]) {
          expect(interpret(prompt, original), prompt).toMatchObject({ reason: 'unknown', error: expect.any(String) });
        }
      }
    }
    expect(original).toEqual(unchanged);
  });

  it('does not resolve contradictory instructions by their order', () => {
    for (const [first, second] of [['run once', 'play twice'], ['bet 2', '3 coins each'], ['hold bells', 'no hold'], ['hold a 7', 'hold stars'], ['fast', 'slow'], ['chase diamonds', 'target stars'], ['no powers', 'use wild']]) {
      for (const prompt of [`${first}, ${second}`, `${second} then ${first}`]) {
        expect(interpret(prompt), prompt).toMatchObject({ reason: 'conflict' });
      }
    }
    expect(compile('Play 4 spins. Bet 2. Bet 2.')).toMatchObject({ rounds: 4, stake: 2 });
  });

  it('produces one policy regardless of clause order, punctuation or input method', () => {
    for (const symbol of symbols) {
      const action = symbolRule('hold', symbol);
      const selected = compile(editPower('Play 7 rounds at 1 chip.', 'hold', action));
      for (const separator of [', ', ' - ', '. ', ' and ']) {
        for (const fields of [[action, 'one coin each', 'seven rounds'], ['7 spins', action, 'bet 1'], ['1 chip per round', 'play seven times', action]]) {
          expect(compile(fields.join(separator).toUpperCase())).toEqual(selected);
        }
      }
    }
  });
});

describe('Moonloop execution invariants', () => {
  it('settles only through the first profitable spin, not a returned stake', () => {
    const prompt = 'play 1 copy until the 1st win and then stop';
    const plan = compile(prompt);
    for (let win = 0; win <= plan.rounds; win++) {
      const tape: Draw[] = Array.from({ length: plan.rounds }, (_, index) => index === win ? ['bell', 'bell', 'bell'] : ['bell', 'bell', 'star']);
      const run = simulate(plan, tape, 100, prompt);
      expect(run.turns).toHaveLength(Math.min(win + 1, plan.rounds));
      expect(run.turns.at(-1)?.balance).toBe(win === plan.rounds ? 100 : 119);
      const alternate = simulate({ ...plan, stopOnWin: false }, tape, 100, '');
      expect(reviewReplay(run, alternate).initial).toBeLessThan(run.turns.length);
      expect(reviewReplay(alternate, run).initial).toBeLessThan(run.turns.length);
    }
  });

  it('counts wins made by powers and stops at an explicit limit when no triple lands', () => {
    const tape: Draw[] = [['moon', 'moon', 'star'], ['bell', 'moth', 'orange'], ['star', 'seven', 'moon']];
    const plan = compile('3 spins at 1 chip. Wild on the first pair. Stop on first win.');
    expect(simulate(plan, tape, 100, '').turns.map(turn => turn.balance)).toEqual([204]);
    expect(simulate(compile('3 spins at 1 chip, no powers, until the first win'), tape, 100, '').turns.map(turn => turn.balance)).toEqual([100, 99, 98]);
  });

  it('locks a visible symbol before the first additional spin, across every symbol and position', () => {
    for (const [index, target] of symbols.entries()) {
      const other = symbols[(index + 1) % symbols.length];
      for (const slot of [0, 1, 2]) {
        const board: Draw = [other, other, other];
        board[slot] = target;
        const previous = simulate(compile('Run once at 1 chip. No powers.'), [board], 100, '');
        const before = structuredClone(previous);
        const prompt = `${symbolRule('hold', target)} and spin 5 more times`;
        const result = interpret(prompt, { previous });
        if ('error' in result) throw new Error(result.error);
        const tape: Draw[] = Array.from({ length: 5 }, () => [other, other, other]);
        const balance = previous.turns[0].balance;
        const run = simulate(result.plan, tape, balance, prompt, result.from);
        expect(run.turns).toHaveLength(5);
        expect(run.turns.map(turn => turn.kept)).toEqual(Array(5).fill([slot]));
        expect(run.turns.every(turn => turn.reels[slot] === target)).toBe(true);
        expect(run.turns.map(turn => turn.stake)).toEqual([1, 1, 1, 1, 1]);
        expect(run.turns.at(-1)?.balance).toBe(balance);
        expect(previous).toEqual(before);
        expect(simulate(result.plan, tape, balance, prompt, run.from)).toEqual(run);
        expect(simulate(compile('No hold', result.plan), tape, balance, '', run.from).turns[0].kept).toEqual([]);
      }
    }
  });

  it('does not carry a board into a fresh loop or invent a missing symbol', () => {
    const previous = simulate(compile('Run once at 1 chip'), [['bell', 'seven', 'seven']], 100, '');
    const tape: Draw[] = [['bell', 'star', 'moon'], ['moon', 'moth', 'star']];
    for (const [text, locks] of [['Hold sevens and play twice', []], ['Hold diamonds and spin twice more', []], ['Hold sevens and spin twice more', [1, 2]]] as const) {
      const result = interpret(text, { previous });
      if ('error' in result) throw new Error(result.error);
      expect(simulate(result.plan, tape, 100, text, result.from).turns[0].kept).toEqual(locks);
    }
  });

  it('uses only the last settled board, respects a changed stake and prices an immediate lock', () => {
    const previous = simulate(compile('3 spins at 1 chip. No powers. Bet 6 on the last spin.'), [['seven', 'moon', 'bell'], ['bell', 'seven', 'star'], ['moon', 'star', 'seven']], 100, '');
    const stopped = { ...previous, turns: previous.turns.slice(0, 2) };
    const text = 'Hold the seven and spin once more at 2 chips. Bet 4 after a hold.';
    const result = interpret(text, { previous: stopped });
    if ('error' in result) throw new Error(result.error);
    expect(result.from).toEqual(['bell', 'seven', 'star']);
    expect(result.plan.stake).toBe(2);
    expect(result.plan.lastStake).toBeUndefined();
    expect(cost(result.plan, result.from)).toBe(4);
    expect(interpret(`${text} Budget 3.`, { previous: stopped })).toHaveProperty('error');
    const run = simulate(result.plan, [['bell', 'star', 'moon']], 98, text, result.from);
    expect(run.turns[0]).toMatchObject({ kept: [1], stake: 4, balance: 94 });
  });

  it('preserves the first two matching reel positions for every symbol and every opening board', () => {
    const draws: Draw[] = [];
    for (const first of symbols) for (const second of symbols) for (const third of symbols) draws.push([first, second, third]);
    for (const target of symbols) {
      const prompt = `Play ${matrixRounds} spins. ${symbolRule('hold', target)}. Nudge when possible. Wild on the last spin.`;
      const plan = compile(prompt);
      for (const [seed, opening] of draws.entries()) {
        const tape = Array.from({ length: matrixRounds }, (_, index) => draws[(seed + index * 87) % draws.length]);
        const { turns } = simulate(plan, tape, 100, prompt);
        const expected = new Set<number>();
        for (const [index, turn] of turns.entries()) {
          const failure = `${target}, opening ${opening}, round ${index + 1}`;
          if (turn.kept.join() !== [...expected].join()) throw new Error(`Lost a lock: ${failure}`);
          if (index < turns.length - 1) {
            tape[index].forEach((symbol, slot) => {
              if (symbol === target && expected.size < 2) expected.add(slot);
            });
          }
          if (turn.locked.join() !== [...expected].join()) throw new Error(`Wrong locks: ${failure}`);
          for (const slot of expected) {
            if (turn.reels[slot] !== target || turn.changed === slot) throw new Error(`Altered held reel: ${failure}`);
          }
        }
      }
    }
  });

  it('respects explicit hold durations without changing loop length or losing the first lock', () => {
    for (let duration = 1; duration < matrixRounds; duration++) {
      const prompt = `${matrixRounds} spins. Hold a 7 for ${duration} spins.`;
      const tape: Draw[] = Array.from({ length: matrixRounds }, () => ['bell', 'star', 'moon']);
      tape[0][0] = 'seven';
      const run = simulate(compile(prompt), tape, 100, prompt);
      expect(run.turns).toHaveLength(matrixRounds);
      expect(run.turns.filter(turn => turn.kept.length)).toHaveLength(duration);
      expect(run.turns.map(turn => turn.reels[0])).toEqual(tape.map((row, index) => index <= duration ? 'seven' : row[0]));
    }
  });

  it('replays from a clean state even when hidden symbols or hold duration change', () => {
    const plan = compile('Play 5 spins at 1 chip. Hold a 7. Bet 4 after a hold.');
    const tape: Draw[] = [['seven', 'bell', 'moon'], ['moon', 'moth', 'star'], ['bell', 'seven', 'orange'], ['star', 'orange', 'diamond'], ['moth', 'moon', 'seven']];
    const original = simulate(plan, tape, 100, '');
    const hidden = structuredClone(tape);
    for (const row of hidden.slice(1)) row[0] = 'diamond';
    expect(simulate(plan, hidden, 100, '').turns).toEqual(original.turns);
    expect(original.turns.map(turn => turn.stake)).toEqual([1, 4, 1, 1, 1]);
    const alternate = simulate(compile('Hold sevens for one spin.', plan), tape, 100, '');
    expect(alternate.turns[2].reels[0]).toBe('bell');
    expect(original.turns[2].reels[0]).toBe('seven');
    expect(simulate(plan, tape, 100, '')).toEqual(original);
  });

  it('never exceeds the quoted cost, edits raw draws, or changes past decisions with future draws', () => {
    const tape: Draw[] = Array.from({ length: matrixRounds }, (_, index) => [symbols[index % symbols.length], 'seven', symbols[(index + 2) % symbols.length]]);
    const snapshot = structuredClone(tape);
    for (let rounds = 1; rounds <= matrixRounds; rounds++) {
      for (const hold of ['No hold', 'Hold a 7', 'Hold a 7 for one spin', 'Hold the first pair']) {
        for (const stake of [1, 3, 10]) {
          const prompt = `${rounds} rounds. Bet ${stake}. ${hold}. Wild on the last spin. ${hold === 'No hold' ? '' : 'Bet 9 after a hold.'}`;
          const plan = compile(prompt);
          const start = cost(plan);
          const run = simulate(plan, tape, start, prompt);
          expect(run.turns).toHaveLength(rounds);
          expect(run.turns.reduce((sum, turn) => sum + turn.stake, 0)).toBeLessThanOrEqual(start);
          let balance = start;
          for (const [index, turn] of run.turns.entries()) {
            expect(turn.stake).toBeLessThanOrEqual(balance);
            balance += turn.prize - turn.stake;
            expect(turn.balance).toBe(balance);
            const prefix = simulate(plan, tape.slice(0, index + 1), start, prompt);
            expect(prefix.turns).toEqual(run.turns.slice(0, index + 1));
          }
          expect(simulate(plan, tape, start, prompt)).toEqual(run);
          expect(tape).toEqual(snapshot);
        }
      }
    }
  });
});
