import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { useChatStore } from '../stores/chatStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { closeLiveCamera, openLiveCamera } from './liveCameraSession';
import { desktopCameraPresent, desktopDisplayId, desktopFrameStatus, listDesktopDisplays, refreshPreview, setDesktopDisplayId, startDesktopFrames, stopDesktopFrames, type DesktopDisplay, type DesktopSource } from './desktopFrames';
import { FONT_SIZE } from '../constants';

/**
 * The video part of a voice call in the Windows app. The person picks what Atlas sees, the webcam or the screen, and talks
 * as usual: each answer uses a fresh frame. The preview refreshes every second or two; frames are deleted after use.
 */
export function DesktopLivePanel({ supportsVision, onClose }: { supportsVision: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const conversationId = useChatStore((s) => s.activeConversationId);
  const remote = useRemoteServerStore((s) => !!s.activeRemoteTextModelId);
  const [source, setSource] = useState<DesktopSource>(desktopCameraPresent() ? 'camera' : 'screen');
  const [status, setStatus] = useState('starting');
  const [preview, setPreview] = useState('');
  const [displays, setDisplays] = useState<DesktopDisplay[]>([]);
  const [chosenDisplay, setChosenDisplay] = useState<string | number | null>(desktopDisplayId());
  const usable = supportsVision && !remote;

  useEffect(() => {
    if (!usable || source !== 'screen') return undefined;
    let alive = true;
    void listDesktopDisplays().then((list) => {
      if (!alive) return;
      setDisplays(list);
      const saved = desktopDisplayId();
      const pick = list.find((d) => saved !== null && String(d.id) === String(saved)) ?? list.find((d) => d.primary) ?? list[0];
      if (pick) { setChosenDisplay(pick.id); setDesktopDisplayId(pick.id); }
    });
    return () => { alive = false; };
  }, [usable, source]);

  const pickDisplay = (id: string | number) => {
    setChosenDisplay(id);
    setDesktopDisplayId(id);
    setPreview('');
    void refreshPreview().then((p) => { if (p) setPreview(p); });
  };

  useEffect(() => {
    if (!usable) return undefined;
    let alive = true;
    void startDesktopFrames(source).then(() => { if (alive) setPreview(''); });
    const id = openLiveCamera(conversationId);
    const tick = () => {
      void desktopFrameStatus().then((s) => { if (alive) setStatus(s); });
      void refreshPreview().then((p) => { if (alive && p) setPreview(p); });
    };
    tick();
    const timer = setInterval(tick, source === 'screen' ? 2000 : 1000);
    return () => { alive = false; clearInterval(timer); closeLiveCamera(id); stopDesktopFrames(); };
  }, [usable, source, conversationId]);

  const note = remote ? 'Choose a local vision model. Remote models cannot receive live frames.'
    : !supportsVision ? 'Choose a vision-capable local model.'
    : status === 'ready' ? (source === 'screen' ? 'Atlantis sees your screen. Local only.' : 'Atlantis sees your camera. Local only.')
    : status === 'starting' ? 'Starting…' : status;

  const pick = (next: DesktopSource) => (
    <TouchableOpacity accessibilityRole="radio" accessibilityState={{ checked: source === next }} onPress={() => setSource(next)} testID={`live-source-${next}`}
      disabled={next === 'camera' && !desktopCameraPresent()}>
      <Text style={{ color: source === next ? colors.primary : colors.textSecondary }}>{next === 'camera' ? 'Camera' : 'My screen'}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={s.container} testID="live-camera-panel">
      {usable && preview ? <Image source={{ uri: preview }} style={s.preview} resizeMode="contain" testID="live-preview" />
        : <View style={[s.preview, { backgroundColor: colors.surface }]} />}
      <Text style={[s.note, { color: colors.textSecondary }]} testID="live-status">{note}</Text>
      <Text style={[s.note, { color: colors.textMuted }]}>Each answer uses a fresh picture of what you show. Pictures are deleted after use and are not added to the chat.</Text>
      {source === 'screen' && displays.length > 1 ? (
        <View testID="live-display-picker" style={s.picker}>
          <Text style={[s.note, { color: colors.textSecondary }]}>Share which display:</Text>
          <View style={s.row}>
            {displays.map((d) => (
              <TouchableOpacity key={String(d.id)} accessibilityRole="radio" accessibilityState={{ checked: String(chosenDisplay) === String(d.id) }}
                onPress={() => pickDisplay(d.id)} testID={`live-display-${d.id}`}>
                <Text style={{ color: String(chosenDisplay) === String(d.id) ? colors.primary : colors.textSecondary }}>{`${d.label}${d.primary ? ' (primary)' : ''}`}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}
      <View style={s.row}>
        {pick('camera')}
        {pick('screen')}
        <TouchableOpacity accessibilityRole="button" onPress={onClose} testID="live-camera-off"><Text style={{ color: colors.primary }}>Video off</Text></TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, alignSelf: 'stretch', minHeight: 180, gap: 5 },
  preview: { flex: 1, minHeight: 120, borderRadius: 12, overflow: 'hidden' },
  note: { fontSize: FONT_SIZE.small, textAlign: 'center' },
  picker: { gap: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', paddingVertical: 8, gap: 12 },
});
