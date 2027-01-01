import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../theme';
import { streamingTail } from '../../../services/longMessage';

/** A message longer than this is drawn in pages: a single huge block of text is slow to lay out and can take the app down. */
export const CLAMP_CHARS = 12_000;

/**
 * Gives `children` the first page of `text`, and a "Show more" line that adds the next page. Short text and text still arriving
 * (streaming) pass through whole. The full text always stays in the chat; only what is drawn is paged.
 */
export function ClampedText({ text, streaming, children }: Readonly<{ text: string; streaming?: boolean; children: (shown: string) => React.ReactNode }>) {
  const { colors } = useTheme();
  const [limit, setLimit] = useState(CLAMP_CHARS);
  if (text.length <= limit) return <>{children(text)}</>;
  // A very long reply still arriving draws only its newest window, so layout stays fast while the text streams.
  if (streaming) return <>{children(streamingTail(text, limit))}</>;
  const cut = text.lastIndexOf('\n', limit) > limit * 0.8 ? text.lastIndexOf('\n', limit) : limit;
  const left = text.length - cut;
  return (
    <>
      {children(text.slice(0, cut))}
      <TouchableOpacity onPress={() => setLimit(cut + CLAMP_CHARS)} accessibilityRole="button" testID="show-more-text" style={styles.more} accessibilityLabel={`Show more, ${left} more characters`}>
        <Text style={{ color: colors.primary }}>Show more ({left.toLocaleString()} more characters)</Text>
      </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({ more: { paddingVertical: 8 } });
