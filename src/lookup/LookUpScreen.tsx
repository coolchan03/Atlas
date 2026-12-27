/**
 * Look up part of a picture (circle-to-search style). Share a screenshot or photo to Atlas, or choose one here, then:
 * draw a box and Atlas opens a chat with that part attached that asks what it is and searches for it; or switch to
 * Select text, tap the lines read from the picture and copy them or search for them. Android lets an app see another
 * app's screen only through a share, so this starts from a screenshot.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Clipboard, Image, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useChatStore } from '../stores';
import { pickPicture } from '../services/pickPicture';
import { boxOf, dragRect, fitted, holdForChat, LOOKUP_PROMPT, WHOLE } from './lookupBox';
import type { Box, Point, Rect, Size } from './lookupBox';
import { lookupNative, pictureModel, textModel } from './lookupNative';
import { searchPrompt } from './lookupText';
import { useLookupText } from './useLookupText';
import { LineHighlights, TextPanel } from './TextLayer';

type Mode = 'box' | 'text';

function usePictureSize(uri: string | undefined): { size: Size | null; failed: boolean } {
  const [size, setSize] = useState<Size | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSize(null); setFailed(false);
    if (!uri) return;
    let alive = true;
    const fallback = () => Image.getSize(uri, (width, height) => alive && setSize({ width, height }), () => alive && setFailed(true));
    const native = lookupNative();
    if (native) native.size(uri).then((s) => alive && setSize(s), fallback); else fallback();
    return () => { alive = false; };
  }, [uri]);
  return { size, failed };
}

function useBoxDrawing(picture: Rect, enabled: boolean) {
  const [rect, setRect] = useState<Rect | null>(null);
  const start = useRef<Point>({ x: 0, y: 0 });
  const area = useRef(picture);
  area.current = picture;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => { start.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }; setRect(null); },
    onPanResponderMove: (_e, g) => setRect(dragRect(start.current, { x: start.current.x + g.dx, y: start.current.y + g.dy }, area.current)),
  }), []);
  return { rect, handlers: enabled ? responder.panHandlers : {}, clear: () => setRect(null) };
}

export const LookUpScreen: React.FC = () => {
  const { colors } = useTheme();
  const nav = useNavigation<any>();
  const params = (useRoute<any>().params ?? {}) as { picture?: { uri: string }; text?: string };
  const routed = params.picture;
  const sharedText = String(params.text ?? '').trim().slice(0, 1200);
  const [picture, setPicture] = useState(routed);
  const [mode, setMode] = useState<Mode>('box');
  const { size, failed } = usePictureSize(picture?.uri);
  const [frame, setFrame] = useState<Size>({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const area = size ? fitted(size, frame) : { x: 0, y: 0, width: 0, height: 0 };
  const draw = useBoxDrawing(area, mode === 'box' && !!size);
  const words = useLookupText(picture?.uri);
  const box = draw.rect ? boxOf(draw.rect, area) : null;

  const openChat = (modelId: string | undefined, starter: string, hold?: (id: string) => void) => {
    if (!modelId) { Alert.alert('No model yet', 'Download a model first (Models tab).'); return; }
    const conversationId = useChatStore.getState().createConversation(modelId);
    hold?.(conversationId);
    nav.replace('Chat', { conversationId, starter });
  };

  const lookUp = async (chosen: Box) => {
    const native = lookupNative();
    if (!picture || !native) { Alert.alert('Not available', 'Looking up part of a picture works in the Android app.'); return; }
    setBusy(true);
    try {
      const part = await native.crop(picture.uri, chosen);
      openChat(pictureModel(), LOOKUP_PROMPT, (id) => holdForChat(id, part));
    } catch (e) {
      Alert.alert('Could not cut the picture', String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (source: 'library' | 'camera') => {
    const got = await pickPicture(source);
    if (got.error) Alert.alert('No picture', got.error);
    if (got.asset?.uri) { draw.clear(); setPicture({ uri: got.asset.uri }); }
  };

  const switchTo = (next: Mode) => {
    setMode(next);
    if (next === 'text') { draw.clear(); void words.readLines(); }
  };

  const onLayout = (e: LayoutChangeEvent) => setFrame({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
  if (!picture) return (
    <Empty
      onChoose={(s) => void choose(s)}
      initialText={sharedText}
      onSearchText={(text) => openChat(textModel(), searchPrompt(text))}
    />
  );
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Look up" />
      <View style={styles.tabs}>
        <Tab label="Draw a box" id="lookup-mode-box" on={mode === 'box'} press={() => switchTo('box')} />
        <Tab label="Select text" id="lookup-mode-text" on={mode === 'text'} press={() => switchTo('text')} />
      </View>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>
        {failed ? 'That picture could not be opened.' : mode === 'box' ? 'Draw a box around what you want to look up.' : 'Tap the lines you want to copy.'}
      </Text>
      <View style={styles.frame} onLayout={onLayout} {...draw.handlers} testID="lookup-frame">
        <Image source={{ uri: picture.uri }} style={styles.fill} resizeMode="contain" accessibilityLabel="The picture to look up" />
        {mode === 'box' && draw.rect ? <View pointerEvents="none" testID="lookup-box" style={[styles.box, { borderColor: colors.primary, left: draw.rect.x, top: draw.rect.y, width: draw.rect.width, height: draw.rect.height }]} /> : null}
        {mode === 'text' && size ? <LineHighlights lines={words.lines} picked={words.picked} area={area} onToggle={words.toggle} /> : null}
      </View>
      {mode === 'box' ? (
        <View style={styles.actions}>
          {words.note && words.read !== 'idle' ? <Text style={[styles.meta, { color: colors.textMuted }]} testID="lookup-box-note">{words.note}</Text> : null}
          <View style={styles.row}>
            <Action label="Look up" id="lookup-part" disabled={busy || !box} press={() => box && void lookUp(box)} primary />
            <Action label="Copy text" id="lookup-copy-box" disabled={busy || !box || words.read === 'reading'} press={() => box && void words.copyBox(box)} />
            <Action label="Whole picture" id="lookup-whole" disabled={busy || failed} press={() => void lookUp(WHOLE)} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <TextPanel
            text={words.text}
            status={words.note}
            allPicked={words.allPicked}
            onCopy={() => words.copy(words.text)}
            onSelectAll={words.selectAll}
            onSearch={() => openChat(textModel(), searchPrompt(words.text))}
          />
        </View>
      )}
    </SafeAreaView>
  );
};

function Empty({ onChoose, initialText, onSearchText }: {
  onChoose: (source: 'library' | 'camera') => void; initialText?: string; onSearchText?: (text: string) => void;
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Look up" />
      {initialText ? (
        <View style={[styles.shared, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="lookup-initial-text">
          <Text style={[styles.sharedTitle, { color: colors.text }]}>Words from your screen</Text>
          <Text selectable style={[styles.sharedBody, { color: colors.textSecondary }]} numberOfLines={6}>{initialText}</Text>
          {onSearchText && (
            <View style={styles.row}>
              <Action label="Search this text" id="lookup-initial-search" disabled={false} press={() => onSearchText(initialText)} primary />
              <Action label="Copy text" id="lookup-initial-copy" disabled={false} press={() => Clipboard.setString(initialText)} />
            </View>
          )}
        </View>
      ) : null}
      <Text style={[styles.hint, { color: colors.textSecondary }]} testID="lookup-empty">
        {initialText
          ? 'Search the words above, or choose a screenshot or photo to box part of it or select its text.'
          : 'Circle to search: take a screenshot in any app and share it to Atlas, or choose a picture here. Then box what you want to look up, search the whole picture, or select text to copy or search.'}
      </Text>
      <View style={styles.row}>
        <Action label="Choose a picture" id="lookup-choose" disabled={false} press={() => onChoose('library')} primary />
        <Action label="Take a photo" id="lookup-camera" disabled={false} press={() => onChoose('camera')} />
      </View>
      {!initialText && (
        <Text style={[styles.steps, { color: colors.textMuted }]} testID="lookup-steps">
          1. Take a screenshot. 2. Share it to Atlantis, or open Atlantis from your assistant. 3. Box, search or copy the words.
        </Text>
      )}
    </SafeAreaView>
  );
}

function Tab({ label, id, on, press }: { label: string; id: string; on: boolean; press: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={press} testID={id} style={[styles.tab, { borderColor: on ? colors.primary : colors.border }]}>
      <Text style={[styles.label, { color: on ? colors.primary : colors.textSecondary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Action({ label, id, disabled, press, primary }: { label: string; id: string; disabled: boolean; press: () => void; primary?: boolean }) {
  const { colors } = useTheme();
  const tone = primary ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.border };
  return (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={press} testID={id} style={[styles.button, tone, disabled && styles.dim]}>
      <Text style={[styles.label, { color: primary ? colors.background : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabs: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm },
  tab: { flex: 1, borderBottomWidth: 2, paddingVertical: SPACING.sm, alignItems: 'center' },
  hint: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta, paddingHorizontal: SPACING.xs },
  shared: { marginHorizontal: SPACING.md, marginBottom: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderRadius: 12, gap: SPACING.sm },
  sharedTitle: { ...TYPOGRAPHY.label },
  sharedBody: { ...TYPOGRAPHY.bodySmall },
  steps: { ...TYPOGRAPHY.meta, paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
  frame: { flex: 1, marginHorizontal: SPACING.md },
  box: { position: 'absolute', borderWidth: 2, borderRadius: 8 },
  actions: { padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.xs },
  button: { flex: 1, borderWidth: 1, borderRadius: 10, padding: SPACING.md, alignItems: 'center' },
  dim: { opacity: 0.5 },
  label: { ...TYPOGRAPHY.body },
});
