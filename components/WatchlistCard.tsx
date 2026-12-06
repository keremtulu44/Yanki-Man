import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { WatchItem } from '../lib/types';

const SOURCE_ICON:Record<string,string>={web:'globe', telegram:'paper-plane', notification:'notifications', custom:'eye'};
const SOURCE_COLOR:Record<string,string>={web:theme.colors.primary, telegram:'#229ED9', notification:'#F59E0B', custom:'#9A9590'};

type Props={ item:WatchItem; onToggle:(id:string, enabled:boolean)=>void; onDelete:(id:string)=>void; onCheck:(id:string)=>void; };

export function WatchlistCard({item, onToggle, onDelete, onCheck}:Props){
  const isActive=item.enabled;
  const hasAlert= !!(item.lastChange && Date.now() - item.lastChange < 1000*60*30); // 30dk içinde değiştiyse
  const timeAgo=item.lastCheck ? getTimeAgo(item.lastCheck) : 'hiç';
  return (
    <View style={[styles.card, !isActive && styles.disabled, hasAlert ? styles.alert : undefined]}>
      <View style={[styles.icon, {backgroundColor: SOURCE_COLOR[item.source]||theme.colors.primary}]}>
        <Ionicons name={SOURCE_ICON[item.source] as any} size={16} color="#fff" />
      </View>
      <View style={styles.content}>
        <Text style={styles.query} numberOfLines={1}>{item.query}</Text>
        <View style={styles.meta}>
          <Text style={styles.metaText}>{intervalLabel(item.intervalMinutes)} · {timeAgo} · {item.checkCount} kontrol</Text>
          {item.changeCount>0 && <View style={styles.changeBadge}><Text style={styles.changeText}>{item.changeCount} değişim</Text></View>}
        </View>
        {item.lastValue && <Text style={styles.value} numberOfLines={2}>{item.lastValue.slice(0,120)}</Text>}
      </View>
      <View style={styles.actions}>
        <Pressable onPress={()=>onToggle(item.id, !isActive)} style={[styles.toggle, isActive&&styles.toggleOn]}>
          <View style={[styles.thumb, isActive&&styles.thumbOn]} />
        </Pressable>
        <Pressable onPress={()=>onCheck(item.id)} style={styles.btn}><Ionicons name="refresh" size={14} color={theme.colors.primary}/></Pressable>
        <Pressable onPress={()=>onDelete(item.id)} style={styles.btn}><Ionicons name="trash-outline" size={14} color={theme.colors.textDim}/></Pressable>
      </View>
    </View>
  );
}
function intervalLabel(m:number){ if(m<60) return `${m} dk`; if(m===60) return '1 saat'; if(m===1440) return 'günlük'; return `${Math.floor(m/60)}s`; }
function getTimeAgo(ts:number){ const d=Date.now()-ts; const m=Math.floor(d/60000); if(m<1) return 'az önce'; if(m<60) return `${m}dk önce`; const h=Math.floor(m/60); if(h<24) return `${h}sa önce`; return `${Math.floor(h/24)}g önce`; }
const styles=StyleSheet.create({
  card:{ flexDirection:'row', gap:12, padding:14, borderRadius:16, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, marginHorizontal:16, marginVertical:4, alignItems:'center' },
  disabled:{ opacity:0.6, backgroundColor:theme.colors.backgroundWarm },
  alert:{ borderColor:theme.colors.warning, backgroundColor:'rgba(245,158,11,0.06)' },
  icon:{ width:36, height:36, borderRadius:12, alignItems:'center', justifyContent:'center' },
  content:{ flex:1, gap:4 },
  query:{ fontSize:13, fontWeight:'800', color:theme.colors.text },
  meta:{ flexDirection:'row', gap:6, alignItems:'center', flexWrap:'wrap' },
  metaText:{ fontSize:11, color:theme.colors.textDim },
  changeBadge:{ paddingHorizontal:6, paddingVertical:2, borderRadius:999, backgroundColor:theme.colors.warning },
  changeText:{ fontSize:9, fontWeight:'800', color:'#fff' },
  value:{ fontSize:12, color:theme.colors.textMuted, lineHeight:15, backgroundColor:theme.colors.backgroundWarm, padding:6, borderRadius:8, borderWidth:1, borderColor:theme.colors.border, marginTop:4 },
  actions:{ gap:6, alignItems:'center' },
  toggle:{ width:34, height:20, borderRadius:10, backgroundColor:theme.colors.surfaceElevated, borderWidth:1, borderColor:theme.colors.border, padding:2 },
  toggleOn:{ backgroundColor:theme.colors.primary, borderColor:theme.colors.primary },
  thumb:{ width:14, height:14, borderRadius:7, backgroundColor:'#fff' },
  thumbOn:{ alignSelf:'flex-end' },
  btn:{ width:28, height:28, borderRadius:8, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border, alignItems:'center', justifyContent:'center' },
});
