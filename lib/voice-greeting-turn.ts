/** Enforce greeting-before-microphone ordering and fail closed on cancellation/TTS failure. */
export async function runVoiceGreetingTurn(options: {
  greeting: string;
  isCurrent: () => boolean;
  speak: (text: string) => Promise<boolean>;
  listen: () => Promise<void>;
}): Promise<boolean> {
  if (!options.isCurrent()) return false;
  const greeting = options.greeting.trim();
  if (greeting) {
    let played = false;
    try {
      played = await options.speak(greeting);
    } catch {
      played = false;
    }
    if (!played || !options.isCurrent()) return false;
  }
  if (!options.isCurrent()) return false;
  await options.listen();
  return true;
}
