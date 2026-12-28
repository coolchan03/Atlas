import React, { useEffect, useState } from 'react';
import { StyleSheet, ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { ADDONS, Addon, useAddonDownloads, downloadAddon, cancelAddon, deleteAddon, installedAddonPath, newerVersionOf, resolveAddon } from '../atlasTools/addons';
import { whatToTry } from '../utils/whatToTry';
import { FONT_SIZE, SPACING } from '../constants';

const addonStyles = StyleSheet.create({
  card: { borderRadius: 10, padding: 14, marginBottom: SPACING.md },
  cardTitle: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  cardNote: { fontSize: FONT_SIZE.compact, lineHeight: 18, marginTop: SPACING.xs, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1 },
  rowText: { flex: 1, paddingRight: SPACING.sm },
  name: { fontSize: FONT_SIZE.body, fontWeight: '400' },
  detail: { fontSize: FONT_SIZE.small },
  bar: { height: 4 },
  barTrack: { borderRadius: 2, marginTop: 6 },
  barFill: { borderRadius: 2 },
  inlineRow: { flexDirection: 'row', alignItems: 'center' },
  inlineLabel: { marginLeft: 6 },
  pill: { borderWidth: 1 },
  pillButton: { borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: 6 },
});


/** Optional add-on packs (Kiwix) you can download inside the app. */
export function AddonsSection() {
  const { colors } = useTheme();
  const progress = useAddonDownloads((s) => s.progress);
  const resolved = useAddonDownloads((s) => s.resolved);
  const [installed, setInstalled] = useState<Record<string, boolean>>({});
  const [newer, setNewer] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<string | null>(null);
  const refresh = async () => {
    const out: Record<string, boolean> = {};
    for (const a of ADDONS) out[a.id] = !!(await installedAddonPath(a).catch(() => null));
    setInstalled(out);
    // A newer edition of a pack you already have: found quietly, and only when the Kiwix server can be reached.
    const found: Record<string, string> = {};
    for (const a of ADDONS) if (out[a.id]) { const f = await newerVersionOf(a); if (f) found[a.id] = f; }
    setNewer(found);
  };
  useEffect(() => { void refresh(); }, [Object.keys(progress).length]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async (a: Addon) => {
    if (removing) return;
    setRemoving(a.id);
    setFailed((f) => { const next = { ...f }; delete next[a.id]; return next; });
    try {
      await deleteAddon(a);
      const left = await installedAddonPath(a);
      if (left) throw new Error('the file is still on this device');
      await refresh();
    } catch (e: any) {
      // Keep the installed row so the person can retry. Nothing is hidden or reported as removed.
      setFailed((f) => ({ ...f, [a.id]: `Could not remove ${a.name}: ${String(e?.message || e)}. The add-on is kept so you can retry.` }));
    } finally { setRemoving(null); }
  };

  const get = async (a: Addon) => {
    try {
      const r = await resolveAddon(a);
      Alert.alert(`Download ${a.name}?`, `${r.file}\nSize: ${r.size || a.approx}\nUse Wi-Fi. You can keep using the app while it downloads (keep the app open).`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download', onPress: () => { void downloadAddon(a).then(refresh).catch((e) => { if (!/abort|stop|cancel/i.test(String(e?.message))) Alert.alert('Download failed', whatToTry(e)); return refresh(); }); } },
      ]);
    } catch (e: any) {
      Alert.alert('Could not reach the Kiwix server', whatToTry(e));
    }
  };

  return (
    <View style={[{ backgroundColor: colors.surface }, addonStyles.card]}>
      <Text style={[{ color: colors.text }, addonStyles.cardTitle]}>Add-ons to download</Text>
      <Text style={[{ color: colors.textSecondary }, addonStyles.cardNote]}>
        Optional offline encyclopedias. Nothing is downloaded unless you choose it. Stored in this app's folder (deleted if you uninstall the app).
      </Text>
      {ADDONS.map((a) => {
        const p = progress[a.id];
        const busy = p !== undefined;
        return (
          <View key={a.id} style={[addonStyles.row, { borderTopColor: colors.border }]}>
            <View style={addonStyles.rowText}>
              <Text style={[{ color: colors.text }, addonStyles.name]}>{a.name}</Text>
              <Text style={[{ color: colors.textSecondary }, addonStyles.detail]}>{a.what} · {resolved[a.id]?.size || a.approx}</Text>
              {failed[a.id] && (
                <View testID={`addon-error-${a.id}`} accessibilityRole="alert">
                  <Text style={[{ color: colors.error }, addonStyles.detail]}>{failed[a.id]}</Text>
                  <TouchableOpacity onPress={() => { void remove(a); }} disabled={removing === a.id} accessibilityRole="button" testID={`addon-retry-${a.id}`}>
                    <Text style={[{ color: colors.primary }, addonStyles.detail]}>{removing === a.id ? 'Removing…' : 'Retry removal'}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {busy && (
                <View style={[addonStyles.bar, { backgroundColor: colors.border }, addonStyles.barTrack]}>
                  <View style={[addonStyles.bar, { width: `${Math.round((p || 0) * 100)}%`, backgroundColor: colors.primary }, addonStyles.barFill]} />
                </View>
              )}
            </View>
            {busy ? (
              <TouchableOpacity onPress={() => cancelAddon(a)} style={addonStyles.inlineRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[{ color: colors.textSecondary }, addonStyles.inlineLabel]}>{Math.round((p || 0) * 100)}% · Stop</Text>
              </TouchableOpacity>
            ) : installed[a.id] ? (
              <View style={addonStyles.inlineRow}>
                {!!newer[a.id] && (
                  <TouchableOpacity onPress={() => get(a)} style={[addonStyles.pill, { borderColor: colors.primary }, addonStyles.pillButton]} testID={`addon-update-${a.id}`}>
                    <Text style={{ color: colors.primary }}>Update</Text>
                  </TouchableOpacity>
                )}
              <TouchableOpacity disabled={removing === a.id} onPress={() => Alert.alert('Remove add-on?', a.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { void remove(a); } }])}>
                <View style={addonStyles.inlineRow}>
                  <Icon name="check" size={14} color={colors.primary} />
                  <Text style={[{ color: colors.primary }, addonStyles.inlineLabel]}>{removing === a.id ? 'Removing…' : 'Installed'}</Text>
                </View>
              </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity onPress={() => get(a)} style={[addonStyles.pill, { borderColor: colors.primary }, addonStyles.pillButton]}>
                <Text style={{ color: colors.primary }}>Get</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );
}
