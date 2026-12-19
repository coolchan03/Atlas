import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { useChatStore } from '../stores/chatStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { closeLiveCamera, openLiveCamera } from './liveCameraSession';
import { desktopCameraPresent, desktopFrameStatus, refreshPreview, startDesktopFrames, stopDesktopFrames, type DesktopSource } from './desktopFrames';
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
  const usable = supportsVision && !remote;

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
  row: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8 },
});
