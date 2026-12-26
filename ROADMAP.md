# Moonloop roadmap

The next thing I want to measure is how often an agent follows the rule **when following it costs the player chips**. That is a much better test than a winning streak. These are ideas, not shipped features.

## What’s next · v1.1

**Build agent scoring as the flagship v1.1 feature.** Keep the chip result and the instruction score separate. A player should be able to inspect the evidence for every mark.

- **Score instructions separately from outcomes.** Give a replay two scores: net chips and rules followed. Test a correct loss next to an accidental win. Mark ambiguous commands as unresolved rather than grading them as failures or successes.
- **Show the first disagreement.** Click a phrase in the Journal to jump to the round that broke it. Include the rule that won a priority conflict and the alternative it blocked.
- **Make a bug report playable.** Export an opt-in, versioned replay with the plan, starting board and draws. Exclude voice recordings, secrets and raw prompts by default. Turn the smallest failing case into a regression test.
- **Compare interpreters.** Run an open set of paraphrases through the local grammar, local Qwen and free hosted routing. Track exact plan agreement, dropped clauses, clarification rate and latency. Keep held-out phrases separate from prompt examples.
- **Exit test:** someone who has never played can identify a broken rule in a winning loop and reproduce it offline.

## 2 · The cabinet workshop

**Player promise:** Describe a room, teach its host one skill, and show a friend exactly what those words changed. Keep the default experience a single input and a relaxing, bounded session. Advanced tools stay behind the prompt or the journal.

### 2A · More moves and better explanations

- Add **Swap** between two reels on ordered paylines, **Freeze** to protect a bonus for a round, **Mirror** to try another policy, and **Rewind** to branch at a chosen decision. Swapping identical-value positions on the current unordered line would do nothing; introduce ordered goals before swapping.
- Support combined conditions, priorities, exclusions and a fallback: “Never hold fruit. If a diamond is one step away, nudge. Otherwise save the wild for the last round.” Show a readable rule card, flag contradictions and ask one clarifying question when needed. Highlight the exact phrase that fired and explain skipped rules.
- Extend Mission Control’s free hosted and local parsing to multi-turn clarification. Translate only into validated rules; never expose future draws to the interpreter. Read the proposed plan back before changing a chip limit.
- **Exit test:** a player can identify the exact instruction responsible for a changed result, including a run in which the revision made things worse or changed nothing.

### 2B · Build another casino with words

- Start with curated room kits: **Midnight Observatory**, **Rainy Tokyo** (neon signs, koi and brushed jazz), **The Sunken Ballroom** (pearls, brass, underwater waltz). Preserve recognizability: a cherry still reads as a cherry at phone size. Give each room its own signature symbol and bonus.
- “Build me a four-reel casino in an abandoned train station. Use tickets as wilds and play soft piano.” Generate a preview from room, symbol, audio and rule components. Let users rename, edit, save and remix the room. Show the rules and payout table before play. Start with controlled combinations, not arbitrary generated code.
- Add four- and five-reel layouts with separate tested scoring rules, a reduced-motion mode and a quiet mode. Allow cosmetic changes during a run; structural changes start a new loop. Only compare runs on compatible, versioned machines.
- **Exit test:** create two distinct rooms from a phone, replay one unchanged from its saved recipe, and reject an invalid combination without losing edits.

### 2C · Skills, characters and shared challenges

- “Remember that as The Patient Thief.” Save a named, editable playbook with constraints, a short description and a replay. Combine skills with an explicit conflict preview; never silently widen the chip budget.
- Give hosts distinct narration and behavior presets, including the Gentleman, Oracle, Accountant, Magpie and Director. Separate the performance from the actual decisions. No personality gets secret knowledge of future symbols.
- Compare up to five prompt variants on one draw sequence. Add a daily challenge with the same starting state and powers for everyone. Commit instructions before revealing draws. Score goal completion and resource efficiency, not money spent.
- Generate optional share links for rooms, skills and replays. Preview what is shared; omit microphone audio and private transcript by default. Version rules and assets so old links replay consistently.
- **Exit test:** two friends opening a shared challenge on different devices see the same draws and can explain why their results differ.

**Out of scope:** real-money betting, chip purchases, cash-out, endless play, paid advantages, and any claim that a prompt predicts randomness. Test whether the first three prompts feel magical before building a marketplace, accounts or social feeds.
