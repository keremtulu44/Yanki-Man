import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { ObservationLog } from '../lib/types';

type Props={ log:ObservationLog; };

export function ObserverLogItem({log}:Props){
  const isAlert=log.changed;
  const time=new Date(log.timestamp).toLocaleString('tr-TR',{day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
  return (
    <View style={[styles.row, isAlert&&styles.alertRow]}>
      <View style={[styles.dot, {backgroundColor: isAlert?theme.colors.warning: isAlert===false?theme.colors.textDim:theme.colors.primary}]}>
        <Ionicons name={isAlert?'warning':'checkmark'} size={10} color="#fff" />
      </View>
      <View style={styles.content}>
        <Text style={styles.query}>{log.watchQuery} <Text style={styles.time}>· {time}</Text></Text>
        <Text style={[styles.summary, isAlert&&styles.summaryAlert]} numberOfLines={2}>{log.summary}</Text>
        {isAlert && log.newValue && <Text style={styles.value} numberOfLines={2}>{log.newValue.slice(0,120)}</Text>}
      </View>
    </View>
  );
}
const styles=StyleSheet.create({
  row:{ flexDirection:'row', gap:12, padding:12, borderRadius:12, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, marginHorizontal:16, marginVertical:3 },
  alertRow:{ borderColor:theme.colors.warning, backgroundColor:'rgba(245,158,11,0.06)' },
  dot:{ width:24, height:24, borderRadius:12, alignItems:'center', justifyContent:'center', marginTop:2 },
  content:{ flex:1, gap:4 },
  query:{ fontSize:12, fontWeight:'800', color:theme.colors.text },
  time:{ fontSize:10, fontWeight:'500', color:theme.colors.textDim },
  summary:{ fontSize:12, color:theme.colors.textMuted, lineHeight:15 },
  summaryAlert:{ color:theme.colors.text, fontWeight:'600' },
  value:{ fontSize:11, color:theme.colors.textDim, lineHeight:14, backgroundColor:theme.colors.backgroundWarm, padding:6, borderRadius:6, borderWidth:1, borderColor:theme.colors.border },
});
