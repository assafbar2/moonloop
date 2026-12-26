import { checksBalance, cost, simulate, startingBalance, type Draw, type Plan } from './game';
import { drawFromStops, machines, randomStops, type Machine } from './paytable';

export const sessions = 10_000;

export type Sample = {
  completed: number;
  totals: { machine: Machine; ahead: number; goals: number; net: number; staked: number }[];
};

export function* compareMachines(plan: Plan, from?: Draw, balance = startingBalance): Generator<Sample> {
  const totals = machines.map(machine => ({ machine, ahead: 0, goals: 0, net: 0, staked: 0 }));
  const length = plan.rounds * 3;
  const batch = Math.max(1, Math.min(250, Math.floor(3000 / plan.rounds)));
  const start = checksBalance(plan) ? balance : cost(plan, from);
  for (let completed = 0; completed < sessions; completed += batch) {
    const count = Math.min(batch, sessions - completed);
    const stops = randomStops(count * length);
    for (const result of totals) {
      const strategy = { ...plan, machine: result.machine };
      for (let offset = 0; offset < stops.length; offset += length) {
        const draws = drawFromStops(result.machine, stops.subarray(offset, offset + length));
        const loop = simulate(strategy, draws, start, '', from);
        const net = loop.turns.at(-1)!.balance - loop.start;
        result.net += net;
        result.ahead += Number(net > 0);
        result.goals += Number(loop.turns.some(turn => turn.caught));
        for (const turn of loop.turns) result.staked += turn.stake;
      }
    }
    yield { completed: completed + count, totals: totals.map(result => ({ ...result })) };
  }
}
