export type AppMode = 'idle' | 'starting' | 'listening' | 'thinking' | 'speaking';
export interface Message {
  id:string;
  role:'user'|'assistant';
  content:string;
  timestamp:number;
  model?:string;
  /** Kaynak işareti; kuyruktaki sesli istek yeni bir mikrofon turu başlatmaz. */
  origin?:'typed'|'voice';
  isError?:boolean;
  /** Akış sürerken true — imleç gösterilir */
  streaming?:boolean;
  /** Yönlendirme etiketi: "Canlı web araması" gibi */
  routeLabel?:string;
  /** "Detaylandır" düğmesi gösterilsin mi */
  expandable?:boolean;
  /** Detay isteğinde kullanılacak özgün soru */
  sourceQuestion?:string;
  /** Güvenilmeyen araştırma sonucu bağlamı; yalnız bu oturumda tutulur. */
  observerContext?: import('./observer-delivery').ObserverAlertContext;
  researchContext?:{
    kind:'research';
    query:string;
    result:string;
    sources?:string[];
    timestamp?:number;
  };
  /** Bu mesaj önceki kısa yanıtın detayı mı */
  detailOf?:string;
}
export type DeliveryMode = 'notification' | 'headphone_voice';
export interface Reminder { id:string; text:string; dueAt:number; done:boolean; createdAt:number; notificationId?:string; timezone?:string; deliveryMode?:DeliveryMode; }
export type ActiveTab = 'chat' | 'reminders' | 'memory' | 'research' | 'notifications' | 'telegram' | 'observer';
export interface MemoryRecord { id:string; text:string; sourceChatIds?:string; createdAt:number; }
export interface SummaryRecord { id:string; periodStart:number; periodEnd:number; summary:string; messageCount:number; createdAt:number; }
export interface TelegramConfig { botToken:string; chatId:string; enabled:boolean; }
export interface NotificationItem { id:string; app:string; title:string; text:string; timestamp:number; read:boolean; important?:boolean; }
export interface ResearchJob { id:string; persistentId?:string; query:string; status:'idle'|'searching'|'analyzing'|'done'|'error'; webResults?:string; result?:string; sources?:string[]; createdAt:number; durationMs?:number; }
// Faz 7
export type WatchSource = 'web' | 'telegram' | 'notification' | 'custom';
export type RoutineTriggerType = 'time' | 'interval' | 'event' | 'watch';
export type RoutineActionType = 'notify' | 'speak' | 'research' | 'telegram' | 'summary';
export interface WatchThreshold {
  value: number;
  unit: '%' | '°C';
  direction: 'both';
  baselineValue: number | null;
  baselineUnit: string | null;
  lastNotifiedValue: number | null;
  /** Actual completed TTS baseline; distinct from system notification scheduling. */
  lastSpokenValue?: number | null;
  lastSpokenAt?: number | null;
}
export interface WatchItem {
  id:string;
  query:string;
  source:WatchSource;
  intervalMinutes:number;
  lastCheck:number|null;
  lastValue:string|null;
  lastChange:number|null;
  enabled:boolean;
  alertThreshold:string;
  /** Optional numeric threshold; absent on legacy text-change watches. */
  threshold?: WatchThreshold;
  createdAt:number;
  checkCount:number;
  changeCount:number;
}
export interface Routine {
  id:string;
  name:string;
  description:string;
  icon:string;
  trigger:{ type:RoutineTriggerType; time?:string; intervalMinutes?:number; event?:string; watchId?:string; };
  actions:{ type:RoutineActionType; content?:string; query?:string; includePersonalContext?:boolean }[];
  enabled:boolean;
  /** Legacy routines without a delivery preference retain their previous behavior. */
  delivery?:DeliveryMode;
  lastRun:number|null;
  nextRun:number|null;
  runCount:number;
  createdAt:number;
  lastStatus?: 'never' | 'completed' | 'partial' | 'failed';
  lastError?: string | null;
}
export interface ObservationLog {
  id:string;
  watchId:string;
  watchQuery:string;
  oldValue:string|null;
  newValue:string;
  changed:boolean;
  summary:string;
  timestamp:number;
  sourceUrl?:string;
  measurementAt?:number;
  numericValue?:number;
  measurementUnit?:string;
}
