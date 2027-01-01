import React from 'react';
import { Image, Modal, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import type { ThemeColors } from '../../theme';
import type { createStyles } from './styles';

/** Full-screen viewer for an image generated or attached in the chat. */
export const ImageViewerModal: React.FC<{
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
  viewerImageUri: string | null;
  onClose: () => void;
  onSave: () => void;
  onEdit: () => void;
}> = ({ styles, colors, viewerImageUri, onClose, onSave, onEdit }) => (
  <Modal visible={!!viewerImageUri} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.imageViewerContainer}>
      <TouchableOpacity style={styles.imageViewerBackdrop} activeOpacity={1} onPress={onClose} accessible={false} />
      {viewerImageUri && (
        <View style={styles.imageViewerContent} accessibilityViewIsModal>
          <Image source={{ uri: viewerImageUri }} style={styles.fullscreenImage} resizeMode="contain" accessibilityLabel="Image preview" accessibilityRole="image" />
          <View style={styles.imageViewerActions}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save image" style={styles.imageViewerButton} onPress={onSave}>
              <Icon name="download" size={24} color={colors.text} />
              <Text style={styles.imageViewerButtonText}>Save</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.imageViewerButton} onPress={onEdit} accessibilityRole="button" accessibilityLabel="Edit image" testID="chat-image-edit">
              <Icon name="edit-2" size={24} color={colors.text} />
              <Text style={styles.imageViewerButtonText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close image" style={styles.imageViewerButton} onPress={onClose}>
              <Icon name="x" size={24} color={colors.text} />
              <Text style={styles.imageViewerButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  </Modal>
);
