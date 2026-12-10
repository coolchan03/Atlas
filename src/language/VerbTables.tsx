import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { Select } from '../components/Select';
import { ConjugationTable } from './ConjugationTable';
import { createStyles } from './LanguageScreen.styles';
import { checkCells, tabledGlosses, tableExercise } from './conjugationTables';
import { feedbackText } from './lessons';
import { LANGUAGES } from './languageService';
import type { Attempt } from './Exercises';

/**
 * The verb tables on the learn-a-language board: open the table, choose a verb, and write its forms.
 * It is the same table a lesson gives (ConjugationTable), checked the same way.
 */
export function VerbTables({ code }: { code: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const glosses = tabledGlosses(code);
  const langName = LANGUAGES.find((l) => l.code === code)?.name ?? code;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(glosses[0]);
  const [attempt, setAttempt] = useState<Attempt>({ value: '', checked: false });
  const [round, setRound] = useState(0);
  if (!glosses.length) return null;
  // A verb picked in another language is not in this one: fall back to the first verb here.
  const gloss = glosses.includes(picked) ? picked : glosses[0];
  const ex = tableExercise(gloss, code);
  const pick = (g: string) => { setPicked(g); setAttempt({ value: '', checked: false }); setRound((n) => n + 1); };
  const again = () => { setAttempt({ value: '', checked: false }); setRound((n) => n + 1); };
  return (
    <View testID="verb-tables">
      <TouchableOpacity onPress={() => setOpen(!open)} testID="verb-tables-toggle" style={styles.extras}
        accessibilityLabel={open ? 'Hide verb tables' : `Verb tables, ${glosses.length} verbs`}>
        <Icon name="grid" size={16} color={colors.primary} />
        <Text style={styles.extraOn}>{open ? 'Hide verb tables' : `Verb tables (${glosses.length} verbs)`}</Text>
      </TouchableOpacity>
      {open && !!ex && (
        <View>
          <Select label="Verb" value={gloss} testID="verb-table-select" onChange={pick}
            options={glosses.map((g) => ({ id: g, label: `to ${g}` }))} />
          <ConjugationTable key={`${gloss}-${round}`} ex={ex} langName={langName} attempt={attempt}
            onPick={(value) => setAttempt({ value, checked: false })} />
          {attempt.checked ? (
            <View style={styles.extras}>
              <Text style={styles.progressText} testID="verb-table-feedback">{feedbackText(checkCells(attempt.value, ex.cells), ex.answer)}</Text>
              <TouchableOpacity onPress={again} testID="verb-table-again"><Text style={styles.extraOn}>Try again</Text></TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setAttempt((a) => ({ ...a, checked: true }))} testID="verb-table-check" style={styles.extras}>
              <Text style={styles.extraOn}>Check</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}
