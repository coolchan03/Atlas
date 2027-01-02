import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE, SPACING } from '../constants';

const BORDERWIDTH_2 = 2;
const BORDERWIDTH_0 = 0;
const uiStyles = StyleSheet.create({
  wrap: { gap: SPACING.md },
  heading: { fontSize: FONT_SIZE.heading },
  board: { width:304, flexDirection:'row', flexWrap:'wrap', alignSelf:'center' },
  square: { width:38, height:38, alignItems:'center', justifyContent:'center' },
  piece: { fontSize: FONT_SIZE.displayLg },
  actionButton: { padding:13, borderRadius:8 },
  actionText: { textAlign:'center' },
});

interface MatePuzzle { whiteKing: string; whiteQueen: string; blackKing: string; mate: string }
const puzzles: MatePuzzle[] = [
  { whiteKing:'f6', whiteQueen:'g6', blackKing:'h8', mate:'g7' },
  { whiteKing:'c6', whiteQueen:'b6', blackKing:'a8', mate:'b7' },
  { whiteKing:'f3', whiteQueen:'g3', blackKing:'h1', mate:'g2' },
  { whiteKing:'c3', whiteQueen:'b3', blackKing:'a1', mate:'b2' },
];
const square = (row: number, col: number): string => String.fromCharCode(97+col)+String(8-row);
export function AtlasChessPuzzles() {
  const {colors}=useTheme();
  const [level,setLevel]=useState(0);
  const [selected,setSelected]=useState(false);
  const [solved,setSolved]=useState(false);
  const [message,setMessage]=useState('');
  const puzzle=puzzles[level];
  const select=(cell:string)=>{
    if (solved) return;
    if (!selected) {
      if (cell===puzzle.whiteQueen) { setSelected(true); setMessage('Queen selected. Tap the mating square.'); }
      else setMessage('Select the white queen first.');
    } else if (cell===puzzle.mate) { setSolved(true); setMessage('Checkmate! The queen is protected by the king.'); }
    else { setSelected(false); setMessage('Not mate in one. Try another queen move.'); }
  };
  return <View style={uiStyles.wrap}>
    <Text style={[{ color:colors.text }, uiStyles.heading]}>Chess Puzzles · Mate in One · {level+1}/{puzzles.length}</Text>
    <Text style={{color:colors.textSecondary}}>White to move. Select the white queen, then the square that checkmates the black king. These are curated puzzles, not a full chess engine.</Text>
    <View style={uiStyles.board}>
      {Array.from({length:64},(_,index)=>{
        const row=Math.floor(index/8),col=index%8,cell=square(row,col);
        const piece=cell===puzzle.whiteQueen?'♕':cell===puzzle.whiteKing?'♔':cell===puzzle.blackKing?'♚':'';
        return <TouchableOpacity key={index} onPress={()=>select(cell)} style={[uiStyles.square, { backgroundColor:(row+col)%2===0?colors.surface:colors.surfaceLight, borderWidth: cell===puzzle.whiteQueen&&selected ? BORDERWIDTH_2 : BORDERWIDTH_0, borderColor:colors.primary }]} accessibilityLabel={`${piece || "Empty"} square, row ${row + 1}, column ${col + 1}`}>
          <Text style={[{ color:colors.text }, uiStyles.piece]}>{piece}</Text>
        </TouchableOpacity>;
      })}
    </View>
    {!!message&&<Text style={{color:colors.text}}>{message}</Text>}
    {solved&&<TouchableOpacity onPress={()=>{setLevel(i=>(i+1)%puzzles.length);setSelected(false);setSolved(false);setMessage('');}} style={[uiStyles.actionButton, { backgroundColor:colors.surface }]} accessibilityLabel="Next chess puzzle"><Text style={[{ color:colors.text }, uiStyles.actionText]}>Next puzzle</Text></TouchableOpacity>}
    <TouchableOpacity onPress={()=>{setSelected(false);setSolved(false);setMessage('');}} style={[uiStyles.actionButton, { backgroundColor:colors.surface }]} accessibilityLabel="Try this chess puzzle again"><Text style={[{ color:colors.text }, uiStyles.actionText]}>Try again</Text></TouchableOpacity>
  </View>;
}
