import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { useTheme } from '../../theme';
import { useAppStore } from '../../stores/appStore';
import { useGenerationProfiles } from '../../stores/generationProfileStore';
import type { GenerationProfile } from '../../services/generationProfiles';
import { EmptyState } from '../../components/EmptyState';
import { FONT_SIZE, SPACING } from '../../constants';

function ProfileRow({ profile, selected, edit, onRemoved }: { profile: GenerationProfile; selected: boolean; edit: () => void; onRemoved: () => void }) {
  const { colors } = useTheme();
  const apply = () => {
    try {
      useGenerationProfiles.getState().apply(profile.id);
      Alert.alert('Profile applied', 'Sampling settings are updated. Reload your model if its context settings changed.');
    } catch (error) {
      Alert.alert('Cannot apply profile', String((error as Error).message));
    }
  };
  const remove = () => Alert.alert('Delete profile?', profile.name, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { useGenerationProfiles.getState().remove(profile.id); onRemoved(); } },
  ]);
  const values = profile.engine === 'llama'
    ? `Temperature ${profile.values.temperature} · ${profile.values.maxTokensMode === 'manual' ? profile.values.maxTokens : 'Auto'} reply tokens`
    : `Temperature ${profile.values.liteRTTemperature} · ${profile.values.liteRTMaxTokens} token budget`;
  return <View style={[styles.card, { borderColor: colors.border }]}>
    <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{profile.name}</Text>
    <Text style={[styles.note, { color: colors.textSecondary }]}>{values}{selected ? '' : ' · Select its model to apply'}</Text>
    <View style={styles.row}>
      <Button title="Apply" size="small" disabled={!selected} onPress={apply} testID={`generation-profile-apply-${profile.id}`} />
      <Button title="Edit" size="small" variant="outline" onPress={edit} testID={`generation-profile-edit-${profile.id}`} />
      <Button title="Delete" size="small" variant="ghost" onPress={remove} testID={`generation-profile-delete-${profile.id}`} />
    </View>
  </View>;
}

export function GenerationProfilesSection() {
  const { colors } = useTheme();
  const profiles = useGenerationProfiles((s) => s.profiles);
  const model = useAppStore((s) => s.downloadedModels.find((m) => m.id === s.activeModelId));
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const current = profiles.find((p) => p.id === editing);
  const reset = () => { setName(''); setEditing(null); };
  const save = (kind: 'rename' | 'capture') => {
    try {
      const store = useGenerationProfiles.getState();
      if (kind === 'rename' && editing) store.rename(editing, name);
      else store.saveCurrent(name, editing ?? undefined);
      reset();
    } catch (error) {
      Alert.alert('Cannot save profile', String((error as Error).message));
    }
  };
  const canRename = !!current && !!name.trim();
  const canCapture = !!model && !!name.trim() && (!current || (current.modelId === model.id && current.engine === model.engine));
  const submitFromInput = () => {
    if (canRename) save('rename');
    else if (canCapture) save('capture');
  };
  const shown = all ? profiles : profiles.filter((p) => p.modelId === model?.id && p.engine === model?.engine);
  const emptyTitle = profiles.length ? 'No profiles saved for this model yet' : 'No profiles saved yet';
  const emptyBody = model
    ? 'Save the current generation settings as a profile to reuse them.'
    : profiles.length ? 'Show all saved profiles to see profiles for other models.' : 'Select a local text model to save your current settings as a profile.';
  return <View style={[styles.card, { borderColor: colors.border }]} testID="generation-profiles">
    <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Model profiles</Text>
    <Text style={[styles.note, { color: colors.textSecondary }]}>Save response settings per installed model. Applying a profile never changes hardware backends, safety settings, files or remote connections.</Text>
    <Text style={{ color: colors.textMuted }} testID="generation-profile-model">{model?.name ?? 'Select a local text model first'}</Text>
    <TextInput
      value={name}
      onChangeText={setName}
      maxLength={60}
      placeholder="Profile name (e.g. Careful analysis)"
      placeholderTextColor={colors.textMuted}
      accessibilityLabel="Profile name"
      accessibilityHint="Type a name of 1 to 60 characters, then press Done."
      returnKeyType="done"
      onSubmitEditing={submitFromInput}
      style={[styles.input, { color: colors.text, borderColor: colors.border }]}
      testID="generation-profile-name"
    />
    <View style={styles.row}>
      {current && <Button title="Rename" size="small" variant="outline" disabled={!canRename} onPress={() => save('rename')} testID="generation-profile-rename" />}
      <Button title={current ? 'Replace with current settings' : 'Save current settings'} size="small" disabled={!canCapture} onPress={() => save('capture')} testID="generation-profile-save" />
      {current && <Button title="Cancel" variant="ghost" size="small" onPress={reset} testID="generation-profile-cancel" />}
    </View>
    <Button title={all ? 'Show selected model only' : 'Show all saved profiles'} variant="ghost" size="small" onPress={() => setAll((v) => !v)} testID="generation-profile-show-all" />
    {!shown.length && <EmptyState icon="sliders" title={emptyTitle} body={emptyBody} />}
    {shown.map((p) => <ProfileRow
      key={p.id}
      profile={p}
      selected={p.modelId === model?.id && p.engine === model?.engine}
      edit={() => { setEditing(p.id); setName(p.name); }}
      onRemoved={() => { if (editing === p.id) reset(); }}
    />)}
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: SPACING.md, borderWidth: 1, borderRadius: 10, gap: SPACING.sm, marginVertical: SPACING.xs },
  row: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap', alignItems: 'center' },
  title: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  note: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 48 },
});
