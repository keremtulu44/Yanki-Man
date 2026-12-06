/**
 * Yankı - Faz 5 + 6 + Görsel Upgrade: Gece Radyosu
 * Faz 5: Bildirim okuma (mock + native)
 * Faz 6: Araştırma ajanı (web→deep)
 * Görsel: sıcak antrasit gradient + glow + premium kartlar
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MicButton } from '../components/MicButton';
import { Waveform } from '../components/Waveform';
import { ChatBubble } from '../components/ChatBubble';
import { YankiHeader } from '../components/YankiHeader';
import { ReminderCard } from '../components/ReminderCard';
import { ReminderInput } from '../components/ReminderInput';
import { NotificationCard } from '../components/NotificationCard';
import { ResearchCard } from '../components/ResearchCard';
import { SearchBar } from '../components/SearchBar';
import { MemoryCard } from '../components/MemoryCard';
import { TelegramSettings } from '../components/TelegramSettings';
import { theme } from '../lib/theme';
import { chatWithYanki, getApiConfig, ChatMessage } from '../lib/apiwrapper';
import { startListening, stopListening, isSpeechAvailable } from '../lib/speech';
import { speak, stopSpeaking, addTTSListener } from '../lib/tts';
import { Message, AppMode, Reminder, ActiveTab, MemoryRecord, SummaryRecord, NotificationItem, ResearchJob } from '../lib/types';
import { saveChatMessage, getChatHistory, clearHistory, getChatCount, getReminders, clearDoneReminders, deleteMemory as deleteMemoryDB } from '../lib/storage';
import { getMemories, getSummaries } from '../lib/storage';
import { isReminderIntent, createReminderFromNaturalLanguage, markReminderDone, deleteReminderWithNotification, checkOverdueAndNotify } from '../lib/reminders';
import { buildSmartContext, maybeSummarize, extractAndSaveMemory } from '../lib/memory';
import { getTelegramConfig, sendTelegramMessage, startTelegramPolling, stopTelegramPolling, isTelegramConfigured } from '../lib/telegram';
import { getNotifications, subscribeNotifications, markRead, markAllRead, clearAll, addMockNotification, summarizeNotifications, getUnreadCount } from '../lib/notifications';
import { getResearchJobs, subscribeResearch, createResearchJob, deleteResearchJob, clearResearchJobs } from '../lib/research';

export default function Home(){
  const [messages, setMessages] = useState<Message[]>([]);
  const [filteredMessages, setFilteredMessages] = useState<Message[]|null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [memorySearch, setMemorySearch] = useState('');
  const [filteredMemories, setFilteredMemories] = useState<MemoryRecord[]|null>(null);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AppMode>('idle');
  const [partialText, setPartialText] = useState('');
  const [selectedModel, setSelectedModel] = useState<'fast'|'fleet'|'deep'|'web'>('fast');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [apiOk, setApiOk] = useState<boolean|null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [summaries, setSummaries] = useState<SummaryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [researchJobs, setResearchJobs] = useState<ResearchJob[]>([]);
  const [researchInput, setResearchInput] = useState('');
  const [chatCount, setChatCount] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [telegramOk, setTelegramOk] = useState(false);
  const flatRef = useRef<FlatList>(null);
  const cfg = getApiConfig();

  const loadHistory = useCallback(async()=>{
    try{
      const h=await getChatHistory(200);
      if(h.length>0) setMessages(h.map(r=>({id:r.id, role:r.role as any, content:r.content, timestamp:r.createdAt, model:r.model||undefined})));
      else setMessages([{id:'welcome', role:'assistant', content:'Selam, ben Yankı 🌙 — Gece Radyosu\n\nFaz 5+6 aktif:\n• Bildirimleri okurum, özetlerim\n• Derin araştırma: web (Exa) → deep analiz\n\n"Yarın 09:00 hatırlat" veya "yapay zeka nedir araştır" de. Tasarım yenilendi ✨', timestamp:Date.now()}]);
      setChatCount(await getChatCount());
    }catch{} finally{ setHistoryLoaded(true); }
  },[]);
  const loadReminders = useCallback(async()=>{ try{ setReminders(await getReminders('all')); }catch{} },[]);
  const loadMemories = useCallback(async()=>{ try{ const [mems,sums]=await Promise.all([getMemories(50), getSummaries(5)]); setMemories(mems); setSummaries(sums);}catch{} },[]);
  const loadTelegram = useCallback(async()=>{ setTelegramOk(await isTelegramConfigured()); },[]);

  useEffect(()=>{
    setApiOk(!!(cfg.url && cfg.key && !cfg.key.includes('buraya-gercek')));
    loadHistory(); loadReminders(); loadMemories(); loadTelegram();
    const iv=setInterval(async()=>{ const o=await checkOverdueAndNotify(); if(o.length>0) loadReminders(); },60000);
    startTelegramPolling(async()=>{ loadHistory(); loadMemories(); }).catch(()=>{});
    const unsubNotifs=subscribeNotifications(setNotifications);
    const unsubResearch=subscribeResearch(setResearchJobs);
    return ()=>{ clearInterval(iv); stopTelegramPolling(); unsubNotifs(); unsubResearch(); };
  },[]);

  // search
  useEffect(()=>{ if(!searchQuery.trim()){ setFilteredMessages(null); return; } const l=searchQuery.toLowerCase(); setFilteredMessages(messages.filter(m=>m.content.toLowerCase().includes(l))); },[searchQuery,messages]);
  useEffect(()=>{ if(!memorySearch.trim()){ setFilteredMemories(null); return; } const l=memorySearch.toLowerCase(); setFilteredMemories(memories.filter(m=>m.text.toLowerCase().includes(l))); },[memorySearch, memories]);
  useEffect(()=>{ const unsub=addTTSListener(s=>{ if(s==='speaking') setMode('speaking'); else if(s==='idle' && mode==='speaking') setMode('idle'); }); return ()=>{unsub();}; },[mode]);

  const addMessage=(m:Message)=>{ setMessages(prev=>[...prev,m]); setChatCount(c=>c+1); saveChatMessage({id:m.id, role:m.role, content:m.content, model:m.model, createdAt:m.timestamp}); setTimeout(()=>flatRef.current?.scrollToEnd({animated:true}),100); };

  const handleNaturalReminder=async(inputText:string):Promise<boolean>=>{
    const r=await createReminderFromNaturalLanguage(inputText);
    if(r){
      await loadReminders();
      addMessage({id:`sys-${Date.now()}`, role:'assistant', content:`✅ "${r.text}"\n⏰ ${new Date(r.dueAt).toLocaleString('tr-TR',{day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})}`, timestamp:Date.now()});
      if(telegramOk) sendTelegramMessage(`⏰ ${r.text} - ${new Date(r.dueAt).toLocaleString('tr-TR')}`).catch(()=>{});
      if(ttsEnabled) setTimeout(()=>speak(`${r.text} hatırlatıcı kurdum`),400);
      return true;
    }
    return false;
  };

  const handleSend=async(textRaw?:string)=>{
    const text=(textRaw??input).trim(); if(!text) return;
    if(text.toLowerCase().startsWith('/telegram')){ setActiveTab('telegram'); setInput(''); return; }
    if(text.toLowerCase().startsWith('/araştır') || text.toLowerCase().startsWith('/arastir')){
      const q=text.replace(/\/araştır|\/arastir/i,'').trim() || text;
      setActiveTab('research'); setResearchInput(q); handleResearch(q); setInput(''); return;
    }
    if(isReminderIntent(text)){ const ok=await handleNaturalReminder(text); if(ok){ setInput(''); setPartialText(''); return; } }
    const userMsg:Message={id:Date.now().toString(), role:'user', content:text, timestamp:Date.now()};
    addMessage(userMsg); setInput(''); setPartialText(''); setMode('thinking');
    try{
      if(!apiOk) throw new Error('API eksik');
      const allHistory=await getChatHistory(200);
      const smartCtx=await buildSmartContext(text, allHistory);
      const reply=await chatWithYanki(smartCtx, {model:selectedModel, max_tokens:selectedModel==='deep'?2000:1000});
      const assistantMsg:Message={id:(Date.now()+1).toString(), role:'assistant', content:reply, timestamp:Date.now(), model:selectedModel};
      addMessage(assistantMsg); setMode('idle');
      extractAndSaveMemory(text, reply).then(()=>loadMemories()).catch(()=>{});
      maybeSummarize().then(d=>{ if(d) loadMemories(); }).catch(()=>{});
      if(telegramOk) sendTelegramMessage(`${text}\n\n→ ${reply.slice(0,800)}`).catch(()=>{});
      if(ttsEnabled){ setMode('speaking'); await speak(reply, {language: /[ğüşöçıİĞÜŞÖÇ]/.test(reply)?'tr-TR':'en-US'}); setMode('idle'); }
    }catch(e:any){ addMessage({id:(Date.now()+1).toString(), role:'assistant', content:`⚠️ ${e?.message||String(e)}`, timestamp:Date.now(), isError:true}); setMode('idle'); }
  };

  const handleMicPress=async()=>{
    if(mode==='listening'){ await stopListening(); setMode('idle'); if(partialText.trim()) handleSend(partialText); return; }
    if(mode==='speaking'){ await stopSpeaking(); setMode('idle'); return; }
    const av=await isSpeechAvailable(); if(!av){ Alert.alert('Mikrofon','Desteklenmiyor'); return; }
    setPartialText(''); setMode('listening');
    try{ await startListening({onStart:()=>setMode('listening'), onPartial:t=>setPartialText(t), onResult:t=>{ setPartialText(t); setMode('idle'); handleSend(t); }, onError:()=>setMode('idle'), onEnd:()=>setMode('idle'), onVolume:()=>{}}, 'tr-TR'); }catch(e:any){ setMode('idle'); Alert.alert('Hata',e.message); }
  };

  const handleResearch=async(q?:string)=>{
    const query=(q||researchInput).trim(); if(!query){ Alert.alert('Soru yaz','Örn: Yapay zeka 2026 trendleri'); return; }
    await createResearchJob(query); setResearchInput('');
  };

  const handleClear=()=>{
    if(activeTab==='chat') Alert.alert('Temizle?', `${chatCount} mesaj`, [{text:'İptal', style:'cancel'}, {text:'Sil', style:'destructive', onPress:async()=>{ await clearHistory(); setMessages([{id:`w-${Date.now()}`, role:'assistant', content:'Temizlendi 🌙', timestamp:Date.now()}]); setChatCount(1); setSearchQuery(''); }}]);
    else if(activeTab==='reminders') Alert.alert('Bitenleri sil?', 'Tamamlananlar', [{text:'İptal', style:'cancel'}, {text:'Sil', style:'destructive', onPress:async()=>{ await clearDoneReminders(); loadReminders(); }}]);
    else if(activeTab==='notifications') Alert.alert('Bildirimleri temizle?', 'Tümü silinecek', [{text:'İptal', style:'cancel'}, {text:'Sil', style:'destructive', onPress:()=>clearAll()}]);
    else if(activeTab==='research') Alert.alert('Araştırmaları sil?', 'Tümü', [{text:'İptal', style:'cancel'}, {text:'Sil', style:'destructive', onPress:()=>clearResearchJobs()}]);
  };
  const openSettings=()=>Alert.alert('Yankı Gece Radyosu', `Tab: ${activeTab}\nModel: ${selectedModel}\nAPI: ${cfg.url?'✅':'⚠️'}\nGeçmiş: ${chatCount} | Hafıza: ${memories.length} | Özet: ${summaries.length}\nBildirim: ${getUnreadCount()} okunmadı | Araştırma: ${researchJobs.length}\nTelegram: ${telegramOk?'✅':'⚠️'}\n\nFaz 5: Bildirim okuma (mock→native)\nFaz 6: web(Exa)+deep araştırma`, [{text:'Kapat'}]);

  const handleAskYankiFromNotif=async(item:NotificationItem)=>{
    setActiveTab('chat');
    const q=`Şu bildirimi yorumla: [${item.app} - ${item.title}] ${item.text}`;
    handleSend(q);
  };
  const handleSummarizeAll=async()=>{
    if(notifications.length===0){ Alert.alert('Yok','Bildirim yok'); return; }
    setMode('thinking');
    const summary=await summarizeNotifications(notifications.filter(n=>!n.read));
    addMessage({id:`sum-${Date.now()}`, role:'assistant', content:`🔔 Bildirim özeti:\n\n${summary}`, timestamp:Date.now()});
    setMode('idle'); setActiveTab('chat');
    if(ttsEnabled) speak(summary);
  };

  const models: Array<{id:'fast'|'fleet'|'deep'|'web', label:string}>=[{id:'fast',label:'fast'},{id:'fleet',label:'fleet'},{id:'deep',label:'deep'},{id:'web',label:'web'}];
  const pending=reminders.filter(r=>!r.done); const done=reminders.filter(r=>r.done);
  const displayMessages=filteredMessages ?? messages;
  const displayMemories=filteredMemories ?? memories;
  const unreadCount=getUnreadCount();

  return (
    <SafeAreaView style={styles.safe} edges={['top','bottom']}>
      {/* Gece Radyosu arkaplan glow */}
      <View style={styles.bgGlow1} pointerEvents="none" />
      <View style={styles.bgGlow2} pointerEvents="none" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS==='ios'?'padding':undefined}>
        <YankiHeader onClear={handleClear} onSettings={openSettings} isConnected={!!apiOk} />
        {/* Görsel tab bar - scrollable */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar} style={styles.tabBarWrap}>
          {(['chat','reminders','research','notifications','memory','telegram'] as ActiveTab[]).map(tab=>{
            const icons:Record<string,string>={chat:'chatbubble', reminders:'alarm', research:'compass', notifications:'notifications', memory:'bulb', telegram:'paper-plane'};
            const labels:Record<string,string>={chat:'Sohbet', reminders:'Hatırlat', research:'Araştır', notifications:'Bildirim', memory:'Hafıza', telegram:'Telegram'};
            const counts:Record<string,number>={chat:chatCount, reminders:pending.length, research:researchJobs.filter(j=>j.status!=='done'&&j.status!=='error').length, notifications:unreadCount, memory:memories.length, telegram:telegramOk?1:0};
            const isActive=activeTab===tab;
            return (
              <Pressable key={tab} onPress={()=>setActiveTab(tab)} style={[styles.tab, isActive&&styles.tabActive]}>
                <Ionicons name={icons[tab] as any} size={13} color={isActive?theme.colors.textOnPrimary:theme.colors.textMuted} />
                <Text style={[styles.tabText, isActive&&styles.tabTextActive]}>{labels[tab]}</Text>
                {counts[tab]>0 && <View style={[styles.badge, isActive&&styles.badgeActive, tab==='notifications'&&unreadCount>0&&styles.badgeImp]}><Text style={[styles.badgeText, isActive&&styles.badgeTextActive]}>{counts[tab]}</Text></View>}
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.modelBar}>
          {models.map(m=>(
            <Pressable key={m.id} onPress={()=>setSelectedModel(m.id)} style={[styles.chip, selectedModel===m.id&&styles.chipActive]}>
              <Text style={[styles.chipText, selectedModel===m.id&&styles.chipTextActive]}>{m.label}</Text>
            </Pressable>
          ))}
          <View style={styles.livePill}>
            <View style={[styles.liveDot, {backgroundColor: apiOk?theme.colors.primary:theme.colors.error}]} />
            <Text style={styles.liveText}>{apiOk?'canlı':'offline'}</Text>
          </View>
          <Pressable onPress={()=>setTtsEnabled(v=>!v)} style={[styles.tts, ttsEnabled&&styles.ttsOn]}>
            <Ionicons name={ttsEnabled?'volume-high':'volume-mute'} size={12} color={ttsEnabled?theme.colors.textOnPrimary:theme.colors.textMuted} />
          </Pressable>
        </View>

        {!apiOk && <View style={styles.warn}><Ionicons name="cloud-offline-outline" size={14} color="#92400E"/><Text style={styles.warnText}>Offline — geçmiş & hafıza burada, bildirimler mock</Text></View>}

        {activeTab==='chat' ? (
          <>
            <SearchBar value={searchQuery} onChange={setSearchQuery} placeholder="Geçmişte ara..." />
            {!historyLoaded ? <View style={styles.center}><ActivityIndicator color={theme.colors.primary}/><Text style={styles.centerText}>Yükleniyor...</Text></View> : (
              <FlatList ref={flatRef} data={displayMessages} keyExtractor={i=>i.id} renderItem={({item})=> <ChatBubble message={item} onSpeak={t=>speak(t)} />} style={styles.list} contentContainerStyle={{paddingVertical:12, paddingBottom:8}} onContentSizeChange={()=>flatRef.current?.scrollToEnd({animated:false})} ListEmptyComponent={<View style={styles.center}><Text style={styles.centerText}>Mesaj yok</Text></View>} ListFooterComponent={mode==='thinking' ? <View style={styles.thinking}><ActivityIndicator size="small" color={theme.colors.primary}/><Text style={styles.thinkingText}>Yankı düşünüyor…</Text></View> : searchQuery ? <Text style={styles.searchInfo}>{displayMessages.length} sonuç</Text> : null} />
            )}
            {mode==='listening' && <View style={styles.preview}><View style={styles.dot}/><Text style={styles.previewLabel}>Dinliyorum</Text><Text style={styles.previewText} numberOfLines={1}>{partialText||'Konuş...'}</Text></View>}
            {mode==='speaking' && <View style={styles.preview}><Ionicons name="volume-high" size={14} color="#F59E0B"/><Text style={[styles.previewLabel,{color:'#F59E0B'}]}>Okuyorum</Text><Pressable onPress={()=>stopSpeaking()} style={styles.stop}><Text style={styles.stopText}>durdur</Text></Pressable></View>}
            <View style={styles.wave}><Waveform active={mode==='listening'||mode==='speaking'} color={mode==='speaking'?'#F59E0B':theme.colors.primary} /><Text style={styles.hint}>17:00–22:00 · Gece Radyosu · "/araştır Yapay zeka" dene</Text></View>
            <View style={styles.mic}><MicButton state={mode} onPress={handleMicPress} /><Text style={styles.micLabel}>{mode==='listening'?'Dinliyorum':mode==='thinking'?'Düşünüyorum…':mode==='speaking'?'Okuyorum':'Dokun — Yankı uyanır'}</Text></View>
            <View style={styles.inputBar}>
              <View style={styles.inputWrap}>
                <TextInput value={input} onChangeText={setInput} placeholder='Yaz... "/araştır", "hatırlat", "hatırla"' placeholderTextColor={theme.colors.textDim} style={styles.input} multiline maxLength={2000} onSubmitEditing={()=>handleSend()} />
                {input.length>0 && <Pressable onPress={()=>setInput('')}><Ionicons name="close-circle" size={18} color={theme.colors.textDim}/></Pressable>}
              </View>
              <Pressable onPress={()=>handleSend()} disabled={!input.trim()||mode==='thinking'} style={[styles.send, (!input.trim()||mode==='thinking')&&styles.sendDis]}>
                {mode==='thinking'?<ActivityIndicator size="small" color="#fff"/>:<Ionicons name="send" size={18} color={!input.trim()?theme.colors.textDim:theme.colors.textOnPrimary}/>}
              </Pressable>
            </View>
          </>
        ) : activeTab==='reminders' ? (
          <FlatList data={[...pending, ...done]} keyExtractor={r=>r.id} ListHeaderComponent={<><ReminderInput onCreate={()=>{}} onNaturalCreate={handleNaturalReminder} />{pending.length===0&&done.length===0 ? <View style={styles.center}><Ionicons name="alarm-outline" size={28} color={theme.colors.textDim}/><Text style={styles.centerText}>Henüz yok</Text><Text style={styles.sub}>Örn: "yarın 09:00 toplantı"</Text></View> : <View style={styles.sectionHead}><Text style={styles.sectionText}>{pending.length} aktif · {done.length} tamamlandı</Text></View>}</>} renderItem={({item})=> <ReminderCard reminder={item} onToggle={async(id,done)=>{ await markReminderDone(id,done); setReminders(await getReminders('all')); }} onDelete={async(id)=>{ Alert.alert('Sil?','Silinecek',[{text:'İptal', style:'cancel'}, {text:'Sil', style:'destructive', onPress:async()=>{ await deleteReminderWithNotification(id); setReminders(await getReminders('all')); }}]); }}/>} contentContainerStyle={{paddingBottom:24, paddingTop:4}} style={{flex:1}} />
        ) : activeTab==='research' ? (
          <View style={{flex:1}}>
            <View style={styles.researchInputWrap}>
              <View style={styles.researchInputBox}>
                <Ionicons name="compass-outline" size={16} color={theme.colors.primary} />
                <TextInput value={researchInput} onChangeText={setResearchInput} placeholder="Araştır: örn. Yapay zeka 2026, enflasyon yorumu..." placeholderTextColor={theme.colors.textDim} style={styles.researchInput} multiline />
              </View>
              <Pressable onPress={()=>handleResearch()} style={styles.researchBtn}>
                <Ionicons name="search" size={16} color={theme.colors.textOnPrimary} /><Text style={styles.researchBtnText}>Araştır</Text>
              </Pressable>
            </View>
            <View style={styles.researchHint}>
              <Ionicons name="information-circle-outline" size={11} color={theme.colors.textDim}/><Text style={styles.researchHintText}>web (Exa) → deep: kaynaklı, sentezlenmiş analiz</Text>
            </View>
            {researchJobs.length===0 ? (
              <View style={styles.center}><Ionicons name="compass-outline" size={32} color={theme.colors.textDim}/><Text style={styles.centerText}>Henüz araştırma yok</Text><Text style={styles.sub}>Yukarıya sor, Yankı web'de arayıp derin analiz yapacak</Text>
                <Pressable onPress={()=>{ setResearchInput('2026 yapay zeka trendleri neler?'); handleResearch('2026 yapay zeka trendleri neler?'); }} style={styles.demoBtn}><Text style={styles.demoText}>Demo: 2026 YZ trendleri</Text></Pressable>
              </View>
            ) : (
              <FlatList data={researchJobs} keyExtractor={j=>j.id} renderItem={({item})=> <ResearchCard job={item} onDelete={async id=>{ deleteResearchJob(id); }} onAskYanki={q=>{ setActiveTab('chat'); handleSend(q); }} />} contentContainerStyle={{paddingVertical:8, paddingBottom:24}} style={{flex:1}} />
            )}
          </View>
        ) : activeTab==='notifications' ? (
          <View style={{flex:1}}>
            <View style={styles.notifHeader}>
              <View style={styles.notifStat}><View style={[styles.notifDot, {backgroundColor: unreadCount>0?theme.colors.primary:theme.colors.textDim}]} /><Text style={styles.notifStatText}>{unreadCount} okunmadı · {notifications.length} toplam</Text></View>
              <Pressable onPress={handleSummarizeAll} style={styles.summarizeBtn}><Ionicons name="sparkles" size={12} color={theme.colors.primary}/><Text style={styles.summarizeText}>Özetle</Text></Pressable>
              <Pressable onPress={()=>markAllRead()} style={styles.markBtn}><Text style={styles.markText}>Hepsi okundu</Text></Pressable>
            </View>
            {/* Görsel uyarı - Notification Listener */}
            <View style={styles.listenerCard}>
              <View style={styles.listenerIcon}><Ionicons name="notifications-outline" size={18} color={theme.colors.primary}/></View>
              <View style={{flex:1, gap:4}}>
                <Text style={styles.listenerTitle}>Bildirim İzni {Platform.OS==='android' ? '(Native)' : '(Mock)'}</Text>
                <Text style={styles.listenerText}>Expo Go'da mock bildirimler. Prebuild APK'da gerçek Android Notification Listener devreye girer — WhatsApp/SMS anlık okunur.</Text>
              </View>
              <Pressable onPress={()=>{ addMockNotification('WhatsApp','Demo','Yeni mock bildirim eklendi!', true); }} style={styles.addMockBtn}><Ionicons name="add" size={14} color={theme.colors.textOnPrimary}/></Pressable>
            </View>
            <FlatList data={notifications} keyExtractor={n=>n.id} renderItem={({item})=> <NotificationCard item={item} onRead={markRead} onAskYanki={handleAskYankiFromNotif} />} contentContainerStyle={{paddingVertical:8, paddingBottom:24}} style={{flex:1}} ListEmptyComponent={<View style={styles.center}><Ionicons name="notifications-off-outline" size={28} color={theme.colors.textDim}/><Text style={styles.centerText}>Bildirim yok</Text></View>} />
          </View>
        ) : activeTab==='memory' ? (
          <FlatList data={filteredMemories ?? memories} keyExtractor={m=>m.id} ListHeaderComponent={
            <>
              <View style={styles.memoryHeader}>
                <View style={styles.memoryStat}><Ionicons name="bulb" size={14} color={theme.colors.primary}/><Text style={styles.statText}>{memories.length} anı</Text></View>
                <View style={styles.memoryStat}><Ionicons name="document-text-outline" size={14} color="#F59E0B"/><Text style={styles.statText}>{summaries.length} özet</Text></View>
                <Pressable onPress={async()=>{ await maybeSummarize(); const [mems,sums]=await Promise.all([getMemories(50), getSummaries(5)]); setMemories(mems); setSummaries(sums); }} style={styles.summarizeBtn}><Ionicons name="refresh" size={12} color={theme.colors.textOnPrimary}/><Text style={styles.summarizeText}>Özetle</Text></Pressable>
              </View>
              <SearchBar value={memorySearch} onChange={setMemorySearch} placeholder="Hafızada ara..." />
              {summaries.length>0 && <View style={styles.summariesWrap}><Text style={styles.summariesTitle}>📚 Özetler</Text>{summaries.map(s=>(<View key={s.id} style={styles.summaryCard}><Text style={styles.summaryDate}>{new Date(s.periodStart).toLocaleDateString('tr-TR')} - {new Date(s.periodEnd).toLocaleDateString('tr-TR')} · {s.messageCount} mesaj</Text><Text style={styles.summaryText}>{s.summary}</Text></View>))}</View>}
              {memories.length===0 && <View style={styles.center}><Ionicons name="bulb-outline" size={28} color={theme.colors.textDim}/><Text style={styles.centerText}>Henüz hafıza yok</Text><Text style={styles.sub}>Sohbette "adım X hatırla" de</Text></View>}
            </>
          } renderItem={({item})=> <MemoryCard memory={item} onDelete={async id=>{ await deleteMemoryDB(id); setMemories(await getMemories(50)); }}/>} contentContainerStyle={{paddingBottom:24}} style={{flex:1}} />
        ) : (
          <ScrollView style={{flex:1}} contentContainerStyle={{gap:12, paddingBottom:24}}>
            <TelegramSettings onConnected={async()=>setTelegramOk(await isTelegramConfigured())} />
            <View style={styles.tgInfo}><Text style={styles.tgTitle}>Durum: {telegramOk ? '✅ Bağlı' : '⚠️ Token ekle'}</Text><Text style={styles.tgText}>Bot aktifse Yankı yanıtları Telegram'a da gider.</Text><Pressable onPress={async()=>{ const c=await getTelegramConfig(); if(!c.botToken) Alert.alert('Eksik','Token ekle'); else { sendTelegramMessage('Yankı Faz 6 test ✅').then(()=>Alert.alert('Gönderildi','Telegram\'a gitti')).catch(e=>Alert.alert('Hata',e.message)); }}} style={styles.tgTestBtn}><Ionicons name="paper-plane" size={14} color={theme.colors.primary}/><Text style={styles.tgTestText}>Test gönder</Text></Pressable></View>
          </ScrollView>
        )}

        <Text style={styles.footer}>Gece Radyosu · Faz 5 Bildirim · Faz 6 Araştırma · Hafıza akıllı · Telegram polling</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  safe:{flex:1, backgroundColor:theme.colors.background},
  bgGlow1:{ position:'absolute', top:-80, right:-60, width:240, height:240, borderRadius:120, backgroundColor:'rgba(45,212,191,0.08)', opacity:0.9 },
  bgGlow2:{ position:'absolute', bottom:120, left:-50, width:200, height:200, borderRadius:100, backgroundColor:'rgba(245,125,11,0.06)', opacity:0.7 },
  flex:{flex:1},
  tabBarWrap:{ maxHeight:46, borderBottomWidth:1, borderBottomColor:theme.colors.border, backgroundColor:theme.colors.backgroundWarm },
  tabBar:{ gap:6, paddingHorizontal:12, paddingVertical:8, alignItems:'center' },
  tab:{ flexDirection:'row', gap:5, alignItems:'center', paddingHorizontal:12, paddingVertical:7, borderRadius:999, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border },
  tabActive:{ backgroundColor:theme.colors.primary, borderColor:theme.colors.primary, shadowColor:theme.colors.primary, shadowOpacity:0.3, shadowRadius:8, elevation:4 },
  tabText:{fontSize:11, fontWeight:'700', color:theme.colors.textMuted},
  tabTextActive:{color:theme.colors.textOnPrimary},
  badge:{ minWidth:16, height:16, borderRadius:8, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border, alignItems:'center', justifyContent:'center', paddingHorizontal:4 },
  badgeActive:{ backgroundColor:theme.colors.textOnPrimary, borderColor:theme.colors.textOnPrimary },
  badgeImp:{ backgroundColor:theme.colors.error, borderColor:theme.colors.error },
  badgeText:{fontSize:9, fontWeight:'800', color:theme.colors.textMuted},
  badgeTextActive:{color:theme.colors.primary},
  modelBar:{flexDirection:'row', gap:8, paddingHorizontal:12, paddingVertical:6, borderBottomWidth:1, borderBottomColor:theme.colors.border, alignItems:'center'},
  chip:{paddingHorizontal:10, paddingVertical:5, borderRadius:999, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border},
  chipActive:{backgroundColor:theme.colors.primary, borderColor:theme.colors.primary},
  chipText:{fontSize:11, fontWeight:'700', color:theme.colors.textMuted, textTransform:'uppercase'},
  chipTextActive:{color:theme.colors.textOnPrimary},
  livePill:{flexDirection:'row', gap:6, alignItems:'center', paddingHorizontal:10, paddingVertical:5, borderRadius:999, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, marginLeft:'auto'},
  liveDot:{ width:7, height:7, borderRadius:4 },
  liveText:{ fontSize:11, fontWeight:'700', color:theme.colors.textMuted, textTransform:'uppercase' },
  tts:{width:32, height:32, borderRadius:10, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, alignItems:'center', justifyContent:'center'},
  ttsOn:{backgroundColor:theme.colors.primary, borderColor:theme.colors.primary},
  warn:{flexDirection:'row', gap:8, margin:12, padding:10, borderRadius:10, backgroundColor:'#FEF3C7', borderWidth:1, borderColor:'#F59E0B', alignItems:'center'},
  warnText:{flex:1, fontSize:12, color:'#92400E'},
  center:{alignItems:'center', gap:8, padding:32},
  centerText:{fontSize:14, fontWeight:'600', color:theme.colors.textMuted},
  sub:{fontSize:12, color:theme.colors.textDim, textAlign:'center'},
  list:{flex:1},
  thinking:{flexDirection:'row', gap:8, alignItems:'center', paddingHorizontal:16, paddingVertical:10},
  thinkingText:{fontSize:12, color:theme.colors.textMuted, fontStyle:'italic'},
  searchInfo:{textAlign:'center', fontSize:11, color:theme.colors.textDim, paddingVertical:8},
  preview:{flexDirection:'row', gap:8, alignItems:'center', marginHorizontal:16, paddingHorizontal:12, paddingVertical:8, borderRadius:10, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border},
  dot:{width:8, height:8, borderRadius:4, backgroundColor:theme.colors.primary},
  previewLabel:{fontSize:11, fontWeight:'700', color:theme.colors.primary, textTransform:'uppercase'},
  previewText:{flex:1, fontSize:13, color:theme.colors.text, fontStyle:'italic'},
  stop:{paddingHorizontal:10, paddingVertical:4, borderRadius:999, backgroundColor:theme.colors.surfaceElevated, borderWidth:1, borderColor:theme.colors.border},
  stopText:{fontSize:11, color:theme.colors.textMuted, fontWeight:'600'},
  wave:{alignItems:'center', paddingTop:8},
  hint:{fontSize:11, color:theme.colors.textDim, marginTop:4, textAlign:'center', letterSpacing:0.3},
  mic:{alignItems:'center', paddingTop:4, paddingBottom:8},
  micLabel:{fontSize:12, color:theme.colors.textMuted, marginTop:-8, marginBottom:4},
  inputBar:{flexDirection:'row', gap:10, paddingHorizontal:12, paddingVertical:10, borderTopWidth:1, borderTopColor:theme.colors.border, backgroundColor:theme.colors.backgroundWarm},
  inputWrap:{flex:1, flexDirection:'row', alignItems:'center', backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, borderRadius:14, paddingHorizontal:12, minHeight:44},
  input:{flex:1, fontSize:15, color:theme.colors.text, paddingVertical:10, maxHeight:100},
  send:{width:44, height:44, borderRadius:12, backgroundColor:theme.colors.primary, alignItems:'center', justifyContent:'center'},
  sendDis:{backgroundColor:theme.colors.surfaceElevated, borderWidth:1, borderColor:theme.colors.border},
  sectionHead:{paddingHorizontal:16, paddingVertical:8},
  sectionText:{fontSize:11, fontWeight:'700', color:theme.colors.textDim, textTransform:'uppercase'},
  researchInputWrap:{flexDirection:'row', gap:8, padding:12, backgroundColor:theme.colors.backgroundWarm, borderBottomWidth:1, borderBottomColor:theme.colors.border, alignItems:'flex-end'},
  researchInputBox:{flex:1, flexDirection:'row', gap:8, alignItems:'center', backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, borderRadius:12, paddingHorizontal:12, minHeight:46, paddingVertical:6},
  researchInput:{flex:1, fontSize:13, color:theme.colors.text, maxHeight:80},
  researchBtn:{flexDirection:'row', gap:6, alignItems:'center', paddingHorizontal:14, height:46, borderRadius:12, backgroundColor:theme.colors.primary},
  researchBtnText:{fontSize:12, fontWeight:'800', color:theme.colors.textOnPrimary},
  researchHint:{flexDirection:'row', gap:6, alignItems:'center', paddingHorizontal:16, paddingVertical:6, backgroundColor:theme.colors.surface},
  researchHintText:{fontSize:11, color:theme.colors.textDim},
  demoBtn:{marginTop:8, paddingHorizontal:14, paddingVertical:8, borderRadius:999, backgroundColor:theme.colors.primaryGlow, borderWidth:1, borderColor:'rgba(45,212,191,0.3)'},
  demoText:{fontSize:12, fontWeight:'700', color:theme.colors.primary},
  notifHeader:{flexDirection:'row', gap:8, paddingHorizontal:16, paddingVertical:10, alignItems:'center', backgroundColor:theme.colors.backgroundWarm, borderBottomWidth:1, borderBottomColor:theme.colors.border},
  notifStat:{flexDirection:'row', gap:6, alignItems:'center', flex:1},
  notifDot:{width:8, height:8, borderRadius:4},
  notifStatText:{fontSize:12, fontWeight:'600', color:theme.colors.textMuted},
  summarizeBtn:{flexDirection:'row', gap:4, paddingHorizontal:12, paddingVertical:6, borderRadius:999, backgroundColor:theme.colors.primaryGlow, borderWidth:1, borderColor:'rgba(45,212,191,0.3)', alignItems:'center'},
  summarizeText:{fontSize:11, fontWeight:'700', color:theme.colors.primary},
  markBtn:{paddingHorizontal:10, paddingVertical:6, borderRadius:999, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border},
  markText:{fontSize:11, fontWeight:'600', color:theme.colors.textDim},
  listenerCard:{flexDirection:'row', gap:12, margin:12, padding:12, borderRadius:12, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:'rgba(45,212,191,0.25)', alignItems:'center'},
  listenerIcon:{width:32, height:32, borderRadius:10, backgroundColor:theme.colors.primaryGlow, alignItems:'center', justifyContent:'center', borderWidth:1, borderColor:'rgba(45,212,191,0.2)'},
  listenerTitle:{fontSize:12, fontWeight:'800', color:theme.colors.text},
  listenerText:{fontSize:11, color:theme.colors.textMuted, lineHeight:14},
  addMockBtn:{width:28, height:28, borderRadius:9, backgroundColor:theme.colors.primary, alignItems:'center', justifyContent:'center'},
  memoryHeader:{flexDirection:'row', gap:8, paddingHorizontal:16, paddingVertical:10, alignItems:'center', backgroundColor:theme.colors.backgroundWarm, borderBottomWidth:1, borderBottomColor:theme.colors.border},
  memoryStat:{flexDirection:'row', gap:6, alignItems:'center', paddingHorizontal:10, paddingVertical:6, borderRadius:999, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border},
  statText:{fontSize:12, fontWeight:'700', color:theme.colors.textMuted},
  summariesWrap:{padding:16, gap:8, backgroundColor:theme.colors.backgroundWarm, borderBottomWidth:1, borderBottomColor:theme.colors.border},
  summariesTitle:{fontSize:12, fontWeight:'800', color:theme.colors.text},
  summaryCard:{padding:10, borderRadius:10, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, gap:4},
  summaryDate:{fontSize:10, fontWeight:'700', color:theme.colors.textDim},
  summaryText:{fontSize:12, color:theme.colors.text, lineHeight:16},
  tgInfo:{margin:16, padding:14, borderRadius:12, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, gap:8},
  tgTitle:{fontSize:13, fontWeight:'800', color:theme.colors.text},
  tgText:{fontSize:12, color:theme.colors.textMuted, lineHeight:16},
  tgTestBtn:{flexDirection:'row', gap:6, alignItems:'center', justifyContent:'center', paddingVertical:10, borderRadius:10, backgroundColor:theme.colors.primaryGlow, borderWidth:1, borderColor:'rgba(45,212,191,0.3)'},
  tgTestText:{fontSize:12, fontWeight:'700', color:theme.colors.primary},
  footer:{textAlign:'center', fontSize:10, color:theme.colors.textDim, paddingVertical:6, letterSpacing:0.3},
});
