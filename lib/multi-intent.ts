/** Split only independently explicit feature clauses; never split a subject containing “ve”. */
import { isRoutineSetupIntent } from './routine-command';
import { isExplicitWebRequest } from './web-intent';

export type FeatureIntent = 'reminder' | 'record' | 'observer' | 'routine' | 'research';

export function explicitFeatureIntent(text: string): FeatureIntent | null {
  const lower = text.toLocaleLowerCase('tr-TR').trim();
  if (isExplicitWebRequest(text)) return 'research';
  if (/\bhat[ıi]rlat(?:ma\s+(?:kur|ekle|oluştur|olustur|ayarla))?(?=$|[^\p{L}])|\bhat[ıi]rlat[ıi]c[ıi]\s+(?:kur|ekle|oluştur|olustur|ayarla)\b/u.test(lower)) return 'reminder';
  if (isRoutineSetupIntent(lower)) return 'routine';
  if (/\b(?:takip\s+et|gözlemle|gozlemle)\b/u.test(lower)) return 'observer';
  const recordNoun = /(?:not|kayıt|kayit|görev|gorev|yapılacak|yapilacak|(?:^|[^\p{L}\p{N}])task(?:$|[^\p{L}\p{N}]))/u;
  const recordVerb = /(?:^|[^\p{L}\p{N}])(?:ekle|kaydet|oluştur|olustur|yaz|güncelle|guncelle|değiştir|degistir|düzelt|duzelt|sil|göster|goster|bul|ara|oku|listele|aç|ac|bak|getir|tamamla|tamamlandı|tamamlandi|bitir|bitti|işaretle|isaretle|yeniden\s+aç|yeniden\s+ac)(?=$|[^\p{L}\p{N}])/u;
  if (recordNoun.test(lower) && recordVerb.test(lower)) return 'record';
  return null;
}

export function splitIndependentIntents(text: string): string[] | null {
  const split = (part: string): string[] => {
    const connectors = [...part.matchAll(/(?:[,;]\s*|\s+)(?:ve|ayrıca|ayrica|bir de|bu arada)\s+/giu)];
    for (const match of connectors) {
      const at = match.index ?? -1;
      if (at < 0) continue;
      const left = part.slice(0, at).trim();
      const right = part.slice(at + match[0].length).trim();
      if (!left || !right || !explicitFeatureIntent(left) || !explicitFeatureIntent(right)) continue;
      return [left, ...split(right)];
    }
    return [part];
  };
  const parts = split(text);
  return parts.length > 1 && parts.length <= 4 ? parts : null;
}
