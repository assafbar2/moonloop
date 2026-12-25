import { instructions, maxRounds, symbolNames } from '../src/components/moonloop/protocol.js';

const endpoint = 'https://openrouter.ai/api/v1/chat/completions';
const router = 'openrouter/free';
const maxBytes = 2048;
const recent = [];

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

function validBoard(board) {
  const symbol = value => typeof value === 'string' && Object.hasOwn(symbolNames, value);
  const positive = value => Number.isSafeInteger(value) && value >= 1;
  return board && Array.isArray(board.reels) && board.reels.length === 3 && board.reels.every(symbol)
    && symbol(board.goal) && positive(board.stake) && positive(board.spinsPlayed) && board.spinsPlayed <= maxRounds;
}

async function readInput(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.byteLength > maxBytes) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, length);
    length += value.byteLength;
  }
  const body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
  if (typeof body?.request !== 'string' || !body.request.trim() || body.request.length > 300) return null;
  const input = { request: body.request.trim() };
  if (body.previous !== undefined) {
    if (!validBoard(body.previous)) return null;
    const { reels, stake, spinsPlayed, goal } = body.previous;
    input.previous = { reels, stake, spinsPlayed, goal };
  }
  return input;
}

export async function moonloop(request, key) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Forbidden' }, 403);
  if (request.method === 'GET') return json({ enabled: !!key, model: router });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!key) return json({ error: 'Not configured' }, 503);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ error: 'JSON required' }, 415);
  if (Number(request.headers.get('content-length')) > maxBytes) return json({ error: 'Too large' }, 413);
  const input = await readInput(request).catch(() => null);
  if (!input) return json({ error: 'Invalid instruction' }, 400);

  const now = Date.now();
  while (recent.length && now - recent[0] >= 60_000) recent.shift();
  if (recent.length >= 12) return json({ error: 'Free request limit reached' }, 429);
  recent.push(now);

  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Moonloop' },
      body: JSON.stringify({
        model: router,
        provider: { max_price: { prompt: 0, completion: 0, request: 0 } },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: JSON.stringify(input) },
        ],
        response_format: { type: 'json_object' },
        reasoning: { enabled: false }, temperature: 0, max_tokens: 1024, stream: false,
      }),
    });
    if (response.status === 429) return json({ error: 'Free request limit reached' }, 429);
    if (!response.ok) return json({ error: 'Free model unavailable' }, 502);
    const data = await response.json();
    if (typeof data.model !== 'string' || !data.model.endsWith(':free') || data.usage?.cost !== 0 || data.usage?.is_byok !== false) {
      return json({ error: 'Could not verify free inference' }, 502);
    }
    const choice = data.choices?.[0];
    if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') return json({ error: 'Incomplete result' }, 502);
    const intent = JSON.parse(choice.message.content);
    if (!intent || !['play', 'continue', 'replay', 'journal', 'clarify'].includes(intent.action)) return json({ error: 'Invalid result' }, 502);
    return json({ intent });
  } catch {
    return json({ error: 'Free model unavailable' }, 502);
  }
}

export default {
  fetch(request) {
    return moonloop(request, process.env.OPENROUTER_API_KEY?.trim());
  },
};
