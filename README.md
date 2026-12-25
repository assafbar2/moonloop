# Moonloop · Same luck. Different words.

**Can an agent win and still get the assignment wrong?**

I like the pause before the reels land. I got tired of pressing Spin. So I gave the machine a job: “When you see a seven, hold it.”

It did. For one spin. Then it shuffled my seven away.

That missing *for how long?* became the project. “Follow up with the customer” has the same problem. Once? Every Tuesday? Until they reply? I'd rather discover the gap with a seven.

I wanted to test how much of a job I could delegate in one sentence, then **check the work independently of the outcome**. Slots gave me a tiny world where I could run the same luck twice.

![Scripted replay, round four: holding the first pair leaves a star, moth and moon. Waiting for a pair of moons produces three moons on the same draw.](docs/replay.png)

## Give it a job

Type or say one at a time. Start with 100 play chips. No purchases or cash value.

> Run once.

> Play 7 rounds at 1 chip each. Hold a seven.

> Run 10 times. Hold pairs until a triple.

**The Patient Thief** · one breath if you're ambitious:

> Play 25 fast rounds on Serenity at 1 chip each. Chase sevens. Hold pairs until a triple. Nudge whenever possible. Save the wild for the last two spins. Bet 3 after a hold. Bet 5 on the last spin. Make it rain.

Open **Journal**. Did the agent release the pair after a triple? Did it raise the stake only after the first lock? Now ask:

> What if I never used a wild?

**What if?** replays the original draws for free. A new spin would change two things: your instructions *and* your luck. I wanted to change just one.

## Why three machines?

I wanted to see whether I'd trust the same agent more if it won more often. Serenity pays smaller wins more frequently. Supernova makes you wait for rarer, bigger ones. Eclipse sits between them. All three have the **same 96% theoretical return before powers**. Open **Odds & payouts → Test strategy** to try your rules across 10,000 loops per machine. Powers change the odds.

## Under the glass

I started with a local English parser. When “five more times” tripped it up, I tried Qwen via Ollama and free models via OpenRouter. Where should the model's job end? For me, at the plan. TypeScript validates it and runs the reels. The model never sees the next draw.

```sh
npm ci
npm run dev
```

Node 22.12+ · Astro + React · browser speech recognition · no key required. Run `npm test` for the Vitest suite.

[Field guide, odds & hosting](docs/field-guide.md) · [Roadmap: score the agent, then build new worlds](ROADMAP.md)
