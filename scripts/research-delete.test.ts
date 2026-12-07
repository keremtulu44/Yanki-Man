/**
 * Regression test for the chosen Research-card behavior: session-only hide.
 *
 * This is a persistence/action-layer test, not a rendered React screen test and
 * not an Android/device test.
 */
import { createNodeDriver } from './support/node-sqlite-driver';
import { migrate } from '../lib/db/migrate';
import { createJob, getJob, listJobs, reconcileInterruptedJobs, transitionJob } from '../lib/jobs';
import { researchJobFromPersisted } from '../lib/research-map';
import { hideResearchJobForSession } from '../lib/research-session';
import type { ResearchJob } from '../lib/types';

let passed = 0;
let failed = 0;
function check(condition: unknown, label: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.log(`  ✗ ${label}`);
  }
}
function eq(actual: unknown, expected: unknown, label: string) {
  check(JSON.stringify(actual) === JSON.stringify(expected), `${label} (got ${JSON.stringify(actual)})`);
}

async function main() {
  const d = createNodeDriver();
  await migrate(d);

  const job = await createJob(d, {
    id: 'research-job-1',
    kind: 'research.query',
    source: 'manual',
    approval: 'none',
    params: { query: 'Türkçe araştırma' },
    preview: 'Türkçe araştırma',
    now: 1000,
  });
  const running = await transitionJob(d, job.id, 'running', { bumpAttempts: true }, 1001);
  check(running.ok, 'araştırma persisted job olarak çalışıyor');

  const inMemory: ResearchJob = {
    id: 'session-research-1',
    persistentId: job.id,
    query: 'Türkçe araştırma',
    status: 'searching',
    createdAt: 1000,
  };
  const hidden = hideResearchJobForSession([inMemory], inMemory.id);
  eq(hidden.length, 0, 'kart mevcut oturum listesinden gizlenir');
  check(inMemory.status === 'searching', 'gizleme canlı araştırmayı değiştirmez / iptal etmez');
  eq((await getJob(d, job.id))?.state, 'running', 'gizleme persisted job durumuna dokunmaz');

  // Uygulama yeniden açılınca normal açılış uzlaştırması running işi uncertain
  // yapar; loadPersistedResearch'ın kullandığı mapper kartı tekrar kurabilir.
  const recovery = await reconcileInterruptedJobs(d, 2000);
  eq(recovery.reconciled[0]?.state, 'uncertain', 'yeniden açılışta çalışan iş dürüstçe uncertain olur');
  const rows = await listJobs(d, { limit: 20 });
  const recovered = rows.map(researchJobFromPersisted).find(Boolean);
  check(!!recovered, 'saklanan araştırma geçmişi yeniden yüklenebilir');
  eq(recovered?.query, 'Türkçe araştırma', 'yeniden yüklenen kart sorguyu korur');
  eq(recovered?.persistentId, job.id, 'yeniden yüklenen kart persisted kimliğini korur');

  d.close();
  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
