/** Split only independently explicit feature clauses; never split a subject containing “ve”. */
import { isRoutineSetupIntent } from './routine-command';

export type FeatureIntent = 'reminder' | 'record' | 'observer' | 'routine' | 'research';

export function explicitFeatureIntent(text: string): FeatureIntent | null {
  const lower = text.toLocaleLowerCase('tr-TR').trim();
  if (/\b(?:kalıcı\s+|kalici\s+)?(?:araştırma|arastirma)(?:\s+i[şs]i)?\s+(?:başlat|baslat)\b/u.test(lower) || /^(?:lütfen\s+|lutfen\s+)?ara[şs]t[ıi]r\s+\S/u.test(lower)) return 'research';
  if (/\bhat[ıi]rlat(?:ma\s+(?:kur|ekle|oluştur|olustur|ayarla))?(?=$|[^\p{L}])|\bhat[ıi]rlat[ıi]c[ıi]\s+(?:kur|ekle|oluştur|olustur|ayarla)\b/u.test(lower)) return 'reminder';
  if (isRoutineSetupIntent(lower)) return 'routine';
  if (/\b(?:takip\s+et|gözlemle|gozlemle)\b/u.test(lower)) return 'observer';
  if (/(?:not|kayıt|kayit)/u.test(lower) && /\b(?:ekle|kaydet|oluştur|olustur|yaz|güncelle|guncelle|değiştir|degistir|düzelt|duzelt|sil|göster|goster|bul|ara|oku|listele|aç|ac|bak|getir)\b/u.test(lower)) return 'record';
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
