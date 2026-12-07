/**
 * Testte mobil bağımlılıkların yerine geçen BOŞ modül.
 *
 * Amaç: `lib/agent` / `lib/approval` gibi dosyalar `apiwrapper` üzerinden
 * `expo-sqlite`'a ulaşıyor. Node testinde bu native modüller yüklenemez.
 * Burada davranış TAKLİT EDİLMİYOR — yalnız modül çözümlemesi geçsin diye
 * var. Test edilen kod yolları bu modüllere gerçekte dokunmuyor
 * (`isApiReady()` false döner, DB çağrıları enjekte edilir).
 */
export default {};
export const SQLite = {};
export const SecureStore = {};
export const Constants = {};
export const Platform = { OS: 'android' };
