import type { Draw, SymbolName } from './game';

export const machines = ['serenity', 'eclipse', 'supernova'] as const;
export type Machine = typeof machines[number];
export const defaultMachine: Machine = 'eclipse';

type ReelTable = Record<SymbolName, [weight: number, triple: number]>;

function profile(name: string, volatility: string, table: ReelTable) {
  const stops: SymbolName[] = [];
  let pairs = 0;
  let triples = 0;
  let paid = 0;
  const rows = (Object.keys(table) as SymbolName[]).map(symbol => {
    const [weight, payout] = table[symbol];
    for (let index = 0; index < weight; index++) stops.push(symbol);
    const pair = 3 * weight ** 2 * (100 - weight);
    const triple = weight ** 3;
    pairs += pair;
    triples += triple;
    paid += pair + triple * payout;
    return { symbol, weight, pair, triple, payout };
  });
  if (stops.length !== 100) throw new Error(`Invalid reel weights for ${name}`);
  const outcomes = stops.length ** 3;
  return { name, volatility, table, rows, stops, outcomes, pairs, triples, losses: outcomes - pairs - triples, rtp: paid / outcomes };
}

export const paytables = {
  serenity: profile('Serenity', 'Low', {
    cherries: [34, 8], orange: [22, 10], bell: [13, 15], star: [9, 30],
    moth: [7, 40], moon: [6, 56], diamond: [5, 65], seven: [4, 100],
  }),
  eclipse: profile('Eclipse', 'Medium', {
    cherries: [25, 10], orange: [20, 15], bell: [15, 20], star: [13, 36],
    moth: [10, 50], moon: [8, 105], diamond: [6, 144], seven: [3, 250],
  }),
  supernova: profile('Supernova', 'High', {
    cherries: [20, 10], orange: [17, 15], bell: [16, 16], star: [15, 30],
    moth: [13, 55], moon: [10, 80], diamond: [7, 160], seven: [2, 1000],
  }),
};

export function randomStops(count: number): Uint8Array {
  const stops = new Uint8Array(count);
  let filled = 0;
  while (filled < count) {
    const bytes = crypto.getRandomValues(new Uint8Array(Math.min(65536, Math.ceil((count - filled) * 1.3))));
    for (const byte of bytes) {
      if (byte >= 200) continue;
      stops[filled++] = byte % 100;
      if (filled === count) break;
    }
  }
  return stops;
}

export function drawFromStops(machine: Machine, stops: Uint8Array): Draw[] {
  const strip = paytables[machine].stops;
  const draws: Draw[] = [];
  for (let index = 0; index < stops.length; index += 3) {
    draws.push([strip[stops[index]], strip[stops[index + 1]], strip[stops[index + 2]]]);
  }
  return draws;
}
