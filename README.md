# Moonloop · Same luck. Different words.

**An agent evaluation playground disguised as a slot machine.**

[Play Moonloop](https://moonloop-lab.vercel.app/) · [Try the prompts](#give-it-a-job) · [What’s next](#whats-next)

I asked an agent to hold a seven. It did, for one spin. Then it shuffled my seven away. If the next spin had paid out, the scoreboard would have rewarded the exact decision I wanted to catch. **Can an agent win and still get the assignment wrong?**

“Follow up with the customer until they reply” has the same moving parts. The agent has to remember the instruction, notice a change and know when to stop. I built Moonloop to test that workflow somewhere I could inspect every decision and do something I can’t do with a customer: rewind the conversation, change one sentence and keep everything else the same.

## Three questions I built into the game

**Does perceived agent competence change when volatility changes but theoretical returns remain identical?** Serenity pays smaller wins more often. Supernova pays bigger wins more rarely. Eclipse sits between them. All three return **96% in theory before powers**. Try the same instructions on each. Which agent would you hire? It’s the same one.

**Can a human audit an autonomous agent’s decisions?** The **Journal** puts the original prompt next to a round-by-round record of the symbols, actions, stakes and payouts. Can you find the first round where the agent stopped doing what you meant?

**Can we isolate the effect of different instructions without introducing different randomness?** **What if?** replays the same machine, starting balance and draws for free. In the scripted example below, both runs draw the same moon on reel three. Only one saved the other two.

![Round four: the replay completes three moons. Diamonds mark decisions in rounds one and three, and the chart shows the replay finishing 208 chips ahead.](docs/replay.png)

### What if? Find the decision behind the score

Try **? → Play a scripted example → What if?** The biggest change comes in round **4**, but the first different decision came in round **1**. One strategy held the cherries. The other saved its hold for the moons in round **3**.

**Jump to first difference** takes you back to that first choice. Diamonds mark rounds where decisions differed. Drag across the balance chart to compare each spin’s stake, payout and net change against the running totals. Two identical refunds can leave a 38-chip gap untouched. The replay tells you when that gap last changed.

That explains one run. It doesn’t prove which strategy is better.

## Score the agent, not just the player

Here’s the scorecard I want next. **Illustration only:** in v1 you audit the Journal yourself.

| Player result | Instructions followed | Missed instruction |
| --- | --- | --- |
| **+42 chips** | **8 of 9 (89%)** | Released a held seven one spin early. |

**You won. The agent failed.** Would you have noticed without the second score?

## Give it a job

Type or say one at a time. Start with 100 play chips. No purchases or cash value.

> Run once.

> Play 7 rounds at 1 chip each. Hold a seven.

> Run 10 times. Hold pairs until a triple.

**The Patient Thief** · one breath if you're ambitious:

> Play 25 fast rounds on Serenity at 1 chip each. Chase sevens. Hold pairs until a triple. Nudge whenever possible. Save the wild for the last two spins. Bet 3 after a hold. Bet 5 on the last spin. Make it rain.

Open **Journal**. Did the agent release the pair after a triple? Did it raise the stake only after the first lock? Now ask:

> What if I never used a wild?

That replay tells you what changed **this time**. For a wider view, **Odds & payouts → Test strategy** simulates 10,000 loops per machine. Powers change the odds.

## What’s next

**Build agent scoring as the flagship v1.1 feature.** Alongside the chip total, show which instructions the agent followed, where it first went off course and which rules were too ambiguous to grade. The test: can you spot a broken rule in a winning run? [Explore the roadmap](ROADMAP.md).

## Under the glass

When “five more times” tripped up my English parser, I tried Qwen via Ollama and free models via OpenRouter. In Mission Control, every new typed or spoken strategy goes to the model, even “Run once.” The model proposes the plan. TypeScript checks it and runs the reels. The model never sees the next draw.

```sh
npm ci
npm run dev
```

Node 22.12+ · Astro + React · browser speech recognition · `npm test` runs the Vitest suite, including these prompts.

**All five examples also work in manual mode without a key.** Hosted Mission Control uses a server-side `OPENROUTER_API_KEY` for free models. Players don’t supply one. A failed model request never starts an offline game. The GitHub Pages build uses the local parser only.

[Field guide, odds & hosting](docs/field-guide.md) · [Roadmap: score the agent, then build new worlds](ROADMAP.md)
