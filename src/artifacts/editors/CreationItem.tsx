/** One row of the library: a file with its menu, an image made in chat, or a book being written. */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { RADII, SIZES } from '../../design/tokens';
import type { Artifact } from '../model';
import type { GeneratedImage } from '../../types';
import type { BookRun } from '../../book/bookRun';
import { editorFor, kindLabel, updatedAt, type EditorKind } from '../library';
import type { CreationRow } from '../creations';
import { localFileUri } from '../../utils/resolveDocumentPath';

const KIND_ICON: Record<EditorKind, string> = { document: 'file-text', sheet: 'grid', code: 'code' };

export const dateText = (ms: number): string => (ms ? new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

interface Props {
  row: CreationRow;
  selected?: boolean;
  unsaved?: boolean;
  compact?: boolean;
  onOpenArtifact: (artifactId: string) => void;
  onMenuArtifact?: (artifact: Artifact) => void;
  onOpenImage?: (image: GeneratedImage) => void;
  onOpenBook?: (book: BookRun) => void;
}

export function CreationItem({ row, selected, unsaved, compact, onOpenArtifact, onMenuArtifact, onOpenImage, onOpenBook }: Props) {
  const { colors } = useTheme();
  if (row.kind === 'image' && row.image && onOpenImage) {
    const image = row.image;
    return (
      <View style={[styles.item, { borderColor: colors.border }]}>
        <TouchableOpacity style={styles.itemMain} accessibilityRole="button" accessibilityLabel={`Open image: ${row.title}`}
          onPress={() => onOpenImage(image)} testID={`library-image-${image.id}`}>
          <Image source={{ uri: localFileUri(image.imagePath) }} style={styles.thumb} resizeMode="cover" />
          <View style={styles.fill}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{row.title}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
              {[row.meta, dateText(row.sortAt)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>
      </View>
    );
  }
  if (row.kind === 'book' && row.book && onOpenBook) {
    const book = row.book;
    return (
      <View style={[styles.item, { borderColor: colors.border }]}>
        <TouchableOpacity style={styles.itemMain} accessibilityRole="button" accessibilityLabel={`Open book: ${row.title}`}
          onPress={() => onOpenBook(book)} testID={`library-book-${book.id}`}>
          <Icon name="book-open" size={SIZES.icon.md} color={colors.textSecondary} />
          <View style={styles.fill}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{row.title}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
              {[row.meta, dateText(row.sortAt)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>
      </View>
    );
  }
  const a = row.artifact;
  if (!a) return null;
  const k = editorFor(a.format);
  const isSelected = !!selected;
  return (
    <View style={[styles.item, { borderColor: colors.border, backgroundColor: isSelected ? colors.surfaceHover : undefined }]}>
      <TouchableOpacity style={styles.itemMain} accessibilityRole="button" accessibilityLabel={`Open ${a.title}`} accessibilityState={{ selected: isSelected }}
        onPress={() => onOpenArtifact(a.id)} onLongPress={() => onMenuArtifact?.(a)} testID={`library-item-${a.id}`}>
        <Icon name={KIND_ICON[k]} size={SIZES.icon.md} color={colors.textSecondary} />
        <View style={styles.fill}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{a.title}</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
            {[kindLabel(a), a.folder, `${a.revisions.length} ${a.revisions.length === 1 ? 'version' : 'versions'}`, dateText(updatedAt(a))].filter(Boolean).join(' · ')}
          </Text>
          {!!row.snippet && <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>{row.snippet}</Text>}
          {unsaved && <Text style={[styles.meta, { color: colors.primary }]} testID="library-unsaved">Unsaved changes</Text>}
        </View>
      </TouchableOpacity>
      {!compact && onMenuArtifact && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`More for ${a.title}`} onPress={() => onMenuArtifact(a)} testID={`library-more-${a.id}`} style={styles.more}>
          <Icon name="more-vertical" size={SIZES.icon.md} color={colors.textSecondary} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  item: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.xs, minHeight: SIZES.touchTarget },
  more: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: SIZES.touchTarget, height: SIZES.touchTarget, borderRadius: RADII.sm },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});
