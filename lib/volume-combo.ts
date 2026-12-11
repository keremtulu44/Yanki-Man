/**
 * Yankı — ses basamağı "yukarı→aşağı" kombosu (saf JS; native ile senkron).
 *
 * Kaynak: `android.media.VOLUME_CHANGED_ACTION` (AudioService, sistem UID).
 * Kulaklığın kısa ses tuşları AVRCP mutlak ses olarak gelir — KeyEvent
 * üretmezler, ama her basış bir `STREAM_MUSIC` adımı yayınlar. Kombodur:
 *
 *   1. yukarı adım (yeni > eski)  → kol kurulur,
 *   2. aynı pencere içinde aşağı adım → TETİK.
 *
 * Net ses değişimi 0'dır (yukarı 1 + aşağı 1) — geri alma gerekmez.
 * Sınırda (0 / maks) basınçta yön bilinemez → `new == old` yok sayılır.
 *
 * /native `YankiMediaService.onVolumeStep` birebir aynı kuralları uygular:
 *  • aynı (eski,yeni) çifti 150 ms içinde tekrar → yok say (OEM tekrarı),
 *  • tetikten sonra 1 sn soğuma,
 *  • sıkı sıra: kolun ARASINA gelen başka adım kolu SIFIRLAR — bu yüzden
 *    ses tuşunu tutma rampası (U,U,U,…) asla tetiklemez; pencere dolunca
 *    gelen UP yeniden kurar, DOWN kolu bırakır.
 */

/** Aynı (eski,yeni) çifti bu süre içinde tekrar gelirse yok say. */
export const COMBO_DEDUPE_MS = 150;

/** Tetikten sonra bu süre boyunca kombosu kabul edilmez. */
export const COMBO_COOLDOWN_MS = 1000;

export type ComboResult =
  /** yukarı→aşağı tamamlandı — tetikle */
  | 'trigger'
  /** ilk yukarı adım — kol kuruldu */
  | 'armed'
  /** sıra bozuldu (kola ikinci yukarı geldi) — kol sıfırlandı */
  | 'reset'
  /** pencere doldu, yeni yukarı ile yeniden kuruldu */
  | 'rearm'
  /** yok sayıldı (durgun-aşağı / aynı değeri / tekrar / soğuma) */
  | 'ignore';

export class VolumeComboMachine {
  private armedAt: number | null = null;
  private cooldownUntil = 0;
  private lastOld = Number.NaN;
  private lastNew = Number.NaN;
  private lastAt = 0;

  constructor(private readonly windowMs: number) {}

  /** Yapılandırma yeniden yüklendi — kol/soğuma/tekrar belleğini temizle. */
  reset(): void {
    this.armedAt = null;
    this.cooldownUntil = 0;
    this.lastOld = Number.NaN;
    this.lastNew = Number.NaN;
    this.lastAt = 0;
  }

  /** Bir STREAM_MUSIC adımı. `now` System.currentTimeMillis() karşılığı. */
  step(oldVol: number, newVol: number, now: number): ComboResult {
    if (newVol === oldVol) return 'ignore';
    if (
      oldVol === this.lastOld &&
      newVol === this.lastNew &&
      now - this.lastAt < COMBO_DEDUPE_MS
    ) {
      return 'ignore';
    }
    this.lastOld = oldVol;
    this.lastNew = newVol;
    this.lastAt = now;
    if (now < this.cooldownUntil) return 'ignore';

    const up = newVol > oldVol;
    if (this.armedAt === null) {
      if (!up) return 'ignore';
      this.armedAt = now;
      return 'armed';
    }
    if (now - this.armedAt > this.windowMs) {
      // Pencere doldu: yukarı yeniden kurar, aşağı kolu bırakır.
      this.armedAt = up ? now : null;
      return up ? 'rearm' : 'reset';
    }
    if (up) {
      // Pencere içinde ikinci yukarı → sıkı sıra bozuldu (rampa koruması).
      this.armedAt = null;
      return 'reset';
    }
    this.armedAt = null;
    this.cooldownUntil = now + COMBO_COOLDOWN_MS;
    return 'trigger';
  }
}
