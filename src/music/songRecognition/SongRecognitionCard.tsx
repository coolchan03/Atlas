/**
 * Song recognition card for Music Studio's Now playing panel. With no verified licensed catalog it only
 * explains what is missing and shows no listening controls. With a catalog it offers the opt-in switch,
 * Listen now / Stop, quiet ambient listening, the plain result message and local match history.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { FONT_SIZE } from '../../constants';
import { SIZES, SPACING, TYPOGRAPHY } from '../../design/tokens';
import { useTheme } from '../../theme';
import { SongRecognitionController, songRecognitionController } from './session';
import type { SongRecognitionSnapshot } from './types';

export interface SongRecognitionCardActions {
  onToggleEnabled: (value: boolean) => void;
  onListen: () => void;
  onStop: () => void;
  onToggleAmbient: (value: boolean) => void;
  onClearHistory: () => void;
}

function formatWhen(when: number): string {
  const date = new Date(when);
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** Presentational card, so every state can be rendered and checked without a microphone. */
export const SongRecognitionCardView: React.FC<{ snapshot: SongRecognitionSnapshot; actions: SongRecognitionCardActions }> = ({ snapshot, actions }) => {
  const { colors } = useTheme();
  const { status, enabled, ambient, phase, message, lastResult, history, listening } = snapshot;
  const available = status.available;
  const helper = message || 'Tap Listen now with a song playing nearby.';
  return (
    <View style={[styles.card, { borderTopColor: colors.border }]} testID="song-recognition-status">
      <View style={styles.header}>
        <Icon name={available ? 'music' : 'mic-off'} size={16} color={available ? colors.primary : colors.textMuted} />
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.text }]}>{status.label}</Text>
          <Text style={[styles.small, { color: colors.textMuted }]}>{status.explanation}</Text>
        </View>
      </View>

      {available ? (
        <>
          {!!status.sampleLabel && (
            <Text style={[styles.body, { color: colors.text }]} testID="song-recognition-sample-label">
              {status.sampleLabel}
            </Text>
          )}
          {!!status.catalogId && (
            <Text style={[styles.small, { color: colors.textSecondary }]} testID="song-recognition-catalog">
              {`Offline catalog ${status.catalogId}, version ${status.catalogVersion ?? '1'}, ${status.songs ?? 0} songs, license ${status.licenseName ?? 'unknown'}.`}
            </Text>
          )}
          {!!status.catalogStatus && (
            <Text style={[styles.small, { color: colors.textSecondary }]} testID="song-recognition-catalog-status">
              {`${status.catalogStatus}${status.catalogUpdatedAt ? ` · Updated ${status.catalogUpdatedAt}` : ''}${status.licenseSpdx ? ` · ${status.licenseSpdx}` : ''}`}
            </Text>
          )}
          {!!status.attributionNote && (
            <Text style={[styles.small, { color: colors.textMuted }]} testID="song-recognition-attribution">
              {status.attributionNote}
            </Text>
          )}
          <Text style={[styles.small, { color: colors.textMuted }]} testID="song-recognition-privacy">
            Privacy: matching runs on this device; microphone audio is never saved or uploaded. Microphone test: not run automatically. Tap Listen now with a song playing to test this device's microphone.
          </Text>
          <View style={styles.switchRow}>
            <View style={styles.grow}>
              <Text style={[styles.body, { color: colors.text }]}>Use song recognition</Text>
              <Text style={[styles.small, { color: colors.textMuted }]}>
                Uses the microphone only when you listen. Matching runs on this device; audio is never saved or uploaded.
              </Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={actions.onToggleEnabled}
              testID="song-recognition-enabled"
              accessibilityLabel="Use song recognition"
            />
          </View>

          {enabled ? (
            <>
              <View style={styles.controls}>
                {listening ? (
                  <TouchableOpacity
                    testID="song-recognition-stop"
                    accessibilityRole="button"
                    accessibilityLabel="Stop listening for a song"
                    onPress={actions.onStop}
                    style={[styles.button, { borderColor: colors.primary }]}
                  >
                    <Icon name="square" size={16} color={colors.primary} />
                    <Text style={[styles.buttonText, { color: colors.primary }]}>Stop</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    testID="song-recognition-listen"
                    accessibilityRole="button"
                    accessibilityLabel="Listen now for a song"
                    onPress={actions.onListen}
                    style={[styles.button, styles.primaryButton, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  >
                    <Icon name="mic" size={16} color={colors.background} />
                    <Text style={[styles.buttonText, { color: colors.background }]}>Listen now</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.switchRow}>
                <View style={styles.grow}>
                  <Text style={[styles.body, { color: colors.text }]}>Quiet ambient listening</Text>
                  <Text style={[styles.small, { color: colors.textMuted }]}>
                    Listens for a few seconds every minute while this screen is open. Stops in the background and when the screen closes.
                  </Text>
                </View>
                <Switch
                  value={ambient}
                  onValueChange={actions.onToggleAmbient}
                  testID="song-recognition-ambient"
                  accessibilityLabel="Quiet ambient listening"
                />
              </View>

              <Text
                testID="song-recognition-message"
                accessibilityLiveRegion="polite"
                style={[styles.small, { color: phase === 'error' || phase === 'permission-denied' ? colors.error : colors.textSecondary }]}
              >
                {helper}
              </Text>

              {lastResult?.matched && (
                <View testID="song-recognition-match" style={[styles.match, { borderColor: colors.primary, backgroundColor: colors.surface }]}>
                  <Text style={[styles.body, { color: colors.text }]}>{lastResult.title}</Text>
                  <Text style={[styles.small, { color: colors.textSecondary }]}>{lastResult.artist}</Text>
                  <Text style={[styles.small, { color: colors.textMuted }]}>Matched offline from the local catalog.</Text>
                </View>
              )}

              {history.length > 0 && (
                <View style={styles.history} testID="song-recognition-history">
                  <View style={styles.historyHead}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>Recently heard</Text>
                    <TouchableOpacity
                      testID="song-recognition-clear-history"
                      accessibilityRole="button"
                      accessibilityLabel="Clear song recognition history"
                      onPress={actions.onClearHistory}
                      style={styles.clearButton}
                    >
                      <Icon name="trash-2" size={14} color={colors.textMuted} />
                      <Text style={[styles.small, { color: colors.textMuted }]}>Clear history</Text>
                    </TouchableOpacity>
                  </View>
                  {history.map((entry) => (
                    <View key={entry.id} style={styles.historyRow} testID={`song-recognition-history-${entry.id}`}>
                      <Text style={[styles.grow, { color: colors.text }]} numberOfLines={1}>{`${entry.title} - ${entry.artist}`}</Text>
                      <Text style={[styles.small, { color: colors.textMuted }]}>{formatWhen(entry.matchedAt)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
};

/** Connected card for Music Studio. Loads the saved catalog and opt-in state, then stops capture on leave. */
export const SongRecognitionCard: React.FC<{ controller?: SongRecognitionController }> = ({ controller = songRecognitionController }) => {
  const [snapshot, setSnapshot] = useState<SongRecognitionSnapshot>(() => controller.getSnapshot());
  useEffect(() => {
    let mounted = true;
    const unsubscribe = controller.subscribe((next) => { if (mounted) setSnapshot(next); });
    void controller.init().then(() => { if (mounted) setSnapshot(controller.getSnapshot()); }).catch(() => undefined);
    return () => { mounted = false; unsubscribe(); void controller.leaveScreen(); };
  }, [controller]);
  return (
    <SongRecognitionCardView
      snapshot={snapshot}
      actions={{
        onToggleEnabled: (value) => { void controller.setEnabled(value); },
        onListen: () => { void controller.listenOnce(); },
        onStop: () => { void controller.stopListening(); },
        onToggleAmbient: (value) => { void controller.setAmbient(value); },
        onClearHistory: () => { void controller.clearHistory(); },
      }}
    />
  );
};

const styles = StyleSheet.create({
  card: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.sm, marginTop: SPACING.xs, gap: SPACING.xs },
  header: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  title: { ...TYPOGRAPHY.body },
  body: { ...TYPOGRAPHY.body },
  label: { ...TYPOGRAPHY.label },
  small: { fontSize: FONT_SIZE.small },
  switchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md, minHeight: SIZES.touchTarget },
  controls: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  button: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderWidth: 1, borderRadius: 8 },
  primaryButton: { alignSelf: 'flex-start' as const },
  buttonText: { ...TYPOGRAPHY.label },
  match: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: 2 },
  history: { gap: SPACING.xs, marginTop: SPACING.xs },
  historyHead: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
  clearButton: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm },
  historyRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, minHeight: 36 },
});
