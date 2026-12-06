export type AppMode = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  model?: string;
  isError?: boolean;
}

export interface Reminder {
  id: string;
  text: string;
  dueAt: number; // timestamp ms
  done: boolean;
  createdAt: number;
  notificationId?: string;
}

export type ActiveTab = 'chat' | 'reminders';
