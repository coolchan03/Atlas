import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { sudokuClues, sudokuSolved, sudokuValid } from '../utils/sudoku';
import { SPACING, FONT_SIZE } from '../constants';

const BORDERWIDTH_2 = 2;
const BORDERWIDTH_1 = 1;
const FONTWEIGHT_700 = '400';
const FONTWEIGHT_400 = '400';
const uiStyles = StyleSheet.create({
  stack: { gap: SPACING.md },
  title: { fontSize: FONT_SIZE.title },
  board: { width: 360, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: 40, height: 40 },
  cellCenter: { alignItems: 'center', justifyContent: 'center' },
  cellText: { fontSize: FONT_SIZE.section },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  key: { padding: 9, borderRadius: 7 },
  keyInner: { margin: 3, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontSize: FONT_SIZE.title },
  restartButton: { padding: 13 },
  restartInner: { borderRadius: 8, alignItems: 'center' },
});



export function AtlasSudoku() {
  const { colors } = useTheme();
  const [board, setBoard] = useState<number[]>(sudokuClues);
  const [selected, setSelected] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const clues = sudokuClues();
  const put = (value: number) => {
    if (selected === null || clues[selected] !== 0) return;
    const next = [...board]; next[selected] = value;
    if (value !== 0 && !sudokuValid(next)) setMistakes(n=>n+1);
    setBoard(next);
  };
  return <View style={uiStyles.stack}>
    <Text style={[{ color: colors.text }, uiStyles.title]}>Sudoku · {sudokuSolved(board) ? 'Solved.' : `Mistakes: ${mistakes}`}</Text>
    <Text style={{ color: colors.textSecondary }}>Tap a blank square, then choose 1–9. Rows, columns and 3×3 boxes must contain no duplicates.</Text>
    <View style={uiStyles.board}>
      {board.map((number,index) => <TouchableOpacity key={index} onPress={() => setSelected(index)} style={[uiStyles.cell, { borderColor: selected===index ? colors.primary : colors.border, borderWidth: selected===index ? BORDERWIDTH_2 : BORDERWIDTH_1, backgroundColor: colors.surface }, uiStyles.cellCenter]} accessibilityLabel={`Sudoku square ${index + 1}${number ? `, ${number}` : ", empty"}${clues[index] ? ", clue" : ""}`}>
        <Text style={[{ color: clues[index] ? colors.text : colors.primary }, uiStyles.cellText, { fontWeight: clues[index] ? FONTWEIGHT_700 : FONTWEIGHT_400 }]}>{number || ''}</Text>
      </TouchableOpacity>)}
    </View>
    <View style={uiStyles.keypad}>
      {[1,2,3,4,5,6,7,8,9,0].map(n=><TouchableOpacity key={n} onPress={()=>put(n)} style={[uiStyles.key, { backgroundColor:colors.surface }, uiStyles.keyInner]} accessibilityLabel={n ? `Enter ${n}` : "Erase"}><Text style={[{ color:colors.text }, uiStyles.keyText]}>{n || '⌫'}</Text></TouchableOpacity>)}
    </View>
    <TouchableOpacity onPress={()=>{setBoard(sudokuClues());setSelected(null);setMistakes(0);}} style={[uiStyles.restartButton, { backgroundColor:colors.surface }, uiStyles.restartInner]} accessibilityLabel="Restart Sudoku puzzle"><Text style={{ color:colors.text }}>Restart puzzle</Text></TouchableOpacity>
  </View>;
}
