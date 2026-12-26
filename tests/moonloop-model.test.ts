import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultPlan, opening, simulate, startingLocks } from '../src/components/moonloop/game';
import { interpret } from '../src/components/moonloop/instructions';
import { askModel, decodeIntent, localModelAvailable, model, modelRequest, needsConfirmation, readStrategy, validateDecision } from '../src/components/moonloop/ollama';

const previous = simulate({ ...defaultPlan, rounds: 1, stake: 1 }, [opening[4]], 100, 'PRIVATE PRIOR COMMAND');

afterEach(() => vi.unstubAllGlobals());

describe('Moonloop model contract', () => {
  it('sends only the submitted text and the public part of the last turn', () => {
    const payload = modelRequest('Five more', previous);
    expect(payload.model).toBe(model);
    expect(JSON.parse(payload.messages[1].content)).toEqual({
      previous: { reels: opening[4], spinsPlayed: 1, stake: 1, goal: 'moon' }, request: 'Five more',
    });
    expect(JSON.stringify(payload)).not.toContain('PRIVATE PRIOR COMMAND');
  });

  it('allows an unfamiliar paraphrase to reach a bounded game plan', () => {
    const literal = interpret('Give the other wheels another four goes. Keep that lucky seven.');
    expect(literal).toHaveProperty('reason', 'unknown');
    const result = validateDecision('Give the other wheels another four goes. Keep that lucky seven.', false, decodeIntent({ action: 'continue', rounds: 4, hold: 'seven' }, previous));
    expect(result.action).toBe('continue');
    if (result.action !== 'continue') throw new Error('Missing continuation');
    expect(result.result.plan).toMatchObject({ rounds: 4, stake: 1, holdSingle: true, holdFor: 'loop' });
    expect(startingLocks(result.result.plan, result.result.from)).toEqual([0]);
  });

  it('blocks a conflicting model answer rather than running the preview or turning a replay into a paid spin', () => {
    const wrong = decodeIntent({ action: 'play', rounds: 7, stake: 9, wild: 'any' });
    const exact = 'play for 7 rounds - 1 coin each - hold ONLY when you see a "seven"';
    expect(validateDecision(exact, false, wrong).action).toBe('clarify');
    expect(validateDecision(exact, false, decodeIntent({ action: 'play', rounds: 7, stake: 1, hold: 'seven' }))).toMatchObject({ result: { plan: { stake: 1, hold: 'seven', wild: 'off' } } });
    expect(validateDecision('Hold moons', true, wrong).action).toBe('clarify');
    expect(validateDecision('something different', true, wrong).action).toBe('clarify');
    expect(validateDecision('play 4 rounds, play 8 rounds', false, wrong).action).toBe('clarify');
    expect(validateDecision('spin 99 times', false, wrong).action).toBe('clarify');
    expect(validateDecision('spin 10001 times', false, wrong).action).toBe('clarify');
  });

  it('calls the configured model once for every strategy, even if the preview understands it', async () => {
    const client = vi.fn()
      .mockResolvedValueOnce(Response.json({ intent: { action: 'play', rounds: 1 } }))
      .mockResolvedValueOnce(Response.json({ intent: { action: 'replay', hold: 'moon' } }))
      .mockResolvedValueOnce(Response.json({ intent: { action: 'clarify', question: 'Which one?' } }))
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', client);
    const request = { source: 'openrouter' as const, signal: new AbortController().signal, text: 'Run once' };
    expect(await readStrategy(request)).toMatchObject({ action: 'play', result: { plan: { rounds: 1 } } });
    expect(await readStrategy({ ...request, previous, text: 'What if I held moons?', replayRule: 'I held moons' })).toMatchObject({ action: 'replay' });
    expect(await readStrategy(request)).toEqual({ action: 'clarify', question: 'Which one?' });
    expect(await readStrategy(request)).toMatchObject({ action: 'clarify', question: expect.stringContaining('limit') });
    await expect(readStrategy(request)).rejects.toThrow('offline');
    expect(client).toHaveBeenCalledTimes(5);
    expect(client.mock.calls.map(([url, options]) => [url, JSON.parse(options.body).request])).toEqual([
      ['/api/moonloop', 'Run once'], ['/api/moonloop', 'What if I held moons?'], ['/api/moonloop', 'Run once'], ['/api/moonloop', 'Run once'], ['/api/moonloop', 'Run once'],
    ]);
  });

  it('asks for review only for complicated, multi-step model plans', () => {
    expect(needsConfirmation({ ...defaultPlan, rounds: 25, stake: 11 })).toBe(false);
    expect(needsConfirmation({ ...defaultPlan, hold: 'any', releaseOnTriple: true })).toBe(false);
    expect(needsConfirmation({ ...defaultPlan, hold: 'seven', nudge: 'any', lastStake: 4 })).toBe(true);
    expect(needsConfirmation({ ...defaultPlan, rounds: 1, hold: 'seven', nudge: 'any', lastStake: 4 })).toBe(false);
    expect(decodeIntent({ action: 'play', rounds: 30, stake: 15, hold: 'any', holdFor: 14 })).toMatchObject({ result: { plan: { rounds: 30, stake: 15, holdFor: 14 } } });
    expect(decodeIntent({ action: 'play', stake: 2, stopOnWin: true }, undefined, 'serenity', 39)).toMatchObject({ result: { plan: { rounds: 19 } } });
  });

  it('rejects illegal values, invented controls, or incomplete actions before execution', () => {
    for (const bad of [null, [], 'play', {}, { action: 'continue' }, { action: 'bet' }, { action: 'play' },
      ...[{ rounds: 0 }, { rounds: 10001 }, { stake: 1.2 }, { stake: '5' }, { lastStake: -12 }, { hold: 'lemon' },
        { releaseOnTriple: 'yes', hold: 'any' }, { releaseOnTriple: true, hold: 'off' },
        { holdFor: 3 }, { holdFor: 0, hold: 'star' }, { goal: 'seven', balance: 400 }, { draws: opening },
        { nudge: 'all' }, { wild: 'all' }, { speed: 'hyper' }, { rounds: 7, stake: 3, cap: 10 },
        { hold: 'off', heldStake: 4 }, { stake: 1, question: 'Guess?' }].map(fields => ({ action: 'play', ...fields })),
    ]) expect(decodeIntent(bad).action).toBe('clarify');
  });

  it('preserves hold duration, pair conditions, and replay context independently', () => {
    expect(decodeIntent({ action: 'play', hold: 'moth', pairOnly: true, holdFor: 2, rounds: 8 })).toMatchObject({
      result: { plan: { hold: 'moth', holdSingle: false, holdFor: 2, rounds: 8 } },
    });
    expect(decodeIntent({ action: 'replay', wild: 'last' }, previous)).toMatchObject({ action: 'replay', result: { plan: { rounds: 1, stake: 1, wild: 'last' } } });
    expect(decodeIntent({ action: 'replay', wild: 'last' }).action).toBe('clarify');
    expect(decodeIntent({ action: 'journal' }, previous).action).toBe('journal');
  });

  it('never probes an unrelated visitor’s computer on a public page or a local file', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const hostname of ['www.barnir.co', '', 'localhost.example.org', '192.168.1.1']) {
      vi.stubGlobal('location', { hostname });
      expect(await localModelAvailable()).toBe(false);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses one cancellable local request and rejects a truncated reply', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ done_reason: 'length', message: { content: '{"action":"play","stake":5}' } }));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    expect((await askModel('test', undefined, controller.signal)).action).toBe('clarify');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:11434/api/chat', expect.objectContaining({ method: 'POST', signal: controller.signal }));
  });

  it('keeps known commands available without a model and never guesses on unknown text', async () => {
    vi.stubGlobal('location', { hostname: 'localhost' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await localModelAvailable()).toBe(false);
    const request = { source: 'offline' as const, signal: new AbortController().signal };
    expect(await readStrategy({ ...request, text: 'run once' })).toMatchObject({ action: 'play', result: { plan: { rounds: 1 } } });
    expect((await readStrategy({ ...request, text: 'Invent a new machine' })).action).toBe('clarify');
  });
});

describe.runIf(process.env.MOONLOOP_TEST_MODEL === '1')('Local Qwen, without the rule fallback', () => {
  it.each([
    ['run once', { action: 'play', result: { plan: { rounds: 1 } } }],
    ['play for 7 rounds - 1 coin each - hold ONLY when you see a "seven"', { action: 'play', result: { plan: { hold: 'seven', holdSingle: true, rounds: 7, stake: 1 } } }],
    ['hold the "seven" and spin 5 more times', { action: 'continue', result: { plan: { rounds: 5, hold: 'seven' } } }],
    ['Could we keep that seven right where it is and give the other two wheels another four goes?', { action: 'continue', result: { plan: { rounds: 4, hold: 'seven' } } }],
    ['I could use a little quiet. Three turns, a chip apiece, make it drizzle and go slow.', { action: 'play', result: { plan: { speed: 'slow', sky: 'rain', rounds: 3, stake: 1 } } }],
    ['Hold lemons for 4 spins', { action: 'clarify' }],
    ['Why did I lose?', { action: 'journal' }],
  ])('interprets %s', async (prompt, expected) => {
    const decision = await askModel(prompt, previous, AbortSignal.timeout(15000));
    expect(decision).toMatchObject(expected);
  }, 16000);
});
