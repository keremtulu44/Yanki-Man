import assert from 'node:assert/strict';
import { fetchWeather, parseWeather, weatherBriefingPrompt } from '../lib/weather';

async function main() {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const data = { location: 'Kayseri, Türkiye', temperature: 18, unit: '°C', condition: 'parçalı bulutlu', timestamp: '2026-12-14T11:30:00Z', sourceUrl: 'https://example.org/weather' };
  const parsed = parseWeather(JSON.stringify(data), 'Kayseri', now);
  assert.equal(parsed?.temperature, 18);
  assert.equal(parsed?.timestamp, Date.parse(data.timestamp));
  assert.equal(parseWeather('```json\n' + JSON.stringify(data) + '\n```', 'Kayseri', now)?.location, 'Kayseri, Türkiye');
  assert.equal(parseWeather(JSON.stringify({ ...data, location: 'Kayserili bölge' }), 'Kayseri', now), null, 'city token must match, not a substring');
  assert.equal(parseWeather(JSON.stringify({ ...data, location: 'Ankara' }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, unit: '°F' }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, timestamp: '2026-12-14T08:00:00Z' }), 'Kayseri', now), null, 'stale source rejected');
  assert.equal(parseWeather(JSON.stringify({ ...data, timestamp: '2026-12-14T16:00:00Z' }), 'Kayseri', now), null, 'future source rejected');
  assert.equal(parseWeather(JSON.stringify({ ...data, timestamp: 1e20 }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, sourceUrl: 'https://user:pass@example.org' }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, sourceUrl: 'http://127.0.0.1/weather' }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, sourceUrl: 'https://example.org/' + 'a'.repeat(500) }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, forecast: true }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, condition: '' }), 'Kayseri', now), null);
  assert.equal(parseWeather(JSON.stringify({ ...data, temperature: 80 }), 'Kayseri', now), null);
  await assert.rejects(fetchWeather('', async () => { throw new Error('should not call'); }, now), /sabit şehir/);
  let calls = 0;
  const result = await fetchWeather('Kayseri', async (messages, options) => {
    calls++;
    assert.equal(options.model, 'web'); assert.equal(options.tag, 'routine-weather');
    assert.equal(messages.length, 2);
    assert.match(messages[1].content, /Kayseri/);
    assert.doesNotMatch(messages.map((item) => item.content).join(' '), /hafıza|sohbet/i);
    return JSON.stringify(data);
  }, now);
  assert.equal(calls, 1);
  const prompt = weatherBriefingPrompt('Hava nasıl, ne giyeyim?', result);
  assert.match(prompt, /Kayseri/); assert.match(prompt, /https:\/\/example.org\/weather/); assert.match(prompt, /2026-12-14T11:30:00.000Z/);
  assert.match(prompt, /doğrulanmadı/);
  await assert.rejects(fetchWeather('Kayseri', async () => 'not json', now), /doğrulanamadı/);
  console.log('✓ weather: fixed city, fenced data, token matching, source/time, no personal context and honest failures');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
