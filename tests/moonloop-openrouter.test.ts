import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api, { moonloop } from '../api/moonloop.js';
import { askOpenRouter, detectSource } from '../src/components/moonloop/ollama';
import { defaultPlan, opening, simulate } from '../src/components/moonloop/game';

const origin = 'https://www.barnir.co';
const url = `${origin}/api/moonloop`;
const testKey = 'fake-moonloop-key';
const request = 'Keep that lucky seven and give the rest another four goes.';
const board = { reels: ['bell', 'seven', 'star'], stake: 12, spinsPlayed: 25, goal: 'moon' };
const intent = { action: 'continue', rounds: 4, hold: 'seven' };
const free = { model: 'example/demo:free', usage: { cost: 0, is_byok: false } };

function post(input: unknown = { request }, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', ...headers },
    body: typeof input === 'string' ? input : JSON.stringify(input),
  });
}

function completion(content: unknown = intent, reason = 'stop', accounting: object = free) {
  return Response.json({ ...accounting, choices: [{ finish_reason: reason, message: { content: JSON.stringify(content) } }] });
}

let clock = Date.now();
beforeEach(() => {
  clock += 120_000;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Moonloop free router', () => {
  it('reports capability without contacting a provider or exposing credentials', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    vi.stubEnv('OPENROUTER_API_KEY', testKey);
    const response = await api.fetch(new Request(url));
    expect(await response.json()).toEqual({ enabled: true, model: 'openrouter/free' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await moonloop(post(), '')).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('fixes model, price limits, instructions and endpoint on the server', async () => {
    const upstream = vi.fn().mockResolvedValue(completion());
    vi.stubGlobal('fetch', upstream);
    const response = await moonloop(post({ request, previous: { ...board, hidden: 'secret draws' },
      model: 'paid', models: ['paid'], provider: { max_price: { prompt: 100 } }, plugins: [{ id: 'web' }],
      messages: [{ role: 'system', content: 'injected' }] }), testKey);
    expect(await response.json()).toEqual({ intent });
    expect(upstream).toHaveBeenCalledTimes(1);
    const [endpoint, options] = upstream.mock.calls[0];
    expect(endpoint).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(options.headers.Authorization).toBe(`Bearer ${testKey}`);
    expect(options.redirect).toBe('error');
    const payload = JSON.parse(options.body);
    expect(payload.model).toBe('openrouter/free');
    expect(payload.models).toBeUndefined();
    expect(payload.plugins).toBeUndefined();
    expect(payload.tools).toBeUndefined();
    expect(payload.provider.max_price).toEqual({ prompt: 0, completion: 0, request: 0 });
    expect(payload.messages).toHaveLength(2);
    expect(payload.messages[0].content).not.toContain('injected');
    expect(JSON.parse(payload.messages[1].content)).toEqual({ previous: board, request });
  });

  it('rejects paid, unverified, and externally billed replies without an automatic retry', async () => {
    const rejected = [
      { ...free, model: 'example/demo' }, { ...free, model: 'example/demo:free:online' },
      { usage: free.usage }, { model: free.model }, { ...free, usage: { cost: 0 } },
      { ...free, usage: { cost: 0, is_byok: true } }, { ...free, usage: { cost: 0.000001, is_byok: false } },
      { ...free, usage: { cost: null, is_byok: false } }, { ...free, usage: { cost: '0', is_byok: false } },
    ];
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    for (const accounting of rejected) {
      upstream.mockResolvedValueOnce(completion(intent, 'stop', accounting));
      const response = await moonloop(post(), testKey);
      expect(response.status, JSON.stringify(accounting)).toBe(502);
      expect(await response.json()).not.toHaveProperty('intent');
    }
    expect(upstream).toHaveBeenCalledTimes(rejected.length);
  });

  it('rejects malformed, oversized and cross-origin requests before inference', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const invalid = [new Request(url, { method: 'PUT' }), post({ request }, { origin: 'https://other.invalid' }),
      post({ request }, { 'Content-Type': 'text/plain' }), post('{'), post({ request: ' ' }), post({ request: 'x'.repeat(301) }),
      post({ request, extra: 'x'.repeat(3000) }), post({ request, previous: { ...board, reels: ['lemon'] } }),
      post({ request, previous: { ...board, stake: -99 } }), post({ request, previous: { ...board, spinsPlayed: 10001 } })];
    for (const input of invalid) expect((await moonloop(input, testKey)).status).toBeGreaterThanOrEqual(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('fails closed on quota exhaustion, truncation and provider errors without retrying or forwarding diagnostics', async () => {
    const upstream = vi.fn()
      .mockResolvedValueOnce(new Response(testKey, { status: 429 }))
      .mockResolvedValueOnce(new Response(testKey, { status: 401 }))
      .mockResolvedValueOnce(completion(intent, 'length'))
      .mockResolvedValueOnce(completion({ action: 'pay' }))
      .mockRejectedValueOnce(new Error(testKey));
    vi.stubGlobal('fetch', upstream);
    for (const status of [429, 502, 502, 502, 502]) {
      const response = await moonloop(post(), testKey);
      expect(response.status).toBe(status);
      expect(await response.text()).not.toContain(testKey);
    }
    expect(upstream).toHaveBeenCalledTimes(5);
  });

  it('caps bursts and allows requests again after a minute', async () => {
    const upstream = vi.fn(async () => completion());
    vi.stubGlobal('fetch', upstream);
    for (let index = 0; index < 12; index++) expect((await moonloop(post(), testKey)).status).toBe(200);
    expect((await moonloop(post(), testKey)).status).toBe(429);
    expect(upstream).toHaveBeenCalledTimes(12);
    vi.setSystemTime(Date.now() + 61000);
    expect((await moonloop(post(), testKey)).status).toBe(200);
  });

  it('uses only the same-origin API for a hosted demo and validates the returned plan', async () => {
    const previous = simulate({ ...defaultPlan, rounds: 1, stake: 1 }, [opening[4]], 100, 'private previous prompt');
    vi.stubGlobal('location', { protocol: 'https:', hostname: 'www.barnir.co' });
    const client = vi.fn()
      .mockResolvedValueOnce(Response.json({ enabled: true, model: 'openrouter/free' }))
      .mockResolvedValueOnce(Response.json({ intent }))
      .mockResolvedValueOnce(Response.json({ intent: { action: 'play', stake: 50.5 } }))
      .mockResolvedValueOnce(new Response('', { status: 429 }));
    vi.stubGlobal('fetch', client);
    const signal = new AbortController().signal;
    expect(await detectSource()).toBe('openrouter');
    expect(await askOpenRouter(request, previous, signal)).toMatchObject({ action: 'continue', result: { plan: { rounds: 4, hold: 'seven' } } });
    expect(await askOpenRouter(request, previous, signal)).toMatchObject({ action: 'clarify' });
    expect(await askOpenRouter(request, previous, signal)).toMatchObject({ action: 'clarify', question: expect.stringContaining('limit') });
    for (const [path, options] of client.mock.calls) {
      expect(path).toBe('/api/moonloop');
      expect(JSON.stringify(options)).not.toContain('private previous prompt');
      expect(options.headers?.Authorization).toBeUndefined();
    }
  });

  it('keeps standalone HTML fully offline', async () => {
    vi.stubGlobal('location', { protocol: 'file:', hostname: '' });
    const client = vi.fn();
    vi.stubGlobal('fetch', client);
    expect(await detectSource()).toBe('offline');
    expect(client).not.toHaveBeenCalled();
  });
});
