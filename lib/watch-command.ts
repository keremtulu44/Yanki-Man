import type { WatchItem, WatchSource } from './types';

export function parseWatchCommand(input:string): Partial<WatchItem>|null{
  const lower=input.toLowerCase();
  // Only imperative phrases trigger a write. 'takip ettiğim' / 'izlediğim' are reads.
  const command=/(?:takip et|izle|gözlemle|watch|follow)(?=$|[^\p{L}])/iu;
  if(!command.test(lower)) return null;
  let query=input.replace(/(?:takip et|izle|gözlemle|watch|follow)(?=$|[^\p{L}])|şunu|bunu|onu/giu,'').trim();
  query=query.replace(/^[,\s]+/,'').replace(/[,.\s]+$/,'').trim();
  if(!query) return null;
  let interval=60;
  if(lower.includes('15 dakika')||lower.includes('çeyrek saat')) interval=15;
  else if(lower.includes('30 dakika')) interval=30;
  else if(lower.includes('her saat')||lower.includes('saatlik')) interval=60;
  else if(lower.includes('günlük')||lower.includes('her gün')) interval=1440;
  let source:WatchSource='web';
  if(lower.includes('telegram')) source='telegram';
  else if(lower.includes('bildirim')||lower.includes('whatsapp')||lower.includes('sms')) source='notification';
  return { query, source, intervalMinutes:interval, enabled:true, alertThreshold:'değişirse' };
}

