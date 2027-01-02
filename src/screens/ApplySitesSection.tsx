import React from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useSiteGrants } from '../services/browser/siteGrants';

const hostOf = (url: string): string => url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];

/** Turn on submitting applications for the site that is open, and see what Atlantis has sent. */
export const ApplySitesSection: React.FC<{ address: string }> = ({ address }) => {
  const { colors } = useTheme();
  const host = hostOf(address);
  // Select the stored objects, not fresh arrays: a new array on every read would re-render forever.
  const applySites = useSiteGrants((s) => s.applySites);
  const submissions = useSiteGrants((s) => s.submissions);
  const allowApply = useSiteGrants((s) => s.allowApply);
  const stopApply = useSiteGrants((s) => s.stopApply);
  const hideAgent = useSiteGrants((s) => s.hideAgent);
  const setHideAgent = useSiteGrants((s) => s.setHideAgent);
  const on = host !== '' && host in applySites;
  const hosts = Object.keys(applySites);

  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID="apply-sites">
      <View style={styles.row}>
        <Text style={[styles.text, { color: colors.text }]}>Do web work in the background, without showing me the page</Text>
        <Switch accessibilityLabel="Do web work in the background" value={hideAgent} onValueChange={setHideAgent} testID="hide-agent-switch" />
      </View>
      {host !== '' && (
        <View style={styles.row}>
          <Text style={[styles.text, { color: colors.text }]}>{`Let Atlantis submit applications on ${host} without asking`}</Text>
          <Switch accessibilityLabel={`Let Atlantis submit applications on ${host} without asking`} value={on} onValueChange={(v) => (v ? allowApply(host) : stopApply(host))} testID="apply-switch" />
        </View>
      )}
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        When this is on, Atlantis presses Submit and Apply by itself on that site. It never presses a payment, purchase, delete, transfer, agree, sign or sign-up button; those still ask. A sent application cannot be taken back, so each one is listed below.
      </Text>
      {hosts.filter((h) => h !== host).map((h) => (
        <View key={h} style={styles.row}>
          <Text style={[styles.text, { color: colors.text }]}>{`${h}: submitting allowed`}</Text>
          <TouchableOpacity onPress={() => stopApply(h)} accessibilityRole="button" accessibilityLabel={`Turn off submitting applications on ${h}`} testID={`apply-stop-${h}`} style={styles.linkButton}>
            <Text style={[styles.link, { color: colors.primary }]}>Turn off</Text>
          </TouchableOpacity>
        </View>
      ))}
      {submissions.slice(0, 8).map((s) => (
        <Text key={`${s.host}-${s.at}`} style={[styles.note, { color: colors.textMuted }]} testID="apply-log-row">
          {`${new Date(s.at).toLocaleString()}: ${s.host}, ${s.what}`}
        </Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { marginHorizontal: SPACING.lg, marginTop: SPACING.sm, borderWidth: 1, padding: SPACING.sm, gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  text: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  note: { ...TYPOGRAPHY.bodySmall },
  link: { ...TYPOGRAPHY.bodySmall },
  linkButton: { minHeight: 48, minWidth: 64, alignItems: 'flex-end', justifyContent: 'center' },
});
