export type AppMode = 'idle' | 'listening' | 'thinking' | 'speaking';
export interface Message { id:string; role:'user'|'assistant'; content:string; timestamp:number; model?:string; isError?:boolean; }
export interface Reminder { id:string; text:string; dueAt:number; done:boolean; createdAt:number; notificationId?:string; }
export type ActiveTab = 'chat' | 'reminders' | 'memory' | 'research' | 'notifications' | 'telegram';
export interface MemoryRecord { id:string; text:string; sourceChatIds?:string; createdAt:number; }
export interface SummaryRecord { id:string; periodStart:number; periodEnd:number; summary:string; messageCount:number; createdAt:number; }
export interface TelegramConfig { botToken:string; chatId:string; enabled:boolean; }
export interface NotificationItem { id:string; app:string; title:string; text:string; timestamp:number; read:boolean; important?:boolean; }
export interface ResearchJob { id:string; query:string; status:'idle'|'searching'|'analyzing'|'done'|'error'; webResults?:string; result?:string; sources?:string[]; createdAt:number; durationMs?:number; }
