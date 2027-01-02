import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, FONT_SIZE } from '../constants';

const OPACITY_1 = 1;
const OPACITY_0_55 = 0.55;
const uiStyles = StyleSheet.create({
  stack: { gap: SPACING.md },
  title: { fontSize: FONT_SIZE.heading },
  wonText: { fontSize: FONT_SIZE.heading },
  techRow: { padding: SPACING.md, borderRadius: 9, borderWidth: 1 },
  techTitle: { fontWeight: '400' },
  techMeta: { fontSize: FONT_SIZE.small },
  restartButton: { padding: 13 },
  restartBox: { borderRadius: 9 },
  centeredText: { textAlign: 'center' },
});



interface Tech { id: string; name: string; cost: number; requires: string[] }
const TECH_TREE: Tech[] = [
  { id:'agri', name:'Agriculture', cost:2, requires:[] },
  { id:'pottery', name:'Pottery', cost:2, requires:['agri'] },
  { id:'writing', name:'Writing', cost:2, requires:['pottery'] },
  { id:'math', name:'Mathematics', cost:3, requires:['writing'] },
  { id:'metal', name:'Metallurgy', cost:3, requires:[] },
  { id:'engineering', name:'Engineering', cost:3, requires:['math','metal'] },
  { id:'electricity', name:'Electricity', cost:3, requires:['engineering'] },
  { id:'rocketry', name:'Rocketry', cost:4, requires:['electricity'] },
  { id:'space', name:'Spaceflight', cost:5, requires:['rocketry'] },
  { id:'art', name:'Fine Arts', cost:4, requires:['writing'] },
  { id:'trade', name:'Trade Routes', cost:4, requires:['agri'] },
];

export function AtlasTechTree() {
  const { colors } = useTheme();
  const [unlocked,setUnlocked] = useState<string[]>([]);
  const [science,setScience] = useState(30);
  const [turn,setTurn] = useState(0);
  const won = unlocked.includes('space');
  const research = (tech: Tech) => {
    if (unlocked.includes(tech.id) || won || tech.cost > science || !tech.requires.every(id=>unlocked.includes(id))) return;
    setUnlocked(ids=>[...ids,tech.id]);setScience(value=>value-tech.cost);setTurn(t=>t+1);
  };
  const restart = () => {setUnlocked([]);setScience(30);setTurn(0);};
  return <View style={uiStyles.stack}>
    <Text style={[{ color:colors.text }, uiStyles.title]}>Civilization Tech Tree</Text>
    <Text style={{color:colors.textSecondary}}>Science: {science} · Research actions: {turn} · Goal: unlock Spaceflight</Text>
    {won && <Text style={[{ color:colors.text }, uiStyles.wonText]}>Spaceflight unlocked. Your civilization reached the stars.</Text>}
    {!won && science < 5 && <Text style={{color:colors.error}}>Limited science remains. You may need to restart and avoid optional technologies.</Text>}
    {TECH_TREE.map(tech=>{
      const done=unlocked.includes(tech.id), prerequisites=tech.requires.every(id=>unlocked.includes(id));
      const enabled=!done&&prerequisites&&tech.cost<=science&&!won;
      return <TouchableOpacity key={tech.id} disabled={!enabled} onPress={()=>research(tech)} style={[uiStyles.techRow, { borderColor:colors.border, backgroundColor:colors.surface, opacity: enabled||done ? OPACITY_1 : OPACITY_0_55 }]} accessibilityLabel={`${done ? "Researched" : "Research"}: ${tech.name}, cost ${tech.cost} science${!enabled && !done ? ", not available" : ""}`}>
        <Text style={[{ color:colors.text }, uiStyles.techTitle]}>{done?'Researched: ':prerequisites?'':'Locked: '}{tech.name} · {tech.cost} science</Text>
        <Text style={[{ color:colors.textSecondary }, uiStyles.techMeta]}>{done?'Researched':tech.requires.length?`Requires: ${tech.requires.map(id=>TECH_TREE.find(t=>t.id===id)?.name).join(', ')}`:'Available from the start'}</Text>
      </TouchableOpacity>;
    })}
    <TouchableOpacity onPress={restart} style={[uiStyles.restartButton, { backgroundColor:colors.surface }, uiStyles.restartBox]} accessibilityLabel="Restart civilization"><Text style={[{ color:colors.text }, uiStyles.centeredText]}>Restart civilization</Text></TouchableOpacity>
  </View>;
}
