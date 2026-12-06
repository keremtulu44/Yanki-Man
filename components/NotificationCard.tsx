import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { NotificationItem } from '../lib/types';
import { getAppMeta } from '../lib/notifications';

type Props = { item: NotificationItem; onRead: (id:string)=>void; onAskYanki: (item:NotificationItem)=>void; };

export function NotificationCard({ item, onRead, onAskYanki }: Props){
  const meta = getAppMeta(item.app);
  const time = new Date(item.timestamp).toLocaleTimeString('tr-TR',{hour:'2-digit', minute:'2-digit'});
  const isUnread = !item.read;

  return (
    <View style={[styles.card, isUnread&&styles.unread, item.important&&styles.important]}>
      <View style={[styles.appIcon, { backgroundColor: meta.color }]}>
        <Ionicons name={meta.icon as any} size={16} color="#fff" />
      </View>
      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.app}>{item.app}</Text>
          <Text style={styles.time}>{time}</Text>
          {isUnread && <View style={styles.unreadDot}/>}
          {item.important && <View style={styles.impBadge}><Text style={styles.impText}>önemli</Text></View>}
        </View>
        <Text style={[styles.title, isUnread&&styles.titleUnread]} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.text} numberOfLines={2}>{item.text}</Text>
        <View style={styles.actions}>
          <Pressable onPress={()=>onAskYanki(item)} style={styles.askBtn}>
            <Ionicons name="sparkles" size={11} color={theme.colors.primary} />
            <Text style={styles.askText}>Yankı'ya sor</Text>
          </Pressable>
          {isUnread && (
            <Pressable onPress={()=>onRead(item.id)} style={styles.readBtn}>
              <Text style={styles.readText}>okundu</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}
const styles=StyleSheet.create({
  card:{ flexDirection:'row', gap:12, padding:14, borderRadius:16, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, marginHorizontal:16, marginVertical:4 },
  unread:{ borderColor:'rgba(45,212,191,0.4)', backgroundColor:'#1E2422' },
  important:{ borderColor: theme.colors.warning },
  appIcon:{ width:36, height:36, borderRadius:12, alignItems:'center', justifyContent:'center' },
  content:{ flex:1, gap:4 },
  topRow:{ flexDirection:'row', gap:6, alignItems:'center' },
  app:{ fontSize:11, fontWeight:'800', color:theme.colors.textDim, letterSpacing:0.6, textTransform:'uppercase' },
  time:{ fontSize:11, color:theme.colors.textDim, marginLeft:'auto' },
  unreadDot:{ width:7, height:7, borderRadius:4, backgroundColor:theme.colors.primary },
  impBadge:{ paddingHorizontal:6, paddingVertical:2, borderRadius:999, backgroundColor:theme.colors.warning },
  impText:{ fontSize:9, fontWeight:'800', color:'#fff', textTransform:'uppercase' },
  title:{ fontSize:13, fontWeight:'700', color:theme.colors.textWarm },
  titleUnread:{ color:theme.colors.text },
  text:{ fontSize:13, color:theme.colors.textMuted, lineHeight:17 },
  actions:{ flexDirection:'row', gap:8, marginTop:4 },
  askBtn:{ flexDirection:'row', gap:4, alignItems:'center', paddingHorizontal:10, paddingVertical:5, borderRadius:999, backgroundColor:theme.colors.primaryGlow, borderWidth:1, borderColor:'rgba(45,212,191,0.25)' },
  askText:{ fontSize:11, fontWeight:'700', color:theme.colors.primary },
  readBtn:{ paddingHorizontal:10, paddingVertical:5, borderRadius:999, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border },
  readText:{ fontSize:11, fontWeight:'600', color:theme.colors.textDim },
});
