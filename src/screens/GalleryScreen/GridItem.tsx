import React from 'react';
import { View, Image, TouchableOpacity, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AnimatedEntry } from '../../components/AnimatedEntry';
import { useThemedStyles } from '../../theme';
import { GeneratedImage } from '../../types';
import { createStyles, galleryCell, galleryColumns } from './styles';
import { ON_COLOR } from '../../design/hues';
import { localFileUri } from '../../utils/resolveDocumentPath';

interface GalleryGridItemProps {
  item: GeneratedImage;
  index: number;
  isSelectMode: boolean;
  isSelected: boolean;
  onPress: () => void;
  onLongPress: () => void;
}

export const GalleryGridItem: React.FC<GalleryGridItemProps> = ({
  item,
  index,
  isSelectMode,
  isSelected,
  onPress,
  onLongPress,
}) => {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const size = galleryCell(width, galleryColumns(width));

  return (
    <AnimatedEntry index={index} staggerMs={40} maxItems={15}>
      <TouchableOpacity
        style={[styles.gridItem, { width: size, height: size }]}
        onPress={onPress}
        onLongPress={onLongPress}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`Picture: ${String(item.prompt ?? '').slice(0, 60)}`}
        accessibilityHint={isSelectMode ? 'Double tap to select or deselect' : 'Double tap to open. Long press to select.'}
        accessibilityState={{ selected: isSelected }}
        testID={`gallery-item-${index}`}
      >
        <Image
          source={{ uri: localFileUri(item.imagePath) }}
          style={styles.gridImage}
        />
        {isSelectMode && (
          <View style={[styles.selectionOverlay, isSelected && styles.selectionOverlaySelected]}>
            <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
              {isSelected && <Icon name="check" size={14} color={ON_COLOR} />}
            </View>
          </View>
        )}
      </TouchableOpacity>
    </AnimatedEntry>
  );
};
