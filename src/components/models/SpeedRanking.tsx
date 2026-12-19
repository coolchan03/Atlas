/** "Fastest on this phone": downloaded models ranked by the writing speed Atlas measured while chatting. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { useAppStore } from '../../stores';
import { useSpeedStats, useTuned, speedHealthLabel, backendAdvice, type ModelMemory, type ModelSpeed } from '../../atlasTools/speed';
import { FONT_SIZE, SPACING } from '../../constants';

const uiStyles = StyleSheet.create({
  heading: { fontSize: FONT_SIZE.subtitle },
  subline: { fontSize: FONT_SIZE.small, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.sm },
  rank: { width: 22 },
  name: { flex: 1 },
});


interface RankedModel { id: string; name: string; decode: number; prefill: number }

/** What "Find the best settings" kept for a model, in words ('' when it was never tested). */
function tunedLine(tuned: { at: number | undefined; accelerator: string | undefined; memory: ModelMemory | undefined }): string {
  if (!tuned.at) return '';
  const m = tuned.memory;
  const where = tuned.accelerator ?? (m?.inferenceBackend === 'cpu' ? 'CPU' : 'CPU or automatic');
  const parts = [`tested: ${where}`, m?.nThreads && `${m.nThreads} threads`, m?.cacheType && `${m.cacheType} cache`, m?.flashAttn === false && 'no flash attention', m?.nBatch && `batch ${m.nBatch}`];
  return parts.filter(Boolean).join(', ');
}

/** Measured models only, fastest writer first. */
function rankModelsBySpeed(models: Array<{ id: string; name: string }>, speeds: Record<string, ModelSpeed>): RankedModel[] {
  return models
    .map(m => ({ id: m.id, name: m.name, decode: speeds[m.id]?.decode ?? 0, prefill: speeds[m.id]?.prefill ?? 0 }))
    .filter(m => m.decode > 0)
    .sort((a, b) => b.decode - a.decode);
}

export const SpeedRankingCard: React.FC<{ style?: object }> = ({ style }) => {
  const { colors } = useTheme();
  const models = useAppStore(s => s.downloadedModels);
  const speeds = useSpeedStats(s => s.byModel);
  const byConfig = useSpeedStats(s => s.byConfig);
  const tuned = useTuned();
  const ranked = rankModelsBySpeed(models, speeds).slice(0, 6);
  if (!ranked.length) return null;
  return (
    <View style={style} testID="speed-ranking">
      <Text style={[{ color: colors.text }, uiStyles.heading]}>Fastest on this phone</Text>
      <Text style={[{ color: colors.textMuted }, uiStyles.subline]}>Measured while you chat. Word-pieces per second.</Text>
      {ranked.map((m, i) => (
        <React.Fragment key={m.id}>
        <View style={uiStyles.row}>
          <Text style={[{ color: i === 0 ? colors.primary : colors.textMuted }, uiStyles.rank]}>{i + 1}.</Text>
          <Text style={[{ color: colors.text }, uiStyles.name]} numberOfLines={1}>{m.name}</Text>
          <Text style={{ color: colors.textSecondary }}>
            {m.decode.toFixed(1)} writing · {speedHealthLabel(m.decode)}{m.prefill > 0 ? ` · reads ${Math.round(m.prefill)}` : ''}
          </Text>
        </View>
        <Text style={[{ color: colors.textMuted }, uiStyles.subline]} testID={`speed-tuned-${m.id}`}>{tunedLine({ at: tuned.at[m.id], accelerator: tuned.accelerator[m.id], memory: tuned.memory[m.id] }) || 'Not tested yet: open the model test and press Find the best settings.'}</Text>
        {!!backendAdvice(byConfig, m.id) && <Text style={[{ color: colors.textMuted }, uiStyles.subline]} testID={`speed-advice-${m.id}`}>{backendAdvice(byConfig, m.id)}</Text>}
        </React.Fragment>
      ))}
    </View>
  );
};
