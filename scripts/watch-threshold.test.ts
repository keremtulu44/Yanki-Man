import assert from 'node:assert/strict';
import { evaluateWatchThreshold, parseNumericObservation } from '../lib/watch-threshold';
import { parseWatchCommand, parseWatchIntervalReply, parseWatchThreshold } from '../lib/watch-command';

assert.deepEqual(parseWatchCommand('doları takip et'), {
  query: 'doları', source: 'web', intervalMinutes: undefined, threshold: undefined,
});
assert.equal(parseWatchIntervalReply('30 dakika'), 30);
assert.equal(parseWatchIntervalReply('2 saat'), 120);
assert.equal(parseWatchIntervalReply('15 dakika'), 15);
assert.deepEqual(parseWatchThreshold('%2'), { value: 2, unit: '%', direction: 'both' });
assert.deepEqual(parseWatchThreshold('1,5 °C'), { value: 1.5, unit: '°C', direction: 'both' });
assert.equal(parseWatchThreshold('0%'), undefined);
const complete = parseWatchCommand('30 dakikada bir, dolar %2 değişince takip et');
assert.equal(complete?.query, 'dolar');
assert.equal(complete?.intervalMinutes, 30);
assert.equal(complete?.threshold?.value, 2);
assert.equal(parseWatchCommand('takip ettiğim dolar'), null);

const rise = evaluateWatchThreshold(100, 102, 'TRY', 'TRY', { value: 2, unit: '%' });
assert.equal(rise.triggered, true, 'relative increase meets percentage threshold');
assert.equal(rise.delta, 2);
const fall = evaluateWatchThreshold(100, 97.9, 'TRY', 'TRY', { value: 2, unit: '%' });
assert.equal(fall.triggered, true, 'decrease also triggers');
assert.equal(evaluateWatchThreshold(100, 101, 'TRY', 'TRY', { value: 2, unit: '%' }).triggered, false);
assert.equal(evaluateWatchThreshold(0, 1, 'TRY', 'TRY', { value: 2, unit: '%' }).reason, 'unit_mismatch');
assert.equal(evaluateWatchThreshold(12, 14, '°C', '°C', { value: 1.5, unit: '°C' }).triggered, true);
assert.equal(evaluateWatchThreshold(12, 12.5, '°C', '°C', { value: 1, unit: '°C' }).triggered, false);
assert.equal(evaluateWatchThreshold(12, 14, '°F', '°F', { value: 1, unit: '°C' }).reason, 'unit_mismatch');
assert.equal(evaluateWatchThreshold(12, 14, '°C', '°F', { value: 1, unit: '°C' }).reason, 'unit_mismatch');
assert.equal(evaluateWatchThreshold(null, 14, '°C', null, { value: 1, unit: '°C' }).reason, 'baseline');

const observation = parseNumericObservation(JSON.stringify({
  value: 33.2, unit: 'TRY', timestamp: '2026-12-13T10:00:00Z',
  sourceUrl: 'https://example.org/rate', summary: 'Kaynağın gösterdiği değer',
}));
assert.equal(observation?.value, 33.2);
assert.equal(parseNumericObservation('{"value":4,"unit":"C","timestamp":"yesterday","sourceUrl":"https://example.org","summary":"x"}'), null);
assert.equal(parseNumericObservation('{"value":4,"unit":"C","timestamp":1765620000000,"sourceUrl":"file:///etc/passwd","summary":"x"}'), null);
assert.equal(parseNumericObservation('{"value":4,"unit":"C","timestamp":1765620000000,"sourceUrl":"https://example.org","summary":"x","forecast":true}'), null);
console.log('✓ watch threshold: interval/threshold parsing, two-way numeric checks, baseline/unit guards and source metadata validation');
assert.equal(parseNumericObservation(JSON.stringify({value: 1, unit: 'TRY', timestamp: 1e20, sourceUrl: 'https://example.org', summary: 'x'})), null, 'invalid Date range is rejected');
assert.equal(parseNumericObservation(JSON.stringify({value: 1, unit: 'TRY', timestamp: 1, sourceUrl: 'https://user:pass@example.org', summary: 'x'})), null, 'URLs with credentials are rejected');
assert.equal(parseNumericObservation(JSON.stringify({value: 1, unit: 'TRY', timestamp: 1, sourceUrl: `https://example.org/${'a'.repeat(500)}`, summary: 'x'})), null, 'source URLs are never silently truncated');
