/** Tests the production Telegram polling boundary with fake network/model adapters. */
import assert from 'node:assert/strict';
function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}
async function main() {
  let timer: (() => Promise<void>) | undefined;
  let intervals = 0;
  const originalInterval = global.setInterval;
  const originalClear = global.clearInterval;
  const originalFetch = global.fetch;
  const secrets: Record<string, string> = {
    telegram_bot_token: 'test-only-token', telegram_chat_id: '12345', telegram_enabled: 'true',
  };
  const writes: any[] = [];
  const modelCalls: any[] = [];
  const sends: any[] = [];
  let fetches = 0;
  let releaseUpdates: ((value: any) => void) | undefined;
  try {
    global.setInterval = ((fn: () => Promise<void>) => { intervals++; timer = fn; return 1 as any; }) as typeof setInterval;
    global.clearInterval = (() => {}) as typeof clearInterval;
    mock('../lib/storage', {
      getSecure: async (key: string) => secrets[key] ?? null,
      saveSecure: async (key: string, value: string) => { secrets[key] = value; return true; },
      saveChatMessage: async (value: any) => writes.push(value),
    });
    mock('../lib/assistant', { askYankiSmart: async (opts: any) => { modelCalls.push(opts); return { text: 'Yanıt' }; } });
    global.fetch = (async (_url: any, options: any) => {
      if (options?.method === 'POST') { sends.push(JSON.parse(options.body)); return { ok: true } as Response; }
      fetches++;
      return await new Promise<any>((resolve) => { releaseUpdates = resolve; });
    }) as typeof fetch;
    const { startTelegramPolling, stopTelegramPolling } = require('../lib/telegram') as typeof import('../lib/telegram');
    let callbacks = 0;
    await Promise.all([startTelegramPolling(async () => { callbacks++; }), startTelegramPolling(async () => { callbacks++; })]);
    assert.equal(intervals, 1, 'overlapping starts install only the latest timer');
    assert.ok(timer);
    const first = timer!();
    await Promise.resolve();
    await timer!();
    assert.equal(fetches, 1, 'overlapping timer must not duplicate poll');
    releaseUpdates!({ ok: true, json: async () => ({ ok: true, result: [
      { update_id: 10, message: { text: 'notlarıma bak', chat: { id: 99999 } } },
      { update_id: 11, message: { text: 'notlarımı özetle', chat: { id: 12345 } } },
      { update_id: 12, message: { text: 'gizli mesaj', chat: { id: 99999 } } },
    ] }) });
    await first;
    assert.equal(modelCalls.length, 1);
    assert.equal(modelCalls[0].text, 'notlarımı özetle');
    assert.equal(modelCalls[0].tag, 'telegram');
    assert.equal(sends.length, 1);
    assert.equal(sends[0].chat_id, '12345');
    assert.equal(writes.length, 2);
    assert.equal(callbacks, 1);
    assert.equal(secrets.telegram_poll_offset, '13');
    const stale = timer!;
    const inFlight = stale();
    await Promise.resolve();
    assert.equal(fetches, 2);
    stopTelegramPolling();
    releaseUpdates!({ ok: true, json: async () => ({ ok: true, result: [
      { update_id: 13, message: { text: 'iptal edilmiş istek', chat: { id: 12345 } } },
    ] }) });
    await inFlight;
    assert.equal(modelCalls.length, 1, 'stale update after stop must not reach AI');
    assert.equal(sends.length, 1);
    await stale();
    assert.equal(fetches, 2, 'stopped poll cannot start');
    console.log('✓ Telegram: sohbet kimliği, AI bağlamına yetkisiz erişim, tekrar ve durdurma');
  } finally {
    global.setInterval = originalInterval;
    global.clearInterval = originalClear;
    global.fetch = originalFetch;
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
