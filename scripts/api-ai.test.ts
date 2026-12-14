import assert from 'node:assert/strict';
function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}
async function main() {
  mock('expo-constants', { __esModule: true, default: { expoConfig: { extra: {} } } });
  mock('expo-secure-store', { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} });
  mock('../lib/metrics', { estimateTokens: () => 1, recordUsage: () => {} });
  process.env.EXPO_PUBLIC_APIWRAPPER_URL = 'https://example.invalid/v1/chat/completions';
  process.env.EXPO_PUBLIC_APIWRAPPER_KEY = 'test-key';
  const { chatWithYanki } = require('../lib/apiwrapper') as typeof import('../lib/apiwrapper');
  const oldFetch = global.fetch;
  const oldXhr = global.XMLHttpRequest;
  let calls: any[] = [];
  try {
    global.fetch = (async (_url: any, opts: any) => {
      calls.push(JSON.parse(opts.body));
      return { ok: false, status: 401, text: async () => '' } as Response;
    }) as typeof fetch;
    await assert.rejects(chatWithYanki([{role:'user',content:'test'}], { model:'deep', retries:1 }), /401/);
    assert.equal(calls.length, 1, 'nonretryable error must not retry or fallback');
    const abort = new AbortController(); abort.abort(); calls = [];
    await assert.rejects(chatWithYanki([{role:'user',content:'test'}], { signal: abort.signal }), /iptal/);
    assert.equal(calls.length, 0, 'pre-aborted fetch must not go to network');
    calls = [];
    global.fetch = (async (_url: any, opts: any) => { calls.push(JSON.parse(opts.body)); return {ok:false,status:503,text:async()=>''} as Response; }) as typeof fetch;
    await assert.rejects(chatWithYanki([{role:'user',content:'test'}], { model:'web', retries:0 }));
    assert.deepEqual(calls.map(c => c.model), ['web']);

    calls = [];
    let webDelta = '';
    global.fetch = (async (_url: any, opts: any) => {
      calls.push(JSON.parse(opts.body));
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'Kayseri 4 °C.' } }], citations: [{ url: 'https://example.org/weather' }] }) } as Response;
    }) as typeof fetch;
    const webText = await chatWithYanki([{ role: 'user', content: 'Kayseri hava durumu' }], { model: 'web', onDelta: (_chunk, full) => { webDelta = full; } });
    assert.equal(calls[0].stream, false, 'web uses JSON even if UI requests deltas');
    assert.equal(calls[0].model, 'web', 'HTTP body uses the requested web alias');
    assert.match(webText, /Kaynaklar/);
    assert.match(webText, /https:\/\/example.org\/weather/);
    assert.equal(webDelta, webText, 'web emits the completed JSON once');

    calls = [];
    global.fetch = (async (_url: any, opts: any) => {
      calls.push(JSON.parse(opts.body));
      return { ok: true, json: async () => ({ results: [{ title: 'MGM', text: 'Kayseri 4 °C.', url: 'https://example.org/mgm' }] }) } as Response;
    }) as typeof fetch;
    const structured = await chatWithYanki([{ role: 'user', content: 'Kayseri hava' }], { model: 'web' });
    assert.match(structured, /MGM: Kayseri 4/);
    assert.match(structured, /https:\/\/example.org\/mgm/);

    calls = [];
    let successfulModel = '';
    global.fetch = (async (_url: any, opts: any) => {
      const body = JSON.parse(opts.body); calls.push(body);
      if (body.model === 'deep') return {ok:false,status:503,text:async()=>''} as Response;
      return {ok:true,json:async()=>({choices:[{message:{content:'yedek yanıt'}}]})} as Response;
    }) as typeof fetch;
    assert.equal(await chatWithYanki([{role:'user',content:'test'}], { model:'deep', retries:0, onModel: model => {successfulModel = model;} }), 'yedek yanıt');
    assert.deepEqual(calls.map(c => c.model), ['deep', 'fleet']);
    assert.equal(successfulModel, 'fleet', 'actual successful request model is reported');

    let scenario = 'complete'; let requests = 0;
    class FakeXHR {
      status = 200; responseText = ''; timeout = 0;
      onprogress?: () => void; onload?: () => void; onerror?: () => void; ontimeout?: () => void; onabort?: () => void;
      open() {} setRequestHeader() {} abort() { this.onabort?.(); }
      send() {
        requests++;
        if (scenario === 'complete') { this.responseText = 'data: {"choices":[{"delta":{"content":"merhaba"}}]}\n\ndata: [DONE]'; this.onload?.(); }
        if (scenario === 'partial') { this.responseText = 'data: {"choices":[{"delta":{"content":"yarım"}}]}\n'; this.onprogress?.(); this.onerror?.(); }
        if (scenario === 'unfinished') { this.responseText = 'data: {"choices":[{"delta":{"content":"yarım"}}]}'; this.onload?.(); }
        if (scenario === 'json') { this.responseText = '{"choices":[{"message":{"content":"tam json"}}]}'; this.onload?.(); }
      }
    }
    global.XMLHttpRequest = FakeXHR as any;
    let chunks = '';
    assert.equal(await chatWithYanki([{role:'user',content:'test'}], { onDelta: (_c, f) => { chunks = f; } }), 'merhaba');
    assert.equal(chunks, 'merhaba');
    scenario = 'partial'; requests = 0;
    await assert.rejects(chatWithYanki([{role:'user',content:'test'}], { model:'deep', retries:1, onDelta: () => {} }), /tamamlanamadı/);
    assert.equal(requests, 1, 'partial visible stream must not retry or mix models');
    scenario = 'unfinished'; requests = 0;
    await assert.rejects(chatWithYanki([{role:'user',content:'test'}], { retries:1, onDelta: () => {} }), /kesildi/);
    assert.equal(requests, 1);
    scenario = 'json';
    assert.equal(await chatWithYanki([{role:'user',content:'test'}], {onDelta: () => {}}), 'tam json');
    console.log('✓ AI API: web fallback, abort, tekrar, son SSE satırı ve kısmi hata');
  } finally { global.fetch = oldFetch; global.XMLHttpRequest = oldXhr; }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
