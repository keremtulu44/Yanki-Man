/** Validate persisted native voice IDs before passing them to Android TTS. */
export function validateVoiceId(availableIds: readonly string[], requestedId?: string | null): string | undefined {
  if (!requestedId) return undefined;
  return availableIds.includes(requestedId) ? requestedId : undefined;
}
