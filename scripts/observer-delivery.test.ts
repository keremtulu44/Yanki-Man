import assert from 'node:assert/strict';
import { deliverObserverAlert, observerFollowUpAllowed, observerFollowUpQuestion, type ObserverDeliveryEnvironment } from '../lib/observer-delivery';

async function main() {
  const order: string[] = [];
  let privateOutput = true;
  let playing: boolean | null = true;
  let interrupted = false;
  let pause = true;
  let speech = true;
  let resume = true;
  const env: ObserverDeliveryEnvironment = {
    privateOutput: async () => { order.push('private'); return privateOutput; },
    mediaPlaying: async () => { order.push('playing'); return playing; },
    pause: async () => { order.push('pause'); playing = false; return pause; },
    resume: async () => { order.push('resume'); playing = true; return resume; },
    speak: async () => { order.push('speak'); return speech; },
    interrupted: async () => interrupted,
  };
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: true, paused: true, resumed: true });
  assert.deepEqual(order, ['private', 'playing', 'pause', 'private', 'speak', 'private', 'private', 'playing', 'resume']);
  order.length = 0; playing = null;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: false, paused: false, resumed: false });
  assert.deepEqual(order, ['private', 'playing'], 'unknown playback state never pauses or speaks');
  order.length = 0; playing = false; privateOutput = false;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: false, paused: false, resumed: false });
  assert.deepEqual(order, ['private'], 'no speaker fallback without explicit private output');
  order.length = 0; privateOutput = true; pause = false; playing = true;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: false, paused: false, resumed: false });
  assert.deepEqual(order, ['private', 'playing', 'pause'], 'failed pause never overlaps speech');
  order.length = 0; playing = true; pause = true; speech = false;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: false, paused: true, resumed: true });
  assert.deepEqual(order, ['private', 'playing', 'pause', 'private', 'speak', 'private', 'playing', 'resume'], 'failed TTS still safely resumes a paused player');
  order.length = 0; playing = true; speech = true; interrupted = true;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: false, paused: false, resumed: false });
  assert.equal(order.length, 0, 'interruption prevents any output');
  order.length = 0; interrupted = false; playing = true; resume = false;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: true, paused: true, resumed: false });
  assert.deepEqual(order, ['private', 'playing', 'pause', 'private', 'speak', 'private', 'private', 'playing', 'resume']);
  order.length = 0; playing = true; resume = true; privateOutput = true;
  const changing = { ...env, speak: async () => { order.push('speak'); privateOutput = false; return true; } };
  assert.deepEqual(await deliverObserverAlert('uyarı', changing), { spoken: false, paused: true, resumed: false });
  assert.equal(order.includes('resume'), false, 'output loss during speech suppresses resume');
  privateOutput = true; playing = false; order.length = 0;
  assert.deepEqual(await deliverObserverAlert('uyarı', env), { spoken: true, paused: false, resumed: false });
  assert.deepEqual(order, ['private', 'playing', 'private', 'speak', 'private'], 'idle playback does not trigger pause or resume');
  privateOutput = true; playing = true; order.length = 0;
  const interruptedDuringSpeech = { ...env, speak: async () => { order.push('speak'); interrupted = true; return true; } };
  assert.deepEqual(await deliverObserverAlert('uyarı', interruptedDuringSpeech), { spoken: true, paused: true, resumed: false });
  assert.equal(order.includes('resume'), false, 'user interruption suppresses resume');

  let permissionCalls = 0; let recognitionCalls = 0; let interruptionCalls = 0;
  const permission = async () => { permissionCalls++; return false; };
  const recognition = async () => { recognitionCalls++; return true; };
  const checkInterrupted = async () => { interruptionCalls++; return false; };
  assert.equal(await observerFollowUpAllowed(permission, recognition, checkInterrupted), false);
  assert.equal(recognitionCalls, 0);
  assert.equal(interruptionCalls, 0);
  assert.equal(await observerFollowUpAllowed(async () => true, recognition, checkInterrupted), true);
  assert.equal(recognitionCalls, 1);
  assert.equal(interruptionCalls, 1);
  assert.equal(await observerFollowUpAllowed(async () => { throw new Error('permission'); }, recognition, checkInterrupted), false);
  assert.equal(await observerFollowUpAllowed(async () => true, async () => false, checkInterrupted), false);
  assert.equal(await observerFollowUpAllowed(async () => true, recognition, async () => true), false);
  const context = { query: 'Dolar', oldValue: null, newValue: '100', summary: 'değişti', spokenAt: 1000 };
  assert.equal(observerFollowUpQuestion('neden?', context, 2000), true);
  assert.equal(observerFollowUpQuestion('kaynak ne', context, 2000), true);
  assert.equal(observerFollowUpQuestion('neden?', context, 601001), false, 'follow-up context expires');
  assert.equal(observerFollowUpQuestion('bana başka bir şey söyle', context, 2000), false);
  console.log('✓ observer delivery: private output, media coordination, interruption, permission and bounded follow-up');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
