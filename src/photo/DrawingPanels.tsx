/** The drawing studio's panels: draw tools and colours, layers, sticker controls, and the describe/improve AI tools. */
import React from 'react';
import { Image, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { Chip, Panel } from './EditorTools';
import { DRAW_COLOURS, DRAW_EMOJIS, DRAW_SIZES, DRAW_TOOLS, type DrawTool } from './drawing';

/** Each swatch's fill colour, kept outside JSX so the drawing colours are not treated as animation values. */
const SWATCH_FILL: Record<string, { backgroundColor: string }> = Object.fromEntries(
  DRAW_COLOURS.map((colour) => [colour.id, { backgroundColor: colour.value }]),
);

export interface DrawProps {
  tool: DrawTool | null;
  colour: string;
  size: number;
  shapeFill: boolean;
  sticker: boolean;
  onTool: (tool: DrawTool) => void;
  onColour: (value: string) => void;
  onSize: (size: number) => void;
  onShapeFill: (on: boolean) => void;
  onAddImage: () => void;
  onAddEmoji: (emoji: string) => void;
  onBigger: () => void;
  onSmaller: () => void;
  onRemoveSticker: () => void;
}

/** Drawing tools, colours, brush sizes, adding a picture or emoji on top, and resizing the selected one. */
export const DrawPanel: React.FC<DrawProps> = (props) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const { tool, colour, size, sticker } = props;
  const shape = tool === 'line' || tool === 'rect' || tool === 'ellipse' || tool === 'triangle';
  return (
    <Panel title="Draw">
      <View style={styles.chips}>
        {DRAW_TOOLS.map((t) => <Chip key={t.id} label={t.label} icon={t.icon} on={tool === t.id} onPress={() => props.onTool(t.id)} testID={`draw-tool-${t.id}`} />)}
      </View>
      <Text style={styles.hint}>Colour</Text>
      <View style={styles.swatches}>
        {DRAW_COLOURS.map((c) => (
          <TouchableOpacity
            key={c.id}
            testID={`draw-colour-${c.id}`}
            accessibilityRole="radio"
            accessibilityLabel={`${c.label} colour`}
            accessibilityState={{ selected: colour === c.value }}
            onPress={() => props.onColour(c.value)}
            style={[styles.swatchButton, colour === c.value && styles.swatchOn]}
          >
            <View style={[styles.swatch, SWATCH_FILL[c.id]]} />
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.chips}>
        {DRAW_SIZES.map(([px, label]) => (
          <Chip key={px} label={label} on={size === px} onPress={() => props.onSize(px)} testID={`draw-size-${px}`} />
        ))}
      </View>
      {shape && tool !== 'line' && (
        <View style={styles.chips}>
          <Chip label="Filled shape" icon={props.shapeFill ? 'check-square' : 'square'} on={props.shapeFill}
            onPress={() => props.onShapeFill(!props.shapeFill)} testID="draw-shape-fill" />
        </View>
      )}
      <Text style={styles.hint}>Shapes use the colour and brush size above. Drag on the picture to draw one. Lines are always outlines.</Text>
      <View style={styles.chips}>
        <Chip label="Add a picture on top" icon="image" onPress={props.onAddImage} testID="draw-add-image" />
      </View>
      <Text style={styles.hint}>Add an emoji on top</Text>
      <View style={styles.emojis}>
        {DRAW_EMOJIS.map((emoji, index) => (
          <TouchableOpacity
            key={`${emoji}-${index}`}
            testID={`draw-emoji-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`Add emoji ${emoji}`}
            onPress={() => props.onAddEmoji(emoji)}
            style={[styles.emojiButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={styles.emoji}>{emoji}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.chips}>
        <Chip label="Bigger" icon="maximize-2" onPress={props.onBigger} disabled={!sticker} testID="draw-sticker-bigger" />
        <Chip label="Smaller" icon="minimize-2" onPress={props.onSmaller} disabled={!sticker} testID="draw-sticker-smaller" />
        <Chip label="Remove from drawing" icon="x" onPress={props.onRemoveSticker} disabled={!sticker} testID="draw-sticker-remove" />
      </View>
      <Text style={styles.hint}>Tap a picture or emoji to select it, drag it to move it, or drag its corner to resize it.</Text>
    </Panel>
  );
};

export interface LayersProps {
  layers: string[];
  active: number;
  onAdd: () => void;
  onDelete: () => void;
  onSelect: (index: number) => void;
}

/** Layer list, topmost first. The active layer receives drawing, fills, erasing and adjustments. */
export const LayersPanel: React.FC<LayersProps> = ({ layers, active, onAdd, onDelete, onSelect }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const rows = layers.map((name, index) => ({ name, index })).reverse();
  const title = layers.length ? `Layers (${layers.length})` : 'Layers';
  return (
    <Panel title={title}>
      {rows.length === 0 && <Text style={styles.hint}>Add a layer to draw on more than one level.</Text>}
      {rows.map((row) => {
        const on = row.index === active;
        return (
          <TouchableOpacity
            key={`${row.name}-${row.index}`}
            testID={`layer-row-${row.index}`}
            accessibilityRole="radio"
            accessibilityLabel={`${row.name}${on ? ', selected' : ''}`}
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(row.index)}
            style={[styles.layerRow, { borderColor: on ? colors.primary : colors.border, backgroundColor: colors.surface }]}
          >
            <Icon name={on ? 'check-circle' : 'circle'} size={16} color={on ? colors.primary : colors.textSecondary} />
            <Text style={[styles.layerName, { color: colors.text }]} numberOfLines={1}>{row.name}</Text>
            {on && <Text style={[styles.activeTag, { color: colors.primary }]}>Active</Text>}
          </TouchableOpacity>
        );
      })}
      <View style={styles.chips}>
        <Chip label="Add layer" icon="plus" onPress={onAdd} testID="layer-add" />
        <Chip label="Delete layer" icon="trash-2" onPress={onDelete} disabled={layers.length <= 1} testID="layer-delete" />
      </View>
      <Text style={styles.hint}>Drawing, filling and erasing change only the active layer.</Text>
    </Panel>
  );
};

export interface DrawingAiProps {
  busy: boolean;
  status: string;
  description: string;
  change: string;
  question: string;
  answer: string;
  improved: string | null;
  improvedSaved: boolean;
  hasImageModel: boolean;
  onDescribe: () => void;
  onChange: (text: string) => void;
  onQuestion: (text: string) => void;
  onAsk: () => void;
  onImprove: () => void;
  onUseImproved: () => void;
  onSaveImproved: () => void;
  onChooseImageModel: () => void;
}

/** Describe the drawing with the vision model, and ask the image model to improve it to the person's words. */
export const DrawingAiPanel: React.FC<DrawingAiProps> = (props) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  return (
    <>
      <Panel title="Describe what I drew">
        <Text style={styles.hint}>Uses your loaded vision model to put the drawing into words. A model that can see pictures is needed.</Text>
        <Chip label="Describe what I drew" icon="eye" onPress={props.onDescribe} disabled={props.busy} testID="draw-describe" />
        {!!props.description && <Text style={[styles.description, { color: colors.text }]} testID="draw-description">{props.description}</Text>}
        {!props.description && <Text style={styles.hint} testID="draw-no-description">No description yet.</Text>}
      </Panel>
      <Panel title="Ask the model about my picture">
        <Text style={styles.hint}>Sends this picture to your loaded vision model as a picture, not to an image-making model. Ask a question, or leave it empty for feedback.</Text>
        <TextInput
          value={props.question}
          onChangeText={props.onQuestion}
          placeholder="For example: what should I add? Is the house straight?"
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
          accessibilityLabel="Question about this picture for the model"
          testID="draw-question"
          editable={!props.busy}
        />
        <View style={styles.chips}>
          <Chip label="Send this picture to the model" icon="message-square" onPress={props.onAsk} disabled={props.busy} testID="draw-ask-model" />
        </View>
        {!!props.answer && <Text style={[styles.description, { color: colors.text }]} selectable testID="draw-answer">{props.answer}</Text>}
        {!props.answer && <Text style={styles.hint} testID="draw-no-answer">No answer yet.</Text>}
      </Panel>
      <Panel title="Improve my drawing with the model">
        <Text style={styles.hint}>Say what you want changed. An image model reworks your drawing from its shapes and colours, or from the description when it cannot take the picture itself. To get words instead of a new picture, use Ask the model above.</Text>
        <TextInput
          value={props.change}
          onChangeText={props.onChange}
          placeholder="For example: make it a watercolour, add a sunset and a boat"
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
          accessibilityLabel="What should the model change it to?"
          testID="draw-change"
          editable={!props.busy}
          multiline
        />
        <View style={styles.chips}>
          <Chip label="Improve my drawing" icon="zap" onPress={props.onImprove} disabled={props.busy || !props.change.trim()} testID="draw-improve" />
          {!props.hasImageModel && <Chip label="Choose an image model" icon="cpu" onPress={props.onChooseImageModel} testID="draw-choose-model" />}
        </View>
        {props.busy && <Text style={styles.hint} testID="draw-improve-status">{props.status || 'Working on it. A picture can take a minute.'}</Text>}
        {!!props.improved && (
          <View style={styles.previewBox}>
            <Image source={{ uri: props.improved }} style={styles.preview} accessibilityLabel="Improved drawing" testID="draw-improved" />
            <View style={styles.chips}>
              <Chip label="Use this picture in the editor" icon="image" onPress={props.onUseImproved} disabled={props.busy} testID="draw-use-improved" />
              <Chip label={props.improvedSaved ? 'Saved to your gallery' : 'Save to gallery'} icon="download" onPress={props.onSaveImproved} disabled={props.busy || props.improvedSaved} testID="draw-save-improved" />
            </View>
            {props.improvedSaved && <Text style={styles.hint} testID="draw-improved-saved">This picture is in your gallery.</Text>}
          </View>
        )}
      </Panel>
    </>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  swatches: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  swatchButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center' as const, justifyContent: 'center' as const },
  swatchOn: { borderWidth: 2, borderColor: colors.primary },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  emojis: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  emojiButton: { width: 44, height: 44, borderRadius: 8, borderWidth: 1, alignItems: 'center' as const, justifyContent: 'center' as const },
  emoji: { fontSize: FONT_SIZE.display },
  layerRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, minHeight: 44, paddingHorizontal: SPACING.sm, borderRadius: 8, borderWidth: 1 },
  layerName: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  activeTag: { ...TYPOGRAPHY.meta },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, minHeight: 64, textAlignVertical: 'top' as const },
  description: { ...TYPOGRAPHY.bodySmall, lineHeight: 20 },
  previewBox: { gap: SPACING.sm },
  preview: { width: '100%' as const, aspectRatio: 1, borderRadius: 8 },
});
