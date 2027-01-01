import React, { useEffect } from 'react';
import { View, Text, TextInput, ActivityIndicator, TouchableOpacity, ScrollView, InteractionManager } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import MaterialIcon from 'react-native-vector-icons/MaterialIcons';
import { AttachStep, useSpotlightTour } from 'react-native-spotlight-tour';
import { ModelCard } from '../../components';
import { consumePendingSpotlight } from '../../components/onboarding/spotlightState';
import { useTheme, useThemedStyles } from '../../theme';
import { HFImageModel, getVariantLabel } from '../../services/huggingFaceModelBrowser';
import { ImageModelRecommendation } from '../../types';
import { useDownloadStore, isActiveStatus, isQueuedStatus, isDownloadingStatus } from '../../stores/downloadStore';
import { makeImageModelKey } from '../../utils/modelKey';
import { imageBackendLabel } from '../../utils/imageBackend';
import { createStyles } from './styles';
import { TileGrid } from '../../components/TileGrid';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { useWideLayout } from '../../hooks/useWideLayout';
import { ModelsScreenViewModel } from './useModelsScreen';
import { ImageFilterBar } from './ImageFilterBar';
import { BackendFilter, ImageFilterDimension } from './types';
import { formatBytes, getImageModelCompatibility, hfModelToDescriptor } from './utils';
import { ModelSourcePanel } from '../../components/models/ModelSourcePanel';
import { imageModelSource } from '../../models/browserDownload';

type Props = Pick<ModelsScreenViewModel,
  | 'imageSearchQuery' | 'setImageSearchQuery'
  | 'hfModelsLoading' | 'hfModelsError'
  | 'filteredHFModels' | 'availableHFModels'
  | 'backendFilter' | 'setBackendFilter'
  | 'styleFilter' | 'setStyleFilter'
  | 'sdVersionFilter' | 'setSdVersionFilter'
  | 'imageFilterExpanded' | 'setImageFilterExpanded'
  | 'imageFiltersVisible' | 'setImageFiltersVisible'
  | 'hasActiveImageFilters'
  | 'showRecommendedOnly' | 'setShowRecommendedOnly'
  | 'showRecHint' | 'setShowRecHint'
  | 'imageRec' | 'ramGB' | 'imageRecommendation'
  | 'handleDownloadImageModel' | 'handleCancelImageDownload' | 'loadHFModels'
  | 'clearImageFilters' | 'setUserChangedBackendFilter'
  | 'isRecommendedModel'
>;

interface ImageModelCardProps {
  model: HFImageModel & { _coreml?: boolean; _coremlFiles?: any[] };
  index: number;
  imageRec: ImageModelRecommendation | null;
  isRecommendedModel: (model: HFImageModel) => boolean;
  handleDownloadImageModel: Props['handleDownloadImageModel'];
  handleCancelImageDownload: Props['handleCancelImageDownload'];
}

export const ImageModelCardItem: React.FC<ImageModelCardProps> = ({
  model, index, imageRec,
  isRecommendedModel, handleDownloadImageModel, handleCancelImageDownload,
}) => {
  const styles = useThemedStyles(createStyles);
  const recommended = isRecommendedModel(model);
  const { isCompatible, incompatibleReason } = getImageModelCompatibility(model, imageRec);
  // Single source of truth: live download status read from useDownloadStore
  // via the stable image:<id> modelKey. Replaces drilled imageModelDownloading
  // and imageModelProgress props.
  const entry = useDownloadStore(s => s.downloads[makeImageModelKey(model.id)]);
  // Classify with the SAME shared predicate the Download Manager uses (isActiveStatus).
  // The old `status !== 'completed' && status !== 'cancelled'` bucketed a *failed* row
  // as "downloading", so a kill-orphaned download showed a fake "downloading 0%" here
  // while the Download Manager (correctly) showed it failed → Retry/Remove. One rule,
  // one source of truth: a failed/interrupted row is NOT active, so the card offers a
  // fresh download (which routes through retryEntry) instead of lying about progress.
  // Active = queued OR transferring (gates the download/cancel affordance). Split
  // queued vs downloading via the shared classifier so a queued image renders the
  // clock — same rule as every other tab, no per-surface re-derivation.
  const isActive = !!entry && isActiveStatus(entry.status);
  const isQueued = !!entry && isQueuedStatus(entry.status);
  const isDownloading = !!entry && isDownloadingStatus(entry.status);
  const progressValue = entry?.progress ?? 0;
  const authorLabel = model._coreml ? 'Core ML' : imageBackendLabel(model.backend);
  const variantSuffix = model.variant ? ` \u00B7 ${getVariantLabel(model.variant)}` : '';
  return (
    <View>
      {recommended && (
        <View style={styles.recommendedBadge}>
          <Text style={styles.recommendedBadgeText}>RECOMMENDED</Text>
        </View>
      )}
      <ModelCard
        compact
        model={{
          id: model.id,
          name: model.displayName,
          author: authorLabel,
          description: `${formatBytes(model.size)}${variantSuffix}`,
        }}
        isDownloading={isDownloading}
        isQueued={isQueued}
        downloadProgress={progressValue}
        downloadBytes={entry ? { downloaded: Math.round(progressValue * model.size), total: model.size } : undefined}
        isCompatible={isCompatible}
        incompatibleReason={incompatibleReason}
        testID={`image-model-card-${index}`}
        onDownload={isActive ? undefined : () => handleDownloadImageModel(hfModelToDescriptor(model))}
        onCancel={isActive ? () => handleCancelImageDownload(model.id) : undefined}
      />
      <View style={styles.sourcePanels}>
        <ModelSourcePanel source={imageModelSource(model as any)} testID={`image-model-source-${index}`} compact />
      </View>
    </View>
  );
};

function shouldShowEmptyMessage({ loading, error, filtered, available }: { loading: boolean; error: string | null; filtered: any[]; available: any[] }): boolean {
  return !loading && !error && filtered.length === 0 && available.length > 0;
}

interface ScrollContentProps {
  showRecHint: boolean;
  showRecommendedOnly: boolean;
  setShowRecHint: (v: boolean) => void;
  imageRec: ImageModelRecommendation | null;
  ramGB: number;
  imageRecommendation: string;
  imageFiltersVisible: boolean;
  backendFilter: BackendFilter;
  setBackendFilter: (f: BackendFilter) => void;
  styleFilter: string;
  setStyleFilter: (f: string) => void;
  sdVersionFilter: string;
  setSdVersionFilter: (f: string) => void;
  imageFilterExpanded: ImageFilterDimension;
  setImageFilterExpanded: (d: ImageFilterDimension | ((prev: ImageFilterDimension) => ImageFilterDimension)) => void;
  hasActiveImageFilters: boolean;
  clearImageFilters: () => void;
  setUserChangedBackendFilter: (v: boolean) => void;
  hfModelsLoading: boolean;
  hfModelsError: string | null;
  loadHFModels: (forceRefresh?: boolean) => void;
  filteredHFModels: (HFImageModel & { _coreml?: boolean; _coremlFiles?: any[] })[];
  availableHFModels: HFImageModel[];
  isRecommendedModel: (model: HFImageModel) => boolean;
  handleDownloadImageModel: Props['handleDownloadImageModel'];
  handleCancelImageDownload: Props['handleCancelImageDownload'];
  imageSearchQuery: string;
}

const ImageModelsScrollContent: React.FC<ScrollContentProps> = ({
  showRecHint, showRecommendedOnly, setShowRecHint,
  imageRec, ramGB, imageRecommendation,
  imageFiltersVisible, backendFilter, setBackendFilter,
  styleFilter, setStyleFilter, sdVersionFilter, setSdVersionFilter,
  imageFilterExpanded, setImageFilterExpanded,
  hasActiveImageFilters, clearImageFilters, setUserChangedBackendFilter,
  hfModelsLoading, hfModelsError, loadHFModels,
  filteredHFModels, availableHFModels,
  isRecommendedModel, handleDownloadImageModel, handleCancelImageDownload,
  imageSearchQuery,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { goTo } = useSpotlightTour();
  const { isWide } = useWideLayout();

  // Consume pending spotlight from the onboarding flow (queued when user taps "Try image generation")
  useEffect(() => {
    if (!hfModelsLoading && filteredHFModels.length > 0) {
      const pending = consumePendingSpotlight();
      if (pending !== null) {
        const task = InteractionManager.runAfterInteractions(() => goTo(pending));
        return () => task.cancel();
      }
    }
  }, [hfModelsLoading, filteredHFModels.length, goTo]);
  const noCatalog = !hfModelsLoading && !hfModelsError && availableHFModels.length === 0;
  let emptyMessage: string;
  let emptyBody: string;
  if (imageSearchQuery.trim()) {
    emptyMessage = 'No models match your search';
    emptyBody = 'Type a different name in the search box.';
  } else if (hasActiveImageFilters) {
    emptyMessage = 'No models match your filters';
    emptyBody = 'Clear or change the filters above.';
  } else if (noCatalog) {
    emptyMessage = 'No image models found';
    emptyBody = 'Check your connection, then try again.';
  } else {
    emptyMessage = 'All available models are downloaded';
    emptyBody = 'Every image model for this device is ready to use.';
  }
  const showEmpty = noCatalog || shouldShowEmptyMessage({
    loading: hfModelsLoading, error: hfModelsError, filtered: filteredHFModels, available: availableHFModels,
  });

  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <View style={styles.imageModelsList}>
        {showRecHint && showRecommendedOnly && (
          <TouchableOpacity style={styles.recHint} onPress={() => setShowRecHint(false)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Dismiss recommended models hint">
            <Icon name="info" size={11} color={colors.primary} />
            <Text style={styles.recHintText}>
              Showing recommended models only. Tap <Icon name="star" size={11} color={colors.primary} /> to see all.
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.deviceBanner}>
          <Text style={styles.deviceBannerText}>{Math.round(ramGB)}GB RAM - {imageRecommendation}</Text>
          {imageRec?.warning && (
            <Text style={[styles.deviceBannerText, styles.deviceBannerWarning]}>{imageRec.warning}</Text>
          )}
        </View>

        {imageFiltersVisible && (
          <ImageFilterBar
            backendFilter={backendFilter}
            setBackendFilter={setBackendFilter}
            styleFilter={styleFilter}
            setStyleFilter={setStyleFilter}
            sdVersionFilter={sdVersionFilter}
            setSdVersionFilter={setSdVersionFilter}
            imageFilterExpanded={imageFilterExpanded}
            setImageFilterExpanded={setImageFilterExpanded}
            hasActiveImageFilters={hasActiveImageFilters}
            clearImageFilters={clearImageFilters}
            setUserChangedBackendFilter={setUserChangedBackendFilter}
          />
        )}

        {hfModelsLoading && (
          <View style={styles.hfLoadingContainer}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Loading models...</Text>
          </View>
        )}

        {hfModelsError && !hfModelsLoading && (
          <ErrorState message={hfModelsError} retry={{ label: 'Retry', onPress: () => loadHFModels(true) }} />
        )}

        {!hfModelsLoading && !hfModelsError && (
          <TileGrid wide={isWide}>{filteredHFModels.map(
          (model, index) => {
            const card = (
              <ImageModelCardItem
                key={model.id}
                model={model}
                index={index}
                imageRec={imageRec}
                isRecommendedModel={isRecommendedModel}
                handleDownloadImageModel={handleDownloadImageModel}
                handleCancelImageDownload={handleCancelImageDownload}
              />
            );
            // Spotlight the first image model card for the onboarding flow
            if (index === 0) {
              return <AttachStep key={model.id} index={17} fill>{card}</AttachStep>;
            }
            return card;
          }
        )}</TileGrid>
        )}

        {showEmpty && (
          <EmptyState
            icon="image"
            title={emptyMessage}
            body={emptyBody}
            action={noCatalog && !imageSearchQuery.trim() && !hasActiveImageFilters
              ? { label: 'Try again', onPress: () => loadHFModels(true) }
              : undefined}
          />
        )}
      </View>
    </ScrollView>
  );
};

export const ImageModelsTab: React.FC<Props> = ({
  imageSearchQuery, setImageSearchQuery,
  hfModelsLoading, hfModelsError,
  filteredHFModels, availableHFModels,
  backendFilter, setBackendFilter,
  styleFilter, setStyleFilter,
  sdVersionFilter, setSdVersionFilter,
  imageFilterExpanded, setImageFilterExpanded,
  imageFiltersVisible, setImageFiltersVisible,
  hasActiveImageFilters,
  showRecommendedOnly, setShowRecommendedOnly,
  showRecHint, setShowRecHint,
  imageRec, ramGB, imageRecommendation,
  handleDownloadImageModel, handleCancelImageDownload, loadHFModels,
  clearImageFilters, setUserChangedBackendFilter,
  isRecommendedModel,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.imageTabContent}>
      <View style={styles.imageModelsSection}>
        <View style={[styles.searchContainer, styles.searchContainerNoPadding]}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search models…"
            placeholderTextColor={colors.textMuted}
            value={imageSearchQuery}
            onChangeText={setImageSearchQuery}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search image models"
          />
          <TouchableOpacity
            style={[styles.recToggle, showRecommendedOnly && styles.recToggleActive]}
            onPress={() => {
              setShowRecHint(false);
              setShowRecommendedOnly(v => { if (v) { setBackendFilter('all'); } return !v; });
            }}
            accessibilityRole="switch"
            accessibilityLabel="Show recommended models only"
            accessibilityState={{ checked: showRecommendedOnly }}
            testID="rec-toggle"
          >
            <MaterialIcon name={showRecommendedOnly ? 'star' : 'star-border'} size={16} color={showRecommendedOnly ? colors.primary : colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Image model filters"
            accessibilityRole="button"
            accessibilityState={{ expanded: imageFiltersVisible }}
            style={[styles.filterToggle, (imageFiltersVisible || hasActiveImageFilters) && styles.filterToggleActive]}
            onPress={() => setImageFiltersVisible(v => !v)}
          >
            <Icon name="sliders" size={14} color={(imageFiltersVisible || hasActiveImageFilters) ? colors.primary : colors.textMuted} />
            {hasActiveImageFilters && <View style={styles.filterDot} />}
          </TouchableOpacity>
        </View>
      </View>

      <ImageModelsScrollContent
        showRecHint={showRecHint}
        showRecommendedOnly={showRecommendedOnly}
        setShowRecHint={setShowRecHint}
        imageRec={imageRec}
        ramGB={ramGB}
        imageRecommendation={imageRecommendation}
        imageFiltersVisible={imageFiltersVisible}
        backendFilter={backendFilter}
        setBackendFilter={setBackendFilter}
        styleFilter={styleFilter}
        setStyleFilter={setStyleFilter}
        sdVersionFilter={sdVersionFilter}
        setSdVersionFilter={setSdVersionFilter}
        imageFilterExpanded={imageFilterExpanded}
        setImageFilterExpanded={setImageFilterExpanded}
        hasActiveImageFilters={hasActiveImageFilters}
        clearImageFilters={clearImageFilters}
        setUserChangedBackendFilter={setUserChangedBackendFilter}
        hfModelsLoading={hfModelsLoading}
        hfModelsError={hfModelsError}
        loadHFModels={loadHFModels}
        filteredHFModels={filteredHFModels as (HFImageModel & { _coreml?: boolean; _coremlFiles?: any[] })[]}
        availableHFModels={availableHFModels}
        isRecommendedModel={isRecommendedModel}
        handleDownloadImageModel={handleDownloadImageModel}
        handleCancelImageDownload={handleCancelImageDownload}
        imageSearchQuery={imageSearchQuery}
      />
    </View>
  );
};
