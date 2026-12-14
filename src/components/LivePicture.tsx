/**
 * A picture in an answer, loaded live from the internet each time it is shown. Atlas keeps only the link in the chat, never the
 * picture itself. When it cannot load (no signal, or off-grid mode is on), the answer says so and keeps the link to open later.
 */
import React, { useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useOffGrid } from '../atlasTools/offGridState';
import { logIgnored } from '../utils/logIgnored';

/** Only pictures at https addresses load; any other address in an answer is not fetched. */
export const isWebPicture = (src: string): boolean => /^https:\/\/[^\s]+$/i.test(src);

export const LivePicture: React.FC<{ src: string; alt?: string; offlineOnly?: boolean }> = ({ src, alt, offlineOnly }) => {
  const { colors } = useTheme();
  const offGrid = useOffGrid((s) => s.on);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState(4 / 3);
  const name = alt?.trim() || 'Picture';
  const open = () => { Linking.openURL(src).catch(logIgnored('open picture link')); };
  const why = !isWebPicture(src) ? 'This picture is not at a secure web address, so it is not shown.'
    : offlineOnly ? 'Pictures are not loaded in this preview.'
      : offGrid ? 'Pictures load from the internet when shown, and off-grid mode is on.'
        : failed ? 'This picture loads from the internet when shown, and it could not load just now.' : null;
  if (why) {
    return (
      <View style={[st.box, { borderColor: colors.border }]} testID="live-picture-missing">
        <Text style={[st.text, { color: colors.text }]}>{name}</Text>
        <Text style={[st.note, { color: colors.textSecondary }]}>{why}</Text>
        {isWebPicture(src) && !offlineOnly && <Text style={[st.note, { color: colors.primary }]} onPress={open} accessibilityRole="link">Open the picture</Text>}
      </View>
    );
  }
  return (
    <View testID="live-picture">
      <Image
        source={{ uri: src, cache: 'default' }}
        accessibilityLabel={name}
        resizeMode="contain"
        style={[st.image, { aspectRatio: ratio, backgroundColor: colors.surfaceLight }]}
        onLoad={(e) => { const s = e.nativeEvent?.source; if (s?.width && s?.height) setRatio(s.width / s.height); }}
        onError={() => setFailed(true)}
      />
    </View>
  );
};

const st = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, marginVertical: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
  note: { ...TYPOGRAPHY.meta, marginTop: 2 },
  image: { width: '100%', maxHeight: 320, borderRadius: 6, marginVertical: SPACING.xs },
});
