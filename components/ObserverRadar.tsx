import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

type Props = { activeCount:number; totalCount:number; alerts:number; isScanning:boolean; };

export function ObserverRadar({ activeCount, totalCount, alerts, isScanning }:Props){
  const rot = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(()=>{
    const loop = Animated.loop(Animated.timing(rot, {toValue:1, duration:2500, easing:Easing.linear, useNativeDriver:true}));
    if(isScanning) loop.start(); else rot.setValue(0);
    return ()=>loop.stop();
  },[isScanning]);
  useEffect(()=>{
    const p = Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1, duration:1200, easing:Easing.out(Easing.ease), useNativeDriver:true}),
      Animated.timing(pulse,{toValue:0, duration:0, useNativeDriver:true}),
    ]));
    p.start(); return ()=>p.stop();
  },[]);

  const rotate = rot.interpolate({inputRange:[0,1], outputRange:['0deg','360deg']});

  return (
    <View style={styles.wrap}>
      <View style={styles.radar}>
        {/* halkalar */}
        <View style={[styles.ring, {width:160, height:160, borderRadius:80, opacity:0.15}]} />
        <View style={[styles.ring, {width:120, height:120, borderRadius:60, opacity:0.25}]} />
        <View style={[styles.ring, {width:80, height:80, borderRadius:40, opacity:0.4}]} />
        {/* sweep */}
        <Animated.View style={[styles.sweep, {transform:[{rotate}]}]} />
        {/* merkez */}
        <View style={styles.center}>
          <View style={styles.centerInner}>
            <Ionicons name="radio" size={20} color={theme.colors.primary} />
          </View>
        </View>
        {/* pulse dot */}
        {isScanning && <Animated.View style={[styles.pulse, { opacity: pulse.interpolate({inputRange:[0,1], outputRange:[0.6,0]}), transform:[{scale: pulse.interpolate({inputRange:[0,1], outputRange:[0.8,1.6]})}] }]} />}
        {/* alerts */}
        {alerts>0 && <View style={styles.alertBadge}><Text style={styles.alertText}>{alerts}</Text></View>}
      </View>
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statNum}>{activeCount}</Text><Text style={styles.statLabel}>aktif takip</Text>
        </View>
        <View style={styles.divider}/>
        <View style={styles.stat}>
          <Text style={[styles.statNum, {color: alerts>0?theme.colors.warning:theme.colors.textMuted}]}>{alerts}</Text><Text style={styles.statLabel}>uyarı</Text>
        </View>
        <View style={styles.divider}/>
        <View style={styles.stat}>
          <Text style={styles.statNum}>{totalCount}</Text><Text style={styles.statLabel}>toplam</Text>
        </View>
      </View>
      <Text style={styles.hint}>{isScanning ? '● Tarıyor — değişiklik olunca müziği kesip bildireceğim' : '○ Beklemede'}</Text>
    </View>
  );
}
const styles=StyleSheet.create({
  wrap:{ alignItems:'center', padding:16, gap:12, backgroundColor:theme.colors.backgroundWarm, borderBottomWidth:1, borderBottomColor:theme.colors.border },
  radar:{ width:160, height:160, alignItems:'center', justifyContent:'center' },
  ring:{ position:'absolute', borderWidth:1, borderColor:theme.colors.primary, backgroundColor:'transparent' },
  sweep:{ position:'absolute', width:80, height:2, backgroundColor:theme.colors.primary, borderRadius:1, top:79, left:80, transformOrigin:'left center' as any, opacity:0.7 },
  center:{ width:48, height:48, borderRadius:24, backgroundColor:theme.colors.surface, borderWidth:2, borderColor:theme.colors.primary, alignItems:'center', justifyContent:'center' },
  centerInner:{ width:32, height:32, borderRadius:16, backgroundColor:theme.colors.primaryGlow, alignItems:'center', justifyContent:'center' },
  pulse:{ position:'absolute', width:140, height:140, borderRadius:70, borderWidth:1, borderColor:theme.colors.primary, backgroundColor:'rgba(45,212,191,0.08)' },
  alertBadge:{ position:'absolute', top:8, right:8, minWidth:22, height:22, borderRadius:11, backgroundColor:theme.colors.warning, alignItems:'center', justifyContent:'center', paddingHorizontal:5, borderWidth:2, borderColor:theme.colors.backgroundWarm },
  alertText:{ fontSize:11, fontWeight:'800', color:'#fff' },
  stats:{ flexDirection:'row', gap:16, alignItems:'center' },
  stat:{ alignItems:'center', gap:2, minWidth:50 },
  statNum:{ fontSize:18, fontWeight:'800', color:theme.colors.text },
  statLabel:{ fontSize:10, fontWeight:'600', color:theme.colors.textDim, textTransform:'uppercase', letterSpacing:0.5 },
  divider:{ width:1, height:24, backgroundColor:theme.colors.border },
  hint:{ fontSize:11, color:theme.colors.textDim, textAlign:'center', fontStyle:'italic' },
});
