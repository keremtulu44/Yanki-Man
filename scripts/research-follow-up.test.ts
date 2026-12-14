import assert from 'node:assert/strict';
function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}
async function main() {
  const calls: any[] = [];
  mock('../lib/apiwrapper', {
    isApiReady: () => true,
    chatWithYanki: async (messages: unknown[], options: any) => { calls.push({ messages, options }); return 'Ayrıntılar'; },
  });
  mock('../lib/memory', { buildSmartContext: async () => [] });
  mock('../lib/storage', { getChatHistory: async () => [] });
  const { askYankiSmart } = require('../lib/assistant') as typeof import('../lib/assistant');
  const researchContext = { kind: 'research' as const, query: 'Konu', result: 'Önceki cevap', sources: ['https://example.org'], timestamp: 1 };
  const result = await askYankiSmart({ text: 'biraz detaylandır', selectedModel: 'web', previousModel: 'web', researchContext });
  assert.equal(calls[0].options.model, 'fleet', 'detail must not open a new search even with web model selected');
  assert.equal(result.route.needsFreshData, false);
  assert.equal(result.researchContext, researchContext, 'the original snapshot survives further turns');
  assert.match(JSON.stringify(calls[0].messages), /Önceki cevap/);
  assert.match(JSON.stringify(calls[0].messages), /example.org/);
  calls.length = 0;
  await askYankiSmart({ text: 'peki ya yarın', selectedModel: 'auto', previousModel: 'web' });
  assert.equal(calls[0].options.model, 'fleet');
  console.log('✓ research follow-up reuses the selected context without a new web request');
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
