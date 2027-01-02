import React, { useEffect, useRef } from 'react';
import { View, Text, Image, TouchableOpacity, FlatList, Platform, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { CustomAlert, hideAlert } from '../../components/CustomAlert';
import { useTheme, useThemedStyles } from '../../theme';
import { GeneratedImage } from '../../types';
import { RootStackParamList } from '../../navigation/types';
import { createStyles, galleryColumns } from './styles';
import { useGalleryActions } from './useGalleryActions';
import { GalleryGridItem } from './GridItem';
import { FullscreenViewer } from './FullscreenViewer';
import { GalleryTools } from './GalleryTools';
import { useGalleryPrefs } from '../../gallery/galleryPrefs';
import { ConnectButton } from '../../connect/ConnectButton';

type GalleryScreenRouteProp = RouteProp<RootStackParamList, 'Gallery'>;

export const GalleryScreen: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute<GalleryScreenRouteProp>();
  const conversationId = route.params?.conversationId;
  const imageId = route.params?.imageId;
  const openedImageRef = useRef<string | undefined>(undefined);

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const columns = galleryColumns(useWindowDimensions().width);

  const {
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
    handleSaveSelected,
    allCount,
    projects,
    favorites,
    handleCancelGeneration,
    closeViewer,
  } = useGalleryActions(conversationId);

  useEffect(() => {
    if (!imageId) { openedImageRef.current = undefined; return; }
    if (openedImageRef.current === imageId) return;
    const found = displayImages.find((img) => img.id === imageId);
    if (found) {
      openedImageRef.current = imageId;
      setSelectedImage(found);
    }
  }, [imageId, displayImages, setSelectedImage]);

  const closeAndClearImage = () => {
    closeViewer();
    const nav = navigation as unknown as { setParams?: (params: Record<string, unknown>) => void };
    if (imageId && typeof nav.setParams === 'function') nav.setParams({ imageId: undefined });
  };

  const screenTitle = conversationId ? 'Chat Images' : 'Gallery';

  const renderGridItem = ({ item, index }: { item: GeneratedImage; index: number }) => (
    <GalleryGridItem
      item={item}
      index={index}
      isSelectMode={isSelectMode}
      isSelected={selectedIds.has(item.id)}
      onPress={() => {
        if (isSelectMode) {
          toggleImageSelection(item.id);
        } else {
          setSelectedImage(item);
        }
      }}
      onLongPress={() => {
        if (!isSelectMode) {
          toggleSelectMode();
          toggleImageSelection(item.id);
        }
      }}
    />
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        {isSelectMode ? (
          <>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Stop selecting" style={styles.closeButton} onPress={toggleSelectMode}>
              <Icon name="x" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.title}>{selectedIds.size} selected</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Select all pictures on screen" style={styles.headerButton} onPress={selectAll}>
              <Text style={styles.headerButtonText}>All</Text>
            </TouchableOpacity>
            {/* iOS saves through the share sheet, one picture at a time. */}
            {Platform.OS !== 'ios' && selectedIds.size > 0 ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save the selected images" style={styles.headerButton} onPress={() => { void handleSaveSelected(); }} testID="gallery-save-selected">
                <Icon name="download" size={20} color={colors.text} />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete the selected images"
              accessibilityState={{ disabled: selectedIds.size === 0 }}
              style={[styles.headerButton, selectedIds.size === 0 && styles.headerButtonDisabled]}
              onPress={handleDeleteSelected}
              disabled={selectedIds.size === 0}
            >
              <Icon
                name="trash-2"
                size={20}
                color={selectedIds.size === 0 ? colors.textMuted : colors.error}
              />
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close gallery" style={styles.closeButton} onPress={() => navigation.goBack()}>
              <Icon name="x" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.title}>{screenTitle}</Text>
            <Text style={styles.countBadge}>{displayImages.length}</Text>
            {displayImages.length > 0 && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Select images" style={styles.headerButton} onPress={toggleSelectMode}>
                <Icon name="check-square" size={20} color={colors.text} />
              </TouchableOpacity>
            )}
            <ConnectButton />
          </>
        )}
      </View>

      {imageGenState.isGenerating && (
        <View style={styles.genBanner}>
          <View style={styles.genBannerRow}>
            {imageGenState.previewPath && (
              <Image
                source={{ uri: imageGenState.previewPath }}
                style={styles.genPreview}
                resizeMode="cover"
              />
            )}
            <View style={styles.genBannerInfo}>
              <Text style={styles.genBannerTitle} numberOfLines={1}>
                {imageGenState.previewPath ? 'Refining…' : 'Generating…'}
              </Text>
              <Text style={styles.genBannerPrompt} numberOfLines={1}>
                {imageGenState.prompt}
              </Text>
              {imageGenState.progress && (
                <View style={styles.genProgressBar}>
                  <View
                    style={[
                      styles.genProgressFill,
                      { width: `${(imageGenState.progress.step / imageGenState.progress.totalSteps) * 100}%` },
                    ]}
                  />
                </View>
              )}
            </View>
            {imageGenState.progress && (
              <Text style={styles.genSteps}>
                {imageGenState.progress.step}/{imageGenState.progress.totalSteps}
              </Text>
            )}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel the image" style={styles.genCancelButton} onPress={handleCancelGeneration}>
              <Icon name="x" size={16} color={colors.error} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Not while selecting: narrowing the list then would leave pictures selected that are off screen. */}
      {allCount > 1 && !isSelectMode ? <GalleryTools projects={projects} /> : null}

      {displayImages.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Icon name="image" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>
            {allCount ? 'No pictures match' : conversationId ? 'No images in this chat' : 'No generated images yet'}
          </Text>
          <Text style={styles.emptyText}>{allCount ? 'Clear the search or the filters to see the rest.' : 'Generate images from any chat conversation.'}</Text>
        </View>
      ) : (
        <FlatList
          data={displayImages}
          renderItem={renderGridItem}
          keyExtractor={(item) => item.id}
          key={columns}
          numColumns={columns}
          contentContainerStyle={styles.gridContainer}
          columnWrapperStyle={styles.gridRow}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS !== 'android'}
        />
      )}

      <FullscreenViewer
        image={selectedImage}
        showDetails={showDetails}
        onClose={closeAndClearImage}
        onToggleDetails={() => setShowDetails(prev => !prev)}
        onSave={handleSaveImage}
        onDelete={handleDelete}
        starred={!!selectedImage && favorites.includes(selectedImage.id)}
        onStar={(image) => useGalleryPrefs.getState().toggleFavorite(image.id)}
        onEdit={(image) => {
          closeViewer();
          (navigation as unknown as { navigate: (route: string, params: object) => void }).navigate('PhotoEditor', { imagePath: image.imagePath });
        }}
        onUsePrompt={(image) => {
          closeViewer();
          (navigation as unknown as { navigate: (route: string, params: object) => void }).navigate('Chat', { starter: `Draw ${image.prompt}` });
        }}
      />
      <CustomAlert
        visible={alertState.visible}
        title={alertState.title}
        message={alertState.message}
        buttons={alertState.buttons}
        onClose={() => setAlertState(hideAlert())}
      />
    </SafeAreaView>
  );
};
