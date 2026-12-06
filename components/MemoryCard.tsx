import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { MemoryRecord } from '../lib/types';

type Props = { memory: MemoryRecord; onDelete: (id:string)=>void; };

export function MemoryCard({ memory, onDelete }: Props) {
  const date = new Date(memory.createdAt).toLocaleDateString('tr-TR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' });
  return (
    <View style={styles.card}>
      <View style={styles.icon}>
        <Ionicons name="bulb-outline" size={16} color={theme.colors.primary} />
      </View>
      <View style={styles.content}>
        <Text style={styles.text}>{memory.text}</Text>
        <Text style={styles.date}>{date}</Text>
      </View>
      <Pressable onPress={()=>onDelete(memory.id)} hitSlop={8} style={styles.del}>
        <Ionicons name="close" size={14} color={theme.colors.textDim} />
      </Pressable>
    </View>
  );
}
const styles=StyleSheet.create({
  card:{ flexDirection:'row', gap:12, padding:12, borderRadius:12, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, marginHorizontal:16, marginVertical:4, alignItems:'flex-start' },
  icon:{ width:28, height:28, borderRadius:8, backgroundColor:theme.colors.primaryGlow, alignItems:'center', justifyContent:'center', borderWidth:1, borderColor:'rgba(45,212,191,0.2)' },
  content:{ flex:1, gap:4 },
  text:{ fontSize:13, fontWeight:'600', color:theme.colors.text, lineHeight:18 },
  date:{ fontSize:10, color:theme.colors.textDim },
  del:{ padding:4, borderRadius:6, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border },
});
