/**
 * Market Research starter card (S3-02). Shows the protocol reminder and links to the existing research tools.
 * Hide archives the starter project (nothing is deleted); Restore brings it back. Works on the project page and
 * on any settings or Learn surface where the caller places it without a projectId.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES, radius } from '../design/tokens';
import { go } from '../shell/destinations';
import {
  MARKET_RESEARCH_MODEL_NOTE,
  MARKET_RESEARCH_PROTOCOL_STEPS,
  marketResearchLinks,
} from './template';
import {
  hideMarketResearchStarter,
  isMarketResearchStarterHidden,
  restoreMarketResearchStarter,
} from './starter';

interface Props {
  /** When set, project files, artifacts and notes open inside this project. */
  projectId?: string;
  /** Hide the heading when the card sits under a section that already names Market Research. */
  embedded?: boolean;
}

export const MarketResearchStartCard: React.FC<Props> = ({ projectId, embedded = false }) => {
  const { colors, shape } = useTheme();
  // Stay empty until the saved hide state is read, so a hidden starter never flashes back into view.
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let live = true;
    isMarketResearchStarterHidden()
      .then((value) => { if (live) setHidden(value); })
      .catch(() => { if (live) setHidden(false); });
    return () => { live = false; };
  }, []);

  const links = marketResearchLinks(projectId);
  const buttonStyle = [styles.button, { borderColor: colors.border, borderRadius: radius('md', shape.radius) }];

  const hide = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await hideMarketResearchStarter();
      setHidden(true);
      setConfirming(false);
      setStatus('The starter is hidden. Your chats, files and notes are kept.');
    } catch {
      setStatus('Could not hide the starter. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await restoreMarketResearchStarter();
      setHidden(false);
      setStatus('The Market Research starter is back.');
    } catch {
      setStatus('Could not restore the starter. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  if (hidden === null) return null;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('md', shape.radius) }]} testID="market-research-card">
      {!embedded && <Text style={[styles.heading, { color: colors.text }]}>Market Research</Text>}
      {hidden ? (
        <View testID="market-research-hidden">
          <Text style={[styles.body, { color: colors.textSecondary }]}>The Market Research starter project is hidden. Its chats and files were kept.</Text>
          <TouchableOpacity
            testID="market-research-restore"
            accessibilityRole="button"
            accessibilityLabel="Restore Market Research starter project"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => { void restore(); }}
            style={[buttonStyle, { borderColor: colors.primary }]}
          >
            <Icon name="rotate-ccw" size={16} color={colors.primary} />
            <Text style={[styles.buttonText, { color: colors.primary }]}>{busy ? 'Restoring…' : 'Restore starter project'}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <Text style={[styles.lead, { color: colors.textSecondary }]}>Test market, macro and valuation ideas on paper. Record the rules before you look at the results.</Text>
          <View style={styles.steps} testID="market-research-protocol">
            {MARKET_RESEARCH_PROTOCOL_STEPS.map((step) => (
              <View key={step} style={styles.stepRow}>
                <Icon name="check" size={14} color={colors.primary} />
                <Text style={[styles.body, styles.stepText, { color: colors.text }]}>{step}</Text>
              </View>
            ))}
          </View>
          <View style={styles.links}>
            {links.map((link) => (
              <TouchableOpacity
                key={link.id}
                testID={`market-research-link-${link.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${link.title}. ${link.description}`}
                onPress={() => go(link.screen, link.params)}
                style={[styles.linkRow, { borderColor: colors.border, borderRadius: radius('md', shape.radius) }]}
              >
                <Icon name={link.icon} size={SIZES.icon.md} color={colors.primary} />
                <View style={styles.linkText}>
                  <Text style={[styles.linkTitle, { color: colors.text }]}>{link.title}</Text>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>{link.description}</Text>
                </View>
                <Icon name="chevron-right" size={SIZES.icon.sm} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[styles.note, { color: colors.textMuted }]}>{MARKET_RESEARCH_MODEL_NOTE}</Text>
          {confirming ? (
            <View style={[styles.confirm, { borderColor: colors.border }]} testID="market-research-confirm">
              <Text style={[styles.body, { color: colors.text }]}>Hide the Market Research starter? Your chats, files and notes stay safe. You can bring it back here.</Text>
              <View style={styles.confirmRow}>
                <TouchableOpacity
                  testID="market-research-confirm-hide"
                  accessibilityRole="button"
                  accessibilityLabel="Yes, hide the Market Research starter"
                  disabled={busy}
                  onPress={() => { void hide(); }}
                  style={[buttonStyle, { borderColor: colors.primary }]}
                >
                  <Text style={[styles.buttonText, { color: colors.primary }]}>{busy ? 'Hiding…' : 'Yes, hide it'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="market-research-confirm-cancel"
                  accessibilityRole="button"
                  accessibilityLabel="Cancel hiding the starter"
                  disabled={busy}
                  onPress={() => setConfirming(false)}
                  style={buttonStyle}
                >
                  <Text style={[styles.buttonText, { color: colors.text }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity
              testID="market-research-hide"
              accessibilityRole="button"
              accessibilityLabel="Hide the Market Research starter project"
              onPress={() => setConfirming(true)}
              style={buttonStyle}
            >
              <Icon name="eye-off" size={16} color={colors.textSecondary} />
              <Text style={[styles.buttonText, { color: colors.textSecondary }]}>Hide starter project</Text>
            </TouchableOpacity>
          )}
        </>
      )}
      {!!status && <Text testID="market-research-status" style={[styles.note, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">{status}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: SPACING.md, marginHorizontal: SPACING.lg, marginTop: SPACING.md, gap: SPACING.sm },
  heading: { ...TYPOGRAPHY.h3 },
  lead: { ...TYPOGRAPHY.bodySmall },
  steps: { gap: SPACING.xs },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.xs },
  stepText: { flex: 1 },
  body: { ...TYPOGRAPHY.bodySmall },
  links: { gap: SPACING.sm, marginTop: SPACING.xs },
  linkRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, padding: SPACING.sm, gap: SPACING.sm, minHeight: SIZES.touchTarget },
  linkText: { flex: 1, gap: 2 },
  linkTitle: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.meta },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, gap: SPACING.xs, alignSelf: 'flex-start' },
  buttonText: { ...TYPOGRAPHY.bodySmall },
  confirm: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.sm, gap: SPACING.sm },
  confirmRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
