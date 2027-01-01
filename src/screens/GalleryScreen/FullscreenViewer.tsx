import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Modal,
  ScrollView,
  Clipboard,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import { GeneratedImage } from '../../types';
import { createStyles } from './styles';
import { formatDate } from './useGalleryActions';
import { localFileUri } from '../../utils/resolveDocumentPath';

interface FullscreenViewerProps {
  image: GeneratedImage | null;
  showDetails: boolean;
  onClose: () => void;
  onToggleDetails: () => void;
  onSave: (image: GeneratedImage) => void;
  onDelete: (image: GeneratedImage) => void;
  starred: boolean;
  onStar: (image: GeneratedImage) => void;
  onUsePrompt: (image: GeneratedImage) => void;
  onEdit: (image: GeneratedImage) => void;
}

export const FullscreenViewer: React.FC<FullscreenViewerProps> = ({
  image,
  showDetails,
  onClose,
  onToggleDetails,
  onSave,
  onDelete,
  starred,
  onStar,
  onUsePrompt,
  onEdit,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Modal
      visible={!!image}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.viewerContainer}>
        <TouchableOpacity
          style={styles.viewerBackdrop}
          activeOpacity={1}
          onPress={onClose}
          accessible={false}
         accessibilityLabel={"Image Details"} />
        {image && (
          <View style={styles.viewerContent}>
            {!showDetails && (
              <Image
                source={{ uri: localFileUri(image.imagePath) }}
                style={styles.fullscreenImage}
                resizeMode="contain"
                accessibilityLabel={`Picture: ${image.prompt}`}
              />
            )}
            {showDetails && (
              <View style={styles.detailsSheet}>
                <View style={styles.detailsSheetHeader}>
                  <Text style={styles.detailsSheetTitle}>Image Details</Text>
                  <TouchableOpacity onPress={onToggleDetails} accessibilityRole="button" accessibilityLabel="Close image details" hitSlop={12}>
                    <Text style={styles.detailsSheetClose}>Done</Text>
                  </TouchableOpacity>
                </View>
                <Image
                  source={{ uri: localFileUri(image.imagePath) }}
                  style={styles.detailsPreview}
                  resizeMode="contain"
                  accessibilityLabel={`Picture: ${image.prompt}`}
                />
                <ScrollView style={styles.detailsContent}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>PROMPT</Text>
                    <Text style={styles.detailValue}>{image.prompt}</Text>
                  </View>
                  <View style={styles.detailsMetaRow}>
                    <TouchableOpacity style={styles.detailChip} accessibilityRole="button" accessibilityLabel="Copy the prompt" onPress={() => Clipboard.setString(image.prompt)} testID="gallery-copy-prompt">
                      <Text style={styles.detailChipText}>Copy prompt</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.detailChip} accessibilityRole="button" accessibilityLabel="Use the prompt in a new chat" onPress={() => onUsePrompt(image)} testID="gallery-use-prompt">
                      <Text style={styles.detailChipText}>Use in a new chat</Text>
                    </TouchableOpacity>
                  </View>
                  {image.negativePrompt ? (
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>NEGATIVE</Text>
                      <Text style={styles.detailValue}>{image.negativePrompt}</Text>
                    </View>
                  ) : null}
                  <View style={styles.detailsMetaRow}>
                    {image.steps > 0 && <View style={styles.detailChip}>
                      <Text style={styles.detailChipText}>{image.steps} steps</Text>
                    </View>}
                    <View style={styles.detailChip}>
                      <Text style={styles.detailChipText}>{image.width}x{image.height}</Text>
                    </View>
                    {image.steps > 0 && <View style={styles.detailChip}>
                      <Text style={styles.detailChipText}>Seed: {image.seed}</Text>
                    </View>}
                  </View>
                  <Text style={styles.detailDate}>{formatDate(image.createdAt)}</Text>
                </ScrollView>
              </View>
            )}
            <View style={styles.viewerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Image details"
                accessibilityState={{ expanded: showDetails }}
                style={[styles.viewerButton, showDetails && styles.viewerButtonActive]}
                onPress={onToggleDetails}
              >
                <Icon name="info" size={22} color={showDetails ? colors.primary : colors.text} />
                <Text style={showDetails ? styles.viewerButtonTextPrimary : styles.viewerButtonText}>
                  Info
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.viewerButton} onPress={() => onStar(image)} accessibilityRole="button" accessibilityLabel={starred ? 'Remove star' : 'Star this picture'} accessibilityState={{ selected: starred }} testID="gallery-star">
                <Icon name="star" size={22} color={starred ? colors.primary : colors.text} />
                <Text style={starred ? styles.viewerButtonTextPrimary : styles.viewerButtonText}>{starred ? 'Starred' : 'Star'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.viewerButton} onPress={() => onEdit(image)} accessibilityRole="button" accessibilityLabel="Edit this picture" testID="gallery-edit">
                <Icon name="edit-3" size={22} color={colors.text} />
                <Text style={styles.viewerButtonText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.viewerButton} onPress={() => onSave(image)} accessibilityRole="button" accessibilityLabel="Save this picture">
                <Icon name="download" size={22} color={colors.text} />
                <Text style={styles.viewerButtonText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.viewerButton} onPress={() => onDelete(image)} accessibilityRole="button" accessibilityLabel="Delete this picture">
                <Icon name="trash-2" size={22} color={colors.error} />
                <Text style={styles.viewerButtonTextError}>Delete</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.viewerButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close picture viewer">
                <Icon name="x" size={22} color={colors.text} />
                <Text style={styles.viewerButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};
