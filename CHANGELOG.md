# Moonloop changelog

## Unreleased

- A rule like “if I have fewer than 10 chips left, switch to 1” now checks the live balance after payouts. The Journal distinguishes reaching that threshold from being unable to cover a bet.
- Mission Control sends each new strategy to the configured model. If a recognized condition is missing from its response, Moonloop asks for clarification instead of silently playing a different plan.
- Hold either of several named symbols and double each bet. Switch to a fixed stake before crossing a cumulative threshold or when the next bet is unaffordable, whichever comes first. The Journal explains the switch.
- What if? now explains the first decision that differed and the round that changed the chip gap most. Compare stakes, payouts and net changes, jump to marked decisions, or scrub the two running balances on the same draws.

## v1.0.0 · 2026-12-25

- Speak, type or tap rules for a play-chip session. The local parser works without a key. Optional Mission Control integrations translate free-form requests into validated plans.
- Hold, release and repeat; use Nudge or Wild; adjust stakes; stop on a win. Sound starts on with the first interaction, and narration is opt-in.
- Inspect the Journal or rerun a different strategy against the original draws with What if?
- Compare Serenity, Eclipse and Supernova with exact base paytables and a 10,000-loop strategy simulation per machine.
- Build a static, keyless demo for GitHub Pages with manual publishing only.
