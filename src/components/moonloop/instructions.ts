import { cost, defaultPlan, maxRounds, startingBalance, type Ability, type Draw, type Plan, type Run, type SymbolName } from './game';
import { machines, type Machine } from './paytable';

const machinePattern = new RegExp(`^(?:(?:on|using|switch to|choose|select) )?(?:the )?(${machines.join('|')})(?: machine)?`);
export const noPowers = /\b(?:(?:with )?no (?:abilities|powers|tricks|skills)|without (?:any )?(?:abilities|powers)|just spin)\b/i;

export function menuCommand(text: string) {
  const command = text.toLowerCase().trim().replace(/^please\s+|[.!?]+$/g, '');
  if (/^(?:(?:show|tell)(?: me)? |what are )?(?:(?:the|my) )?(?:odds(?: and payouts)?|pay ?table|chances|payouts)$/.test(command)) return 'odds';
  if (/^(?:simulate|test|compare|show me how)(?: my| this| the)? (?:strategy|plan)(?: would perform)?(?: (?:over |for )?(?:10,?000|ten thousand) (?:simulated )?(?:times|loops|sessions))?(?: across all (?:three |3 )?machines)?$/.test(command)) return 'simulation';
  const match = command.match(machinePattern);
  if (match?.[0] === command) return match[1] as Machine;
}

const aliases: Record<SymbolName, string[]> = {
  cherries: ['cherry', 'cherries', 'berries'], moon: ['moon', 'moons', 'crescent', 'crescents', 'lunar'],
  bell: ['bell', 'bells'], star: ['star', 'stars'], orange: ['orange', 'oranges', 'citrus'],
  moth: ['moth', 'moths', 'butterfly', 'butterflies'], seven: ['seven', 'sevens', '7', '7s'],
  diamond: ['diamond', 'diamonds', 'gem', 'gems', 'jewel', 'jewels'],
};
const symbolsByWord = new Map(Object.entries(aliases).flatMap(([name, words]) => words.map(word => [word, name as SymbolName] as const)));
const numerals = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const totalTrigger = /\b(?:(?:when|once|until|before) (?:i |ive |i have |we |you |youve |weve )?(?:get to|reach|hit|spent|staked|spend|stake)|(?:(?:the )?next bet would (?:push|take) )?(?:(?:total|cumulative) (?:bets|spending|stakes|staked)|spending) (?:would |will )?(?:exceeds?|reaches|reach|go over|goes over|over)|(?:until|over|past|exceed)(?= \d+ (?:chips? )?(?:in total|total|staked))) (\d+)(?: (?:coins?|chips?))?(?: in total| total| staked)?\b/;
const fundsTrigger = /\b(?:(?:i |we |you )?(?:cant|cannot|can not|couldnt) afford(?: (?:the |my )?(?:next )?(?:doubled )?(?:bet|stake|wager|spin|it))?|(?:the )?(?:next )?(?:doubled )?(?:bet|stake|wager) (?:is |becomes )?(?:unaffordable|too (?:large|high)|(?:would )?exceeds? (?:my |the )?balance)|(?:there (?:is|are) |(?:i|we|you) have )?(?:no more|not enough|insufficient) (?:funds?|chips?|coins?)|(?:i |we |you )?run out of (?:funds?|chips?|coins?)|funds run short)\b/;
const fallbackAmount = /\b(?:switch(?: back)? to|drop(?: back)? to|fall back to|go back to|revert to|reduce to) (\d+)(?: (?:coins?|chips?))?\b/;
const balanceTrigger = /\b(?:my |your |the )?(?:remaining )?balance (?:is |drops? |falls? |goes )?(?:below|under|less than) (\d+)(?: (?:chips?|coins?))?\b/;
const remainingCoins = /\b(?:there are |there is |i have |you have )?(?:below|under|less than|fewer than) (\d+) (?:remaining(?: (?:coins?|chips?))?|(?:coins?|chips?) (?:left|remaining)|left)\b/g;

export function findSymbol(text: string) {
  return text.split(/\W+/).map(word => symbolsByWord.get(word)).find(Boolean);
}

type Issue = 'unknown' | 'conflict' | 'invalid';
export type Resolved = { plan: Plan; more: boolean; from?: Draw };
export type Result = Resolved | { reason: Issue; error: string };
type Stake = number | 'double';
export type Instructions = Partial<Omit<Plan, 'stake' | 'lastStake' | 'heldStake'>> & {
  more?: boolean;
  stake?: Stake;
  heldStake?: Stake;
  lastStake?: Stake;
  cap?: number;
  flat?: boolean;
  mood?: 'careful' | 'bold' | 'thief' | 'dreamer';
};

class InstructionError extends Error {
  constructor(readonly reason: Issue, message: string) {
    super(message);
  }
}

function normalize(prompt: string) {
  let text = prompt.toLowerCase().trim().replace(/[’'“”"]/g, '').replace(/\s+/g, ' ');
  if (!text) throw new InstructionError('unknown', 'Tell me how to play, or choose a prompt.');
  if (text.length > 300) throw new InstructionError('invalid', 'Please shorten the prompt to 300 characters.');
  if (/\d[.,]\d|−\s*\d|-\d|(?:^|\b(?:bet|stake|wager|at|risk|spend) )- \d|[$€£]/.test(text)) {
    throw new InstructionError('invalid', 'Use positive whole numbers for spins and play chips.');
  }
  text = text.replace(/\bremaning\b/g, 'remaining').replace(/<\s*(?=\d)/g, ' below ')
    .replace(/\b(unless|if|when|once|until)\s*(?:\.{2,}|…)/g, '$1 ');
  text = text.replace(/ [–—-] |[,;.!?]+/g, ' ; ').replace(/([a-z])-([a-z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
  text = text.replace(/\b(?:run|play|spin|roll)(?: it)?(?: just| only)? (once|twice)( more)?\b/g, (_, count, more) => `${count === 'once' ? 1 : 2}${more ?? ''} spins`);
  text = text.replace(/\b(?:a )?single (round|spin|turn|roll)\b/g, '1 $1');
  text = text.replace(/\b(\w+ty)(?: (one|two|three|four|five|six|seven|eight|nine))?\b/g, (original, word, units) => {
    const position = tens.indexOf(word);
    return position < 0 ? original : String(20 + position * 10 + (units ? numerals.indexOf(units) : 0));
  });
  return text.replace(/\b\w+\b/g, word => numerals.includes(word) ? String(numerals.indexOf(word)) : word)
    .replace(remainingCoins, 'balance below $1');
}

function parse(prompt: string): Instructions {
  let rest = normalize(prompt).replace(/\b(\d+) (?:copy|copies)\b/g, '$1 chips');
  const fields: Instructions = {};
  let hasCommand = false;

  function take(pattern: RegExp) {
    const match = rest.match(pattern);
    if (!match || match.index !== 0 || (rest.length > match[0].length && rest[match[0].length] !== ' ')) return null;
    rest = rest.slice(match[0].length).trimStart();
    return match;
  }

  function set<Key extends keyof Instructions>(key: Key, value: Instructions[Key]) {
    if (fields[key] !== undefined && fields[key] !== value) {
      const label = key.startsWith('hold') ? 'hold' : key === 'rounds' || key === 'more' ? 'round count' : key;
      throw new InstructionError('conflict', `I found two different ${label} rules. Which one should I use?`);
    }
    fields[key] = value;
    hasCommand = true;
  }

  function unknown(fragment = rest): never {
    const excerpt = fragment.split(' ;')[0].slice(0, 50);
    throw new InstructionError('unknown', `I don’t understand “${excerpt || prompt.slice(0, 40)}”. Rephrase that part before I play.`);
  }

  function symbol() {
    const word = rest.split(' ', 1)[0];
    const name = symbolsByWord.get(word);
    if (name) rest = rest.slice(word.length).trimStart();
    return name;
  }

  function readTarget() {
    const pair = take(/^(?:the |an? )?(?:first |matching )?(?:pairs?|2|both)(?: of)?/);
    const article = take(/^(?:the first|any|all|an?|the|every|each|first|single)\b/);
    take(/^(?:lucky|red)(?= 7\b)/);
    const target = symbol();
    if (!target && (article || pair?.[0].endsWith(' of'))) {
      if (rest && !rest.startsWith(';')) unknown();
      throw new InstructionError('unknown', 'Which symbol do you mean? Try “hold a 7” or “hold the first pair”.');
    }
    if (!target || !take(/^or/)) return { target, pair: !!pair };
    const targets = new Set<SymbolName>([target]);
    do {
      take(/^(?:any|an?|the)\b/);
      const next = symbol();
      if (!next) throw new InstructionError('invalid', 'Name a symbol after “or”, for example “hold moons or butterflies”.');
      targets.add(next);
    } while (take(/^or/));
    return { target: targets.size > 1 ? [...targets] : target, pair: !!pair };
  }

  function setHold(target: SymbolName | SymbolName[] | undefined, pair: boolean) {
    const single = !!target && !pair;
    let duration: Plan['holdFor'] = single ? 'loop' : 1;
    const timed = take(/^(?:for|through) (?:only |just )?(?:the )?(?:next )?(\d+|a|next) (?:spins?|rounds?|turns?)(?: only)?/);
    if (timed) duration = /^\d+$/.test(timed[1]) ? Number(timed[1]) : 1;
    else if (tripleCondition(true)) {
      set('releaseOnTriple', true);
      duration = 'loop';
    }
    else if (take(/^(?:(?:for|through|until|till|to) (?:the )?(?:rest of (?:the |this |my )?(?:loop|game|rounds|spins|turn|run|session)|end(?: of (?:the |this |my )?(?:game|loop|turn|run|session))?|whole (?:loop|game|turn|run)|remaining (?:rounds|spins)|last (?:spin|round))|all (?:game|loop)|permanently)/)) duration = 'loop';
    if (duration !== 'loop' && (duration < 1 || duration > maxRounds)) throw new InstructionError('invalid', `Hold for 1–${maxRounds} spins or until the end.`);
    set('hold', target ?? 'any');
    set('holdSingle', single);
    set('holdFor', duration);
  }

  function tripleCondition(until = false) {
    const source = rest;
    const trigger = take(until ? /^(?:until|till)/ : /^(?:once|when|whenever|if|after|on|as soon as)/);
    if (!trigger) return false;
    take(/^(?:(?:you|i|we) )?(?:seeing|see|getting|get|hitting|hit|landing|land|making|make|there is|theres)/);
    if (take(/^(?:(?:a|the|your|our|my|all) )?(?:triples?|(?:series|seres|set|row) of 3|3 (?:of a kind|in a row|matching symbols|matches|match|alike|identical symbols)|3)(?: (?:appears|lands|forms))?/)) return true;
    rest = source;
    return false;
  }

  function release() {
    const source = rest;
    const conditionFirst = tripleCondition();
    if (conditionFirst) {
      take(/^;/);
      take(/^then/);
    }
    if (!take(/^(?:release|unlock|unhold|unfreeze|let go of|drop|clear)(?: (?:the |both |all |my )?(?:held reels|held symbols|locks?|holds?|pair|reels|symbols|those on hold|them|those|both|it|everything|all))?/)) {
      rest = source;
      return false;
    }
    if (!conditionFirst && !tripleCondition() && !fields.releaseOnTriple) unknown(source);
    set('releaseOnTriple', true);
    return true;
  }

  function power() {
    const source = rest;
    if (take(/^(?:when|whenever|if|once|as soon as)(?: you see| you get| you land| there is| theres)?/)) {
      const { target, pair } = readTarget();
      take(/^(?:appears?|lands?|shows? up|comes? up|hits?)/);
      take(/^;/);
      take(/^then/);
      if ((!target && !pair) || !take(/^(?:hold|keep|lock|freeze)(?: it| them| that| those)?/)) unknown(source);
      setHold(target, pair);
      return true;
    }
    take(/^only/);
    const disabled = take(/^(?:no|never|dont|do not|without|skip|avoid|disable)/);
    take(/^(?:used?|saved?|reserved?)(?: my| a| the)?/);
    const action = take(/^(holding|holds?|held|keep|kept|lock|freeze|hang on to|nudges?|nudging|bump|wild(?:s|cards?)?)/);
    if (!action) {
      rest = source;
      return false;
    }
    const ability: Ability = action[1].startsWith('wild') ? 'wild' : /^(nudg|bump)/.test(action[1]) ? 'nudge' : 'hold';
    if (disabled || take(/^off/)) {
      take(/^(?:any |a )?pairs?/);
      set(ability, 'off');
      return true;
    }
    if (take(/^(?:once|when possible|if you can|whenever possible|at the first opportunity)/)) {
      set(ability, 'any');
      return true;
    }
    const timing = take(/^(?:(?:on|for|in|until) )?(?:the )?(?:last|final) (?:([0-9]+) )?(?:rounds?|spins?|turns?)/) ?? take(/^(?:at|until|for) the end/);
    if (timing) {
      const size = Number(timing[1] ?? 1);
      if (size !== 1 && size !== 2) unknown(source);
      if (ability === 'hold' && size === 1) throw new InstructionError('invalid', 'A hold needs another round. Try “hold in the last two rounds.”');
      set(ability, size === 2 ? 'late' : 'last');
      return true;
    }
    const qualifier = take(/^(?:only )?(?:when you see|whenever you see|if you see|when you get|when there is|only|on|for|if you get|when|if)/);
    const { target, pair } = readTarget();
    if (!target && !pair && qualifier) unknown(source);
    if (ability === 'hold') setHold(target, pair);
    else if (Array.isArray(target)) throw new InstructionError('invalid', 'Only Hold can watch for more than one symbol.');
    else set(ability, target ?? 'any');
    return true;
  }

  function amounts() {
    const hasTrigger = fields.switchAtTotal !== undefined || fields.balanceBelow !== undefined || fields.ifUnaffordable;
    if (hasTrigger && take(/^(?:at|in) which (?:case|time)/)) return true;
    const beforeTrigger = rest;
    const threshold = take(totalTrigger) ?? (take(/^(?:if|unless|when|once|or|until)\b/) && take(totalTrigger));
    if (threshold) {
      set('switchAtTotal', Number(threshold[1]));
      return true;
    }
    const remaining = take(balanceTrigger);
    if (remaining) {
      set('balanceBelow', Number(remaining[1]));
      return true;
    }
    if (rest !== beforeTrigger && take(fundsTrigger)) {
      set('ifUnaffordable', true);
      return true;
    }
    rest = beforeTrigger;
    const fallback = take(fallbackAmount) ?? (hasTrigger
      ? take(/^(?:you |i |we )?(?:use|bet|stake|play) (\d+)(?: (?:coins?|chips?))?/) : null);
    if (fallback) {
      set('fallbackStake', Number(fallback[1]));
      take(/^(?:each time|(?:per|every|each) (?:spin|turn|bet|round)|each|for the rest(?: of the (?:turn|run|loop))?|until the end)/);
      return true;
    }
    const limit = take(/^up to (\d+) (?:rounds?|spins?|turns?|rolls?)/);
    if (limit) {
      set('rounds', Number(limit[1]));
      return true;
    }
    const additional = take(/^(?:(?:play|run|spin|roll|do|continue) )?(?:for )?(?:(\d+) (?:more|additional|extra)|another (\d+))(?: (?:(slow|fast|quick) )?(?:spins?|rounds?|times?|turns?|rolls?))?/);
    if (additional) {
      set('rounds', Number(additional[1] ?? additional[2]));
      set('more', true);
      if (additional[3]) set('speed', additional[3] === 'slow' ? 'slow' : 'fast');
      return true;
    }
    const rounds = take(/^(?:(?:play|run|spin|roll) )?(?:(?:for|across) )?(\d+) (?:(slow|fast|quick) )?(?:rounds?|spins?|turns?|times?|rolls?)/)
      ?? take(/^(?:play|run|spin|roll)(?: for)? (\d+)\b(?! (?:chips?|coins?|credits?|each|per)\b)/);
    if (rounds) {
      set('rounds', Number(rounds[1]));
      set('more', false);
      if (rounds[2]) set('speed', rounds[2] === 'slow' ? 'slow' : 'fast');
      return true;
    }
    const initial = take(/^(?:(?:start(?:ing)?|begin(?:ning)?) (?:with|at)|(?:initial|starting|first) (?:bet|stake)(?: of)?) (\d+)(?: (?:coins?|chips?|credits?))?/)
      ?? take(/^(?:(?:bet|stake|at|with) )?(\d+)(?: (?:coins?|chips?|credits?))? (?:to start|to begin|initially|on the first (?:spin|round|turn|bet))/);
    if (initial) {
      set('stake', Number(initial[1]));
      return true;
    }
    if (take(/^(?:double|doubling)(?: (?:my |the |your )?(?:chips?|coins?|bet|stake|wager|amount|it))?(?: on| for| after| with)? (?:each|every) (?:subsequent |new )?(?:spin|round|turn|bet|wager|time)/)) {
      set('doubleEach', true);
      return true;
    }
    const special = take(/^(?:(?:bet|stake|use|wager) )?(\d+|double)(?: chips?| coins?| my bet| my stake)? (?:on|in|for|after|with|when|if) (?:the |a |you |i |we )?((?:last|final) (?:spin|round)|hold|a pair is held|pair is held)/);
    if (special) {
      set(/^(last|final)/.test(special[2]) ? 'lastStake' : 'heldStake', special[1] === 'double' ? 'double' : Number(special[1]));
      return true;
    }
    const cap = take(/^(?:(?:dont |do not |never )?(?:spend|risk)(?: (?:no )?more than| at most)?|budget(?: of)?|cap(?: at)?|up to|no more than|at most|under|max(?:imum)?(?: of)?) (\d+)\b(?!(?: (?:chips?|coins?))? (?:per|each|a)\b)(?: (?:chips?|coins?))?(?: total)?/)
      ?? take(/^(\d+) (?:chips?|coins?) (?:total|max|in total)/);
    if (cap) {
      set('cap', Number(cap[1]) - Number(cap[0].startsWith('under')));
      return true;
    }
    const stake = take(/^(?:(?:bet|stake|wager|at|betting|for|spend|risk|with) )?(\d+)(?: (?:chips?|coins?|credits?))? (?:each|(?:per|a|every) (?:spin|round|turn))/)
      ?? take(/^(?:(?:bet|stake|wager|at|betting|for|with) )?(\d+) (?:chips?|coins?|credits?)/)
      ?? take(/^(?:with a )?(?:bet|stake|wager|at|betting)(?: of)? (\d+)(?: (?:coins?|chips?|credits?))?/);
    if (stake) set('stake', Number(stake[1]));
    else if (take(/^double (?:my |the )?(?:stake|bet)/)) set('stake', 'double');
    else if (take(/^(?:flat|even|equal) (?:bets?|stakes?)/)) set('flat', true);
    else return false;
    return true;
  }

  function setting() {
    const machine = take(machinePattern);
    if (machine) set('machine', machine[1] as Machine);
    else if (take(/^(?:make it )?(?:rain|rainy|raining|drizzle|storm)/)) set('sky', 'rain');
    else if (take(/^(?:(?:under|with) (?:the )?)?(?:aurora|northern lights)/)) set('sky', 'aurora');
    else if (take(/^(?:at )?(?:dusk|sunset|twilight)/)) set('sky', 'dusk');
    else if (take(/^(?:slow down|slowly|slow|relaxing|relaxed|relax|calm|gentle)/)) set('speed', 'slow');
    else if (take(/^(?:fast|quickly|quick|speed up|turbo)/)) set('speed', 'fast');
    else if (take(/^normal speed/)) set('speed', 'normal');
    else {
      const mood = take(/^(?:(?:be|like) )?(?:a |an |it )?(cautious|careful|safe|timid|gentleman|patient|bold|daring|reckless|magpie|jewel thief|dreamy|dreamer)(?: explorer)?/);
      if (!mood) return false;
      set('mood', /magpie|thief/.test(mood[1]) ? 'thief' : /dream/.test(mood[1]) ? 'dreamer' : /bold|daring|reckless/.test(mood[1]) ? 'bold' : 'careful');
    }
    return true;
  }

  take(/^(?:what if |replay |compare )?(?:i had|i|what if|replay|compare)/);
  while (rest) {
    if (take(/^(?:;|please|can you|could you|would you|also)/)) continue;
    if (hasCommand && take(/^(?:and|then|but)/)) {
      if (!rest || rest === ';') unknown(prompt);
      continue;
    }
    if (take(/^(?:(?:stop(?:ped)?|quit|end(?:ed)?)(?: playing| spinning)? (?:on|at|after|when|once|as soon as)|until|till) (?:(?:the |my |our |a )?(?:first |1st )?win|(?:i|we|you) (?:win|won))(?: (?:; )?(?:and )?(?:then )?stop)?/)) {
      set('stopOnWin', true);
      continue;
    }
    if (amounts() || setting() || release()) continue;
    if (fields.releaseOnTriple && take(/^(?:continue|keep) (?:spinning|playing|going)(?: (?:all (?:3 )?reels|as normal))?/)) {
      set('stopOnWin', false);
      continue;
    }
    if (take(noPowers)) {
      set('hold', 'off');
      set('wild', 'off');
      set('nudge', 'off');
      continue;
    }
    if (power()) continue;
    if (take(/^(?:play|spin|run|start|roll|again|new loop)/)) {
      hasCommand = true;
      continue;
    }
    const source = rest;
    const goal = take(/^(?:catch|chase|hunt(?: for)?|aim for|target|collect|go for|focus on|match|find|want|seek)(?: 3| the)?/);
    const target = goal || !hasCommand ? symbol() : undefined;
    if (!target) unknown(source);
    set('goal', target);
  }
  if (!hasCommand) unknown(prompt);
  return fields;
}

const moods: Record<NonNullable<Instructions['mood']>, Partial<Plan>> = {
  careful: { speed: 'slow', stake: 1, wild: 'last' },
  bold: { speed: 'fast', nudge: 'any', wild: 'any', sky: 'aurora' },
  thief: { goal: 'diamond', hold: 'diamond', wild: 'late', sky: 'rain' },
  dreamer: { speed: 'slow', goal: 'star', hold: 'star', sky: 'aurora' },
};

function resolve(fields: Instructions, base: Plan, from?: Draw, balance = startingBalance) {
  const { mood, cap, stake, heldStake, lastStake, flat, ...policy } = fields;
  const plan = { ...base, ...(mood ? moods[mood] : {}) };
  if (mood === 'careful') plan.hold = policy.goal ?? plan.goal;
  if (policy.hold || mood) {
    plan.holdSingle = false;
    plan.holdFor = 1;
    plan.releaseOnTriple = false;
  }
  if (flat || stake !== undefined || policy.doubleEach !== undefined || policy.switchAtTotal !== undefined || policy.balanceBelow !== undefined || policy.ifUnaffordable !== undefined) {
    delete plan.switchAtTotal;
    delete plan.balanceBelow;
    delete plan.ifUnaffordable;
    delete plan.fallbackStake;
  }
  Object.assign(plan, policy);
  if (Array.isArray(plan.hold) && (!plan.holdSingle || plan.releaseOnTriple)) {
    throw new InstructionError('conflict', 'Two different held symbols cannot form a triple. Hold either symbol on sight, or choose one symbol for a pair.');
  }
  if (plan.releaseOnTriple) {
    if (plan.hold === 'off') throw new InstructionError('conflict', 'What should I hold until a triple? Try “hold pairs until a triple”.');
    if (typeof policy.holdFor === 'number' && policy.holdFor > 1) throw new InstructionError('conflict', 'Should I release after a fixed number of spins or on a triple?');
    plan.holdFor = 'loop';
  }
  if (!Number.isSafeInteger(plan.rounds) || plan.rounds < 1 || plan.rounds > maxRounds) throw new InstructionError('invalid', `Choose between 1 and ${maxRounds} rounds per loop.`);
  if (flat && (policy.doubleEach || heldStake !== undefined || lastStake !== undefined)) throw new InstructionError('conflict', 'Do you want flat stakes or a special stake?');
  if (stake !== undefined || flat || policy.doubleEach) {
    delete plan.lastStake;
    delete plan.heldStake;
    plan.doubleEach = policy.doubleEach ?? false;
  }
  if (stake !== undefined) plan.stake = stake === 'double' ? plan.stake * 2 : stake;
  if (heldStake !== undefined) {
    if (!policy.hold && plan.hold === 'off') plan.hold = 'any';
    plan.heldStake = heldStake === 'double' ? plan.stake * 2 : heldStake;
  }
  if (lastStake !== undefined) plan.lastStake = lastStake === 'double' ? plan.stake * 2 : lastStake;
  if (plan.doubleEach && (plan.heldStake !== undefined || plan.lastStake !== undefined)) {
    throw new InstructionError('conflict', 'Choose doubling every spin or a special stake after a hold or on the last spin.');
  }
  const hasTrigger = plan.switchAtTotal !== undefined || plan.balanceBelow !== undefined || !!plan.ifUnaffordable;
  if (hasTrigger !== (plan.fallbackStake !== undefined) || (hasTrigger && !plan.doubleEach)) {
    throw new InstructionError('conflict', 'For a fallback, tell me when to stop doubling and how many chips to use afterward.');
  }
  if (plan.fallbackStake !== undefined && plan.fallbackStake > plan.stake) {
    throw new InstructionError('invalid', 'Choose a fallback no larger than the starting stake.');
  }
  if (plan.heldStake && plan.hold === 'off') throw new InstructionError('conflict', 'A bet after a hold needs an active hold rule.');
  if ([plan.stake, plan.lastStake ?? 1, plan.heldStake ?? 1, cap ?? 1, plan.switchAtTotal ?? 1, plan.balanceBelow ?? 1, plan.fallbackStake ?? 1].some(amount => !Number.isSafeInteger(amount) || amount < 1)) {
    throw new InstructionError('invalid', 'Choose a positive whole number of play chips.');
  }
  if (policy.stopOnWin && policy.rounds === undefined && base === defaultPlan) {
    const budget = Math.min(balance, cap ?? balance);
    if (plan.doubleEach) {
      plan.rounds = 1;
      while (plan.rounds < maxRounds && cost({ ...plan, rounds: plan.rounds + 1 }) <= budget) plan.rounds++;
    } else {
      const extra = cost({ ...plan, rounds: 2 }) - 2 * plan.stake;
      plan.rounds = Math.max(1, Math.min(maxRounds, Math.floor((budget - extra) / plan.stake)));
    }
  }
  if (plan.doubleEach && !Number.isSafeInteger(cost(plan))) throw new InstructionError('invalid', 'The doubled bets get too large. Try fewer spins.');
  if (cap !== undefined && cost(plan, from) > cap) {
    if (stake === undefined && !plan.lastStake && !plan.heldStake && !plan.doubleEach) plan.stake = Math.max(1, Math.floor(cap / plan.rounds));
    if (cost(plan, from) > cap) throw new InstructionError('invalid', `That costs ${cost(plan, from)} chips, over your limit of ${cap}. Lower the stake or shorten the loop.`);
  }
  const required = cost(plan, from);
  if (!Number.isSafeInteger(Math.max(balance, required) + required * 1000)) throw new InstructionError('invalid', 'That stake is too large to count the payout accurately.');
  return plan;
}

export function unverifiedClause(text: string, result: Resolved) {
  const { plan, from, more } = result;
  let normalized: string;
  try {
    normalized = normalize(text);
  } catch (error) {
    if (!(error instanceof InstructionError)) throw error;
    return text;
  }
  const total = normalized.match(totalTrigger);
  const funds = fundsTrigger.test(normalized);
  const remaining = normalized.match(balanceTrigger);
  const fallback = normalized.match(fallbackAmount) ?? ((total || funds || remaining) && normalized.match(/\b(?:use|bet|stake|play) (\d+)(?: (?:chips?|coins?))? (?:each time|for the rest|until the end)/));
  if (remaining && (plan.balanceBelow !== Number(remaining[1]) || (plan.ifUnaffordable && !funds) || (plan.switchAtTotal && !total))) return remaining[0];
  if (!remaining && /\bbalance (?:drops? |falls? |gets? )?(?:to|reaches|hits) \d+\b|<=|≤/.test(normalized)) return 'the remaining balance threshold';
  if (total && plan.switchAtTotal !== Number(total[1])) return total[0];
  if (funds && !plan.ifUnaffordable) return 'switch when the next bet is unaffordable';
  if (fallback && plan.fallbackStake !== Number(fallback[1])) return fallback[0];
  if (/\bunless\b/.test(normalized) && (!plan.fallbackStake || (!total && !funds && !remaining))) return 'unless';
  for (const clause of text.split(/[,;.!?]+| [–—-] |\b(?:and|then|but)\b/i).map(part => part.trim()).filter(Boolean)) {
    let fields: Instructions;
    try {
      fields = parse(clause);
    } catch (error) {
      if (!(error instanceof InstructionError)) throw error;
      if (error.reason !== 'unknown' || /\bdoubl(?:e|ing)\b.*\b(?:loss|losses|wins?|misses)\b/i.test(clause)) return clause;
      continue;
    }
    const { cap, flat, mood, more: continuation, ...explicit } = fields;
    if (cap !== undefined && cost(plan, from) > cap) return clause;
    if (flat && (plan.doubleEach || plan.lastStake || plan.heldStake)) return clause;
    if (continuation !== undefined && continuation !== more) return clause;
    for (const [key, value] of Object.entries(explicit)) {
      const actual = plan[key as keyof Plan];
      if (Array.isArray(value)) {
        if (!Array.isArray(actual) || actual.length !== value.length || value.some(symbol => !actual.includes(symbol))) return clause;
      } else if (value !== 'double' && actual !== value) return clause;
    }
  }
}

export function interpret(input: string | Instructions, context: Plan | { previous?: Run; machine?: Machine; balance?: number } = {}): Result {
  try {
    const { more = false, ...fields } = typeof input === 'string' ? parse(input) : input;
    const previous = more && 'previous' in context ? context.previous : undefined;
    const base = 'rounds' in context ? context : defaultPlan;
    fields.machine ??= context.machine ?? previous?.plan.machine ?? base.machine;
    if ('rounds' in context && fields.machine !== base.machine) throw new InstructionError('conflict', 'A replay needs the same machine. Start a new loop to switch machines.');
    const prior = previous ? { ...previous.plan, heldStake: undefined, lastStake: undefined } : base;
    const board = previous?.turns.at(-1)?.reels;
    return { plan: resolve(fields, prior, board, 'balance' in context ? context.balance : undefined), more, from: board && [...board] };
  } catch (error) {
    if (!(error instanceof InstructionError)) throw error;
    return { error: error.message, reason: error.reason };
  }
}
