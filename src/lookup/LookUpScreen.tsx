/**
 * Look up part of a picture (circle-to-search style): share a screenshot or photo to Atlas, draw a box around the
 * thing you mean, and Atlas opens a chat with that part attached and asks what it is and searches for it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, NativeModules, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useAppStore, useChatStore } from '../stores';
import { useActiveTextModel } from '../hooks/useActiveTextModel';
import { boxOf, dragRect, fitted, holdForChat, LOOKUP_PROMPT, WHOLE } from './lookupBox';
import type { Box, Point, Rect, Size } from './lookupBox';

type CropResult = { uri: string; width: number; height: number };
const cropper = (): { crop: (uri: string, box: Box) => Promise<CropResult> } | undefined => NativeModules.AtlasImageCrop;

function usePictureSize(uri: string | undefined): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    if (!uri) return;
    Image.getSize(uri, (width, height) => setSize({ width, height }), () => setSize(null));
  }, [uri]);
  return size;
}

function useBoxDrawing(picture: Rect) {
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
  return { rect, responder, clear: () => setRect(null) };
}

export const LookUpScreen: React.FC = () => {
  const { colors } = useTheme();
  const nav = useNavigation<any>();
  const { picture } = (useRoute<any>().params ?? {}) as { picture?: { uri: string } };
  const size = usePictureSize(picture?.uri);
  const [frame, setFrame] = useState<Size>({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const area = size ? fitted(size, frame) : { x: 0, y: 0, width: 0, height: 0 };
  const draw = useBoxDrawing(area);
  const { modelId: textModelId } = useActiveTextModel();
  const box = draw.rect ? boxOf(draw.rect, area) : null;

  const lookUp = async (chosen: Box) => {
    const native = cropper();
    const modelId = textModelId || useAppStore.getState().activeModelId || useAppStore.getState().downloadedModels[0]?.id;
    if (!picture || !native) { Alert.alert('Not available', 'Looking up part of a picture works in the Android app.'); return; }
    if (!modelId) { Alert.alert('No model yet', 'Download a model that can see pictures first (Models tab).'); return; }
    setBusy(true);
    try {
      const part = await native.crop(picture.uri, chosen);
      const conversationId = useChatStore.getState().createConversation(modelId);
      holdForChat(conversationId, part);
      nav.replace('Chat', { conversationId, starter: LOOKUP_PROMPT });
    } catch (e) {
      Alert.alert('Could not cut the picture', String((e as Error)?.message ?? e));
      setBusy(false);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => setFrame({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Look up" />
      <Text style={[styles.hint, { color: colors.textSecondary }]}>Draw a box around what you want to look up.</Text>
      <View style={styles.frame} onLayout={onLayout} {...draw.responder.panHandlers} testID="lookup-frame">
        {picture ? <Image source={{ uri: picture.uri }} style={styles.fill} resizeMode="contain" /> : null}
        {draw.rect ? <View pointerEvents="none" testID="lookup-box" style={[styles.box, { borderColor: colors.primary, left: draw.rect.x, top: draw.rect.y, width: draw.rect.width, height: draw.rect.height }]} /> : null}
      </View>
      <View style={styles.actions}>
        <Action label="Look up the boxed part" id="lookup-part" disabled={busy || !box} press={() => box && void lookUp(box)} primary />
        <Action label="Whole picture" id="lookup-whole" disabled={busy || !picture} press={() => void lookUp(WHOLE)} />
      </View>
    </SafeAreaView>
  );
};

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
  hint: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm },
  frame: { flex: 1, marginHorizontal: SPACING.md },
  box: { position: 'absolute', borderWidth: 2, borderRadius: 8 },
  actions: { flexDirection: 'row', gap: SPACING.sm, padding: SPACING.md },
  button: { flex: 1, borderWidth: 1, borderRadius: 10, padding: SPACING.md, alignItems: 'center' },
  dim: { opacity: 0.5 },
  label: { ...TYPOGRAPHY.body },
});
