import { names, type Run, type Turn } from './game';
import { powerName } from './words';

export function chips(value: number) {
  return `${value.toLocaleString('en-US')} chip${Math.abs(value) === 1 ? '' : 's'}`;
}

export function relative(value: number) {
  return `${chips(Math.abs(value))} ${value > 0 ? 'ahead' : 'behind'}`;
}

function sameSlots(first: number[], second: number[]) {
  return first.length === second.length && first.every(slot => second.includes(slot));
}

function sameHold(first: Turn, second: Turn, field: 'kept' | 'locked') {
  return sameSlots(first[field], second[field]) && first[field].every(slot => first.reels[slot] === second.reels[slot]);
}

function heldSymbols(turn: Turn, slots: number[]) {
  const symbol = turn.reels[slots[0]];
  return slots.length > 1 ? `both ${names[symbol]}` : `the ${symbol} on reel ${slots[0] + 1}`;
}

function choice(turn: Turn) {
  if (turn.action === 'hold') return `held ${heldSymbols(turn, turn.locked)}`;
  if (turn.action) return `used ${powerName[turn.action]} to make three ${names[turn.reels[0]]}${turn.released ? ' and released the hold' : ''}`;
  if (turn.kept.length && !turn.locked.length) return 'released the hold';
  if (turn.kept.length) return `kept ${heldSymbols(turn, turn.kept)}`;
  return 'left all three reels free';
}

function difference(first: Turn, second: Turn, index: number, stopped: boolean) {
  const changes: string[] = [];
  const lockChanged = !sameSlots(first.kept, first.locked) || !sameSlots(second.kept, second.locked);
  if (first.action !== second.action || first.changed !== second.changed || first.released !== second.released
    || (index === 0 && !sameHold(first, second, 'kept')) || (lockChanged && !sameHold(first, second, 'locked'))) {
    changes.push(`You ${choice(first)}. The replay ${choice(second)}.`);
  }
  if (first.stake !== second.stake) changes.push(`You staked ${chips(first.stake)}; the replay staked ${chips(second.stake)}.`);
  if (stopped) changes.push('The replay stopped on its first win. You kept playing.');
  return changes.join(' ');
}

export function reviewReplay(original: Run, alternate: Run) {
  let first = -1;
  let lastChange = -1;
  let gap = 0;
  let biggest = -1;
  let targetChange = -1;
  let largestSwing = 0;
  const rounds = original.turns.map((turn, index) => {
    const other = alternate.turns[index];
    const stopped = index + 1 === alternate.turns.length && alternate.turns.length < original.turns.length;
    const reason = other ? difference(turn, other, index, stopped) : '';
    if (reason && first === -1) first = index;
    if (other && turn.caught !== other.caught && targetChange === -1) targetChange = index;
    const balance = (other ?? alternate.turns.at(-1)!).balance;
    const swing = balance - turn.balance - gap;
    gap = balance - turn.balance;
    if (swing) lastChange = index;
    if (Math.abs(swing) > largestSwing) {
      biggest = index;
      largestSwing = Math.abs(swing);
    }
    return { original: turn.balance, alternate: balance, decision: !!reason, reason, gap, swing, lastChange };
  });
  const initial = [biggest, first, targetChange].find(number => number >= 0) ?? 0;
  return { original, alternate, rounds, gap, first, firstReason: rounds[first]?.reason, initial };
}

export type Replay = ReturnType<typeof reviewReplay>;

function holdEffect(run: Run, index: number) {
  const turn = run.turns[index];
  let start = index;
  while (start > 0 && sameSlots(run.turns[start - 1].kept, turn.kept)) start--;
  const since = start ? `in round ${start}` : 'before round 1';
  return `held ${heldSymbols(turn, turn.kept)} ${since}`;
}

export function explainRound(review: Replay, index: number) {
  const { original, alternate, rounds } = review;
  const { gap, swing, lastChange, reason } = rounds[index];
  const first = original.turns[index];
  const second = alternate.turns[index];
  let detail = index === review.first ? '' : reason;
  if (!second) {
    detail = `The replay stopped after round ${alternate.turns.length}. Only the original spun.`;
  } else if (!detail && !sameHold(first, second, 'kept')) {
    const holds = [];
    if (first.kept.length) holds.push(`You ${holdEffect(original, index)}.`);
    if (second.kept.length) holds.push(`The replay ${holdEffect(alternate, index)}.`);
    const winner = swing > 0 ? second : first;
    if (winner.kept.length && winner.prize > winner.stake && !winner.action) {
      holds.push(`Three ${names[winner.reels[0]]} paid ${chips(winner.prize)}.`);
    }
    detail = holds.join(' ');
  } else if (!detail && first.prize !== second.prize) {
    detail = `Your spin paid ${chips(first.prize)}. The replay paid ${chips(second.prize)}.`;
  } else if (!detail && first.stake !== second.stake) {
    detail = !first.prize ? 'Both lost their stakes.' : 'The payouts matched, but the stakes differed.';
  } else if (!detail && first.caught !== second.caught) {
    detail = `Only the ${first.caught ? 'original' : 'replay'} hit its target. Targets pay no bonus.`;
  } else if (!detail) {
    detail = first.stake === first.prize ? `Both got a ${first.stake}-chip refund.` : 'Same result on both sides.';
  }
  if (swing) {
    const before = gap - swing;
    if (!before) return `${detail} The replay moved ${relative(gap)}.`;
    if (!gap) return `${detail} The replay was ${relative(before)}. Now it’s a tie.`;
    return `${detail} The replay went from ${relative(before)} to ${relative(gap)}.`;
  }
  if (gap) return `${detail} The ${Math.abs(gap)}-chip gap last changed in round ${lastChange + 1}.`;
  return `${detail} The balances are tied.`;
}
