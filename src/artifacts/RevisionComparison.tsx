import React,{useMemo} from 'react';
import {Modal,ScrollView,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Button} from '../components/Button';
import {useTheme} from '../theme';
import {compareRevisions} from './compare';
import { FONT_SIZE } from '../constants';

export function RevisionComparison({older,latest,onClose,title='Compare with latest'}:{older:string;latest:string;onClose:()=>void;title?:string}) {
  const {colors}=useTheme();
  const diff=useMemo(()=>compareRevisions(older,latest),[older,latest]);
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView edges={['top','bottom']} style={[s.fill,{backgroundColor:colors.background}]}>
      <View style={s.header}><Text style={[s.heading,{color:colors.text}]} testID="revision-compare-title">{title}</Text><Button title="Close" size="small" onPress={onClose}/></View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={{color:colors.text}}>{diff.added} added, {diff.removed} removed {diff.exact?'lines':'lines in replacement region'}</Text>
        {!diff.exact&&<Text style={{color:colors.textMuted}}>Large change: this is a replacement-region comparison, not a minimal line diff.</Text>}
        {!diff.changes.length&&!diff.truncated&&<Text style={{color:colors.textMuted}}>No text differences.</Text>}
        {diff.changes.map((c,i)=><Text key={i} selectable style={[s.line,{color:c.kind==='added'?colors.primary:colors.error}]}>{c.kind==='added'?'+ ':'- '}{c.line}</Text>)}
        {diff.truncated&&<Text style={{color:colors.textMuted}}>Preview limited to 200 lines and 24,000 characters. Open either version for full text.</Text>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
const s=StyleSheet.create({fill:{flex:1},header:{padding:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},heading:{fontSize: FONT_SIZE.title,fontWeight:'400'},content:{padding:16,gap:8},line:{fontSize: FONT_SIZE.compact}});
