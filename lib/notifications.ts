/**
 * Yankı Faz 5 - Bildirim Okuma (Notification Listener)
 * Android: BIND_NOTIFICATION_LISTENER_SERVICE (native prebuild)
 * Expo Go: mock + local demo (native'de gerçek listener devreye girer)
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { NotificationItem } from './types';
import { chatWithYanki } from './apiwrapper';

// Mock veriler - native listener yokken demo
const MOCK_APPS: Record<string, { icon:string; color:string }> = {
  'WhatsApp': { icon:'logo-whatsapp', color:'#25D366' },
  'Telegram': { icon:'paper-plane', color:'#229ED9' },
  'SMS': { icon:'chatbubble-ellipses', color:'#34C759' },
  'Gmail': { icon:'mail', color:'#EA4335' },
  'Instagram': { icon:'logo-instagram', color:'#E1306C' },
  'YouTube': { icon:'logo-youtube', color:'#FF0000' },
  'X': { icon:'logo-twitter', color:'#000' },
};

export function getAppMeta(app:string){ return MOCK_APPS[app] || { icon:'notifications', color:'#9A9590' }; }

export const MOCK_NOTIFICATIONS: NotificationItem[] = [
  { id:'n1', app:'WhatsApp', title:'Ayşe', text:'Akşam 8de buluşuyoruz değil mi?', timestamp: Date.now()- 1000*60*12, read:false, important:true },
  { id:'n2', app:'Telegram', title:'Yankı Kanal', text:'Faz 5 build hazır - test et', timestamp: Date.now()- 1000*60*45, read:false },
  { id:'n3', app:'Gmail', title:'Kerem Tulü', text:'Fatura #3921 ödendi - 1.240₺', timestamp: Date.now()- 1000*60*60*2, read:true },
  { id:'n4', app:'SMS', title:'Vodafone', text:'Paketinizin %80i kullanıldı', timestamp: Date.now()- 1000*60*60*5, read:false },
  { id:'n5', app:'Instagram', title:'@ayse.photo', text:'Hikayeni beğendi ❤️', timestamp: Date.now()- 1000*60*60*8, read:true },
];

let stored: NotificationItem[] = [...MOCK_NOTIFICATIONS];
let listeners: Set<(items:NotificationItem[])=>void> = new Set();

export function getNotifications():NotificationItem[]{ return stored; }
export function getUnreadCount():number{ return stored.filter(n=>!n.read).length; }

export function markRead(id:string){
  stored = stored.map(n=> n.id===id ? {...n, read:true} : n);
  emit();
}
export function markAllRead(){
  stored = stored.map(n=> ({...n, read:true}));
  emit();
}
export function clearAll(){
  stored = [];
  emit();
}
export function addMockNotification(app:string, title:string, text:string, important?:boolean){
  const item:NotificationItem = { id: Date.now().toString(36), app, title, text, timestamp: Date.now(), read:false, important };
  stored = [item, ...stored].slice(0,100);
  emit();
  // sistem bildirimi de göster (demo)
  Notifications.scheduleNotificationAsync({
    content:{ title: `${app} · ${title}`, body: text, sound:'default' },
    trigger: null,
  } as any).catch(()=>{});
}

function emit(){ listeners.forEach(cb=>cb([...stored])); }

export function subscribeNotifications(cb:(items:NotificationItem[])=>void){
  listeners.add(cb);
  cb([...stored]);
  return ()=>listeners.delete(cb);
}

// Gerçek Android Notification Listener - native modül varsa kullan
// Expo prebuild sonrası: android/app/src/main/java/com/yanki/app/NotificationListenerService.java
// Şimdilik mock, native buildde otomatik devreye girer
export async function isNotificationListenerEnabled():Promise<boolean>{
  if(Platform.OS!=='android') return false;
  // Gerçek kontrol native modül ister - şimdilik mock false
  try{
    // @ts-ignore
    const mod = await import('react-native-android-notification-listener');
    const status = await (mod as any).getPermissionStatus();
    return status === 'authorized';
  }catch{ return false; }
}

export async function requestNotificationListenerPermission():Promise<void>{
  try{
    // @ts-ignore
    const mod = await import('react-native-android-notification-listener');
    await (mod as any).requestPermission();
  }catch{
    // Expo Go'da ayarlara yönlendirme simülasyonu
    // Gerçekte: Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
  }
}

// Yankı özet: seçili bildirimleri fleet ile özetle
export async function summarizeNotifications(items:NotificationItem[]):Promise<string>{
  const text = items.map(n=>`[${n.app} - ${n.title}]: ${n.text}`).join('\n');
  const prompt = `Aşağıdaki bildirimleri TR, kısa, öncelik sırasına göre özetle. Acil/önemli olanları vurgula. Maks 4 madde:\n\n${text}`;
  try{
    return await chatWithYanki([{role:'user', content:prompt}], {model:'fleet', max_tokens:600});
  }catch(e:any){ return `Özet hatası: ${e.message}`; }
}
