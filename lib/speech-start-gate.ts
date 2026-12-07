/**
 * Generation guard for asynchronous microphone permission/start requests.
 * A cancellation invalidates any pending attempt before it can open native SR.
 */
export function createSpeechStartGate() {
  let generation = 0;
  return {
    begin(): number {
      generation += 1;
      return generation;
    },
    invalidate(): number {
      generation += 1;
      return generation;
    },
    isCurrent(attempt: number): boolean {
      return attempt === generation;
    },
  };
}
