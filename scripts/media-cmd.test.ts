/**
 * Medya komutu ayrıştırıcı testi — saf JS (RN'siz; tsx/esbuild kuralı:
 * Node testleri yalnız RN'siz modüllere import atar: lib/headphone-watch deseni).
 *
 * Çalıştır: npm run test:media-cmd
 */
import { parseMediaCommand, describeMediaCommand, MediaCmd } from '../lib/media-cmd';

let passed = 0;
let failed = 0;
function check(cond: boolean, label: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

function eq(a: MediaCmd | null, b: MediaCmd | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function isNull(s: string): boolean {
  return parseMediaCommand(s) === null;
}

async function main() {
  console.log('[media-cmd — başlat / durdur]');
  check(eq(parseMediaCommand('müziği başlat'), { kind: 'play' }), 'müziği başlat → play');
  check(eq(parseMediaCommand('MÜZİĞİ BAŞLAT'), { kind: 'play' }), 'büyük harf → play');
  check(eq(parseMediaCommand('muzigi baslat'), { kind: 'play' }), 'Türkçesiz yazım → play');
  check(eq(parseMediaCommand('şarkıyı aç'), { kind: 'play' }), 'şarkıyı aç → play');
  check(eq(parseMediaCommand('müziği devam ettir'), { kind: 'play' }), 'devam ettir → play');
  check(eq(parseMediaCommand('müziği çal'), { kind: 'play' }), 'müziği çal → play');
  check(eq(parseMediaCommand('müziği durdur'), { kind: 'pause' }), 'müziği durdur → pause');
  check(eq(parseMediaCommand('şarkıyı duraklat'), { kind: 'pause' }), 'duraklat → pause');
  check(eq(parseMediaCommand('müziği kapat'), { kind: 'pause' }), 'müziği kapat → pause');

  console.log('[media-cmd — ileri / geri]');
  check(eq(parseMediaCommand('sonraki şarkı'), { kind: 'next' }), 'sonraki şarkı → next');
  check(eq(parseMediaCommand('bir sonraki parçaya geç'), { kind: 'next' }), 'parçaya geç → next');
  check(eq(parseMediaCommand('müziği ilerlet'), { kind: 'next' }), 'müziği ilerlet → next');
  check(eq(parseMediaCommand('ileri sar'), { kind: 'next' }), 'ileri sar → next');
  check(eq(parseMediaCommand('önceki şarkı'), { kind: 'prev' }), 'önceki şarkı → prev');
  check(eq(parseMediaCommand('geri sar'), { kind: 'prev' }), 'geri sar → prev');

  console.log('[media-cmd — ses]');
  check(eq(parseMediaCommand('sesi artır'), { kind: 'volume', op: 'up' }), 'sesi artır → up (%10 varsayılan)');
  check(eq(parseMediaCommand('sesi yükselt'), { kind: 'volume', op: 'up' }), 'sesi yükselt → up');
  check(eq(parseMediaCommand('sesi aç'), { kind: 'volume', op: 'up' }), 'sesi aç → up (müziği aç ile karışmaz)');
  check(eq(parseMediaCommand('sesi kıs'), { kind: 'volume', op: 'down' }), 'sesi kıs → down');
  check(eq(parseMediaCommand('sesi azalt'), { kind: 'volume', op: 'down' }), 'sesi azalt → down');
  check(eq(parseMediaCommand('sesi %20 artır'), { kind: 'volume', op: 'up', pct: 20 }), '%20 artır → up pct20');
  check(eq(parseMediaCommand('sesi yüzde 20 artır'), { kind: 'volume', op: 'up', pct: 20 }), 'yüzde 20 artır');
  check(eq(parseMediaCommand('sesi yüzde 50 yap'), { kind: 'volume', op: 'set', pct: 50 }), 'yüzde 50 yap → set');
  check(eq(parseMediaCommand('sesi %75'), { kind: 'volume', op: 'set', pct: 75 }), 'yalnız %75 → set');
  check(eq(parseMediaCommand('sesi yarısına getir'), { kind: 'volume', op: 'set', pct: 50 }), 'yarısına getir → set 50');
  check(eq(parseMediaCommand('sesi tam aç'), { kind: 'volume', op: 'set', pct: 100 }), 'tam aç → set 100');
  check(eq(parseMediaCommand('sesi kapat'), { kind: 'volume', op: 'mute' }), 'sesi kapat → mute');
  check(eq(parseMediaCommand('sesi sustur'), { kind: 'volume', op: 'mute' }), 'sesi sustur → mute');
  check(eq(parseMediaCommand('sesi %150 artır'), { kind: 'volume', op: 'up', pct: 100 }), 'pct > 100 → 100’e sıkışır');

  console.log('[media-cmd — sahte tetikleme yok]');
  check(isNull('yarın toplantı'), 'toplantı → null');
  check(isNull('şunu durdur'), 'genel "durdur" → null (iş yönetimi kalıbına bırakılır)');
  check(isNull('ses seviyesi hakkında konuş'), 'ses ama tanıdık kalıp yok → null (LLM)');
  check(isNull('doları takip et'), 'gözlemci kalıbı → null');
  check(isNull(''), 'boş → null');
  check(isNull('bir sonraki adıma geç'), 'prosedürel "bir sonraki" → null (müzik öznesi şart)');
  check(isNull('ayarlar'), 'komut değil → null');

  console.log('[media-cmd — describe]');
  check(describeMediaCommand({ kind: 'play' }).includes('başlatıldı'), 'describe play');
  check(describeMediaCommand({ kind: 'pause' }).includes('duraklatıldı'), 'describe pause');
  check(describeMediaCommand({ kind: 'volume', op: 'up', pct: 20 }).includes('%20'), 'describe volume pct');
  check(describeMediaCommand({ kind: 'volume', op: 'mute' }).includes('kapatıldı'), 'describe mute');

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
