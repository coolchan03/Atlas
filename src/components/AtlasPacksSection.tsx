import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { listAtlasPacks, installAtlasPack, saveTierToDrive, atlasLibraryProjectId, AtlasPack } from '../atlasTools/atlasPacks';
import { importZipPack } from '../atlasTools/packImport';
import { TIERS, missingTierSubjects, packsForTier, tierBytes, type TierId } from '../atlasTools/emergencyTiers';
import { whatToTry } from '../utils/whatToTry';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { FONT_SIZE } from '../constants';

const KEY = 'atlas-installed-packs';
const mb = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);

/** Download the Atlas library (subject packs) into the "Atlas - Library" project. */
export function AtlasPacksSection() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [packs, setPacks] = useState<AtlasPack[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [installed, setInstalled] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<{ name: string; msg: string } | null>(null);
  const [tier, setTier] = useState<TierId>('small');
  const running = React.useRef(false);

  const load = async () => {
    setErr(null);
    try { setPacks(await listAtlasPacks()); } catch (e: any) { setErr(String(e?.message || e)); }
  };
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((v) => { if (v) setInstalled(JSON.parse(v)); }).catch(() => undefined);
    void load();
  }, []);

  const install = async (p: AtlasPack, batch = false): Promise<boolean> => {
    if (!batch && running.current) return false;
    if (!batch) running.current = true;
    setBusy({ name: p.name, msg: 'Starting…' });
    try {
      const r = await installAtlasPack(p, (msg) => setBusy({ name: p.name, msg }));
      if (!r.failed.length) {
        const stored = await AsyncStorage.getItem(KEY);
        const next = { ...(stored ? JSON.parse(stored) : {}), [p.name]: p.updated };
        await AsyncStorage.setItem(KEY, JSON.stringify(next));
        setInstalled(next);
      }
      if (!batch) Alert.alert(r.failed.length ? 'Pack partially added' : 'Pack added', `${r.added} added, ${r.skipped} already there${r.failed.length ? [", ", String(r.failed.length), " could not be added"].join("") : ''}. Chat in the "Atlas - Library" project (Atlas agent) or use Study there.`);
      return !r.failed.length;
    } catch (e: any) {
      if (!batch) Alert.alert('Could not add the pack', whatToTry(e));
      return false;
    } finally { if (!batch) { running.current = false; setBusy(null); } }
  };

  const tierPacks = packsForTier(tier, packs ?? []);
  const missing = packs ? missingTierSubjects(tier, packs) : [];
  const ready = tierPacks.filter(p => installed[p.name] === p.updated).length;
  const addTier = async () => {
    if (running.current || missing.length) return;
    running.current = true;
    let failed = 0; let completed = ready;
    try {
      for (const p of tierPacks) {
        if (installed[p.name] === p.updated) continue;
        if (await install(p, true)) completed += 1; else failed += 1;
      }
      Alert.alert(failed ? 'Tier incomplete' : 'Tier installed', `${completed} of ${tierPacks.length} packs current. ${failed ? ["", String(failed), " failed; retry to finish."].join("") : 'All published packs for this tier are ready.'}`);
    } finally { running.current = false; setBusy(null); }
  };
  const toDrive = async () => {
    if(running.current||missing.length||!tierPacks.length)return;
    running.current=true;
    setBusy({ name: `tier-${tier}`, msg: 'Starting…' });
    try {
      const saved = await saveTierToDrive(tier, packs ?? [], (msg) => setBusy({ name: `tier-${tier}`, msg }));
      if (saved) Alert.alert('Saved', `${saved} is on your drive. To use it on any phone with Atlas: Import from a drive (below).`);
    } catch (e: any) { Alert.alert('Could not save the package', whatToTry(e)); } finally { running.current=false;setBusy(null); }
  };
  const fromDrive = async () => {
    if(running.current)return;
    running.current=true;
    setBusy({ name: 'import', msg: 'Starting…' });
    try {
      const r = await importZipPack(atlasLibraryProjectId(), (msg) => setBusy({ name: 'import', msg }));
      if (r) Alert.alert('Added from the drive', `${r.added} added, ${r.skipped} already there${r.failed.length ? [", ", String(r.failed.length), " could not be added"].join("") : ''}.`);
    } catch (e: any) { Alert.alert('Could not add from the drive', whatToTry(e)); } finally { running.current=false;setBusy(null); }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Emergency package</Text>
      <Text style={styles.body}>
        Pick a size. Add it to this phone, or save it as one file on an SD card or flash drive, so you can keep a copy off the phone and load it on another one.
      </Text>
      <View style={styles.wrap}>
        {TIERS.map((t) => (
          <TouchableOpacity key={t.id} onPress={() => setTier(t.id)} testID={`tier-${t.id}`} accessibilityRole="button" accessibilityState={{ selected: tier === t.id }}
            style={tier === t.id ? styles.tierOn : styles.tier} accessibilityLabel={`${t.name} pack`}>
            <Text style={tier === t.id ? styles.link : styles.text}>{t.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.bodyTop}>{TIERS.find((t) => t.id === tier)!.blurb}</Text>
      <Text style={styles.size} testID="tier-size">
        {packs === null ? 'Looking up the packs…' : `${ready}/${tierPacks.length} packs current, ${mb(tierBytes(tier, packs ?? []))}`}
      </Text>
      {!!missing.length && <Text style={styles.error}>Incomplete published tier: missing subject {missing.join(', ')}.</Text>}
      <View style={styles.wrap}>
        <TouchableOpacity disabled={!!busy || !tierPacks.length || !!missing.length} onPress={addTier} testID="tier-add" accessibilityRole="button"
          style={busy || !tierPacks.length ? styles.buttonOff : styles.button} accessibilityLabel="Add this tier to this phone">
          <Text style={styles.link}>Add to this phone</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={!!busy || !tierPacks.length || !!missing.length} onPress={toDrive} testID="tier-save" accessibilityRole="button"
          style={busy || !tierPacks.length ? styles.buttonOff : styles.button} accessibilityLabel="Save this tier to an SD card or flash drive">
          <Text style={styles.link}>Save to SD card or flash drive</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={!!busy} onPress={fromDrive} testID="tier-import" accessibilityRole="button"
          style={busy ? styles.plainButtonOff : styles.plainButton} accessibilityLabel="Import a tier from a drive">
          <Text style={styles.text}>Import from a drive</Text>
        </TouchableOpacity>
      </View>
      {!!busy && <Text style={styles.status}>{busy.msg}</Text>}

      <Text style={styles.headingLibrary}>Atlas library</Text>
      <Text style={styles.bodyLibrary}>
        The Atlas books (medicine, survival, power, farming, rebuilding...) as text, for the AI to search offline. Each subject is a separate download into the "Atlas - Library" project. Use Wi-Fi.
      </Text>
      {err && <ErrorState message={err} retry={{ onPress: load }} />}
      {packs === null && !err && <ActivityIndicator color={colors.primary} />}
      {packs?.length === 0 && <EmptyState icon="package" title="No packs published yet" body="Packs are being built on GitHub. Check back later." />}
      {packs?.map((p) => {
        const isBusy = busy?.name === p.name;
        const have = installed[p.name];
        const outdated = have && have !== p.updated;
        return (
          <View key={p.name} style={styles.packRow}>
            <View style={styles.packText}>
              <Text style={styles.packLabel}>{p.label}</Text>
              <Text style={styles.packSize}>{mb(p.size)}{isBusy ? ` · ${busy?.msg}` : ''}</Text>
            </View>
            {isBusy ? <ActivityIndicator color={colors.primary} /> : have && !outdated ? (
              <View style={styles.addedRow}>
                <Icon name="check" size={14} color={colors.primary} />
                <Text style={styles.link}>Added</Text>
              </View>
            ) : (
              <TouchableOpacity disabled={!!busy} onPress={() => install(p)} style={busy ? styles.smallButtonOff : styles.smallButton} accessibilityLabel={`${outdated ? "Update" : "Get"} ${p.label} pack`}>
                <Text style={styles.link}>{outdated ? 'Update' : 'Get'}</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => {
  const outlined = { borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: 'center' as const };
  const plain = { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: 'center' as const };
  const tier = { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7, minHeight: 44, justifyContent: 'center' as const };
  const body = { color: colors.textSecondary, fontSize: FONT_SIZE.compact, lineHeight: 18 };
  return {
    card: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 12 },
    heading: { color: colors.text, fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' as const },
    headingLibrary: { color: colors.text, fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' as const, marginTop: 16 },
    body: { ...body, marginTop: 4 },
    bodyTop: { ...body, marginTop: 8 },
    bodyLibrary: { ...body, marginTop: 4, marginBottom: 6 },
    wrap: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, marginTop: 8 },
    tier,
    tierOn: { ...tier, borderColor: colors.primary },
    text: { color: colors.text },
    link: { color: colors.primary },
    size: { color: colors.text, fontSize: FONT_SIZE.compact, marginTop: 4 },
    button: outlined,
    buttonOff: { ...outlined, opacity: 0.5 },
    plainButton: plain,
    plainButtonOff: { ...plain, opacity: 0.5 },
    smallButton: { ...outlined, paddingVertical: 6 },
    smallButtonOff: { ...outlined, paddingVertical: 6, opacity: 0.5 },
    status: { color: colors.textSecondary, fontSize: FONT_SIZE.small, marginTop: 6 },
    error: { color: colors.error, fontSize: FONT_SIZE.compact },
    muted: { color: colors.textMuted, fontSize: FONT_SIZE.compact },
    packRow: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
    packText: { flex: 1, paddingRight: 8 },
    packLabel: { color: colors.text, fontSize: FONT_SIZE.body, fontWeight: '400' as const },
    packSize: { color: colors.textSecondary, fontSize: FONT_SIZE.small },
    addedRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 },
  };
};
