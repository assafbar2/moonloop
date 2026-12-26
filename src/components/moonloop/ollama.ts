import { maxRounds, symbols, type Plan, type Run } from './game';
import { interpret, unverifiedClause, type Instructions, type Resolved } from './instructions';
import { instructions } from './protocol.js';
import { machines, type Machine } from './paytable';

export const model = 'qwen3:4b-instruct-2507-q4_K_M';
const server = 'http://127.0.0.1:11434/api';
const powers = ['off', 'any', 'last', 'late', ...symbols] as const;
const options = {
  action: ['play', 'continue', 'replay', 'journal', 'clarify'],
  machine: machines,
  goal: symbols,
  hold: ['off', 'any', 'late', ...symbols],
  pairOnly: [true, false],
  doubleEach: [true, false],
  ifUnaffordable: [true, false],
  stopOnWin: [true, false],
  releaseOnTriple: [true, false],
  nudge: powers,
  wild: powers,
  sky: ['rain', 'aurora', 'dusk'],
  speed: ['slow', 'normal', 'fast'],
  mood: ['careful', 'bold', 'thief', 'dreamer'],
} as const;
const chipLimit = Number.MAX_SAFE_INTEGER;
const limits = { rounds: maxRounds, stake: chipLimit, lastStake: chipLimit, heldStake: chipLimit, cap: chipLimit, switchAtTotal: chipLimit, balanceBelow: chipLimit, fallbackStake: chipLimit };

export function publicInput(prompt: string, previous?: Run) {
  const last = previous?.turns.at(-1);
  const context = previous && last ? { reels: last.reels, stake: previous.plan.stake, spinsPlayed: previous.turns.length, goal: previous.plan.goal } : undefined;
  return { previous: context, request: prompt };
}

export function modelRequest(prompt: string, previous?: Run) {
  return {
    model, stream: false, format: 'json', keep_alive: '10m',
    options: { temperature: 0, num_ctx: 4096, num_predict: 220 },
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: JSON.stringify(publicInput(prompt, previous)) },
    ],
  };
}

type Intent = { [Key in Exclude<keyof typeof options, 'hold'>]?: typeof options[Key][number] } &
  Partial<Record<keyof typeof limits, number>> & { hold?: Plan['hold']; holdFor?: Plan['holdFor']; question?: string };

function valid(value: unknown): value is Intent {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, 'action')) return false;
  return Object.entries(value).every(([key, item]) => {
    if (key === 'question') return typeof item === 'string' && item.trim().length > 0 && item.length <= 160;
    if (key === 'hold' && Array.isArray(item)) return item.length >= 2 && item.length <= symbols.length
      && new Set(item).size === item.length && item.every(symbol => symbols.includes(symbol));
    if (key === 'holdFor') return item === 'loop' || (Number.isInteger(item) && item >= 1 && item <= maxRounds);
    if (Object.hasOwn(options, key)) return (options[key as keyof typeof options] as readonly unknown[]).includes(item);
    if (Object.hasOwn(limits, key)) return Number.isInteger(item) && item >= 1 && item <= limits[key as keyof typeof limits];
    return false;
  });
}

export type Decision = { action: 'play' | 'continue' | 'replay'; result: Resolved } | { action: 'journal' } | { action: 'clarify'; question: string };
export type ModelSource = 'openrouter' | 'local' | 'offline';

export function needsConfirmation(plan: Plan) {
  const actions = [plan.hold !== 'off', plan.releaseOnTriple, plan.wild !== 'off', plan.nudge !== 'off', plan.stopOnWin, plan.heldStake, plan.lastStake, plan.doubleEach, plan.fallbackStake];
  return plan.rounds > 1 && actions.filter(Boolean).length >= 3;
}

export function decodeIntent(value: unknown, previous?: Run, machine?: Machine, balance?: number): Decision {
  const unclear: Decision = { action: 'clarify', question: 'No spin started. Try a rule like “hold pairs until a triple” or tap a power.' };
  if (!valid(value)) return unclear;
  const { action, question, pairOnly, ...fields } = value;
  if (action === 'clarify') return { action, question: question ?? unclear.question };
  if (!action || question) return unclear;
  if (action === 'journal') return { action };
  if (action === 'replay' && !previous) return { action: 'clarify', question: 'Play a loop before asking for a replay.' };
  if (action === 'continue' && !fields.rounds) return { action: 'clarify', question: 'How many more spins would you like?' };
  if (!Object.keys(fields).length || ((pairOnly || fields.holdFor) && (!fields.hold || fields.hold === 'off'))) return unclear;
  const policy: Instructions = { ...fields, more: action === 'continue' };
  if (fields.hold) {
    policy.holdSingle = !pairOnly && (Array.isArray(fields.hold) || !['off', 'any', 'late'].includes(fields.hold));
    policy.holdFor = fields.holdFor ?? (policy.holdSingle ? 'loop' : 1);
  }
  const result = interpret(policy, action === 'replay' && previous ? previous.plan : { previous, machine, balance });
  if ('error' in result) return { action: 'clarify', question: result.error };
  return { action, result };
}

export function validateDecision(rule: string, replay: boolean, prediction: Decision): Decision {
  if (!('result' in prediction)) return prediction;
  if (replay && prediction.action !== 'replay') {
    return { action: 'clarify', question: 'Which rule should I change in the free replay?' };
  }
  const mismatch = unverifiedClause(rule, prediction.result);
  if (mismatch) return { action: 'clarify', question: `I couldn’t verify “${mismatch}”. No spins started. Please rephrase that part.` };
  return prediction;
}

type StrategyRequest = {
  source: ModelSource;
  text: string;
  replayRule?: string;
  previous?: Run;
  machine?: Machine;
  balance?: number;
  signal: AbortSignal;
};

export async function readStrategy({ source, text, replayRule, previous, machine, balance, signal }: StrategyRequest): Promise<Decision> {
  if (source === 'offline') {
    const result = interpret(replayRule ?? text, replayRule && previous ? previous.plan : { previous, machine, balance });
    if ('error' in result) return { action: 'clarify', question: result.error };
    return { action: replayRule ? 'replay' : result.more ? 'continue' : 'play', result };
  }
  const ask = source === 'openrouter' ? askOpenRouter : askModel;
  const prediction = await ask(text, previous, signal, machine, balance);
  return validateDecision(replayRule ?? text, !!replayRule, prediction);
}

export async function localModelAvailable() {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return false;
  try {
    const response = await fetch(`${server}/tags`, { signal: AbortSignal.timeout(1800), redirect: 'error' });
    return response.ok && (await response.json()).models.some((entry: { name: string }) => entry.name.toLowerCase() === model.toLowerCase());
  } catch {
    return false;
  }
}

export async function detectSource(): Promise<ModelSource> {
  if (import.meta.env.PUBLIC_PAGES_BASE || !['http:', 'https:'].includes(location.protocol)) return 'offline';
  const status = await fetch('/api/moonloop', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000) })
    .then(response => response.ok ? response.json() : null).catch(() => null);
  if (status?.enabled === true && status.model === 'openrouter/free') return 'openrouter';
  return await localModelAvailable() ? 'local' : 'offline';
}

export async function askOpenRouter(prompt: string, previous: Run | undefined, signal: AbortSignal, machine?: Machine, balance?: number): Promise<Decision> {
  const response = await fetch('/api/moonloop', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(publicInput(prompt, previous)), signal,
  });
  if (response.status === 429) return { action: 'clarify', question: 'Mission Control has reached its limit. No spins started. Try later or choose offline rules in Help.' };
  if (!response.ok) throw new Error('Free model unavailable');
  return decodeIntent((await response.json()).intent, previous, machine, balance);
}

export async function askModel(prompt: string, previous: Run | undefined, signal: AbortSignal, machine?: Machine, balance?: number): Promise<Decision> {
  const response = await fetch(`${server}/chat`, {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(modelRequest(prompt, previous)), signal,
  });
  if (!response.ok) throw new Error('Local model unavailable');
  const reply = await response.json();
  if (reply.done_reason === 'length' || typeof reply.message?.content !== 'string') return decodeIntent(null);
  return decodeIntent(JSON.parse(reply.message.content), previous, machine, balance);
}
