import { logIgnored } from '../utils/logIgnored';
import React, { useEffect, useMemo, useState } from 'react';
import { OfflineNote } from '../components/OfflineNote';
import { useInWideFrame } from '../components/WideFrameContext';
import { shareItem } from '../utils/shareItem';
import {
  StyleSheet, ActivityIndicator, Alert, Clipboard, FlatList, Linking, Modal, NativeEventEmitter, NativeModules, ScrollView, Switch, Text, TextInput,
  TouchableOpacity, UIManager, View, requireNativeComponent, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { pick, types } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { importMapZip, MAP_SOURCES } from '../atlasMaps/importMap';
import { useTheme } from '../theme';
import { useEmergencyColors, useOffGrid } from '../atlasTools/offGrid';
import {
  useMaps, useMapDownloads, browseMaps, downloadMap, cancelMapDownload, installedMaps, deleteMap, watchPosition,
  distanceM, bearingDeg, compassName, fmtDistance, fmtCoord, fileNameFor, freeSpaceBytes, RemoteEntry, LocalMap, GpsFix,
} from '../atlasMaps/maps';
import { listingBytes, mapState, roomFor, type MapState } from '../atlasMaps/mapUpdates';
import { ErrorState } from '../components/ErrorState';
import { HUE, NIGHT, ON_COLOR, scrim } from '../design/hues';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ConnectButton } from '../connect/ConnectButton';
import { ICON_BUTTON } from '../constants/touch';

const BACKGROUNDCOLOR_2A0000 = NIGHT.bar;
const COLOR_FFF = ON_COLOR;
const BACKGROUNDCOLOR_1A0000 = NIGHT.background;
const BACKGROUNDCOLOR_E5E7EB = HUE.gray200;
const BACKGROUNDCOLOR_RGBA_120_0_0_0_45 = NIGHT.wash;
const BACKGROUNDCOLOR_RGBA_0_0_0_0_5 = scrim(0.5);
const BORDERWIDTH_2 = 2;
const BORDERWIDTH_0 = 0;
const COLOR_DC2626 = HUE.red600;
const uiStyles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  padTight: { padding: SPACING.xs + SPACING.xxs, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...TYPOGRAPHY.h2, color: COLOR_FFF, marginLeft: SPACING.sm, flex: 1 },
  headerButton: { flexDirection: 'row', alignItems: 'center', padding: SPACING.xs + SPACING.xxs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm },
  headerActionText: { color: COLOR_FFF, marginLeft: SPACING.xs + SPACING.xxs, fontWeight: '400' },
  card: { borderRadius: 12, padding: SPACING.md, marginBottom: SPACING.sm + SPACING.xxs },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  cardTitle: { fontWeight: '400', marginLeft: SPACING.sm, flex: 1 },
  sectionTitle: { fontSize: FONT_SIZE.title, fontWeight: '400', marginTop: SPACING.xs + SPACING.xxs },
  meta: { fontSize: FONT_SIZE.compact, marginTop: SPACING.xxs },
  rowSpaced: { flexDirection: 'row', marginTop: SPACING.sm + SPACING.xxs },
  button: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  buttonSmall: { borderRadius: 8, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, marginRight: SPACING.sm, minHeight: SIZES.touchTarget },
  buttonLabel: { marginLeft: SPACING.xs + SPACING.xxs, fontWeight: '400' },
  buttonOutline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  buttonPadded: { borderRadius: 8, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  mlSmall: { marginLeft: SPACING.xs + SPACING.xxs },
  hint: { fontSize: FONT_SIZE.caption, marginTop: SPACING.xs },
  gapSmall: { marginTop: SPACING.xs + SPACING.xxs },
  cardPadded: { borderRadius: 12, padding: SPACING.md },
  label: { fontWeight: '400', marginBottom: SPACING.xs + SPACING.xxs },
  metaCompact: { fontSize: FONT_SIZE.compact },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.sm + SPACING.xxs, minHeight: SIZES.touchTarget, borderTopWidth: 1 },
  listRowText: { flex: 1, marginLeft: SPACING.sm + SPACING.xxs },
  listRowTitle: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  listRowMeta: { fontSize: FONT_SIZE.small },
  alignEnd: { alignItems: 'flex-end' },
  textRegular: { fontWeight: '400' },
  listRowMetaInline: { fontSize: FONT_SIZE.small, marginLeft: SPACING.xxs },
  hintSpaced: { fontSize: FONT_SIZE.caption, marginTop: SPACING.xs + SPACING.xxs },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm + SPACING.xxs },
  flexOne: { flex: 1 },
  actionButton: { borderRadius: 10, padding: SPACING.md, alignItems: 'center', minHeight: SIZES.touchTarget, justifyContent: 'center' },
  actionMeta: { fontSize: FONT_SIZE.small, marginTop: SPACING.xxs },
  mapArea: { flex: 1, minHeight: 280 },
  overlayCenter: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  overlayScrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: BACKGROUNDCOLOR_RGBA_120_0_0_0_45 },
  overlayContent: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  overlayTitle: { fontSize: FONT_SIZE.section, fontWeight: '400', marginTop: SPACING.sm + SPACING.xxs, textAlign: 'center' },
  overlayText: { textAlign: 'center', marginTop: SPACING.xs + SPACING.xxs },
  topGap: { marginTop: SPACING.md + SPACING.xxs },
  primaryButton: { borderRadius: 10, paddingHorizontal: SPACING.lg + SPACING.xxs, paddingVertical: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  primaryButtonText: { color: COLOR_FFF, fontWeight: '400' },
  splitRow: { flex: 1, flexDirection: 'row' },
  sidebar: { width: 380, flexGrow: 0 },
  padMedium: { padding: SPACING.md },
  sheetMax: { maxHeight: '45%', flexGrow: 0 },
  padComfort: { padding: SPACING.sm + SPACING.xxs },
  modalScrim: { flex: 1, backgroundColor: BACKGROUNDCOLOR_RGBA_0_0_0_0_5, justifyContent: 'center', padding: SPACING.xl },
  modalCard: { borderRadius: 14, padding: SPACING.lg, maxWidth: 520, width: '100%', alignSelf: 'center' },
  modalTitle: { fontSize: FONT_SIZE.section, fontWeight: '400' },
  modalMeta: { fontSize: FONT_SIZE.small, marginTop: SPACING.xs },
  modalField: { borderRadius: 8, padding: SPACING.md, marginTop: SPACING.sm + SPACING.xxs },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: SPACING.md, gap: SPACING.lg },
  modalAction: { minWidth: 64, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  modalText: { fontSize: FONT_SIZE.subtitle },
  modalTextStrong: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  modalRowHeader: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md, borderBottomWidth: 1 },
  modalRowTitle: { fontSize: FONT_SIZE.heading, fontWeight: '400', marginLeft: SPACING.sm, flex: 1 },
  modalContent: { padding: SPACING.md + SPACING.xxs, maxWidth: 820, width: '100%', alignSelf: 'center' },
  infoCard: { borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.sm },
  infoCardTitle: { fontSize: FONT_SIZE.subtitle, fontWeight: '400', textTransform: 'capitalize' },
  padSmall: { padding: SPACING.sm, minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  inlineAction: { minHeight: SIZES.touchTarget, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: SPACING.md },
  mbMedium: { marginBottom: SPACING.md },
  errorText: { color: COLOR_DC2626, marginTop: SPACING.xs },
  choiceButton: { borderRadius: 10, padding: SPACING.md + SPACING.xxs, alignItems: 'center', justifyContent: 'center', minHeight: SIZES.touchTarget, marginTop: SPACING.xs + SPACING.xxs },
  choiceButtonText: { color: COLOR_FFF, fontWeight: '400', fontSize: FONT_SIZE.subtitle },
  choiceButtonOutline: { borderRadius: 10, padding: SPACING.md + SPACING.xxs, alignItems: 'center', justifyContent: 'center', minHeight: SIZES.touchTarget, marginTop: SPACING.sm, borderWidth: 1 },
  choiceRow: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.lg },
  emptyText: { fontSize: FONT_SIZE.small, marginTop: SPACING.md + SPACING.xxs },
  mtLarge: { marginTop: SPACING.xxl + SPACING.sm },
  placeCard: { borderRadius: 10, padding: SPACING.md + SPACING.xxs, marginBottom: SPACING.xs + SPACING.xxs, minHeight: SIZES.touchTarget },
  placeTitle: { fontSize: FONT_SIZE.subtitle, marginLeft: SPACING.sm + SPACING.xxs, flex: 1, textTransform: 'capitalize' },
});


const hasNativeMap = !!(UIManager as any).hasViewManagerConfig?.('AtlasMapView') || !!(UIManager as any).getViewManagerConfig?.('AtlasMapView');
const AtlasMapView: any = hasNativeMap ? requireNativeComponent('AtlasMapView') : null;

/** A message telling someone exactly where you are (works by SMS with no internet). */
function locationText(h: { lat: number; lon: number; accuracy: number }, imperial: boolean): string {
  const acc = h.accuracy > 0 ? ` (within about ${imperial ? String(Math.round(h.accuracy * 3.28084)).concat(' ft') : String(Math.round(h.accuracy)).concat(' m')})` : '';
  const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `My location at ${time}: ${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}${acc}. Map: https://maps.google.com/?q=${h.lat.toFixed(5)},${h.lon.toFixed(5)}`;
}

/** Offline maps + GPS + saved places. Part of emergency / travel use: no internet needed once a map is downloaded. */
export const MapsScreen: React.FC = () => {
  const inWideFrame = useInWideFrame();
  const navigation = useNavigation<any>();
  const { colors: base } = useTheme();
  const colors = useEmergencyColors(base);
  const night = useOffGrid((s) => s.nightRed);
  const accent = night ? HUE.red700 : HUE.teal700;
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const current = useMaps((s) => s.current);
  const waypoints = useMaps((s) => s.waypoints);
  const imperial = useMaps((s) => s.imperial);
  const addWaypoint = useMaps((s) => s.addWaypoint);
  const removeWaypoint = useMaps((s) => s.removeWaypoint);
  const renameWaypoint = useMaps((s) => s.renameWaypoint);
  const lastFix = useMaps((s) => s.lastFix);

  const [fix, setFix] = useState<GpsFix | null>(null);
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const [center, setCenter] = useState<{ lat: number; lon: number; zoom?: number; nonce: number } | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number; zoom: number } | null>(null);
  const [manager, setManager] = useState(false);
  const [follow, setFollow] = useState(false);
  const [naming, setNaming] = useState<{ id?: string; lat: number; lon: number; name: string } | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  // GPS on while this screen is open.
  useEffect(() => {
    let stop: () => void = () => undefined;
    let alive = true;
    watchPosition((f) => { if (alive) { setFix(f); setGpsMsg(null); } }, (m) => alive && setGpsMsg(m))
      .then((s) => { if (alive) stop = s; else s(); })
      .catch((e) => alive && setGpsMsg(String(e?.message || e)));
    return () => { alive = false; stop(); };
  }, []);
  useEffect(() => {
    if (!AtlasMapView) return;
    const em = new NativeEventEmitter(NativeModules.AtlasDevice);
    const a = em.addListener('AtlasMapCenter', (c: any) => setMapCenter(c));
    const b = em.addListener('AtlasMapError', (e: any) => setMapError(String(e?.message || 'Could not open this map file')));
    return () => { a.remove(); b.remove(); };
  }, []);
  useEffect(() => { setMapError(null); }, [current]);
  useEffect(() => { if (follow && fix) setCenter({ lat: fix.lat, lon: fix.lon, nonce: Date.now() }); }, [fix, follow]);

  const here = fix || lastFix;
  const goTo = (lat: number, lon: number, zoom?: number) => { setFollow(false); setCenter({ lat, lon, zoom, nonce: Date.now() }); };
  const centerMe = () => {
    if (!here) { Alert.alert('No GPS fix yet', gpsMsg || 'Waiting for GPS. Outdoors with a view of the sky works best (it can take a minute the first time).'); return; }
    setFollow(true);
    setCenter({ lat: here.lat, lon: here.lon, zoom: Math.max(mapCenter?.zoom || 0, 15), nonce: Date.now() });
  };
  const markers = useMemo(() => waypoints.map((w) => ({ lat: w.lat, lon: w.lon, color: night ? 0xffff3b3b | 0 : 0xffdc2626 | 0 })), [waypoints, night]);
  const me = here ? { lat: here.lat, lon: here.lon } : null;

  const savePlace = () => {
    if (!naming) return;
    const name = naming.name.trim() || `Place ${waypoints.length + 1}`;
    if (naming.id) renameWaypoint(naming.id, name); else addWaypoint({ name, lat: naming.lat, lon: naming.lon });
    setNaming(null);
  };

  const header = inWideFrame ? null : (
    <View style={[uiStyles.headerRow, { backgroundColor: night ? BACKGROUNDCOLOR_2A0000 : accent }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => navigation.goBack()} style={uiStyles.padTight}><Icon name="arrow-left" size={22} color={ON_COLOR} /></TouchableOpacity>
      <Text style={uiStyles.headerTitle}>Maps</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Maps on phone" hitSlop={8} onPress={() => setManager(true)} style={uiStyles.headerButton}>
        <Icon name="layers" size={20} color={ON_COLOR} /><Text style={uiStyles.headerActionText}>Maps on phone</Text>
      </TouchableOpacity>
      <ConnectButton />
    </View>
  );

  const gpsCard = (
    <View style={[{ backgroundColor: colors.surface }, uiStyles.card]}>
      <View style={uiStyles.rowCenter}>
        <Icon name="crosshair" size={18} color={accent} />
        <Text style={[{ color: colors.text }, uiStyles.cardTitle]}>Your position</Text>
        {!!here && (
          <TouchableOpacity style={ICON_BUTTON} accessibilityRole="button" accessibilityLabel="Copy coordinates" onPress={() => { Clipboard.setString(`${here.lat.toFixed(6)}, ${here.lon.toFixed(6)}`); Alert.alert('Copied', 'Coordinates copied. Paste them in a text to tell someone where you are.'); }}>
            <Icon name="copy" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
      {here ? (
        <>
          <Text selectable style={[{ color: colors.text }, uiStyles.sectionTitle]}>{fmtCoord(here.lat, here.lon)}</Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.meta]}>
            {fix ? `Accuracy ±${fmtDistance(here.accuracy, imperial)}` : 'Last known position (waiting for a new fix)'}
            {here.altitude > -99999 ? ` · Altitude ${imperial ? String(Math.round(here.altitude * 3.28084)).concat(' ft') : String(Math.round(here.altitude)).concat(' m')}` : ''}
            {here.speed > 0.5 ? ` · ${imperial ? String((here.speed * 2.23694).toFixed(0)).concat(' mph') : String((here.speed * 3.6).toFixed(0)).concat(' km/h')}` : ''}
          </Text>
          <View style={uiStyles.rowSpaced}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Text my location" hitSlop={6} onPress={() => Linking.openURL(`sms:?body=${encodeURIComponent(locationText(here, imperial))}`).catch(() => Alert.alert('No texting app found'))}
              style={[uiStyles.button, { borderColor: accent }, uiStyles.buttonSmall]}>
              <Icon name="message-square" size={15} color={accent} /><Text style={[{ color: accent }, uiStyles.buttonLabel]}>Text my location</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share my location" hitSlop={6} onPress={() => { void shareItem({ text: locationText(here, imperial) }).catch(() => Alert.alert('Could not share your location')); }}
              style={[uiStyles.buttonOutline, { borderColor: colors.border }, uiStyles.buttonPadded]}>
              <Icon name="share-2" size={15} color={colors.textSecondary} /><Text style={[{ color: colors.textSecondary }, uiStyles.mlSmall]}>Share</Text>
            </TouchableOpacity>
          </View>
          <Text style={[{ color: colors.textMuted }, uiStyles.hint]}>A text message only needs a phone signal, not internet.</Text>
        </>
      ) : (
        <Text style={[{ color: colors.textSecondary }, uiStyles.gapSmall]}>{gpsMsg || 'Finding GPS... works with no internet or signal. Outdoors is fastest.'}</Text>
      )}
    </View>
  );

  const placesList = (
    <View style={[{ backgroundColor: colors.surface }, uiStyles.cardPadded]}>
      <Text style={[{ color: colors.text }, uiStyles.label]}>Saved places</Text>
      {!waypoints.length && <Text style={[{ color: colors.textSecondary }, uiStyles.metaCompact]}>Save your camp, car, water source or shelter. Move the map so the + is on the spot and tap "Save spot", or tap "Save my position".</Text>}
      {waypoints.map((w) => {
        const d = here ? distanceM(here, w) : null;
        const b = here ? bearingDeg(here, w) : null;
        return (
          <TouchableOpacity key={w.id} accessibilityRole="button" accessibilityLabel={w.name} accessibilityHint="Shows this place on the map. Long press for rename, copy or delete." onPress={() => goTo(w.lat, w.lon, Math.max(mapCenter?.zoom || 0, 15))}
            onLongPress={() => Alert.alert(w.name, fmtCoord(w.lat, w.lon), [
              { text: 'Rename', onPress: () => setNaming({ id: w.id, lat: w.lat, lon: w.lon, name: w.name }) },
              { text: 'Copy coordinates', onPress: () => Clipboard.setString(`${w.lat.toFixed(6)}, ${w.lon.toFixed(6)}`) },
              { text: 'Delete', style: 'destructive', onPress: () => removeWaypoint(w.id) },
              { text: 'Cancel', style: 'cancel' },
            ])}
            style={[uiStyles.listRow, { borderTopColor: colors.border }]}>
            <Icon name="map-pin" size={18} color={night ? NIGHT.accent : HUE.red600} />
            <View style={uiStyles.listRowText}>
              <Text style={[{ color: colors.text }, uiStyles.listRowTitle]}>{w.name}</Text>
              <Text style={[{ color: colors.textMuted }, uiStyles.listRowMeta]}>{fmtCoord(w.lat, w.lon)}</Text>
            </View>
            {d !== null && b !== null && (
              <View style={uiStyles.alignEnd}>
                <Text style={[{ color: colors.text }, uiStyles.textRegular]}>{fmtDistance(d, imperial)}</Text>
                <View style={uiStyles.rowCenter}>
                  <View style={{ transform: [{ rotate: `${b}deg` }] }}><Icon name="arrow-up" size={14} color={colors.textSecondary} /></View>
                  <Text style={[{ color: colors.textSecondary }, uiStyles.listRowMetaInline]}>{compassName(b)} {Math.round(b)}°</Text>
                </View>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
      {waypoints.length > 0 && <Text style={[{ color: colors.textMuted }, uiStyles.hintSpaced]}>Tap to show on the map. Hold for rename / copy / delete. Direction is from true north - use the Compass screen (or the sun) to face it.</Text>}
    </View>
  );

  const actions = (
    <View style={uiStyles.buttonRow}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Center on me" accessibilityState={{ selected: follow }} onPress={centerMe} style={[uiStyles.flexOne, { backgroundColor: follow ? accent : colors.surface }, uiStyles.actionButton]}>
        <Icon name="navigation" size={18} color={follow ? ON_COLOR : colors.text} />
        <Text style={[{ color: follow ? COLOR_FFF : colors.text }, uiStyles.actionMeta]}>Center on me</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save spot at the map centre" onPress={() => mapCenter ? setNaming({ lat: mapCenter.lat, lon: mapCenter.lon, name: '' }) : Alert.alert('Open a map first')} style={[uiStyles.flexOne, { backgroundColor: colors.surface }, uiStyles.actionButton]}>
        <Icon name="plus-circle" size={18} color={colors.text} />
        <Text style={[{ color: colors.text }, uiStyles.actionMeta]}>Save spot (+)</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save my position" onPress={() => here ? setNaming({ lat: here.lat, lon: here.lon, name: '' }) : Alert.alert('No GPS fix yet')} style={[uiStyles.flexOne, { backgroundColor: colors.surface }, uiStyles.actionButton]}>
        <Icon name="map-pin" size={18} color={colors.text} />
        <Text style={[{ color: colors.text }, uiStyles.actionMeta]}>Save my position</Text>
      </TouchableOpacity>
    </View>
  );

  const mapArea = (
    <View style={[uiStyles.mapArea, { backgroundColor: night ? BACKGROUNDCOLOR_1A0000 : BACKGROUNDCOLOR_E5E7EB }]}>
      {AtlasMapView && current && !mapError ? (
        <>
          <AtlasMapView style={uiStyles.flexOne} mapPath={current} center={center} markers={markers} me={me} accessibilityLabel="Offline map" />
          <View pointerEvents="none" style={uiStyles.overlayCenter}>
            <Icon name="plus" size={28} color={night ? NIGHT.accent : HUE.gray900} />
          </View>
          {night && <View pointerEvents="none" style={uiStyles.overlayScrim} />}
        </>
      ) : (
        <View style={uiStyles.overlayContent}>
          <Icon name="map" size={42} color={colors.textMuted} />
          <Text style={[{ color: colors.text }, uiStyles.overlayTitle]}>
            {!AtlasMapView ? 'Maps need the newest app build.' : mapError ? 'This map file could not be opened' : 'No map yet'}
          </Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.overlayText]}>
            {mapError || 'Download the map for your state or country while you have internet (Wi-Fi recommended). After that it works with no internet at all. GPS, coordinates and saved places work even without a map.'}
          </Text>
          {!!AtlasMapView && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Get a map" onPress={() => setManager(true)} style={[uiStyles.topGap, { backgroundColor: accent }, uiStyles.primaryButton]}>
              <Text style={uiStyles.primaryButtonText}>Get a map</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      {header}
      {wide ? (
        <View style={uiStyles.splitRow}>
          {mapArea}
          <ScrollView keyboardShouldPersistTaps="handled" style={uiStyles.sidebar} contentContainerStyle={uiStyles.padMedium}>
            <OfflineNote what="downloading maps" />
            {gpsCard}{actions}{placesList}
          </ScrollView>
        </View>
      ) : (
        <>
          {mapArea}
          <ScrollView keyboardShouldPersistTaps="handled" style={uiStyles.sheetMax} contentContainerStyle={uiStyles.padComfort}>
            <OfflineNote what="downloading maps" />
            {gpsCard}{actions}{placesList}
          </ScrollView>
        </>
      )}

      <Modal visible={!!naming} transparent animationType="fade" onRequestClose={() => setNaming(null)}>
        <View style={uiStyles.modalScrim}>
          <View style={[{ backgroundColor: colors.surface }, uiStyles.modalCard]}>
            <Text style={[{ color: colors.text }, uiStyles.modalTitle]}>{naming?.id ? 'Rename place' : 'Save this place'}</Text>
            {!!naming && <Text style={[{ color: colors.textMuted }, uiStyles.modalMeta]}>{fmtCoord(naming.lat, naming.lon)}</Text>}
            <TextInput autoFocus value={naming?.name || ''} onChangeText={(t) => setNaming((n) => (n ? { ...n, name: t } : n))} onSubmitEditing={savePlace}
              accessibilityLabel="Place name" autoCorrect={false} returnKeyType="done"
              placeholder="e.g. Camp, Car, Spring, Shelter" placeholderTextColor={colors.textMuted}
              style={[{ backgroundColor: colors.background, color: colors.text }, uiStyles.modalField]} />
            <View style={uiStyles.modalFooter}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => setNaming(null)} style={uiStyles.modalAction}><Text style={[{ color: colors.textSecondary }, uiStyles.modalText]}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save place" onPress={savePlace} style={uiStyles.modalAction}><Text style={[{ color: accent }, uiStyles.modalTextStrong]}>Save</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <MapManager visible={manager} onClose={() => setManager(false)} colors={colors} accent={accent} />
    </SafeAreaView>
  );
};

const stateLabel = (state: MapState) => (state === 'update' ? ' · Update' : state === 'installed' ? ' · Installed' : '');
const stateColor = (state: MapState, colors: any, accent: string) => (state === 'update' ? accent : colors.textMuted);

/** Download, switch and delete offline maps. */
const MapManager: React.FC<{ visible: boolean; onClose: () => void; colors: any; accent: string }> = ({ visible, onClose, colors, accent }) => {
  const current = useMaps((s) => s.current);
  const setCurrent = useMaps((s) => s.setCurrent);
  const external = useMaps((s) => s.external);
  const addExternal = useMaps((s) => s.addExternal);
  const removeExternal = useMaps((s) => s.removeExternal);
  const imperial = useMaps((s) => s.imperial);
  const setImperial = useMaps((s) => s.setImperial);
  const progress = useMapDownloads((s) => s.progress);
  const [local, setLocal] = useState<LocalMap[]>([]);
  const [path, setPath] = useState<string | null>(null); // null = installed list, '' = server root
  const [entries, setEntries] = useState<RemoteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [listTry, setListTry] = useState(0);
  const [removeError, setRemoveError] = useState<{ path: string; name: string; message: string } | null>(null);
  const [removingPath, setRemovingPath] = useState<string | null>(null);
  const refresh = () => installedMaps().then(setLocal).catch(() => setLocal([]));
  const removeInstalled = async (target: { path: string; name: string }) => {
    if (removingPath) return;
    setRemovingPath(target.path); setRemoveError(null);
    try {
      await deleteMap(target.path);
      if (await RNFS.exists(target.path)) throw new Error('the map file is still on this phone; it may be in use or on read-only storage');
      await refresh();
    } catch (e: any) {
      // Keep the map in the list so the person can retry. The error stays visible until it works.
      setRemoveError({ path: target.path, name: target.name, message: `Could not delete ${target.name}: ${String(e?.message || e)}. The map is kept so you can retry.` });
    } finally { setRemovingPath(null); }
  };
  useEffect(() => { if (visible) { void refresh(); setPath(null); } }, [visible]);
  useEffect(() => {
    if (path === null) return;
    let alive = true;
    setLoading(true); setErr(null);
    void browseMaps(path).then((e) => { if (alive) setEntries(e); }).catch((e) => { if (alive) setErr(String(e?.message || e)); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [path, listTry]);

  const installedBytes = (e: RemoteEntry) => local.find((m) => m.path.endsWith(`/${fileNameFor(e.path)}`))?.size;
  const get = async (e: RemoteEntry) => {
    const need = listingBytes(e.size);
    const free = await freeSpaceBytes();
    if (need !== null && free !== null && !roomFor(need, free)) {
      Alert.alert('Not enough space', `${e.name} needs about ${mb(need)} and this phone has ${mb(free)} free. Delete something under Settings, then Storage, or pick a smaller area such as a state or county.`);
      return;
    }
    try { const p = await downloadMap(e.path); await refresh(); setCurrent(p); Alert.alert('Map ready', `${e.name} is on your phone and works offline.`); }
    catch (x: any) { if (!/cancel|abort/i.test(String(x?.message))) Alert.alert('Download failed', String(x?.message || x)); }
  };
  const openFile = async () => {
    try {
      const res = await pick({ mode: 'open', requestLongTermAccess: true, type: [types.allFiles], allowMultiSelection: false });
      const f = res?.[0];
      if (!f) return;
      if (/\.zip$/i.test(f.name || '')) {
        try {
          const copy = await resolvePickedFileUri(f.uri, f.name || 'maps.zip');
          const placed = await importMapZip(copy);
          await refresh();
          setCurrent(placed[0]);
          const what = placed.length === 1 ? 'The map is' : `${placed.length} maps are`;
          Alert.alert('Map ready', `${what} on your phone and works offline.`);
        } catch (x: any) { Alert.alert('Could not use that zip', String(x?.message || x)); }
        return;
      }
      if (!/\.map$/i.test(f.name || '')) { Alert.alert('Not a map file', 'Pick a Mapsforge ".map" file, or a ".zip" that has one inside (for example from download.mapsforge.org or openandromaps.org).'); return; }
      addExternal(f.uri, (f.name || 'map').replace(/\.map$/i, ''));
      setCurrent(f.uri);
    } catch (skippedError) { /* cancelled */ logIgnored('MapsScreen.tsx line 411')(skippedError); }
  };
  const mb = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
  const downloading = Object.keys(progress);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (path === null ? onClose() : setPath(path ? path.replace(/[^/]+\/$/, '') : null))}>
      <SafeAreaView style={[uiStyles.flexOne, { backgroundColor: colors.background }]}>
        <View style={[uiStyles.modalRowHeader, { borderBottomColor: colors.border }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={path === null ? 'Close map manager' : 'Go back'} hitSlop={8} onPress={() => (path === null ? onClose() : setPath(path ? path.replace(/[^/]+\/$/, '') : null))} style={uiStyles.padTight}>
            <Icon name={path === null ? 'x' : 'arrow-left'} size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={[{ color: colors.text }, uiStyles.modalRowTitle]} numberOfLines={1}>
            {path === null ? 'Maps on this phone' : path ? path.replace(/\/$/, '').split('/').pop()!.replace(/[-_]/g, ' ') : 'Download a map'}
          </Text>
        </View>
        {path === null ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={uiStyles.modalContent}>
            {local.map((m) => (
              <View key={m.path} style={[uiStyles.rowCenter, { backgroundColor: colors.surface }, uiStyles.infoCard, { borderWidth: current === m.path ? BORDERWIDTH_2 : BORDERWIDTH_0, borderColor: accent }]}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={m.name} style={uiStyles.flexOne} onPress={() => { setCurrent(m.path); onClose(); }}>
                  <Text style={[{ color: colors.text }, uiStyles.infoCardTitle]}>{m.name}</Text>
                  <Text style={[{ color: colors.textMuted }, uiStyles.listRowMeta]}>{mb(m.size)}{current === m.path ? ' · in use' : ' · tap to use'}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel={`Delete ${m.name}`} accessibilityRole="button" disabled={removingPath === m.path} onPress={() => Alert.alert('Delete map?', m.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void removeInstalled(m); } }])} style={uiStyles.padSmall} testID={`map-delete-${m.name}`}>
                  <Icon name="trash-2" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            ))}
            {removeError && (
              <View style={[{ backgroundColor: colors.surface }, uiStyles.infoCard]} testID="maps-delete-error" accessibilityRole="alert">
                <Text style={uiStyles.errorText}>{removeError.message}</Text>
                <TouchableOpacity onPress={() => { void removeInstalled({ path: removeError.path, name: removeError.name }); }} disabled={removingPath !== null} accessibilityRole="button" accessibilityLabel="Retry deleting map" accessibilityState={{ disabled: removingPath !== null, busy: removingPath !== null }} style={uiStyles.inlineAction} testID="maps-delete-retry">
                  <Text style={{ color: accent }}>{removingPath ? 'Removing…' : 'Retry'}</Text>
                </TouchableOpacity>
              </View>
            )}
            {external.map((m) => (
              <View key={m.uri} style={[uiStyles.rowCenter, { backgroundColor: colors.surface }, uiStyles.infoCard, { borderWidth: current === m.uri ? BORDERWIDTH_2 : BORDERWIDTH_0, borderColor: accent }]}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={m.name} style={uiStyles.flexOne} onPress={() => { setCurrent(m.uri); onClose(); }}>
                  <Text style={[{ color: colors.text }, uiStyles.listRowTitle]}>{m.name}</Text>
                  <Text style={[{ color: colors.textMuted }, uiStyles.listRowMeta]}>From your files{current === m.uri ? ' · in use' : ' · tap to use'}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${m.name} from the list`} hitSlop={8} onPress={() => removeExternal(m.uri)} style={uiStyles.padSmall}><Icon name="x" size={18} color={colors.textSecondary} /></TouchableOpacity>
              </View>
            ))}
            {!local.length && !external.length && <Text style={[{ color: colors.textSecondary }, uiStyles.mbMedium]}>No maps yet. A US state is usually 50-400 MB, a small country 50-800 MB.</Text>}
            {downloading.map((k) => {
              const label = k.split('/').pop()!.replace('.map', '').replace(/[-_]/g, ' ');
              return (
                <View key={k} style={[{ backgroundColor: colors.surface }, uiStyles.infoCard]}>
                  <Text style={{ color: colors.text }}>Downloading {label}: {Math.round((progress[k] || 0) * 100)}%</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Cancel download of ${label}`} onPress={() => cancelMapDownload(k)} style={uiStyles.inlineAction}>
                    <Text style={uiStyles.errorText}>Cancel download</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Download a map from the internet" onPress={() => setPath('')} style={[{ backgroundColor: accent }, uiStyles.choiceButton]}>
              <Text style={uiStyles.choiceButtonText}>Download a map (needs internet)</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open a map file already on this device" onPress={openFile} style={[uiStyles.choiceButtonOutline, { borderColor: colors.border }]}>
              <Text style={{ color: colors.text }}>Open a .map or .zip file already on the phone</Text>
            </TouchableOpacity>
            <Text style={[{ color: colors.textSecondary }, uiStyles.emptyText]}>Where to find map files</Text>
            {MAP_SOURCES.map((src) => (
              <TouchableOpacity key={src.url} onPress={() => Linking.openURL(src.url).catch(() => undefined)} accessibilityRole="link" accessibilityLabel={`Open ${src.name} in the browser`} style={[uiStyles.choiceButtonOutline, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text }}>{src.name}</Text>
                <Text style={[{ color: colors.textMuted }, uiStyles.listRowMeta]}>{src.note}</Text>
              </TouchableOpacity>
            ))}
            <View style={uiStyles.choiceRow}>
              <Text style={[{ color: colors.text }, uiStyles.flexOne]}>Miles and feet (off = km and meters)</Text>
              <Switch accessibilityLabel="Miles and feet (off = km and meters)" value={imperial} onValueChange={setImperial} />
            </View>
            <Text style={[{ color: colors.textMuted }, uiStyles.emptyText]}>Maps are OpenStreetMap data (© OpenStreetMap contributors) from the Mapsforge project, drawn on your phone. Roads, trails, rivers, towns and buildings - no satellite photos.</Text>
          </ScrollView>
        ) : loading ? (
          <ActivityIndicator style={uiStyles.mtLarge} color={accent} />
        ) : err ? (
          <ErrorState message={err} retry={{ onPress: () => setListTry((v) => v + 1) }} />
        ) : (
          <FlatList keyboardShouldPersistTaps="handled"
            ListHeaderComponent={<Text style={[{ color: colors.textMuted }, uiStyles.emptyText]}>A smaller area uses less storage: pick a state or county instead of a whole country. Sizes are shown before you download. A map marked Update has a newer file.</Text>}
            data={entries}
            keyExtractor={(e) => e.path}
            contentContainerStyle={uiStyles.modalContent}
            renderItem={({ item: e }) => {
              const p = progress[e.path];
              return (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${e.name}${e.isDir ? ', folder' : ', map'}`} onPress={() => (e.isDir ? setPath(e.path) : p === undefined && get(e))}
                  style={[uiStyles.rowCenter, { backgroundColor: colors.surface }, uiStyles.placeCard]}>
                  <Icon name={e.isDir ? 'folder' : 'download'} size={18} color={e.isDir ? colors.textSecondary : accent} />
                  <Text style={[{ color: colors.text }, uiStyles.placeTitle]}>{e.name}</Text>
                  {p !== undefined ? <Text style={{ color: accent }}>{Math.round(p * 100)}%</Text> : <Text style={{ color: e.isDir ? colors.textMuted : stateColor(mapState(e.size, installedBytes(e)), colors, accent) }}>{e.isDir ? e.size : `${e.size}${stateLabel(mapState(e.size, installedBytes(e)))}`}</Text>}
                  {e.isDir && <Icon name="chevron-right" size={18} color={colors.textMuted} />}
                </TouchableOpacity>
              );
            }}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};
