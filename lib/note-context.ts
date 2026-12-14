/** Conservative references for a note actually opened through the verified record tool. */
export interface SelectedNoteReference { id: string; title: string; version: number }

const fold = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/[’']/g, '').trim();

export function notePaginationRequest(text: string): boolean {
  return /(?:sonraki|devam|diğer|diger)\s+(?:sayfa|notlar|kayıtlar|kayitlar)|(?:notları|notlari|kayıtları|kayitlari)\s+(?:devam|sonraki)|(?:notları|notlari|kayıtları|kayitlari)\s+devam\s+ettir/iu.test(fold(text));
}

/** Only direct pronouns are eligible; explicit different titles are not inferred. */
export function noteReferenceRequest(text: string): boolean {
  return /^(?:bu|şu|o|bunu|şunu|onu|buna|şuna|ona)\s+(?:(?:not|notu|notun|notunu|nota|notta|notuma)\b|(?:ekle|sil|güncelle|guncelle|değiştir|degistir|düzelt|duzelt|kaydet|yaz|oku|aç|ac|göster|goster)\b|[^\s]+\s+(?:ekle|sil|güncelle|guncelle|değiştir|degistir|düzelt|duzelt|kaydet|yaz)\b)|^notuma\s+.+\s+(?:ekle|yaz)\b/iu.test(fold(text));
}

export function explicitNoteRead(text: string): boolean {
  return /\b(?:notu|notunu|notum|notumu|notun|not)\s+(?:oku|aç|ac|göster|goster|bak|getir)\b|\b(?:oku|aç|ac|göster|goster)\s+(?:bu|şu|o)?\s*not/u.test(fold(text));
}

/** A bounded title/search hint for the model index, never a record ID or authorization. */
export function noteSearchQuery(text: string): string | undefined {
  const value = fold(text).replace(/[“”"‘’]/g, '');
  const explicit = value.match(/(?:notlar|notlari|kayıtlar|kayitlar)(?:ım|im|ı|i|ımda|imda|da|de)?\s+(?:(?:içinde|icinde)\s+(?:ara|bul)|ara|bul)\s*[:：]?\s*(.+)/u);
  if (explicit) return explicit[1].replace(/\s+(?:ara|bul|göster|goster)$/u, '').replace(/[.!?]+$/u, '').trim().slice(0, 100) || undefined;
  const title = value.match(/(?:^|\s)([\p{L}\p{N}][\p{L}\p{N}\s-]{1,75}?)\s+not(?:u|unu|um|umu|un|a|una|ta|tan)?\b/u)?.[1];
  if (!title) return undefined;
  const clean = title.replace(/^(?:bana|lütfen|lutfen|şu|su|bu|o|benim|bir)\s+/u, '').trim();
  return clean.length >= 2 && !/^(?:not|notlar|kayıt|kayit|şu|su|bu|o|bana|benim)$/u.test(clean) ? clean.slice(0, 100) : undefined;
}
