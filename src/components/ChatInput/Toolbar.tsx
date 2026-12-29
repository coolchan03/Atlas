import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useThemedStyles } from '../../theme';
import { createStyles } from './styles';

export interface QueueItem {
  id: string;
  text: string;
  hasAttachments?: boolean;
  attachments?: unknown[];
}

interface QueueRowProps {
  queueCount: number;
  queuedTexts: string[];
  /** Full queued items (with ids and attachment flags); queuedTexts is the fallback for older callers. */
  queuedItems?: QueueItem[];
  /** True while the text model is loading; queued messages wait for it. */
  modelLoading?: boolean;
  onClearQueue?: () => void;
  onRemoveQueued?: (id: string) => void;
  onEditQueued?: (item: QueueItem) => void;
}

const shortText = (text: string): string => (text.length > 40 ? `${text.substring(0, 40)}…` : text);

/** The queue above the composer: count and first preview, with an expandable list to edit or remove single messages. */
export const QueueRow: React.FC<QueueRowProps> = ({ queueCount, queuedTexts, queuedItems, modelLoading, onClearQueue, onRemoveQueued, onEditQueued }) => {
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (queueCount === 0) setExpanded(false); }, [queueCount]);
  if (queueCount === 0) return null;
  const items: QueueItem[] = queuedItems?.length
    ? queuedItems.map((item) => ({ id: item.id, text: item.text, hasAttachments: item.hasAttachments ?? !!item.attachments?.length }))
    : queuedTexts.map((text, index) => ({ id: `queued-${index}`, text }));
  const preview = items[0]?.text ?? queuedTexts[0];
  const canManage = items.length > 0 && !!onRemoveQueued;
  const showList = expanded && canManage;
  return (
    <View testID="queue-indicator" style={styles.queueWrap}>
      <View style={styles.queueRow}>
        <TouchableOpacity
          testID="queue-toggle"
          accessibilityRole="button"
          accessibilityLabel={showList ? 'Hide queued messages' : 'Show queued messages'}
          accessibilityState={{ expanded: showList }}
          disabled={!canManage}
          onPress={() => setExpanded((open) => !open)}
          style={styles.queueBadge}
        >
          <Text style={styles.queueBadgeText}>{queueCount} queued</Text>
          {!showList && preview ? (
            <Text style={styles.queuePreview} numberOfLines={1}>{shortText(preview)}</Text>
          ) : null}
          {modelLoading ? <Text testID="queue-waiting" style={styles.queueWaiting}>Waiting for model…</Text> : null}
          {canManage && <Icon name={showList ? 'chevron-up' : 'chevron-down'} size={14} />}
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel="Clear the queued messages"
          testID="clear-queue-button"
          style={styles.queueClearButton}
          onPress={onClearQueue}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Icon name="x" size={14} />
        </TouchableOpacity>
      </View>
      {showList && (
        <View testID="queue-list" style={styles.queueList}>
          {items.map((item, index) => (
            <View key={item.id} testID={`queue-item-${index}`} style={styles.queueItem}>
              <Text style={styles.queueItemText} numberOfLines={2}>{item.text}</Text>
              {onEditQueued && !item.hasAttachments && (
                <TouchableOpacity
                  testID={`queue-edit-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit queued message ${index + 1}`}
                  style={styles.queueItemButton}
                  onPress={() => onEditQueued(item)}
                >
                  <Icon name="edit-2" size={15} />
                </TouchableOpacity>
              )}
              {onRemoveQueued && (
                <TouchableOpacity
                  testID={`queue-remove-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove queued message ${index + 1}`}
                  style={styles.queueItemButton}
                  onPress={() => onRemoveQueued(item.id)}
                >
                  <Icon name="trash-2" size={15} />
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
};
