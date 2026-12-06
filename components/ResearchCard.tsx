import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { ResearchJob } from '../lib/types';

type Props = { job: ResearchJob; onDelete:(id:string)=>void; onAskYanki:(q:string)=>void; };

const STATUS_MAP: Record<string,{label:string; icon:string; color:string}> = {
  searching:{label:'Web aranıyor', icon:'globe-outline', color:theme.colors.primary},
  analyzing:{label:'Derin analiz', icon:'layers-outline', color:'#F59E0B'},
  done:{label:'Hazır', icon:'checkmark-circle', color:'#10B981'},
  error:{label:'Hata', icon:'alert-circle', color:theme.colors.error},
  idle:{label:'Bekliyor', icon:'hourglass', color:theme.colors.textDim},
};

export function ResearchCard({ job, onDelete, onAskYanki }:Props){
  const st = STATUS_MAP[job.status] || STATUS_MAP.idle;
  const isWorking = job.status==='searching' || job.status==='analyzing';
  const time = new Date(job.createdAt).toLocaleTimeString('tr-TR',{hour:'2-digit', minute:'2-digit'});
  return (
    <View style={[styles.card, isWorking&&styles.working]}>
      {/* timeline header */}
      <View style={styles.header}>
        <View style={[styles.statusIcon, { backgroundColor: st.color }]}>
          <Ionicons name={st.icon as any} size={14} color="#fff" />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.query} numberOfLines={2}>{job.query}</Text>
          <View style={styles.metaRow}>
            <Text style={[styles.status, {color: st.color}]}>{st.label}</Text>
            <Text style={styles.time}>{time}{job.durationMs ? ` · ${(job.durationMs/1000).toFixed(1)}s` : ''}</Text>
          </View>
        </View>
        <Pressable onPress={()=>onDelete(job.id)} style={styles.del}><Ionicons name="trash-outline" size={16} color={theme.colors.textDim}/></Pressable>
      </View>

      {/* progress */}
      {isWorking && (
        <View style={styles.progress}>
          <View style={styles.barBg}><View style={[styles.barFill, { width: job.status==='searching' ? '55%' : '85%', backgroundColor: st.color }]} /></View>
          <Text style={styles.progressText}>{job.status==='searching' ? 'Exa web araması (model: web) → kaynaklar toplanıyor...' : 'Deep sentez (model: deep) → analiz...'}</Text>
        </View>
      )}

      {/* web results preview */}
      {job.webResults && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🌐 Web bulguları</Text>
          <Text style={styles.webText} numberOfLines={isWorking?3:6}>{job.webResults}</Text>
          {job.sources && job.sources.length>0 && (
            <View style={styles.sources}>
              {job.sources.map((s,i)=>(<Text key={i} style={styles.source} numberOfLines={1}>{i+1}. {s}</Text>))}
            </View>
          )}
        </View>
      )}

      {/* result */}
      {job.result && job.status==='done' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>✨ Yankı analizi (deep)</Text>
          <Text style={styles.resultText}>{job.result}</Text>
          <View style={styles.actions}>
            <Pressable onPress={()=>onAskYanki(`Bunu aç: ${job.query}`)} style={styles.askBtn}>
              <Ionicons name="chatbubble-ellipses-outline" size={12} color={theme.colors.primary}/><Text style={styles.askText}>Sohbette sor</Text>
            </Pressable>
          </View>
        </View>
      )}

      {job.status==='error' && <Text style={styles.error}>{job.result}</Text>}
    </View>
  );
}
const styles=StyleSheet.create({
  card:{ marginHorizontal:16, marginVertical:6, padding:14, borderRadius:16, backgroundColor:theme.colors.surface, borderWidth:1, borderColor:theme.colors.border, gap:10 },
  working:{ borderColor: 'rgba(45,212,191,0.4)', backgroundColor:'#1A1E1D' },
  header:{ flexDirection:'row', gap:12, alignItems:'flex-start' },
  statusIcon:{ width:30, height:30, borderRadius:10, alignItems:'center', justifyContent:'center' },
  headerText:{ flex:1, gap:4 },
  query:{ fontSize:13, fontWeight:'800', color:theme.colors.text, lineHeight:17 },
  metaRow:{ flexDirection:'row', gap:8, alignItems:'center' },
  status:{ fontSize:11, fontWeight:'700', textTransform:'uppercase', letterSpacing:0.5 },
  time:{ fontSize:11, color:theme.colors.textDim },
  del:{ padding:6, borderRadius:8, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border },
  progress:{ gap:6, padding:10, borderRadius:10, backgroundColor:theme.colors.backgroundWarm, borderWidth:1, borderColor:theme.colors.border },
  barBg:{ height:4, borderRadius:2, backgroundColor:theme.colors.surfaceElevated, overflow:'hidden' },
  barFill:{ height:4, borderRadius:2 },
  progressText:{ fontSize:11, color:theme.colors.textMuted, fontStyle:'italic' },
  section:{ gap:6, paddingTop:8, borderTopWidth:1, borderTopColor:theme.colors.border },
  sectionTitle:{ fontSize:12, fontWeight:'800', color:theme.colors.text },
  webText:{ fontSize:12, color:theme.colors.textMuted, lineHeight:16, backgroundColor:theme.colors.backgroundWarm, padding:8, borderRadius:8, borderWidth:1, borderColor:theme.colors.border },
  sources:{ gap:2, marginTop:4 },
  source:{ fontSize:10, color:theme.colors.primary, lineHeight:13 },
  resultText:{ fontSize:13, color:theme.colors.text, lineHeight:19 },
  actions:{ flexDirection:'row', gap:8, marginTop:4 },
  askBtn:{ flexDirection:'row', gap:6, alignItems:'center', paddingHorizontal:10, paddingVertical:6, borderRadius:999, backgroundColor:theme.colors.primaryGlow, borderWidth:1, borderColor:'rgba(45,212,191,0.25)' },
  askText:{ fontSize:11, fontWeight:'700', color:theme.colors.primary },
  error:{ fontSize:12, color:theme.colors.error, fontStyle:'italic' },
});
