# Moonloop: Same luck. Different words

From the repository root, run `npm ci` and `npm run dev`, then open the URL Astro prints. No account, paid service or API key is required. Play chips have no cash value. A new tab or refresh starts with 100.

## GitHub Pages

Use **Settings → Pages → Source → GitHub Actions**. Once the repo is public, run **Actions → Verify Moonloop → Run workflow** on `main`, with **Publish the static demo** checked. Ordinary pushes and merges never publish a site. The deployment job requires a public repository and uploads only `dist/`.

For a local rehearsal on macOS or Linux, use `PUBLIC_PAGES_BASE=/moonloop/ npm run build`, followed by `PUBLIC_PAGES_BASE=/moonloop/ npm run preview`. Open `/moonloop/` on the preview server. The workflow derives the base path from the repository name. For a root site or custom domain, change that path to `/`.

This build skips both model discovery and the hosted endpoint. The English rule engine, browser-supported speech input, all three machines, simulations, Journal and What if? work entirely without an API key. Speech recognition may use the browser vendor’s service. Do not add any API key to a Pages build. For free-form interpretation use the local server or a server deployment of the same-origin API.

## OpenRouter free demo

Add `OPENROUTER_API_KEY` to the ignored `.env.local` file beside `package.json`. Reload the game and look for **Mission Control** beneath the prompt. Open **? → Mission Control · Privacy and processing** to check which service is active. Both `npm run dev` and `npm run preview` use that project file, not credentials from another project or a global shell profile. For Vercel, configure the same secret in the project’s server environment and redeploy. Never put it in a `PUBLIC_` variable. Static files alone cannot serve the API.

The browser checks `/api/moonloop` without making an inference call. In Mission Control, each newly submitted strategy, including a typed or spoken replay rule, goes to the configured model. The local preview is only a hint. It cannot take over if the model fails or asks for clarification. Confirming a plan, playing it again, opening the built-in replay, controlling playback and spinning do not require another call. **? → Use offline rules only** selects manual mode. OpenRouter and the free model provider receive the text or voice transcript and, if present, the last visible reels, goal, spin count and base stake. They receive neither microphone audio nor hidden draws. The browser’s speech recognition provider may process audio separately.

The server hardcodes `openrouter/free`, with prompt, completion and request price ceilings of zero. There is no paid model fallback or automatic retry. Before accepting a reply, Moonloop also checks that the selected model ends in `:free`, `usage.cost` is zero, and `usage.is_byok` is false. Missing or inconsistent billing data blocks the result. This second check verifies the provider’s receipt after inference; the free router and zero price limits are the pre-request controls.

Requests are limited to 300 characters and a 2 KiB envelope, with a 12-request/minute burst guard per server instance, not a distributed quota. A timeout, malformed reply or rate limit cannot start a spin. Simple validated plans start immediately. Use **Try a prompt** if the free service is busy.

## Optional local language model

When no OpenRouter key is configured, the localhost preview can use Qwen3 4B locally. The browser checks for `qwen3:4b-instruct-2507-q4_K_M` on the loopback Ollama API at port 11434. The model is stored in Ollama's cache, not in this repo. No login service is required. If Ollama isn't running, start it in a separate terminal:

```sh
OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 ollama serve
```

On a new machine install Ollama and run `ollama pull qwen3:4b-instruct-2507-q4_K_M` once. Reload the page or use **? → Check for AI**. Public origins and standalone HTML do not probe the visitor’s local Ollama server. Do not expose Ollama to the public internet.

- Try “Could we keep that seven right where it is and give the other two wheels another four goes?” after a loop. Qwen gets one request on submission, never on a keystroke or spin. It sees the text or transcript and, when available, the last visible symbols, base stake, goal and number of spins. It cannot access future draws or write game state.
- Mission Control checks the proposed plan against supported rules and explicit instructions. Funded plans start immediately unless they span multiple spins and combine at least three actions (powers, release, stopping or stake changes). For those, use **Confirm**, say “yes”, or edit to discard the proposal. Requests that cannot be validated still need clarification. Replay and journal requests never spend chips.

## The first three prompts

1. “Play 5 rounds at 2 chips.” This is the editable starting prompt, with all powers off. Tap **Hold → Hold the first pair** to add a rule. For a reproducible walkthrough, open **? → Play a scripted example** instead. That example adds the same rule on Eclipse and never touches the chip balance.
2. “What if I only held moons?” On the scripted loop, the first strategy spends its only hold on cherries. The new one carries two moons from round 3 into round 4. Select round 4 in the comparison to see the same third moon turn up on both machines.
3. “Play like a jewel thief for four spins. Bet 2, then 4 after a hold.” Watch the sky change and check the interpreted rules. Open **Journal** to see which powers fired.

Other experiments: “Chase stars under the northern lights”, “Play three quick spins with no powers”, “Nudge if you can. Save my wild for the last two rounds”, “Play like a gentleman”, “Make it rain”. Use **Try a prompt** for editable starters.

## Reading a What if? replay

The top line compares **final balances**. The two cabinets show **balances after the selected round**. For each spin, net equals payout minus stake. An exact pair refunds the stake, so it cannot change either balance.

- The replay opens on the largest change in the balance gap. **Jump to first difference** selects the earliest different decision, which can precede any change in payout. If the plans act alike, there is no jump button.
- Mint diamonds mark changes in actions, holds, stakes or stopping. A lead carried over from an earlier spin is not a new decision. The round explanation connects a later payoff to held symbols or identifies when an unchanged gap last moved.
- Read the solid gold line as Original and the dashed mint line as What if. Drag the chart, use its arrow keys, or select a numbered round. After an early stop, the stopped balance stays flat. The replay never draws beyond the rounds you played.
- In the scripted example the replay trails by 2 chips after round 2. Its net result in round 4 is +208 versus −2, a swing of 210. The final gap is 208, not 210. This is evidence about those draws only.

## What ships now

Try “Play 7 turns, 2 coins to start and then double the coins each bet, hold any moon or butterfly until the end.” The seven stakes are 2, 4, 8, 16, 32, 64 and 128, regardless of previous payouts. The full plan needs 254 play chips. If you have fewer, refill explicitly or edit the plan. No spin starts automatically on refill. The first two qualifying symbols lock in arrival order, left to right for simultaneous matches. Butterfly is another name for moth. A moon and a moth held together rule out triples until released.

- Three weighted machines, three reels, eight illustrated symbols and three skies. “Run once” means one spin. “Play for 7 rounds - 1 coin each - hold only when you see a seven” reserves Hold for the 7 symbol. A fresh loop defaults to five spins. A what-if prompt edits the previous plan instead. Use whole chips within your starting balance, e.g. “25 rounds at 2 chips” or “run once at 15 chips”. A browser resource guard allows up to 10,000 spins per loop.
- The **Powers** row shows all three powers. Type, say or tap a rule. You can select two or all three together, with at most one activation per spin. A check means selected, a glow means active and a dashed outline means used. Tapping a power during a loop pauses play to explain it. A target alone never enables Hold. Style presets may select powers; a post-hold stake implies “hold the first pair” if no hold is specified.
- **Hold a symbol:** “When you see a 7, hold it” and **Hold → Until the end → 7** both keep the first 7 on its original reel through the final spin. A second 7 locks too. One reel always remains free, even after a triple. A new loop starts unlocked.
- **Limit a hold:** “Hold a 7 for two spins” locks the first match for two subsequent spins, not a two-spin game. “Hold the first pair” and **Hold → Pair only → 7** wait for a pair and default to one subsequent spin. A hold cannot start on the last spin.
- **Keep a pair:** “10 rounds, 1 chip each, once you see a pair hold it until the end of the turn” keeps the first matching pair on its original reels through spin ten, even after a triple.
- **Release and repeat:** “Run 10 times. Hold pairs until a triple.” Lock a matching pair, pay the triple, then spin all three reels and look for the next pair without resetting the round count. The Hold picker offers the same rule. A post-hold stake still applies only once. A triple created with Nudge or Wild also releases the hold.
- **Stop at a win:** “Play one coin until the first win” stops on the first spin paying more than its own stake. A pair is a refund, not a win. With no explicit count, the maximum is based on starting chips and any spending cap. Only completed spins affect the balance. “1 copy” is treated as one chip without a second prompt.
- **Nudge** moves the unmatched reel one step forward only if that makes a triple. Two bells and a moon work because a bell follows the moon. **Wild** replaces any unmatched symbol to make a triple, even cherries next to two bells. Each can fire once. Neither can change a locked symbol. A named single-symbol hold takes priority over other powers; otherwise the order is Nudge → Wild → pair hold.
- A pair returns the stake. A triple pays according to the machine and symbol. The target is a challenge, not a payout bonus. A post-hold stake applies only on the spin after the first lock, not every spin with a locked reel. A final-round stake takes precedence. Normally the starting balance must cover the full plan. A rule based on live funds checks the balance before each bet instead.
- **Cumulative stakes:** “Play 8 rounds at 1 chip. Double each bet until I have staked 90 chips, then switch to 1.” The first six bets total 63. The next 64 would make 127, so the last two stakes are 1 and 1. Total: 65. Refunds and wins do not reset this count. A switch threshold changes the stake; a separate hard spending cap still applies to the whole plan.
- **Available funds:** “Double each bet. If I can’t afford the next bet, switch to 1 chip for the rest.” Each payout counts toward the next available balance. A bet exactly equal to the balance is affordable. If the fallback itself is unaffordable, the loop stops without charging another stake.
- **Remaining balance:** “Play 8 turns at 1 coin. Double each bet unless there are <10 coins left, then use 1 each time. Hold any moon until the end.” The balance is checked after payouts and before each bet. At 10 the rule has not fired. At 9 it switches to 1 for the rest of the loop, even after a win. If a 64-chip stake is due with 37 left, the loop stops: 37 is not below 10. Add “or I can’t afford the next bet” to switch to 1 in that case too.
- **Both:** “Double each bet until I have staked 90 chips or I can’t afford the next bet, then switch to 1.” The first trigger wins and the lower stake persists for the rest of the loop, even after a win. Choose a positive whole fallback no larger than the first stake. The Journal records why the switch happened.
- Fresh loops use independent weighted draws, indexed by spin and reel. An unused draw behind a held symbol is **not** recycled. Replays start with the original machine, balance and same draws and never write to the live balance. They illustrate one outcome, not evidence of a predictive edge.
- Type and press Enter or tap the mic and say one instruction in English. The final transcript submits automatically. While playing, use “pause”, “resume” or “stop”. Recognition requires a supporting browser on localhost or HTTPS, and microphone permission. The browser may send speech to its recognition provider. Use keyboard dictation or text if unavailable. Chimes start enabled after a gesture. Tap the speaker to mute. For short spoken replies, enable **? → Speak actions and results aloud** where supported. The game does not store recordings, prompts or chip history between visits.
- Moonloop validates instructions before drawing. Without either AI provider, only the bounded English grammar is available. Unknown or contradictory instructions do not start a loop automatically.

## Odds & payouts

Tap the machine name or say **“Show the paytable”**. Browse the profiles and choose **Switch to** to change machines without spinning. “Play 4 rounds on Serenity” chooses a machine and plays. Eclipse is the initial machine. Opening the table pauses an active loop; switching requires a fresh plan.

**Exact chances per unmodified spin.** Three alike pay the listed multiple of the stake, including the stake. Exactly two alike in any positions return 1×. All different pay 0×. The three columns of outcomes are mutually exclusive. Return to player (RTP) is a theoretical long-run average, not the probability of winning or a promise for any session.

| Machine | Volatility | Win (triple) | Refund (pair) | Loss | Top prize (777) | Base RTP |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Serenity | Low | 5.3626% | 44.3922% | 50.2452% | 100× | 96% |
| Eclipse | Medium | 3.0952% | 39.5544% | 57.3504% | 250× | 96% |
| Supernova | High | 2.3932% | 37.5804% | 60.0264% | 1,000× | 96% |

Each cell is **one reel / exact pair / triple / triple payout** for the named symbol.

| Symbol | Serenity | Eclipse | Supernova |
| --- | ---: | ---: | ---: |
| Cherries | 34% / 22.8888% / 3.9304% / 8× | 25% / 14.0625% / 1.5625% / 10× | 20% / 9.6000% / 0.8000% / 10× |
| Orange | 22% / 11.3256% / 1.0648% / 10× | 20% / 9.6000% / 0.8000% / 15× | 17% / 7.1961% / 0.4913% / 15× |
| Bell | 13% / 4.4109% / 0.2197% / 15× | 15% / 5.7375% / 0.3375% / 20× | 16% / 6.4512% / 0.4096% / 16× |
| Star | 9% / 2.2113% / 0.0729% / 30× | 13% / 4.4109% / 0.2197% / 36× | 15% / 5.7375% / 0.3375% / 30× |
| Moth | 7% / 1.3671% / 0.0343% / 40× | 10% / 2.7000% / 0.1000% / 50× | 13% / 4.4109% / 0.2197% / 55× |
| Moon | 6% / 1.0152% / 0.0216% / 56× | 8% / 1.7664% / 0.0512% / 105× | 10% / 2.7000% / 0.1000% / 80× |
| Diamond | 5% / 0.7125% / 0.0125% / 65× | 6% / 1.0152% / 0.0216% / 144× | 7% / 1.3671% / 0.0343% / 160× |
| Seven | 4% / 0.4608% / 0.0064% / 100× | 3% / 0.2619% / 0.0027% / 250× | 2% / 0.1176% / 0.0008% / 1,000× |

Each reel independently samples the same 100-stop distribution. `crypto.getRandomValues` supplies bytes; the sampler discards 200–255 and maps 0–199 modulo 100, giving every stop two equally likely byte values. The weights never adapt to stakes, past wins or losses. For a symbol with `w` stops, the triple occupies `w³` and the exact pair occupies `3 × w² × (100 − w)` of the 1,000,000 possible stop combinations. Sum the pair counts plus each triple count times its multiplier: 960,000 chips returned per million one-chip combinations on each machine. Nudge uses the symbol order in the guide, not stop frequencies.

**With powers:** a completed triple still pays its full multiplier. Holds, Nudge and Wild can dramatically increase returns, even above 100%. This is a play-chip game, not a calibrated real-money economy. **Odds & payouts → Test strategy → Simulate 10,000 loops** runs the current plan independently 10,000 times on each machine, using the same random stop indices across machines. It respects the continuation board, stake changes, powers and early stopping. “Test my strategy” opens this view by voice or text. It does not use any actual future spins, call a model or change the balance. Percent ahead, target hit rate, average net chips and total payout / total stake are estimates; rare events can shift results substantially.

## Testing plan

Run `npm test -- tests/moonloop` during development. Use `MOONLOOP_TEST_MODEL=1 npm test` to include live local Qwen checks. OpenRouter tests use mocked requests and do not consume quota. CI runs `npm test` and `npm run build` without a model. Test a rule across many inputs and draw sequences, not a separate special case for every possible sentence.

| Boundary | Check | Pass condition |
| --- | --- | --- |
| Paytable | Enumerate the 512 ordered symbol triples on each machine, weighted by actual stop counts, for each target. | Counts match the published figures, base returns are exactly 96%, and payout variance rises from Serenity to Supernova. |
| Simulation | Feed deterministic stop indices to 10,000 loops per profile with locks, stake changes and a stop condition. | All profiles use their own payout schedule with identical starting conditions; no mutation of the live board or plan. |
| Interpretation | Vary clause order, case, punctuation, spoken numbers and symbol selection. | Equivalent requests compile to equal plans. Distinguish a count, a stake, a duration and a symbol even when all use the same number. |
| Clarification | Insert unsupported clauses before, within and after known commands. Reverse conflicting instructions. Try incomplete commands and invalid limits. | No executable plan; keep the original request and any prior plan intact. In the browser, no draw, chip debit or journal replacement. |
| Execution | Cross eight target symbols with all 512 three-reel opening boards. Follow each through ten deterministic draws with competing powers. | Locks stay on their original reels, never change under Wild/Nudge, grow to at most two, and leave one reel free. Test explicit durations separately. |
| Accounting | Vary rounds, stake and hold type. Check each prefix of a run. | Total stakes never exceed the quoted maximum. Each balance equals previous balance minus stake plus prize. Future draws cannot change earlier decisions. |
| Replay | Repeat identical draws, alter hidden slots, then change the policy. | Identical decisions for equivalent inputs. No changes to original draws, plan, chip balance or lock state. |

**Browser release check:** use a fresh desktop page and a narrow phone view. In a test fixture only, use seven draws with an unrelated pair on round 1, a 7 in the middle on round 2, a 7 on the right on round 4, then nonmatching symbols behind both locks. Type, speak and tap the same plan. After settlement the lock counts must be `0, 1, 1, 2, 2, 2, 2`. Pause and resume after the first lock. Verify the held reels never animate, the journal matches the board, and a one-spin replay diverges without charging chips. Start a fresh loop and check there are no old locks. Check a real microphone, permission denial and the unsupported-browser fallback separately from simulated transcripts.

**When a new failure appears:** save the shortest failing prompt, its intended plan and the raw draw sequence. Add a test for the broken property, show it fails before the change, then run the full matrix again. A passing final score alone is not evidence that each instruction was followed.
