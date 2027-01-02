/** Makes prompts smaller: a switch for short memory and knowledge notes, and a rewrite of the saved facts that the person approves. */
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SPACING, TYPOGRAPHY } from '../constants';
import { compressFacts } from '../memory/compressMemories';
import { completeSmallTask } from '../services/engines';
import { useAboutMe } from '../stores/aboutMeStore';
import { useTheme } from '../theme';

const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `compress-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], 'The model is busy writing an answer. Try again when it has finished.');
const size = (facts: string[]): number => facts.reduce((sum, fact) => sum + fact.length, 0);

export function MemoryCompressor() {
  const { colors } = useTheme();
  const facts = useAboutMe((s) => s.memories);
  const compact = useAboutMe((s) => s.compactMemory);
  const [proposal, setProposal] = useState<string[] | null>(null);
  const [before, setBefore] = useState<string[] | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  // Facts with their own rule (Always, Paused) are left word for word.
  const plain = () => facts.filter((fact) => !useAboutMe.getState().memoryRules[fact]);

  const compress = async () => {
    setBusy(true); setProposal(null); setStatus('Compressing…');
    try {
      const shorter = await compressFacts(plain(), ask, (...part) => setStatus(`Compressing part ${part[0]} of ${part[1]}…`));
      if (size(shorter) >= size(plain())) { setStatus('These facts are already about as short as they can be.'); return; }
      setProposal(shorter); setStatus(`${plain().length} facts and ${size(plain())} characters become ${shorter.length} facts and ${size(shorter)} characters. Check them first.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not compress. Load a model and try again.');
    } finally { setBusy(false); }
  };
  const use = () => {
    if (!proposal) return;
    setBefore(facts);
    useAboutMe.getState().setMemories([...facts.filter((fact) => useAboutMe.getState().memoryRules[fact]), ...proposal]);
    setProposal(null); setStatus('The shorter list is saved.');
  };
  const undo = () => { if (before) useAboutMe.getState().setMemories(before); setBefore(null); setStatus('Your earlier facts are back.'); };
  const link = ([label, testID]: [string, string], onPress: () => void, disabled = false) => (
    <TouchableOpacity accessibilityRole="button" testID={testID} onPress={onPress} disabled={disabled} style={styles.link} accessibilityLabel={label}>
      <Text style={[TYPOGRAPHY.body, { color: disabled ? colors.textMuted : colors.primary }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID="memory-compressor">
      <View style={styles.row}>
        <Text style={[TYPOGRAPHY.bodySmall, styles.flex, { color: colors.text }]}>Keep prompts small: shorter memory and knowledge notes, so replies start sooner</Text>
        <Switch accessibilityLabel="Keep prompts small" value={compact} onValueChange={(on) => useAboutMe.getState().setCompactMemory(on)} testID="memory-compact" />
      </View>
      {facts.length > 1 && link([busy ? 'Compressing' : 'Compress saved facts', 'memory-compress'], () => { void compress(); }, busy)}
      {!!status && <Text style={[TYPOGRAPHY.meta, { color: colors.textSecondary }]} testID="memory-compress-status">{status}</Text>}
      {proposal && (
        <View testID="memory-proposal">
          {proposal.map((fact) => <Text key={fact} style={[TYPOGRAPHY.bodySmall, { color: colors.text }]}>{fact}</Text>)}
          <View style={styles.row}>
            {link(['Use the shorter list', 'memory-compress-use'], use)}
            {link(['Keep mine', 'memory-compress-cancel'], () => { setProposal(null); setStatus(''); })}
          </View>
        </View>
      )}
      {before && link(['Undo', 'memory-compress-undo'], undo)}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: SPACING.sm, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
  link: { paddingVertical: SPACING.xs },
});
