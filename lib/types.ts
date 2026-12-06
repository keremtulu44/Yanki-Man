export type AppMode = 'idle' | 'listening' | 'thinking' | 'speaking';
export interface Message { id:string; role:'user'|'assistant'; content:string; timestamp:number; model?:string; isError?:boolean; }
export interface Reminder { id:string; text:string; dueAt:number; done:boolean; createdAt:number; notificationId?:string; }
export type ActiveTab = 'chat' | 'reminders' | 'memory' | 'telegram';
export interface MemoryRecord { id:string; text:string; sourceChatIds?:string; createdAt:number; }
export interface SummaryRecord { id:string; periodStart:number; periodEnd:number; summary:string; messageCount:number; createdAt:number; }
export interface TelegramConfig { botToken:string; chatId:string; enabled:boolean; }
