/**
 * Optional visual-novel presentation for ordinary chat. It sits above the normal message list and
 * reuses the guide portraits and the existing chat state; it never changes messages, tools or settings.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { CHARACTERS, characterById } from './catalog';
import { parseModelOutput } from '../utils/messageContent';
import { VisualNovelPortrait } from './VisualNovelPortrait';
import type { CharacterId } from './types';

export interface VisualNovelChatMessage {
  id?: string;
  role: string;
  content: string;
  reasoningContent?: string | null;
  toolCalls?: unknown[];
  isSystemInfo?: boolean;
}

interface Props {
  messages: VisualNovelChatMessage[];
  isStreaming?: boolean;
  guideId: CharacterId;
  onSelectGuide: (guideId: CharacterId) => void;
  onExit: () => void;
}

const DIALOGUE_LIMIT = 640;

function visibleText(message: VisualNovelChatMessage | undefined): string {
  if (!message) return '';
  const raw = message.role === 'assistant'
    ? parseModelOutput(message.content ?? '', message.reasoningContent).answer
    : (message.content ?? '');
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return message.role === 'user' ? 'Sent an attachment.' : '';
  return clean.length > DIALOGUE_LIMIT ? `${clean.slice(0, DIALOGUE_LIMIT - 1)}…` : clean;
}

/** The latest chat message as a visual-novel dialogue card with a guide portrait. */
export const VisualNovelChatStage: React.FC<Props> = ({
  messages, isStreaming = false, guideId, onSelectGuide, onExit,
}) => {
  const { colors } = useTheme();
  const guide = characterById(guideId);
  const dialogueMessages = messages.filter((message) => (
    (message.role === 'user' || message.role === 'assistant') && !message.isSystemInfo
    && !(message.role === 'assistant' && message.toolCalls?.length)
  ));
  const last = dialogueMessages[dialogueMessages.length - 1];
  const text = visibleText(last);
  const mood = isStreaming ? 'thinking' : last?.role === 'assistant' ? 'happy' : 'neutral';
  const speaker = !last
    ? guide.name
    : last.role === 'user' ? 'You' : guide.name;
  const dialogue = !last
    ? `${guide.name}: Type a message to begin chatting. I am here to help.`
    : last.role === 'user' && isStreaming
      ? `${guide.name} is writing a reply…`
      : text || (isStreaming ? `${guide.name} is writing a reply…` : '…');

  return (
    <View
      style={[styles.stage, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID="vn-chat-stage"
      accessibilityLabel={`Visual novel chat with ${guide.name}`}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTitleRow}>
          <Icon name="book-open" size={16} color={colors.primary} />
          <Text style={[styles.headerTitle, { color: colors.text }]}>Visual novel chat</Text>
        </View>
        <Button
          title="Standard view"
          variant="outline"
          size="small"
          onPress={onExit}
          testID="vn-chat-exit"
          style={styles.exitButton}
        />
      </View>

      <View style={styles.sceneRow}>
        <VisualNovelPortrait character={guide} mood={mood} compact testID="vn-chat-portrait" />
        <View
          style={[styles.dialogueCard, { backgroundColor: colors.surfaceLight, borderColor: colors.primary }]}
          testID="vn-chat-dialogue-box"
          accessibilityLiveRegion="polite"
        >
          <Text style={[styles.speaker, { color: colors.primary }]} testID="vn-chat-speaker">{speaker}</Text>
          <Text style={[styles.dialogue, { color: colors.text }]} numberOfLines={6} testID="vn-chat-dialogue">{dialogue}</Text>
        </View>
      </View>

      <View style={styles.guideRow} testID="vn-chat-guides">
        {CHARACTERS.map((character) => {
          const selected = character.id === guide.id;
          return (
            <TouchableOpacity
              key={character.id}
              onPress={() => onSelectGuide(character.id)}
              accessibilityRole="button"
              accessibilityLabel={`Use ${character.name} as the chat guide`}
              accessibilityState={{ selected }}
              testID={`vn-chat-guide-${character.id}`}
              style={[
                styles.guideChip,
                { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surfaceHover : colors.surface },
              ]}
            >
              <Text style={[styles.guideText, { color: selected ? colors.primary : colors.textSecondary }]}>{character.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.help, { color: colors.textMuted }]}>
        Only the chat layout changes. Messages, tools, projects and saved settings stay the same.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  stage: {
    borderWidth: 1, borderRadius: 14, padding: SPACING.md, gap: SPACING.sm,
    marginHorizontal: SPACING.md, marginTop: SPACING.sm, alignSelf: 'center', width: '95%', maxWidth: 820,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexShrink: 1 },
  headerTitle: { ...TYPOGRAPHY.h3 },
  exitButton: { minHeight: 48 },
  sceneRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  dialogueCard: { flex: 1, borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs, minHeight: 96 },
  speaker: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  dialogue: { ...TYPOGRAPHY.body, lineHeight: 22 },
  guideRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  guideChip: {
    minHeight: 48, justifyContent: 'center', borderWidth: 1, borderRadius: 10,
    paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs,
  },
  guideText: { ...TYPOGRAPHY.bodySmall },
  help: { ...TYPOGRAPHY.metaSmall },
});
