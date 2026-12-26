/** Protocol tab: pick a starter protocol, write the prediction and success criteria, and lock it before testing. */
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { useHypothesisStore } from '../store';
import { PROTOCOL_FIELDS, missingProtocolFields, protocolChanged, defaultEvalConfig } from '../protocol';
import { BASELINE_LABELS, KIND_LABELS, PROTOCOL_TEMPLATES } from '../templates';
import type { BaselineKind, HypothesisKind, ProtocolDraft } from '../types';
import { ActionButton, ChipPicker, LabeledInput, Notice, formatStamp } from './controls';
import { createHypothesisStyles } from './theme';

const KIND_CHOICES = (Object.keys(KIND_LABELS) as HypothesisKind[]).map((id) => ({ id, label: KIND_LABELS[id] }));
const BASELINE_CHOICES = (Object.keys(BASELINE_LABELS) as BaselineKind[]).map((id) => ({ id, label: BASELINE_LABELS[id] }));
const TEMPLATE_CHOICES = [...PROTOCOL_TEMPLATES.map((t) => ({ id: t.id, label: t.title })), { id: 'blank', label: 'Blank protocol' }];
const MULTILINE: Array<keyof ProtocolDraft> = ['hypothesis', 'prediction', 'successCriteria', 'dataSources'];

export const ProtocolTab: React.FC = () => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const draft = useHypothesisStore((s) => s.draft);
  const protocol = useHypothesisStore((s) => s.protocol);
  const editing = useHypothesisStore((s) => s.editingProtocol);
  const dataset = useHypothesisStore((s) => s.dataset);
  const config = useHypothesisStore((s) => s.config);
  const setDraft = useHypothesisStore((s) => s.setDraft);
  const applyTemplate = useHypothesisStore((s) => s.applyTemplate);
  const lock = useHypothesisStore((s) => s.lockProtocol);
  const edit = useHypothesisStore((s) => s.editProtocol);
  const setConfig = useHypothesisStore((s) => s.setConfig);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const isLocked = !!protocol && !editing && !protocolChanged(draft, protocol);
  const canEdit = !isLocked;
  const missing = missingProtocolFields(draft);

  const pickTemplate = (id: string): void => {
    if (id === 'blank') applyTemplate('blank');
    else applyTemplate(id);
    setError(''); setNotice(id === 'blank' ? 'Blank protocol ready.' : 'Template loaded. Change the text to fit your data before locking.');
  };

  const onLock = (): void => {
    setError(''); setNotice('');
    const current = useHypothesisStore.getState();
    const result = lock();
    if (!result.ok) { setError(result.error ?? 'The protocol is not complete.'); return; }
    const locked = useHypothesisStore.getState().protocol;
    if (dataset) {
      setConfig(config ? { ...config, baseline: current.draft.baseline } : defaultEvalConfig(dataset, current.draft.baseline));
    }
    setNotice(`Protocol locked${locked ? ` at version ${locked.version}` : ''}. You can now test it on data.`);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-protocol-tab">
      <Text style={styles.pageTitle}>Write the test before you look</Text>
      <Text style={styles.small}>
        Hypothesis Lab records what you expect, what would count as support and which data you will use, then locks
        those words. A test only runs on a locked protocol. A failed hypothesis is a valid result.
      </Text>
      {!protocol && <ChipPicker label="Starter protocol" options={TEMPLATE_CHOICES} selected={[]} onToggle={pickTemplate} testIDPrefix="hypothesis-template" single />}
      {!!protocol && editing && (
        <View style={styles.row}>
          {TEMPLATE_CHOICES.map((choice) => (
            <ActionButton key={choice.id} label={choice.label} onPress={() => pickTemplate(choice.id)} testID={`hypothesis-template-${choice.id}`} />
          ))}
        </View>
      )}
      <ChipPicker label="Kind of hypothesis" options={KIND_CHOICES.map((choice) => ({ ...choice, disabled: !canEdit }))} selected={[draft.kind]} onToggle={(id) => { if (canEdit) setDraft({ kind: id as HypothesisKind }); }} testIDPrefix="hypothesis-kind" single />
      <ChipPicker label="Baseline to beat" options={BASELINE_CHOICES.map((choice) => ({ ...choice, disabled: !canEdit }))} selected={[draft.baseline]} onToggle={(id) => { if (canEdit) setDraft({ baseline: id as BaselineKind }); }} testIDPrefix="hypothesis-baseline" single />
      {isLocked && (
        <View style={styles.banner} testID="hypothesis-locked">
          <Text style={styles.body}>Protocol locked at version {protocol?.version}.</Text>
          <Text style={styles.small}>Locked at {formatStamp(protocol?.lockedAt)}. Editing these words later makes a new revision; old runs keep their version.</Text>
          <View style={styles.row}><ActionButton label="Edit protocol" onPress={() => { edit(); setNotice(''); setError(''); }} testID="hypothesis-edit-protocol" /></View>
        </View>
      )}
      {!isLocked && !!protocol && (
        <Notice text={`You are editing protocol version ${protocol.version + 1}. Lock it again before testing.`} testID="hypothesis-revision-note" />
      )}
      {PROTOCOL_FIELDS.map((field) => (
        <LabeledInput
          key={field.key}
          label={field.label}
          hint={field.hint}
          value={String(draft[field.key] ?? '')}
          onChangeText={(value) => setDraft({ [field.key]: value } as Partial<ProtocolDraft>)}
          editable={canEdit}
          multiline={MULTILINE.includes(field.key)}
          testID={`hypothesis-field-${field.key}`}
        />
      ))}
      {!isLocked && missing.length > 0 && <Notice text={`Still needed before locking: ${missing.join(', ')}.`} testID="hypothesis-missing" />}
      {!isLocked && (
        <ActionButton label={protocol ? 'Lock new protocol revision' : 'Lock protocol before testing'} onPress={onLock} primary testID="hypothesis-lock" />
      )}
      <Notice text={error} tone="error" testID="hypothesis-protocol-error" />
      <Notice text={notice} tone="success" testID="hypothesis-protocol-notice" />
    </ScrollView>
  );
};
