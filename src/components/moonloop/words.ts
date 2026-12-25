import { names, symbols, type Ability, type Plan, type Rule, type SymbolName } from './game';
import { findSymbol, noPowers } from './instructions';
export { interpret } from './instructions';

export function describeRule(rule: Rule, single = false) {
  if (rule === 'off') return 'off';
  if (rule === 'any') return 'first pair';
  if (rule === 'last') return 'last round';
  if (rule === 'late') return 'last two';
  if (single) return rule === 'seven' ? '7s' : names[rule];
  return `pair of ${names[rule]}`;
}

export function describePower(plan: Plan, ability: Ability) {
  const label = describeRule(plan[ability], ability === 'hold' && plan.holdSingle);
  if (ability === 'nudge' && plan.nudge === 'any') return 'first near miss';
  if (ability !== 'hold' || plan.hold === 'off') return label;
  if (plan.releaseOnTriple) return `${plan.hold === 'any' ? 'pairs' : label} until triple`;
  if (plan.holdFor === 'loop') return `${label} · to end`;
  if (!plan.holdSingle && plan.holdFor === 1) return label;
  return `${label} · ${plan.holdFor} spin${plan.holdFor === 1 ? '' : 's'}`;
}

export const abilities: Ability[] = ['nudge', 'wild', 'hold'];

export const powerName = { hold: 'Hold', nudge: 'Nudge', wild: 'Wild' };

export const quickRules = {
  hold: ['Hold the first pair', 'Hold pairs until a triple', 'No hold'],
  nudge: ['Nudge when possible', 'Nudge on the last spin', 'No nudge'],
  wild: ['Wild on the first pair', 'Wild on the last spin', 'No wild'],
};

export function symbolRule(ability: Ability, symbol: SymbolName, pair = false) {
  if (ability === 'hold') {
    if (pair) return `Hold pairs of ${names[symbol]}`;
    return `Hold ${symbol === 'seven' ? 'a 7' : names[symbol]}`;
  }
  return `${powerName[ability]} on ${names[symbol]}`;
}

export function editPower(draft: string, ability: Ability, instruction: string) {
  const presets = [...quickRules[ability], ...symbols.flatMap(symbol => [symbolRule(ability, symbol), symbolRule(ability, symbol, true)])];
  const disabled = noPowers.exec(draft);
  if (disabled) {
    const before = draft.slice(0, disabled.index).trim().replace(/(?:\s+and|[.,;!?])$/i, '');
    const after = draft.slice(disabled.index + disabled[0].length).replace(/^[\s.,;!?]*(?:and\s+)?/i, '');
    const others = abilities.filter(other => other !== ability).map(other => `No ${other}`);
    draft = [before, ...others, after].filter(Boolean).join('. ');
  }
  const sentences = draft.trim().split(/(?<=[.!?])\s+/).filter(sentence => {
    const text = sentence.replace(/[.!?]$/, '').toLowerCase();
    return text && !presets.some(rule => rule.toLowerCase() === text);
  });
  const rest = sentences.join(' ');
  return `${rest}${rest && !/[.!?]$/.test(rest) ? '.' : ''} ${instruction}.`.trim();
}

export function rules(plan: Plan) {
  const active = abilities.filter(ability => plan[ability] !== 'off');
  const summary = active.map(ability => `${powerName[ability]}: ${describePower(plan, ability)}`).join(' · ') || 'No powers';
  return plan.stopOnWin ? `${summary} · Stop on first win` : summary;
}

const powerWords: Record<Ability, RegExp> = {
  hold: /\b(holds?|holding|held|keep|kept|lock|freeze|hang on to|save the pair)\b/,
  nudge: /\b(nudg(e|es|ing)|bump)\b/,
  wild: /\bwild(?:s|card|cards)?\b/,
};

export function matchedPhrase(prompt: string, ability: Ability) {
  const clauses = prompt.split(/([,;.!?]|\b(?:then|but|and|also)\b)/i);
  const match = clauses.findLast(clause => powerWords[ability].test(clause.toLowerCase()));
  if (match) return match.trim();
  return ability === 'hold' ? clauses.find(clause => findSymbol(clause.toLowerCase()))?.trim() : undefined;
}
