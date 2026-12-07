import type { ResearchJob } from './types';

/**
 * The Research screen's current-session hide action is intentionally not a
 * persistent delete or cancellation. Persisted research jobs are reloaded on
 * the next app start, and a live worker keeps running.
 */
export function hideResearchJobForSession(
  jobs: readonly ResearchJob[],
  id: string
): ResearchJob[] {
  return jobs.filter((job) => job.id !== id);
}
