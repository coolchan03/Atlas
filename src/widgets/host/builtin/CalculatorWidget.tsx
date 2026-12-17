/**
 * Calculator: works through its own keys, with no AI. Uses the app's formula evaluator (no eval), keeps a short tape,
 * and shares its state across the inline card, a workspace tab and its own screen. Agents can open it with a sum filled in.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../theme';
import { SPACING, TYPOGRAPHY } from '../../../constants';
import { RADII, SIZES } from '../../../design/tokens';
import { evaluateFormula } from '../../../formulas/evaluate';
import type { WidgetDefinition, WidgetViewProps } from '../types';

export interface CalculatorState { entry: string; tape: string[] }

const KEYS = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '(', '+', ')', '^', 'C', '='];
const TAPE_MAX = 20;

/** Pure: what pressing a key does to the state. */
export function pressKey(state: CalculatorState, key: string): CalculatorState {
  if (key === 'C') return { ...state, entry: '' };
  if (key === '⌫') return { ...state, entry: state.entry.slice(0, -1) };
  if (key === '=') {
    if (!state.entry.trim()) return state;
    const r = evaluateFormula(`=${state.entry}`, []);
    const shown = r.ok ? String(typeof r.value === 'number' ? Number(r.value.toPrecision(12)) : r.value) : 'Error';
    return { entry: r.ok ? shown : state.entry, tape: [`${state.entry} = ${shown}`, ...state.tape].slice(0, TAPE_MAX) };
  }
  return { ...state, entry: state.entry + key };
}

const Calculator: React.FC<WidgetViewProps<CalculatorState>> = ({ state, setState, compact }) => {
  const { colors } = useTheme();
  const key = (k: string) => setState((s) => pressKey(s, k));
  const size = compact ? SIZES.pointerTarget + 8 : SIZES.touchTarget;
  return (
    <View style={styles.wrap}>
      <Text testID="calc-entry" accessibilityLiveRegion="polite" style={[styles.entry, { color: colors.text, borderColor: colors.border }]} numberOfLines={1}>{state.entry || '0'}</Text>
      <View style={styles.keys}>
        {KEYS.map((k) => (
          <TouchableOpacity key={k} testID={`calc-key-${k}`} accessibilityRole="button" accessibilityLabel={k === 'C' ? 'Clear' : k}
            onPress={() => key(k)}
            style={[styles.key, { height: size, backgroundColor: k === '=' ? colors.primary : colors.surfaceLight, borderRadius: RADII.sm }]}>
            <Text style={[styles.keyText, { color: k === '=' ? colors.background : colors.text }]}>{k}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {!compact && state.tape.length > 0 && (
        <View testID="calc-tape" style={styles.tape}>
          {state.tape.map((line, i) => <Text key={`${i}-${line}`} style={[styles.tapeLine, { color: colors.textSecondary }]}>{line}</Text>)}
        </View>
      )}
    </View>
  );
};

export const CALCULATOR_WIDGET: WidgetDefinition<CalculatorState> = {
  id: 'calculator',
  title: 'Calculator',
  description: 'Add, subtract, multiply, divide, powers and brackets, with a running tape',
  icon: 'hash',
  category: 'finance',
  kind: 'widget',
  presentations: ['inline', 'workspace', 'standalone'],
  initialState: () => ({ entry: '', tape: [] }),
  component: Calculator,
  agentInvokable: true,
  fromAgent: (args) => (typeof args.input === 'string' && /^[\d\s.+\-*/^()]+$/.test(args.input) ? { entry: args.input.trim() } : undefined),
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  entry: { ...TYPOGRAPHY.h2, textAlign: 'right', borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm, padding: SPACING.sm },
  keys: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  key: { width: '23%', flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  keyText: { ...TYPOGRAPHY.h3 },
  tape: { gap: 2 },
  tapeLine: { ...TYPOGRAPHY.bodySmall, textAlign: 'right' },
});
