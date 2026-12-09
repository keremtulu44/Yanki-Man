/**
 * Yankı — sesli/yazılı medya komutu ayrıştırıcısı (saf JS, RN'siz)
 *
 * "Müziği başlat", "sesi %20 artır" gibi ifadeleri yerel aksiyona çevirir;
 * ağ/LLM çağrısı YOKTUR (çevrimdışı da çalışır). Bu modül yalnız TARIF eder
 * (`parseMediaCommand`) ve insan-okur metin üretir (`describeMediaCommand`);
 * yürütme `app/index.tsx` → `sendMediaCommand` (dosya köprüsü) →
 * `YankiMediaService.executeMediaCmd` üzerinden yapılır.
 *
 * UYGULAMA NOTLARI
 *  • Token tabanlı: JS `\b` sınırı Türkçe harflerde (çğıöşü) çalışmaz,
 *    ayrıca "baslat/artir" ASCII yazımı desteklenir.
 *  • Her kalıp müzik ÖZNESİ (müziği/şarkıyı/sesi) ister — "şunu durdur"
 *    gibi genel ifadeler bu katmandan geçmez (LLM'e gider).
 *  • `scripts/media-cmd.test.ts` bunu doğrular.
 */

export type MediaCmd =
  | { kind: 'play' }
  | { kind: 'pause' }
  | { kind: 'next' }
  | { kind: 'prev' }
  | {
      kind: 'volume';
      /** up/down: göreli (pct yoksa varsayılan %10); set: hedef yüzde; mute: sustur. */
      op: 'up' | 'down' | 'set' | 'mute';
      pct?: number;
    };

function clampPct(n: number): number {
  return Math.max(1, Math.min(100, Math.round(n)));
}

/** Token eşleşmeleri (küçük harf, ASCII-Türkçe uyumlu). */
const RE_MUSIC = /^m[üu]z[ıi][gğ][iı]$/; // müziği / muzigi
const RE_SONG = /^[şs]ark[ıi]/; // şarkı / şarkıyı / şarkıya / sarki…
const RE_VOLUME = /^(sesi|ses)$/; // sesi / ses
const RE_START = /^ba[sş]lat$/; // başlat / baslat
const RE_OPEN = /^a[cç]$/; // aç / ac
const RE_PLAY_VERB = /^([cç]al|devam)$/; // çal / cal / devam (ettir ile)
const RE_PAUSE_VERB = /^(durdur|duraklat|kapat|dur)$/; // dur(dur) / kapat
const RE_RAISE = /^(art[iı]r|artt[iı]r|y[üu]kselt|yukarı|fazla)$/;
const RE_LOWER = /^(k[ıi]s|azalt|aşağı|eksilt)$/;
const RE_SET = /^(yap|ayarla|olsun|getir)$/; // "yüzde 50 yap"
const RE_PCT = /^(%|yüzde)?(\d{1,3})$/; // %20 / yüzde / 20
const RE_PART = /^par[cç]a/; // parça / parçaya
const RE_NEXT = /^(ilerlet|ge[cç])$/; // ilerlet / geç-gec
const RE_SONRAKI = /^sonraki$/;
const RE_ONCEKI = /^[oö]nceki$/;
const RE_ILERI = /^ileri$/;
const RE_GERI = /^geri$/;
const RE_SAR = /^sar$/;
const RE_TAM = /^tam$/;
const RE_KADAR = /^kadar$/; // "sonuna kadar aç"
const RE_YARISINA = /yar[ıi]s[ıi]na$/; // yarısına / yarisina

function isSongOrMusic(w: string): boolean {
  return RE_MUSIC.test(w) || RE_SONG.test(w);
}

/**
 * Metni medya komutuna çevirir; alakasız metin → `null`.
 * Girdi ham metindir (büyük/küçük harf normalize edilir; noktalama atılır).
 */
export function parseMediaCommand(raw: string): MediaCmd | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const words = raw
    .toLocaleLowerCase('tr-TR')
    .replace(/[.!?;,:"'`]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return null;

  /* ── SES (özne "sesi/ses") ─────────────────────────────────────── */
  const vi = words.findIndex((w) => RE_VOLUME.test(w));
  if (vi >= 0) {
    const rest = words.slice(vi + 1, vi + 5); // en fazla 4 token ileri
    // sustur
    if (rest.some((w) => w === 'kapat' || w === 'sustur')) return { kind: 'volume', op: 'mute' };
    // yarısına getir → %50
    if (rest.some((w) => RE_YARISINA.test(w))) return { kind: 'volume', op: 'set', pct: 50 };
    // "tam aç" / "sonuna kadar aç" → %100
    if (rest.some((w, i) => RE_OPEN.test(w) && (i > 0 ? RE_TAM.test(rest[i - 1]) || RE_KADAR.test(rest[i - 1]) : false) || (RE_TAM.test(w) && rest[i + 1] && RE_OPEN.test(rest[i + 1])))) {
      return { kind: 'volume', op: 'set', pct: 100 };
    }
    // yüzde: "%20" / "yüzde 20" / "20"
    let pct: number | null = null;
    for (let i = 0; i < rest.length; i++) {
      const m = RE_PCT.exec(rest[i]);
      if (!m) continue;
      const n = Number(m[2]);
      if (!Number.isFinite(n) || n < 1) continue;
      // "yüzde" ayrı token ise sonraki sayı; %20 tek token; çıplak sayı da sayılır
      if (m[1] === 'yüzde' && !m[0].startsWith('%') && rest[i] === 'yüzde') {
        const nx = Number(rest[i + 1]);
        if (Number.isFinite(nx) && nx >= 1) pct = clampPct(nx);
        break;
      }
      pct = clampPct(n);
      break;
    }
    if (pct !== null) {
      if (rest.some((w) => RE_RAISE.test(w))) return { kind: 'volume', op: 'up', pct };
      if (rest.some((w) => RE_LOWER.test(w))) return { kind: 'volume', op: 'down', pct };
      return { kind: 'volume', op: 'set', pct }; // "sesi %50 yap" / "sesi yüzde 30"
    }
    if (rest.some((w) => RE_RAISE.test(w) || RE_OPEN.test(w))) return { kind: 'volume', op: 'up' };
    if (rest.some((w) => RE_LOWER.test(w))) return { kind: 'volume', op: 'down' };
    return null; // "sesi …" ama tanıdık kalıp yok → LLM'e bırak
  }

  /* ── İLERİ / GERİ ──────────────────────────────────────────────── */
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const nx = words[i + 1];
    if (RE_SONRAKI.test(w) && nx && (isSongOrMusic(nx) || RE_PART.test(nx))) return { kind: 'next' };
    if (RE_ONCEKI.test(w) && nx && (isSongOrMusic(nx) || RE_PART.test(nx))) return { kind: 'prev' };
    if (RE_ILERI.test(w) && nx && RE_SAR.test(nx)) return { kind: 'next' };
    if (RE_GERI.test(w) && nx && RE_SAR.test(nx)) return { kind: 'prev' };
    if (isSongOrMusic(w) && nx && RE_NEXT.test(nx)) return { kind: 'next' };
    if (isSongOrMusic(w) && nx === 'ileri' && words[i + 2] && RE_SAR.test(words[i + 2])) return { kind: 'next' };
    if (isSongOrMusic(w) && nx === 'geri' && words[i + 2] && RE_SAR.test(words[i + 2])) return { kind: 'prev' };
  }

  /* ── DURDUR / BAŞLAT (özne müzik/şarkı) ────────────────────────── */
  for (let i = 0; i < words.length; i++) {
    if (!isSongOrMusic(words[i])) continue;
    const nx = words[i + 1];
    if (!nx) continue;
    if (RE_PAUSE_VERB.test(nx)) return { kind: 'pause' };
    if (RE_START.test(nx)) return { kind: 'play' };
    if (RE_OPEN.test(nx)) return { kind: 'play' };
    if (nx === 'devam' && words[i + 2] === 'ettir') return { kind: 'play' };
    if (RE_PLAY_VERB.test(nx) && nx !== 'devam') return { kind: 'play' }; // çal / cal
  }

  return null;
}

/** Onay metni (ekran + TTS). */
export function describeMediaCommand(c: MediaCmd): string {
  switch (c.kind) {
    case 'play':
      return '▶ Müzik başlatıldı';
    case 'pause':
      return '⏸ Müzik duraklatıldı';
    case 'next':
      return '⏭ Sonraki şarkı';
    case 'prev':
      return '⏮ Önceki şarkı';
    case 'volume':
      if (c.op === 'mute') return '🔇 Ses kapatıldı';
      if (c.op === 'set') return `🔊 Ses %${c.pct ?? 50}`;
      return c.op === 'up' ? `🔊 Ses %${c.pct ?? 10} artırıldı` : `🔉 Ses %${c.pct ?? 10} kısıldı`;
  }
}
