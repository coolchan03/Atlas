/** Shared building blocks for the project learning games. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import type { Source, StudyResult } from '../../study/engine';
import { useStudyProgress, type StudyCard } from '../../study/progress';
import { HUE, ON_COLOR } from '../../design/hues';
import { FONT_SIZE, SPACING } from '../../constants';

const BORDERWIDTH_0 = 0;
const BORDERWIDTH_1 = 1;
const OPACITY_0_5 = 0.5;
const OPACITY_1 = 1;
const COLOR_FFF = ON_COLOR;
const BORDERLEFTWIDTH_4 = 4;
const BORDERLEFTWIDTH_0 = 0;
const uiStyles = StyleSheet.create({
  banner: { marginVertical: SPACING.sm, lineHeight: 20 },
  title: { fontSize: FONT_SIZE.heading, fontWeight: '400', marginVertical: SPACING.sm },
  gameButton: { paddingVertical: SPACING.md, paddingHorizontal: 14, borderRadius: 10, marginVertical: 5, minHeight: 48, justifyContent: 'center' },
  gameButtonText: { textAlign: 'center', fontWeight: '400' },
  choice: { padding: 13, marginVertical: SPACING.xs, borderRadius: 10, borderWidth: 1 },
  choiceInner: { minHeight: 48, justifyContent: 'center' },
  choiceText: { fontSize: FONT_SIZE.bodyLarge },
  sourceWrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: SPACING.xs },
  sourceLink: { marginRight: 10, paddingVertical: SPACING.xs },
  sourceText: { fontSize: FONT_SIZE.small },
  card: { borderRadius: 12, padding: 14, marginVertical: 6 },
  scoreLine: { fontWeight: '400', marginVertical: 6 },
  finishedTitle: { fontSize: FONT_SIZE.display, fontWeight: '400', textAlign: 'center' },
  finishedScore: { textAlign: 'center', marginTop: SPACING.xs },
  finishedNote: { textAlign: 'center', marginTop: 6, fontSize: FONT_SIZE.small },
});


/**
 * Lets whoever shows a game (a course square, for one) hear when it is finished and how it went, without each game being changed:
 * the games already end in `Finished` (or, for the word puzzles, in their own all-found state), which reports here.
 */
export const GameFinishContext = React.createContext<((score: number, max: number) => void) | null>(null);

export interface GameProps {
  result: StudyResult;
  projectId: string;
  onOpenSource: (s: Source) => void;
}

export function useGameColors() {
  const { colors } = useTheme();
  return colors;
}

export const GOOD = HUE.green600;
export const BAD = HUE.red600;

export function Banner({ children }: { children: React.ReactNode }) {
  const colors = useGameColors();
  return <Text style={[{ color: colors.textSecondary }, uiStyles.banner]}>{children}</Text>;
}

export function Title({ children }: { children: React.ReactNode }) {
  const colors = useGameColors();
  return <Text style={[{ color: colors.text }, uiStyles.title]}>{children}</Text>;
}

export function GameButton({ label, onPress, disabled, kind = 'primary', accessibilityLabel }: {
  label: string; onPress: () => void; disabled?: boolean; kind?: 'primary' | 'plain'; accessibilityLabel?: string;
}) {
  const colors = useGameColors();
  const primary = kind === 'primary';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[uiStyles.gameButton, { backgroundColor: primary ? colors.primary : colors.surface, borderWidth: primary ? BORDERWIDTH_0 : BORDERWIDTH_1, borderColor: colors.border, opacity: disabled ? OPACITY_0_5 : OPACITY_1 }]}>
      <Text style={[{ color: primary ? COLOR_FFF : colors.text }, uiStyles.gameButtonText]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** A tappable answer option that shows right/wrong after picking. */
export function Choice({ label, onPress, state, disabled }: {
  label: string; onPress: () => void; state?: 'right' | 'wrong' | 'picked' | null; disabled?: boolean;
}) {
  const colors = useGameColors();
  const bg = state === 'right' ? `${GOOD}33` : state === 'wrong' ? `${BAD}33` : state === 'picked' ? `${colors.primary}33` : colors.surface;
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={[uiStyles.choice, { borderColor: state === 'right' ? GOOD : state === 'wrong' ? BAD : colors.border, backgroundColor: bg }, uiStyles.choiceInner]}>
      <Text style={[{ color: colors.text }, uiStyles.choiceText]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function SourceLinks({ nums, result, onOpenSource }: { nums?: number[]; result: StudyResult; onOpenSource: (s: Source) => void }) {
  const colors = useGameColors();
  const list = (nums ?? []).map((n) => result.sources.find((s) => s.n === n)).filter(Boolean) as Source[];
  if (!list.length) return null;
  return (
    <View style={uiStyles.sourceWrap}>
      {list.map((s) => (
        <TouchableOpacity key={s.n} onPress={() => onOpenSource(s)} accessibilityLabel={`Source ${s.n}, ${s.doc}`} style={uiStyles.sourceLink}>
          <Text style={[{ color: colors.primary }, uiStyles.sourceText]}>[{s.n}] {s.doc.replace(/\.(md|txt|pdf)$/i, '').slice(0, 28)}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function Card({ children, highlight }: { children: React.ReactNode; highlight?: string }) {
  const colors = useGameColors();
  return (
    <View style={[{ backgroundColor: colors.surface }, uiStyles.card, { borderLeftWidth: highlight ? BORDERLEFTWIDTH_4 : BORDERLEFTWIDTH_0, borderLeftColor: highlight }]}>
      {children}
    </View>
  );
}

export function ScoreLine({ score, max, extra }: { score: number; max: number; extra?: string }) {
  const colors = useGameColors();
  return <Text style={[{ color: colors.text }, uiStyles.scoreLine]}>Score: {score} / {max}{extra ? ` · ${extra}` : ''}</Text>;
}

/** Report an answer to spaced repetition (all games share one review queue). */
export function useRecord(projectId: string) {
  const record = useStudyProgress((s) => s.record);
  return (card: StudyCard, correct: boolean) => record(projectId, card, correct);
}

export function Finished({ score, max, onAgain, note }: { score: number; max: number; onAgain?: () => void; note?: string }) {
  const colors = useGameColors();
  const report = React.useContext(GameFinishContext);
  React.useEffect(() => { report?.(score, max); }, [report, score, max]);
  const pct = max ? Math.round((score / max) * 100) : 0;
  return (
    <Card>
      <Text style={[{ color: colors.text }, uiStyles.finishedTitle]}>{pct >= 90 ? 'Excellent!' : pct >= 60 ? 'Nice work!' : 'Keep practising!'}</Text>
      <Text style={[{ color: colors.textSecondary }, uiStyles.finishedScore]}>{score} / {max} ({pct}%){note ? ` · ${note}` : ''}</Text>
      <Text style={[{ color: colors.textMuted }, uiStyles.finishedNote]}>Missed items come back in Review due cards.</Text>
      {onAgain && <GameButton label="Play again" onPress={onAgain} />}
    </Card>
  );
}
