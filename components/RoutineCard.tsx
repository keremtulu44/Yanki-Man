import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { Routine } from '../lib/types';

type Props={ routine:Routine; onToggle:(id:string, enabled:boolean)=>void; onDelete:(id:string)=>void; onRun:(id:string)=>void; };

export function RoutineCard({routine, onToggle, onDelete, onRun}:Props){
  const isActive=routine.enabled;
  const triggerLabel = routine.trigger.type==='time' ? `🕗 ${routine.trigger.time}` : routine.trigger.type==='interval' ? `⏱ ${routine.trigger.intervalMinutes}dk` : `🔔 ${routine.trigger.event||routine.trigger.watchId||'event'}`;
  const nextLabel = routine.nextRun ? new Date(routine.nextRun).toLocaleTimeString('tr-TR',{hour:'2-digit', minute:'2-digit'}) : '-';
  return (
    <View style={[styles.card, !isActive&&styles.disabled]}>
      <View style={[styles.icon, {backgroundColor: isActive?theme.colors.primary:theme.colors.textDim}]}>
        <Ionicons name={routine.icon as any} size={16} color="#fff" />
      </View>
      <View style={styles.content}>
        <Text style={styles.name}>{routine.name}</Text>
        <Text style={styles.desc} numberOfLines={1}>{routine.description}</Text>
        <View style={styles.meta}>
          <View style={styles.trigger}><Text style={styles.triggerText}>{triggerLabel}</Text></View>
          <Text style={styles.next}>sıradaki {nextLabel}</Text>
          {routine.runCount>0 && <Text style={styles.count}>{routine.runCount}× çalıştı</Text>}
        </View>
        <View style={styles.actionsRow}>
          {routine.actions.map((a,i)=>(<View key={i} style={styles.actionPill}><Text style={styles.actionText}>{a.type}</Text></View>))}
        </View>
      </View>
      <View style={styles.right}>
        <Pressable onPress={()=>onToggle(routine.id, !isActive)} style={[styles.toggle, isActive&&styles.toggleOn]}><View style={[styles.thumb, isActive&&styles.thumbOn]} /></Pressable>
        <View style={styles.btnRow}>
          <Pressable onPress={()=>onRun(routine.id)} style={styles.runBtn}><Ionicons name="play" size={12} color={theme.colors.textOnPrimary}/></Pressable>
          <Pressable onPress={()=>onDelete(routine.id)} style={styles.delBtn}><Ionicons name="trash-outline" size={12} color={theme.colors.textDim}/></Pressable>
        </View>
      </View>
    </View>
  );
}
const styles=StyleSheet.create({
  card:{ flexDirection:'row', gap:12, padding:14, borderRadius:16, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, marginHorizontal:16, marginVertical:4 },
  disabled:{ opacity:0.5, backgroundColor:theme.colors.backgroundWarm },
  icon:{ width:32, height:32, borderRadius:10, alignItems:'center', justifyContent:'center' },
  content:{ flex:1, gap:4 },
  name:{ fontSize:13, fontWeight:'800', color:theme.colors.text },
  desc:{ fontSize:11, color:theme.colors.textMuted, lineHeight:14 },
  meta:{ flexDirection:'row', gap:6, alignItems:'center', flexWrap:'wrap' },
  trigger:{ paddingHorizontal:7, paddingVertical:3, borderRadius:999, backgroundColor:theme.colors.primaryGlow, borderWidth:1, borderColor:'rgba(45,212,191,0.25)' },
  triggerText:{ fontSize:10, fontWeight:'700', color:theme.colors.primary },
  next:{ fontSize:10, color:theme.colors.textDim },
  count:{ fontSize:10, color:theme.colors.textMuted, fontWeight:'600' },
  actionsRow:{ flexDirection:'row', gap:4, marginTop:2 },
  actionPill:{ paddingHorizontal:6, paddingVertical:2, borderRadius:6, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border },
  actionText:{ fontSize:9, fontWeight:'700', color:theme.colors.textDim, textTransform:'uppercase' },
  right:{ gap:8, alignItems:'center' },
  toggle:{ width:32, height:18, borderRadius:9, backgroundColor:theme.colors.surfaceElevated, borderWidth:1, borderColor:theme.colors.border, padding:2 },
  toggleOn:{ backgroundColor:theme.colors.primary, borderColor:theme.colors.primary },
  thumb:{ width:12, height:12, borderRadius:6, backgroundColor:'#fff' },
  thumbOn:{ alignSelf:'flex-end' },
  btnRow:{ flexDirection:'row', gap:6 },
  runBtn:{ width:24, height:24, borderRadius:7, backgroundColor:theme.colors.primary, alignItems:'center', justifyContent:'center' },
  delBtn:{ width:24, height:24, borderRadius:7, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border, alignItems:'center', justifyContent:'center' },
});
