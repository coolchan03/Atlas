import { logIgnored } from '../../utils/logIgnored';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { shareItem } from '../../utils/shareItem';
import { Platform, PermissionsAndroid } from 'react-native';
import RNFS from 'react-native-fs';
import { showAlert, hideAlert, AlertState, initialAlertState } from '../../components/CustomAlert';
import { useAppStore, useChatStore } from '../../stores';
import { galleryImages } from '../../stores/appStore';
import { imageGenerationService, onnxImageGeneratorService } from '../../services';
import type { ImageGenerationState } from '../../services';
import { GeneratedImage } from '../../types';
import { resolveDocumentPath } from '../../utils/resolveDocumentPath';
import { deleteGalleryFile, missingImageIds } from '../../services/galleryStorage';
import { isChatUnlocked } from '../../stores/encryptedChatStorage';

export const formatDate = (dateStr: string): string => {
  const ts = Number(dateStr);
  const date = Number.isNaN(ts) ? new Date(dateStr) : new Date(ts);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const useGalleryActions = (conversationId: string | undefined) => {
  const { generatedImages, hiddenImages, removeGeneratedImage } = useAppStore();
  const conversations = useChatStore(s => s.conversations);

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedImage, setSelectedImage] = useState<GeneratedImage | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [imageGenState, setImageGenState] = useState<ImageGenerationState>(
    imageGenerationService.getState()
  );

  useEffect(() => {
    return imageGenerationService.subscribe((state) => {
      setImageGenState(state);
    });
  }, []);

  useEffect(() => {
    const syncFromDisk = async () => {
      try {
        // Entries whose file has gone (cleared storage, deleted outside the app) are dropped first.
        for (const id of await missingImageIds(useAppStore.getState().generatedImages)) removeGeneratedImage(id);
        const diskImages = await onnxImageGeneratorService.getGeneratedImages();
        if (diskImages.length > 0) {
          const { generatedImages: storeImages, hiddenImages: hidden, addGeneratedImage } = useAppStore.getState();
          // Pictures from private or locked chats are never listed from disk either.
          const existingIds = new Set([...storeImages.map(img => img.id), ...(hidden ?? []).map(h => h.id)]);
          for (const img of diskImages) {
            if (!existingIds.has(img.id)) {
              addGeneratedImage(img);
            }
          }
        }
      } catch (skippedError) { /* Silently fail */ logIgnored('useGalleryActions.ts line 58')(skippedError); }
    };
    syncFromDisk();
  }, [removeGeneratedImage]);

  const chatImageIds = useMemo(() => {
    if (!conversationId) return null;
    const convo = conversations.find(c => c.id === conversationId);
    if (!convo) return new Set<string>();
    const ids = new Set<string>();
    for (const msg of convo.messages) {
      if (msg.attachments) {
        for (const att of msg.attachments) {
          if (att.type === 'image') ids.add(att.id);
        }
      }
    }
    return ids;
  }, [conversationId, conversations]);

  const displayImages = useMemo(() => {
    if (!conversationId) return galleryImages(generatedImages, hiddenImages);
    // A PIN-locked chat shows nothing until it has been unlocked, however this screen was reached.
    if (conversations.find((c) => c.id === conversationId)?.pinVerifier && !isChatUnlocked(conversationId)) return [];
    return generatedImages.filter(
      img => img.conversationId === conversationId || (chatImageIds && chatImageIds.has(img.id))
    );
  }, [generatedImages, hiddenImages, conversationId, chatImageIds, conversations]);

  const handleDelete = useCallback((image: GeneratedImage) => {
    const doDelete = async () => {
      setAlertState(hideAlert());
      if (!await deleteGalleryFile(image)) {
        setAlertState(showAlert('Not deleted', 'The image file could not be removed. It is still in the gallery, so you can try again.'));
        return;
      }
      removeGeneratedImage(image.id);
      if (selectedImage?.id === image.id) setSelectedImage(null);
    };
    setAlertState(showAlert(
      'Delete Image',
      'Are you sure you want to delete this image?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => { doDelete(); },
        },
      ]
    ));
  }, [selectedImage, removeGeneratedImage]);

  const toggleSelectMode = useCallback(() => {
    setIsSelectMode(prev => {
      if (prev) setSelectedIds(new Set());
      return !prev;
    });
  }, []);

  const toggleImageSelection = useCallback((imageId: string) => {
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(imageId)) {
        newSet.delete(imageId);
      } else {
        newSet.add(imageId);
      }
      return newSet;
    });
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    setAlertState(showAlert(
      'Delete Images',
      `Are you sure you want to delete ${count} image${count > 1 ? 's' : ''}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            const doDeleteSelected = async () => {
              setAlertState(hideAlert());
              const failed = new Set<string>();
              for (const imageId of selectedIds) {
                const image = displayImages.find((img) => img.id === imageId) ?? { id: imageId, imagePath: '' };
                if (await deleteGalleryFile(image)) removeGeneratedImage(imageId); else failed.add(imageId);
              }
              // What could not be deleted stays selected, ready for another try.
              setSelectedIds(failed);
              setIsSelectMode(failed.size > 0);
              if (failed.size) setAlertState(showAlert('Some were not deleted', `Deleted ${selectedIds.size - failed.size} of ${selectedIds.size}. The rest are still selected.`));
            };
            doDeleteSelected();
          },
        },
      ]
    ));
  }, [selectedIds, displayImages, removeGeneratedImage]);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(displayImages.map(img => img.id)));
  }, [displayImages]);

  const handleSaveImage = useCallback(async (image: GeneratedImage) => {
    try {
      // Re-base the stored path onto the current app container (iOS changes it on reinstall).
      const sourcePath = resolveDocumentPath(image.imagePath);
      if (Platform.OS === 'ios') {
        await shareItem({ file: sourcePath });
        return;
      }
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
        {
          title: 'Storage Permission',
          message: 'App needs access to save images',
          buttonNeutral: 'Ask Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );
      const picturesDir = `${RNFS.ExternalStorageDirectoryPath}/Pictures/OffgridMobile`;
      if (!(await RNFS.exists(picturesDir))) {
        await RNFS.mkdir(picturesDir);
      }
      const timestamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
      const fileName = `generated_${timestamp}.png`;
      await RNFS.copyFile(sourcePath, `${picturesDir}/${fileName}`);
      setAlertState(showAlert('Image Saved', `Saved to Pictures/OffgridMobile/${fileName}`));
    } catch (error: any) {
      setAlertState(showAlert('Error', `Failed to save image: ${error?.message || 'Unknown error'}`));
    }
  }, []);

  const handleCancelGeneration = useCallback(() => {
    imageGenerationService.cancelGeneration().catch(logIgnored('imageGenerationService.cancelGeneration()'));
  }, []);

  const closeViewer = useCallback(() => {
    setSelectedImage(null);
    setShowDetails(false);
  }, []);

  return {
    isSelectMode,
    selectedIds,
    selectedImage,
    setSelectedImage,
    showDetails,
    setShowDetails,
    alertState,
    setAlertState,
    imageGenState,
    displayImages,
    handleDelete,
    toggleSelectMode,
    toggleImageSelection,
    handleDeleteSelected,
    selectAll,
    handleSaveImage,
    handleCancelGeneration,
    closeViewer,
  };
};
