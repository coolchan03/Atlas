/**
 * The tools an agent opened in this chat with open_widget, shown inline under the messages. Each one is the shared widget
 * instance, so expanding it to a tab or its own screen shows the same state. Nothing here runs AI.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SPACING } from '../../constants';
import { useWidgetInstances, placedIn, WidgetFrame } from '../../widgets/host';

export const ChatWidgets: React.FC<{ conversationId?: string | null }> = ({ conversationId }) => {
  const instances = useWidgetInstances((s) => s.instances);
  const shown = useMemo(() => (conversationId ? placedIn(instances, `chat:${conversationId}`) : []), [instances, conversationId]);
  if (!shown.length) return null;
  return (
    <View style={styles.list} testID="chat-widgets">
      {shown.map((i) => <WidgetFrame key={i.id} instanceId={i.id} presentation="inline" />)}
    </View>
  );
};

const styles = StyleSheet.create({ list: { gap: SPACING.sm, paddingVertical: SPACING.sm } });
