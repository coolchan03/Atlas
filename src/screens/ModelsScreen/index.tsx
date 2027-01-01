import { useInWideFrame } from '../../components/WideFrameContext';
import { useLayoutClass } from '../../hooks/useLayoutClass';
import React, { useCallback, useRef } from 'react';
import { OfflineNote } from '../../components/OfflineNote';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { MainTabParamList } from '../../navigation/types';
import Icon from 'react-native-vector-icons/Feather';
import { AttachStep } from 'react-native-spotlight-tour';
import { CustomAlert, hideAlert, showAlert } from '../../components/CustomAlert';
import { RECOMMENDED_MODELS, SPACING } from '../../constants';
import { useTheme, useThemedStyles } from '../../theme';
import { useModelsScreen } from './useModelsScreen';
import { createStyles } from './styles';
import { initialFilterState } from './constants';
import { TextModelsTab } from './TextModelsTab';
import { MyModelsScreen } from '../MyModelsScreen';
import { ImageModelsTab } from './ImageModelsTab';
import { MissingFeatureForTab } from '../../components/MissingFeatureNote';
import { TranscriptionModelsTab } from './TranscriptionModelsTab';
import { useSlot, SLOTS } from '../../bootstrap/slotRegistry';
import { useShellNav } from '../../design/useShellNav';
import { tabTopEdges } from '../../phone/tabTopEdges';
import { PendingBrowserImports } from '../../components/models/PendingBrowserImports';
import { ConnectButton } from '../../connect/ConnectButton';
const uiStyles = StyleSheet.create({
  downloadManagerRow: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', marginRight: SPACING.sm },
  myModelsTitle: { marginLeft: 6, fontWeight: '400' },
});


// eslint-disable-next-line complexity -- the screen renders the header, tabs and model detail.
export const ModelsScreen: React.FC = () => {
  const inWideFrame = useInWideFrame();
  const { colors } = useTheme();
  const shell = useShellNav();
  const styles = useThemedStyles(createStyles);
  const vm = useModelsScreen();
  // The voice feature fills this slot with the real voice-models panel (engine + downloads).
  // The Voice tab always renders; with the slot empty it shows nothing.
  const VoiceModelsPanel = useSlot(SLOTS.modelsScreenVoiceTab);
  const route = useRoute<RouteProp<MainTabParamList, 'ModelsTab'>>();
  const navigation = useNavigation<any>();

  // Reset to model list view when tab loses focus (e.g. user switches away)
  // vm.setSelectedModel / vm.setModelFiles are useState setters — stable across renders.
  // Do NOT use [vm] as dependency — vm is a new object every render, which would
  // cause the cleanup to fire on every re-render and immediately undo model selection.
  const didAutoSelect = useRef(false);
  useFocusEffect(
    useCallback(() => {
      const { initialTab, repairModelId, initialSearchQuery } = route.params ?? {};
      if (initialTab) vm.setActiveTab(initialTab as Parameters<typeof vm.setActiveTab>[0]);
      // Deep-link from the chat "get an accelerated model" banner: land on the Text
      // tab with the HF search prefilled (the debounced search in useTextModels fires
      // on the query change). Guarded so it seeds once per navigation.
      if (initialSearchQuery && !didAutoSelect.current) {
        didAutoSelect.current = true;
        vm.setActiveTab('text');
        vm.setSearchQuery(initialSearchQuery);
      }
      // Used once: tab params stay on the route, and would send the person back to this tab and
      // search every time they return to Models.
      if (initialTab || repairModelId || initialSearchQuery) {
        navigation.setParams({ initialTab: undefined, repairModelId: undefined, initialSearchQuery: undefined });
      }
      if (repairModelId && !didAutoSelect.current) {
        didAutoSelect.current = true;
        const match = RECOMMENDED_MODELS.find(m => m.id === repairModelId);
        if (match) vm.handleSelectModel({ id: match.id, name: match.name, author: match.id.split('/')[0], description: match.description, modelType: match.type, paramCount: match.params, minRamGB: match.minRam, downloads: 0, likes: 0, tags: [], lastModified: '', files: [] });
      }
      return () => {
        didAutoSelect.current = false;
        vm.setSelectedModel(null);
        vm.setModelFiles([]);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route.params?.initialTab, route.params?.repairModelId, route.params?.initialSearchQuery]),
  );

  const { twoPane } = useLayoutClass();
  const isShowingDetail = vm.activeTab === 'text' && vm.selectedModel !== null && !twoPane;

  return (
    <SafeAreaView style={styles.container} edges={tabTopEdges(shell.kind)} testID="models-screen">
      <OfflineNote what="downloading models" />
      <PendingBrowserImports onImported={(message) => vm.setAlertState(showAlert('Imported', message))} />
      {/* Collapse header/import/tabs when showing model detail - detail has its own header.
           Use height:0 + overflow:hidden instead of unmounting so AttachStep components
           stay registered with the SpotlightTourProvider (prevents broken spotlight overlays). */}
      <View style={isShowingDetail ? collapsedStyle.hidden : undefined}>
        {/* Header */}
        <View style={styles.header}>
          {!inWideFrame && <Text style={styles.title} accessibilityRole="header">Models</Text>}
          <TouchableOpacity
            style={[styles.downloadManagerButton, uiStyles.downloadManagerRow]}
            onPress={() => vm.setActiveTab('installed')}
            testID="my-models"
            accessibilityRole="button"
            accessibilityState={{ selected: vm.activeTab === 'installed' }}
            accessibilityLabel="My models: installed models, load, delete, move to SD card, add vision file"
          >
            <Icon name="hard-drive" size={18} color={colors.text} />
            <Text style={[{ color: colors.text }, uiStyles.myModelsTitle]}>My models</Text>
          </TouchableOpacity>
          <AttachStep index={10}>
            <TouchableOpacity
              style={styles.downloadManagerButton}
              onPress={() => vm.navigation.navigate('DownloadManager')}
              testID="downloads-icon"
              accessibilityRole="button"
              accessibilityLabel={vm.downloadBadgeCount > 0 ? `Downloads, ${vm.downloadBadgeCount} active` : 'Downloads'}
            >
              <Icon name="download" size={20} color={colors.text} />
              {vm.downloadBadgeCount > 0 && (
                <View style={styles.downloadBadge}>
                  <Text testID="downloads-badge-count" style={styles.downloadBadgeText}>{vm.downloadBadgeCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </AttachStep>
          <ConnectButton />
        </View>

        {/* Import Local File (the Installed tab has its own import and file tools). */}
        {vm.activeTab !== 'installed' && (<View>
          {vm.isImporting && vm.importProgress ? (
            <View style={styles.importProgressCard}>
              <View style={styles.importProgressHeader}>
                <Icon name="file" size={18} color={colors.primary} />
                <Text style={styles.importProgressText} numberOfLines={1}>
                  Importing {vm.importProgress.fileName}
                </Text>
              </View>
              <View style={styles.imageProgressBar}>
                <View style={[styles.imageProgressFill, { width: `${Math.round(vm.importProgress.fraction * 100)}%` }]} />
              </View>
              <Text style={styles.importProgressPercent}>
                {Math.round(vm.importProgress.fraction * 100)}%
              </Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.importButton} onPress={vm.handleImportLocalModel} testID="import-local-model" disabled={vm.isImporting}
              accessibilityRole="button" accessibilityState={{ disabled: vm.isImporting }} accessibilityLabel={"Import Local File"} >
              <Icon name="folder-plus" size={20} color={colors.primary} />
              <Text style={styles.importButtonText}>Import Local File</Text>
            </TouchableOpacity>
          )}
        </View>)}

        {/* Tab Bar (horizontally scrollable - five tabs don't fit on a phone) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBar}
        >
          <TouchableOpacity
            testID="installed-models-tab"
            style={styles.tabItem}
            accessibilityRole="tab"
            accessibilityLabel="Installed models and my models"
            accessibilityState={{ selected: vm.activeTab === 'installed' }}
            onPress={() => vm.setActiveTab('installed')}
          >
            <Text style={[styles.tabText, vm.activeTab === 'installed' && styles.tabTextActive]}>Installed</Text>
            {vm.activeTab === 'installed' && <View style={styles.tabIndicator} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.tabItem}
            accessibilityRole="tab"
            accessibilityState={{ selected: vm.activeTab === 'text' }}
            onPress={() => {
              vm.setActiveTab('text');
              vm.setFilterState(initialFilterState);
              vm.setTextFiltersVisible(false);
              vm.setImageFiltersVisible(false);
            }}
           accessibilityLabel={"Text Models"} >
            <Text style={[styles.tabText, vm.activeTab === 'text' && styles.tabTextActive]}>Text Models</Text>
            {vm.activeTab === 'text' && <View style={styles.tabIndicator} />}
          </TouchableOpacity>
          <AttachStep index={4}>
            <TouchableOpacity
              style={styles.tabItem}
              accessibilityRole="tab"
              accessibilityState={{ selected: vm.activeTab === 'image' }}
              onPress={() => {
                vm.setActiveTab('image');
                vm.setFilterState(initialFilterState);
                vm.setTextFiltersVisible(false);
                vm.setImageFiltersVisible(false);
              }}
             accessibilityLabel={"Image Models"} >
              <Text style={[styles.tabText, vm.activeTab === 'image' && styles.tabTextActive]}>Image Models</Text>
              {vm.activeTab === 'image' && <View style={styles.tabIndicator} />}
            </TouchableOpacity>
          </AttachStep>
          <TouchableOpacity
            style={styles.tabItem}
            testID="voice-models-tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: vm.activeTab === 'voice' }}
            onPress={() => {
              vm.setActiveTab('voice');
              vm.setFilterState(initialFilterState);
              vm.setTextFiltersVisible(false);
              vm.setImageFiltersVisible(false);
            }}
           accessibilityLabel={"Voice Models"} >
            <Text style={[styles.tabText, vm.activeTab === 'voice' && styles.tabTextActive]}>Voice Models</Text>
            {vm.activeTab === 'voice' && <View style={styles.tabIndicator} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.tabItem}
            testID="transcription-models-tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: vm.activeTab === 'transcription' }}
            onPress={() => {
              vm.setActiveTab('transcription');
              vm.setFilterState(initialFilterState);
              vm.setTextFiltersVisible(false);
              vm.setImageFiltersVisible(false);
            }}
           accessibilityLabel={"Transcription Models"} >
            <Text style={[styles.tabText, vm.activeTab === 'transcription' && styles.tabTextActive]}>Transcription Models</Text>
            {vm.activeTab === 'transcription' && <View style={styles.tabIndicator} />}
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* A feature this version of Atlas was built without is said to be missing at the top of the tab that offers it. */}
      <MissingFeatureForTab tab={vm.activeTab} />

      {/* Text Models Tab */}
      {vm.activeTab === 'text' && (
        <TextModelsTab
          searchQuery={vm.searchQuery}
          setSearchQuery={vm.setSearchQuery}
          isLoading={vm.isLoading}
          isRefreshing={vm.isRefreshing}
          hasSearched={vm.hasSearched}
          selectedModel={vm.selectedModel}
          setSelectedModel={vm.setSelectedModel}
          modelFiles={vm.modelFiles}
          setModelFiles={vm.setModelFiles}
          isLoadingFiles={vm.isLoadingFiles}
          filterState={vm.filterState}
          textFiltersVisible={vm.textFiltersVisible}
          setTextFiltersVisible={vm.setTextFiltersVisible}
          filteredResults={vm.filteredResults}
          recommendedAsModelInfo={vm.recommendedAsModelInfo}
          trendingAsModelInfo={vm.trendingAsModelInfo}
          ramGB={vm.ramGB}
          deviceRecommendation={vm.deviceRecommendation}
          hasActiveFilters={vm.hasActiveFilters}
          downloadedModels={vm.downloadedModels}
          alertState={vm.alertState}
          setAlertState={vm.setAlertState}
          focusTrigger={vm.focusTrigger}
          handleSearch={vm.handleSearch}
          handleRefresh={vm.handleRefresh}
          handleSelectModel={vm.handleSelectModel}
          handleDownload={vm.handleDownload}
          handleRepairMmProj={vm.handleRepairMmProj}
          handleCancelDownload={vm.handleCancelDownload}
          handleDeleteModel={vm.handleDeleteModel}
          clearFilters={vm.clearFilters}
          toggleFilterDimension={vm.toggleFilterDimension}
          toggleOrg={vm.toggleOrg}
          setTypeFilter={vm.setTypeFilter}
          setSourceFilter={vm.setSourceFilter}
          setSizeFilter={vm.setSizeFilter}
          setQuantFilter={vm.setQuantFilter}
          setSortOption={vm.setSortOption}
          isModelDownloaded={vm.isModelDownloaded}
          getDownloadedModel={vm.getDownloadedModel}
          isRepairingVisionModel={vm.isRepairingVisionModel}
        />
      )}

      {/* Image Models Tab */}
      {vm.activeTab === 'image' && (
        <ImageModelsTab
          imageSearchQuery={vm.imageSearchQuery}
          setImageSearchQuery={vm.setImageSearchQuery}
          hfModelsLoading={vm.hfModelsLoading}
          hfModelsError={vm.hfModelsError}
          filteredHFModels={vm.filteredHFModels}
          availableHFModels={vm.availableHFModels}
          backendFilter={vm.backendFilter}
          setBackendFilter={vm.setBackendFilter}
          styleFilter={vm.styleFilter}
          setStyleFilter={vm.setStyleFilter}
          sdVersionFilter={vm.sdVersionFilter}
          setSdVersionFilter={vm.setSdVersionFilter}
          imageFilterExpanded={vm.imageFilterExpanded}
          setImageFilterExpanded={vm.setImageFilterExpanded}
          imageFiltersVisible={vm.imageFiltersVisible}
          setImageFiltersVisible={vm.setImageFiltersVisible}
          hasActiveImageFilters={vm.hasActiveImageFilters}
          showRecommendedOnly={vm.showRecommendedOnly}
          setShowRecommendedOnly={vm.setShowRecommendedOnly}
          showRecHint={vm.showRecHint}
          setShowRecHint={vm.setShowRecHint}
          imageRec={vm.imageRec}
          ramGB={vm.ramGB}
          imageRecommendation={vm.imageRecommendation}
          handleDownloadImageModel={vm.handleDownloadImageModel}
          handleCancelImageDownload={vm.handleCancelImageDownload}
          loadHFModels={vm.loadHFModels}
          clearImageFilters={vm.clearImageFilters}
          setUserChangedBackendFilter={vm.setUserChangedBackendFilter}
          isRecommendedModel={vm.isRecommendedModel}
        />
      )}

      {/* Voice Models Tab: the voice panel registered in the modelsScreen.voiceTab slot. */}
      {vm.activeTab === 'voice' && VoiceModelsPanel && <VoiceModelsPanel />}

      {/* Transcription Models Tab (speech-to-text, core). */}
      {vm.activeTab === 'transcription' && <TranscriptionModelsTab />}

      {/* Installed models: the single full management experience shared with the legacy My models route. */}
      {vm.activeTab === 'installed' && <MyModelsScreen embedded />}

      <CustomAlert {...vm.alertState} onClose={() => vm.setAlertState(hideAlert())} />
    </SafeAreaView>
  );
};

const collapsedStyle = StyleSheet.create({
  hidden: { height: 0, overflow: 'hidden' },
});
