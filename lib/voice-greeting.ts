/** Pure greeting rotation: no per-trigger model call and no immediate repeats. */
export interface GreetingRotationState {
  greetings: string[];
  vocatives: string[];
  count: number;
  lastGreeting: string;
  lastVocative: string;
  /** Injectable for deterministic tests. */
  random?: () => number;
}

export interface GreetingRotationResult {
  text: string;
  count: number;
  lastGreeting: string;
  lastVocative: string;
}

function choose(items: string[], previous: string, random: () => number): string {
  if (!items.length) return '';
  const choices = items.length > 1 ? items.filter((item) => item !== previous) : items;
  const value = random();
  const index = Math.min(choices.length - 1, Math.max(0, Math.floor(value * choices.length)));
  return choices[index] ?? choices[0];
}

export function rotateVoiceGreeting(state: GreetingRotationState): GreetingRotationResult {
  const greetings = state.greetings.map((item) => item.trim()).filter(Boolean);
  const vocatives = state.vocatives.map((item) => item.trim()).filter(Boolean);
  const random = state.random ?? Math.random;
  const count = Math.max(0, Math.floor(state.count || 0)) + 1;
  const greeting = choose(greetings, state.lastGreeting, random);
  const useVocative = count % 4 === 0 && vocatives.length > 0;
  const vocative = useVocative ? choose(vocatives, state.lastVocative, random) : '';
  const text = greeting ? `${vocative ? `${vocative}, ` : ''}${greeting}` : '';
  return {
    text,
    count,
    lastGreeting: greeting,
    lastVocative: vocative || state.lastVocative,
  };
}
