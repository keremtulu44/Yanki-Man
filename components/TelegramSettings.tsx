import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { getTelegramConfig, saveTelegramConfig, testTelegramConnection } from '../lib/telegram';

export function TelegramSettings({ onConnected }: { onConnected?: ()=>void }) {
  const [token, setToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(()=>{ (async()=>{ const c=await getTelegramConfig(); setToken(c.botToken); setChatId(c.chatId); setEnabled(c.enabled); })(); },[]);

  const handleSave = async()=>{
    if (!token.trim() || !chatId.trim()) { Alert.alert('Eksik','Bot token ve chat ID gerekli'); return; }
    setLoading(true);
    try{ await saveTelegramConfig({ botToken: token.trim(), chatId: chatId.trim(), enabled }); Alert.alert('Kaydedildi','Telegram entegrasyonu aktif'); onConnected?.(); }catch(e:any){ Alert.alert('Hata', e.message);} finally{ setLoading(false);}
  };

  const handleTest = async()=>{
    if (!token.trim() || !chatId.trim()) { Alert.alert('Eksik','Token ve chat ID gir'); return; }
    setTesting(true);
    try{ const botName = await testTelegramConnection(token.trim(), chatId.trim()); Alert.alert('Başarılı',`@${botName} çalışıyor, test mesajı gönderildi`);}catch(e:any){ Alert.alert('Test başarısız', e.message);} finally{ setTesting(false);}
  };

  const help = async()=>{
    Alert.alert('Telegram Bot Kurulumu','1) @BotFather → /newbot → token al\n2) Botuna mesaj at\n3) https://api.telegram.org/bot<TOKEN>/getUpdates → chat id bul (id: 123...)\n4) Buraya token ve chatId yapıştır → Kaydet → Test Et', [{text:'Tamam'}]);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Ionicons name="paper-plane" size={18} color={theme.colors.primary} />
        <Text style={styles.title}>Telegram Botu</Text>
        <Pressable onPress={help} style={styles.helpBtn}><Text style={styles.helpText}>?</Text></Pressable>
        <View style={[styles.dot, { backgroundColor: enabled ? theme.colors.primary : theme.colors.textDim }]} />
        <Text style={[styles.status, { color: enabled ? theme.colors.primary : theme.colors.textDim }]}>{enabled ? 'aktif':'kapalı'}</Text>
      </View>
      <View style={styles.inputWrap}>
        <Ionicons name="key-outline" size={14} color={theme.colors.textDim} />
        <TextInput value={token} onChangeText={setToken} placeholder="Bot token (123:ABC...)" placeholderTextColor={theme.colors.textDim} style={styles.input} secureTextEntry />
      </View>
      <View style={styles.inputWrap}>
        <Ionicons name="person-outline" size={14} color={theme.colors.textDim} />
        <TextInput value={chatId} onChangeText={setChatId} placeholder="Chat ID (123456789)" placeholderTextColor={theme.colors.textDim} style={styles.input} keyboardType="numeric" />
      </View>
      <View style={styles.row}>
        <Pressable onPress={()=>setEnabled(v=>!v)} style={[styles.toggle, enabled && styles.toggleOn]}>
          <View style={[styles.thumb, enabled && styles.thumbOn]} />
        </Pressable>
        <Text style={styles.toggleLabel}>Telegram'a bildirim gönder + mesajları Yankı'ya ilet</Text>
      </View>
      <View style={styles.btnRow}>
        <Pressable onPress={handleSave} disabled={loading} style={styles.saveBtn}>
          {loading ? <ActivityIndicator size="small" color="#fff"/> : <><Ionicons name="save-outline" size={16} color={theme.colors.textOnPrimary} /><Text style={styles.saveText}>Kaydet</Text></>}
        </Pressable>
        <Pressable onPress={handleTest} disabled={testing} style={styles.testBtn}>
          {testing ? <ActivityIndicator size="small" color={theme.colors.primary}/> : <><Ionicons name="send" size={16} color={theme.colors.primary} /><Text style={styles.testText}>Test</Text></>}
        </Pressable>
      </View>
      <Text style={styles.hint}>Mevcut sistem: ApiWrapper ↔ Telegram Bot API (polling 15sn). Hatırlatıcılar ve Yankı yanıtları Telegram'a düşer.</Text>
    </View>
  );
}
const styles=StyleSheet.create({
  wrap:{ padding:16, gap:10, backgroundColor:theme.colors.backgroundWarm, borderBottomWidth:1, borderBottomColor:theme.colors.border },
  headerRow:{ flexDirection:'row', alignItems:'center', gap:8 },
  title:{ fontSize:14, fontWeight:'800', color:theme.colors.text, flex:1 },
  helpBtn:{ width:20, height:20, borderRadius:10, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, alignItems:'center', justifyContent:'center' },
  helpText:{ fontSize:11, fontWeight:'800', color:theme.colors.textMuted },
  dot:{ width:8, height:8, borderRadius:4 },
  status:{ fontSize:11, fontWeight:'700' },
  inputWrap:{ flexDirection:'row', alignItems:'center', gap:8, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, borderRadius:10, paddingHorizontal:10, height:42 },
  input:{ flex:1, fontSize:13, color:theme.colors.text },
  row:{ flexDirection:'row', alignItems:'center', gap:10 },
  toggle:{ width:36, height:22, borderRadius:11, backgroundColor:theme.colors.surfaceElevated, borderWidth:1, borderColor:theme.colors.border, padding:2 },
  toggleOn:{ backgroundColor:theme.colors.primary, borderColor:theme.colors.primary },
  thumb:{ width:16, height:16, borderRadius:8, backgroundColor:'#fff' },
  thumbOn:{ alignSelf:'flex-end' },
  toggleLabel:{ flex:1, fontSize:12, color:theme.colors.textMuted, lineHeight:16 },
  btnRow:{ flexDirection:'row', gap:8 },
  saveBtn:{ flex:1, flexDirection:'row', gap:6, alignItems:'center', justifyContent:'center', height:40, borderRadius:10, backgroundColor:theme.colors.primary },
  saveText:{ fontSize:13, fontWeight:'700', color:theme.colors.textOnPrimary },
  testBtn:{ flex:1, flexDirection:'row', gap:6, alignItems:'center', justifyContent:'center', height:40, borderRadius:10, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.primary },
  testText:{ fontSize:13, fontWeight:'700', color:theme.colors.primary },
  hint:{ fontSize:10, color:theme.colors.textDim, lineHeight:14, textAlign:'center' },
});
