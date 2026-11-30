import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { activeModelService } from '../services/activeModelService';
import { hardwareService } from '../services/hardware';
import { useAppStore } from '../stores/appStore';
import { advise, headroomNote, JOBS, type Fit, type Job, type ModelInfo } from './advise';

const FIT: Record<Fit, string> = { comfortable: 'Fits well', tight: 'Tight fit', 'too-big': 'Too big' };
const GB = 1024 ** 3;

/** Pick a job and see which of your models suits it, why, and whether it will fit in the memory this phone can spare. */
export const AdvisorScreen: React.FC = () => {
  const { colors } = useTheme();
  const downloaded = useAppStore((s) => s.downloadedModels);
  const activeId = useAppStore((s) => s.activeModelId);
  const [job, setJob] = useState<Job>('chat');
  const [spareGB, setSpareGB] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => { hardwareService.getDeviceInfo().then((d) => setSpareGB(Math.max(0, d.availableMemory) / GB)).catch(() => setSpareGB(0)); }, []);
  const models: ModelInfo[] = downloaded.map((m: any) => ({ id: m.id, name: m.name, fileSize: Number(m.fileSize) || 0, engine: m.engine, mmProjSize: Number(m.mmProjFileSize) || 0, hasVision: m.engine !== 'litert' && !!m.mmProjPath && !m.mmProjDisabled }));
  const result = spareGB === null ? null : advise({ job, models, spareGB });
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };

  const use = (m: ModelInfo) => Alert.alert(`Use ${m.name}?`, 'The model that is loaded now is unloaded and this one is loaded, which takes a moment.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Use it', onPress: () => { setMessage(`Loading ${m.name}...`); activeModelService.loadTextModel(m.id).then(() => setMessage(`${m.name} is ready.`)).catch((e: Error) => setMessage(`Could not load ${m.name}: ${e.message}`)); } },
  ]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Model advisor" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={meta}>Pick what you want to do. Atlas works out how much memory each of your models would need for it and compares that with what this phone can spare right now.</Text>
        <View style={styles.row}>{JOBS.map((j) => <Button key={j.id} title={j.label} variant="outline" active={job === j.id} onPress={() => setJob(j.id)} testID={`advisor-job-${j.id}`} />)}</View>
        <Text style={meta}>{JOBS.find((j) => j.id === job)!.hint}</Text>
        {spareGB !== null && <Text style={meta} testID="advisor-spare">Memory you can spare right now: {spareGB.toFixed(1)} GB</Text>}
        {models.length === 0 && <Card testID="advisor-none"><Text style={text}>You have no models yet. Download one from Models first.</Text></Card>}
        {result?.advice.map((a) => (
          <Card key={a.model.id} style={styles.gap} testID={`advisor-model-${a.model.id}`}>
            <Text style={text}>{a.rank === 1 && a.fit !== 'too-big' ? 'Best for this: ' : ''}{a.model.name}</Text>
            <Text style={{ color: a.fit === 'too-big' ? colors.error : colors.primary, ...TYPOGRAPHY.bodySmall }} testID={`advisor-fit-${a.model.id}`}>{FIT[a.fit]}{a.model.id === activeId ? ' · loaded now' : ''}</Text>
            <Text style={meta}>{a.reason}</Text>
            {a.fit !== 'too-big' && a.model.id !== activeId && <Button title="Use this model" variant="outline" onPress={() => use(a.model)} testID={`advisor-use-${a.model.id}`} />}
          </Card>
        ))}
        {!!result && models.length > 0 && result.advice.length === 0 && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="advisor-no-model-for-job">None of your models can do this. For pictures, download a model with a vision file (the eye icon in My models).</Text>}
        {result?.skipped.map((s) => <Text key={s} style={meta}>{s}.</Text>)}
        {result && result.advice.length > 0 && result.advice.every((a) => a.fit === 'too-big') && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="advisor-nothing-fits">None of your models fits for this job right now. Close other apps, pick a smaller model, or (on Windows) try a big model with AirLLM.</Text>}
        {result && !!headroomNote(models, result.spareGB, job) && <Text style={meta} testID="advisor-headroom">{headroomNote(models, result.spareGB, job)}</Text>}
        {!!message && <Text style={meta} testID="advisor-message">{message}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  gap: { gap: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
