import { logIgnored } from '../utils/logIgnored';
/* eslint-disable max-params -- The confirmation helper takes its parts as separate arguments. */
import React, { useCallback, useEffect, useState } from 'react';
import { useInWideFrame } from '../components/WideFrameContext';
import { ActivityIndicator, Alert, Clipboard, Modal, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SpeedRankingCard } from '../components/models/SpeedRanking';
import { BackgroundModelCard } from '../components/models/BackgroundModel';
import { ModelAttachments } from '../components/models/ModelAttachments';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { currentTarget } from '../platform/featureSupport';
import { useTheme } from '../theme';
import { useAppStore } from '../stores';
import { useWhisperStore } from '../stores/whisperStore';
import { WHISPER_MODELS } from '../services/whisperService';
import { modelManager } from '../services';
import { modelDownloadService } from '../services/modelDownloadService';
import { uniformDownloadId } from '../services/modelDownloadService/uniformId';
import { CustomAlert, hideAlert, initialAlertState, AlertState, showAlert } from '../components/CustomAlert';
import { pickAndAttachMmProj, pickAndAttachDraft } from './ModelsScreen/importHelpers';
import { quickImportModel } from './ModelsScreen/quickImport';
import { pickAndAttachImageSupport, modifyImageSupport, isPickerCancel, ImageSupport } from './ModelsScreen/imageSupportActions';
import { imageJsonConfigHint, ATLAS_NATIVE_IMAGE_CONFIG_SAMPLE } from '../utils/imageSupportFormat';
import { getMissingImageSupportGuides, imageFamilyDisplay } from '../utils/nativeImageCompatibility';
import { listVolumes, sdCard, removableSdSelection, useStoragePrefs, chooseSd, fmtBytes, Volume } from '../atlasTools/storage';
import type { DownloadedModel, ONNXImageModel } from '../types';
import { useSpeedStats } from '../atlasTools/speed';
import { scrim } from '../design/hues';
import { FONT_SIZE, SPACING, TYPOGRAPHY } from '../constants';
import { ModelSourcePanel } from '../components/models/ModelSourcePanel';
import { dependencySource } from '../models/browserDownload';
import type { PickedFile } from '../models/useBrowserImport';
import { deleteTextModel } from './myModelsDeletion';
import { InstalledModelsPanel } from '../components/models/InstalledModelsPanel';
import { ConnectButton } from '../connect/ConnectButton';

/**
 * Everything downloaded, in one place: load, use, test, delete, rename, move to the SD card, add vision/MTP files,
 * import, and manage image and speech models. Embedded in the Models screen's Installed tab and also kept as the
 * legacy MyModels route, so both show the same single management experience.
 */
export const MyModelsScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const inWideFrame = useInWideFrame();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const imageModels = useAppStore((s) => s.downloadedImageModels);
  const textModels = useAppStore((s) => s.downloadedModels);
  const textModelCount = textModels.length;
  const modelBytes = textModels.reduce((sum, m) => sum + (m.fileSize || 0) + ((m as { mmProjFileSize?: number }).mmProjFileSize || 0), 0)
    + imageModels.reduce((sum, m) => sum + (m.size || 0), 0);
  const nicknames = useAppStore((s) => s.modelNicknames);
  const setModelNickname = useAppStore((s) => s.setModelNickname);
  const [nicknameTarget, setNicknameTarget] = useState<{ id: string; name: string } | null>(null);
  const [nicknameText, setNicknameText] = useState('');
  const openNickname = (id: string, name: string) => {
    setNicknameTarget({ id, name }); setNicknameText(nicknames[id] ?? '');
  };
  const activeId = useAppStore((s) => s.activeModelId);
  const whisperPresent = useWhisperStore((s) => s.presentModelIds);
  const useSd = useStoragePrefs((s) => s.useSd);
  const speeds = useSpeedStats((s) => s.byModel);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [busy, setBusy] = useState<{ id: string; label: string; fraction: number } | null>(null);
  const [vols, setVols] = useState<Volume[]>([]);
  const [sd, setSd] = useState<Volume | undefined>(undefined);

  const refreshVolumes = useCallback(() => {
    listVolumes().then(setVols).catch(() => undefined);
    sdCard().then(setSd).catch(() => undefined);
  }, []);
  useEffect(() => { refreshVolumes(); useWhisperStore.getState().refreshPresentModels?.().catch?.(() => undefined); }, [refreshVolumes]);

  const phone = vols.find((v) => !v.removable);
  const card = { backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginBottom: 10 };
  const btn = (color: string) => ({ flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: color, borderRadius: 8, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, marginTop: 8 });

  const confirm = (title: string, msg: string, action: string, fn: () => void) =>
    Alert.alert(title, msg, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: fn }]);

  const delText = (m: DownloadedModel) => confirm('Delete model?', `${m.name} (${fmtBytes((m.fileSize || 0) + ((m as any).mmProjFileSize || 0))}) will be removed from this device.`, 'Delete', async () => {
    try {
      await deleteTextModel(m.id);
    } catch (e: any) {
      setAlertState(showAlert('Could not delete', String(e?.message || e)));
    }
  });
  const delImage = (m: ONNXImageModel) => confirm('Delete image model?', `${m.name} will be removed from this device.`, 'Delete', async () => {
    try { await modelDownloadService.remove(uniformDownloadId('image', m.id)); } catch (e: any) { setAlertState(showAlert('Could not delete', String(e?.message || e))); }
  });
  const delWhisper = (id: string, name: string) => confirm('Delete speech model?', `${name} will be removed. Talking to the app needs a speech model.`, 'Delete', async () => {
    try { await useWhisperStore.getState().deleteModelById(id); } catch (e: any) { setAlertState(showAlert('Could not delete', String(e?.message || e))); }
  });

  const move = async (m: DownloadedModel, toSd: boolean) => {
    if (m.id === activeId) {
      try { const { activeModelService } = require('../services/activeModelService'); await activeModelService.unloadTextModel(true); } catch (skippedError) { /* not loaded */ logIgnored('MyModelsScreen.tsx line 84')(skippedError); }
    }
    const target = toSd ? await sdCard() : undefined;
    const selection = toSd ? removableSdSelection() : null;
    if (toSd && (!target || !selection?.selected || selection.needsReselect)) { setAlertState(showAlert('No SD card', selection?.lastError || 'Insert an SD card (set up as portable storage) and try again.')); return; }
    const need = (m.fileSize || 0) + ((m as any).mmProjFileSize || 0);
    if (toSd && target && target.free < need * 1.05) { setAlertState(showAlert('Not enough space', `The SD card has ${fmtBytes(target.free)} free; this model needs ${fmtBytes(need)}.`)); return; }
    setBusy({ id: m.id, label: toSd ? 'Moving to SD card' : 'Moving to phone', fraction: 0 });
    try {
      await modelManager.moveModel(m.id, toSd && target ? target.path : null, (f) => setBusy((b) => (b ? { ...b, fraction: f } : b)));
      refreshVolumes();
    } catch (e: any) {
      setAlertState(showAlert('Could not move the model', String(e?.message || e)));
    } finally { setBusy(null); }
  };

  const addVision = async (m: DownloadedModel) => {
    await pickAndAttachMmProj(m.id, m.name, {
      setAlertState,
      setImportProgress: (p) => setBusy(p ? { id: m.id, label: 'Adding vision file', fraction: p.fraction } : null),
    });
  };
  const addDraft = async (m: DownloadedModel) => {
    await pickAndAttachDraft(m.id, m.name, {
      setAlertState,
      setImportProgress: (p) => setBusy(p ? { id: m.id, label: 'Adding MTP file', fraction: p.fraction } : null),
    });
  };
  const doImport = async () => {
    await quickImportModel({ setAlertState, setImportProgress: (p) => setBusy(p ? { id: 'import', label: `Importing ${p.fileName}`, fraction: p.fraction } : null) });
  };

  const addImageSupport = async (model: ONNXImageModel) => {
    try {
      const attached = await pickAndAttachImageSupport(model, (label, fraction) =>
        setBusy({ id: model.id, label, fraction }));
      if (attached) setAlertState(showAlert('Support file attached',
        `${attached.name} is linked to ${model.name}. ${attached.kind === 'config' ? imageJsonConfigHint(attached.name) : ''}`));
    } catch (e: any) {
      if (!isPickerCancel(e)) setAlertState(showAlert('Could not attach image support', String(e?.message || e)));
    } finally { setBusy(null); }
  };

  const changeImageSupport = async (model: ONNXImageModel, file: ImageSupport,
    change: { delete?: boolean; enabled?: boolean; strength?: number }) => {
    setBusy({ id: model.id, label: 'Updating image support', fraction: 0 });
    try {
      await modifyImageSupport(model, file, change);
    } catch (e: any) {
      setAlertState(showAlert('Could not update support', String(e?.message || e)));
    } finally { setBusy(null); }
  };

  const whisperOnDisk = WHISPER_MODELS.filter((w: any) => whisperPresent.includes(w.id));

  const body = (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollBody} testID={embedded ? 'my-models-embedded-scroll' : 'my-models-scroll'}>
        <SpeedRankingCard style={card} />
        <BackgroundModelCard style={card} />
        {/* Storage */}
        <View style={card}>
          <Text style={[styles.sectionHeading, { color: colors.text }]}>Storage</Text>
          <Text style={[styles.storageNote, { color: colors.textSecondary }]}>
            {currentTarget() === 'windows' ? 'This PC' : 'Phone'}: {phone && Number.isFinite(phone.free) && Number.isFinite(phone.total) ? `${fmtBytes(phone.free)} free of ${fmtBytes(phone.total)}` : phone ? 'free space not reported on this device' : '...'}
            {sd ? `\nSD card: ${fmtBytes(sd.free)} free of ${fmtBytes(sd.total)}` : '\nNo SD card found'}
          </Text>
          {modelBytes > 0 && <Text style={[styles.storageNote, { color: colors.textSecondary }]} testID="my-models-total">Installed models use {fmtBytes(modelBytes)}.</Text>}
          {!!sd && (
            <View style={styles.sdRow}>
              <Text style={[styles.sdLabel, { color: colors.text }]}>Save new library, maps and voice downloads to the SD card</Text>
              <Switch value={useSd} accessibilityLabel="Save new downloads to the SD card" onValueChange={async (v) => { const r = await chooseSd(v); if (!r.ok) setAlertState(showAlert('SD card', r.message || '')); }}
                trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={useSd ? colors.primary : colors.textMuted} />
            </View>
          )}
          <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
            Models download to this device first; use "Move to SD card" on a model to free space on the device. Keep the card in: models on it can't load while it's out. Files on the SD card are deleted if Atlantis is uninstalled.
          </Text>
        </View>

        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Import a model file from this device" accessibilityState={{ disabled: !!busy }} disabled={!!busy} onPress={doImport} style={[card, styles.rowCenter]}>
          <Icon name="folder-plus" size={20} color={colors.primary} />
          <View style={styles.flexText}>
            <Text style={[styles.textBase, { color: colors.text }]}>Import a model file from this device</Text>
            <Text style={[styles.smallText, { color: colors.textMuted }]}>.safetensors images, .gguf images/LLMs (including optional mmproj), or .litertlm. Import MNN/QNN ZIPs in Models.</Text>
          </View>
        </TouchableOpacity>

        {!!busy && (
          <View style={[card, styles.rowCenter]}>
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.progressText, { color: colors.text }]}>{busy.label}... {Math.round(busy.fraction * 100)}%</Text>
          </View>
        )}

        <View style={styles.textSection} testID="my-models-text-section">
          <InstalledModelsPanel
            heading={`Installed models (${textModelCount})`}
            subtitle="Load, use, test, rename, move or add files for each model. One list is shared by Models, My models and the Models hub."
            nicknames={nicknames}
            onDeleteModel={delText}
            renderModelExtras={(m) => {
              const onSd = (m as any).storage === 'sd';
              const vision = m.engine === 'llama' && !!m.mmProjPath && !m.mmProjDisabled;
              const size = (m.fileSize || 0) + ((m as any).mmProjFileSize || 0);
              return (
                <View style={[card, styles.textExtras]} testID={`text-model-extras-${m.id}`}>
                  <Text style={[styles.modelMeta, { color: colors.textMuted }]}>
                    {m.fileName} · {fmtBytes(size)} · {onSd ? 'SD card' : 'phone'}{m.engine === 'litert' ? ' · LiteRT' : ''}{m.engine === 'llama' && ((m.draftPath && !m.draftDisabled) || m.embeddedMtp) ? ' · MTP' : ''}{vision ? ' · sees pictures' : ''}{m.id === activeId ? ' · in use' : ''}{speeds[m.id]?.decode ? ` · writes ~${Math.max(1, Math.round(speeds[m.id].decode * 0.75))} words/s` : ''}
                  </Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity testID={`model-nickname-${m.id}`} accessibilityRole="button" accessibilityLabel={`Give ${m.name} a nickname`} style={btn(colors.primary)} onPress={() => openNickname(m.id, m.name)}>
                      <Icon name="edit-2" size={14} color={colors.primary} /><Text style={[styles.actionLabel, { color: colors.primary }]}>Nickname</Text>
                    </TouchableOpacity>
                    {(sd || onSd) && (
                      <TouchableOpacity testID={`model-move-${m.id}`} accessibilityRole="button" accessibilityLabel={`${onSd ? 'Move model to phone' : 'Move model to SD card'}: ${m.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.border)} disabled={!!busy} onPress={() => move(m, !onSd)}>
                        <Icon name={onSd ? 'smartphone' : 'hard-drive'} size={14} color={colors.text} />
                        <Text style={[styles.actionLabel, { color: colors.text }]}>{onSd ? 'Move to phone' : 'Move to SD card'}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {m.engine === 'llama' && (
                    <ModelAttachments model={m} loaded={m.id === activeId} busy={!!busy}
                      onAdd={(kind) => { void (kind === 'vision' ? addVision(m) : addDraft(m)); }}
                      onError={(message) => setAlertState(showAlert('Could not change that file', message))} />
                  )}
                </View>
              );
            }}
          />
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>IMAGE MODELS ({imageModels.length})</Text>
        {imageModels.map((m) => (
          <View key={m.id} style={card}>
            <Text style={[styles.textBase, { color: colors.text }]}>{nicknames[m.id] || m.name}</Text>
            <Text style={[styles.smallText, { color: colors.textMuted }]}>
              {fmtBytes(m.size || 0)} · {m.backend === 'sdcpp' ? `Original ${imageFamilyDisplay(m.nativeImageFamily)} weights` : (m.backend || 'model').toUpperCase()}
            </Text>
            <View style={styles.actionRow}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Give ${m.name} a nickname`} style={btn(colors.primary)} onPress={() => openNickname(m.id, m.name)}><Icon name="edit-2" size={14} color={colors.primary} /><Text style={[styles.actionLabel, { color: colors.primary }]}>Nickname</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Test image model ${m.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.primary)} disabled={!!busy}
                onPress={() => navigation.navigate('ModelTest', { modelId: m.id, modelType: 'image' })}>
                <Icon name="activity" size={14} color={colors.primary} />
                <Text style={[styles.actionLabel, { color: colors.primary }]}>Test</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete image model ${m.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.error)} disabled={!!busy} onPress={() => delImage(m)}>
                <Icon name="trash-2" size={14} color={colors.error} />
                <Text style={[styles.actionLabel, { color: colors.error }]}>Delete</Text>
              </TouchableOpacity>
            </View>
            {m.backend === 'sdcpp' && getMissingImageSupportGuides(m).length > 0 && (
              <View style={styles.blockTop}>
                <Text style={[styles.smallWarningText, { color: colors.error }]}>
                  Missing components. Download and attach these to {m.name}:
                </Text>
                {getMissingImageSupportGuides(m).map(guide => {
                  const source = dependencySource({
                    label: guide.label,
                    fileName: guide.fileName,
                    downloadUrl: guide.downloadUrl,
                    role: guide.kind === 'vae' ? 'decoder' : 'encoder',
                  });
                  if (!source) {
                    return (
                      <View key={guide.kind} style={styles.guideItem}>
                        <Text style={[styles.smallText, { color: colors.text }]}>
                          {guide.label}{guide.fileName ? ` · ${guide.fileName}` : ''}
                        </Text>
                        <Text style={[styles.smallText, { color: colors.textMuted }]}>
                          No public source link is known. Get the file from the publisher page.
                        </Text>
                      </View>
                    );
                  }
                  return (
                    <View key={guide.kind} style={styles.guideItem}>
                      <Text style={[styles.smallText, { color: colors.text }]}>{guide.label}</Text>
                      <ModelSourcePanel
                        source={source}
                        testID={`missing-support-${guide.kind}`}
                        compact
                        attach={async (file: PickedFile) => {
                          const attached = await pickAndAttachImageSupport(
                            m,
                            (label, fraction) => setBusy({ id: m.id, label, fraction }),
                            { uri: file.uri, name: file.name },
                          );
                          if (!attached) throw new Error('The support file was not attached.');
                          return `${attached.name} checked and attached to ${m.name}.`;
                        }}
                      />
                    </View>
                  );
                })}
                <Text style={[styles.smallTop, { color: colors.textMuted }]}>
                  After downloading, tap Attach LoRA / support file below. These are not chat models or style LoRAs.
                </Text>
              </View>
            )}
            {m.backend === 'sdcpp' && (
              <View style={styles.blockTop}>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Attach LoRA or support file to ${m.name}`} accessibilityState={{ disabled: !!busy }} style={[btn(colors.primary), styles.startSelf]} disabled={!!busy}
                  onPress={() => addImageSupport(m)}>
                  <Icon name="plus-circle" size={14} color={colors.primary} />
                  <Text style={[styles.actionLabel, { color: colors.primary }]}>Attach LoRA / support file</Text>
                </TouchableOpacity>
                <Text style={[styles.hintText, { color: colors.textMuted }]}>
                  LoRAs modify style. RealESRGAN .pth is an upscaler. Native atlas-runtime.json changes supported sampler settings; other JSON is metadata, not model weights.
                </Text>
                <TouchableOpacity testID="native-image-config-example" accessibilityRole="button" accessibilityLabel="Copy native JSON example"
                  style={[btn(colors.border), styles.startSelf]}
                  onPress={() => {
                    Clipboard.setString(ATLAS_NATIVE_IMAGE_CONFIG_SAMPLE);
                    setAlertState(showAlert('Native JSON config copied',
                      'Save this JSON as atlas-runtime.json, then Attach LoRA / support file. Supported sampler and schedule fields affect the native image engine. Other model/pipeline JSON cannot make incompatible weights runnable.'));
                  }}>
                  <Icon name="copy" size={14} color={colors.text} />
                  <Text style={[styles.actionLabelSmall, { color: colors.text }]}>Copy native JSON example</Text>
                </TouchableOpacity>
                {(m.supportFiles || []).map(file => (
                  <View key={`${file.kind  }/${  file.name}`} style={[styles.supportFileRow, { borderColor: colors.border }]}>
                    <Text style={[styles.fileNameText, { color: colors.text }]}>{file.name}</Text>
                    <Text style={[styles.smallText, { color: colors.textMuted }]}>{file.kind.toUpperCase()} · {fmtBytes(file.size)}{file.kind === 'lora' ? ` · strength ${file.strength.toFixed(2)}` : ''} · {file.enabled ? 'enabled' : 'disabled'}</Text>
                    {file.kind === 'config' && <Text style={[styles.smallNoteTop, { color: colors.textMuted }]}>{imageJsonConfigHint(file.name)}</Text>}
                    <View style={styles.actionRow}>
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${file.enabled ? 'Disable' : 'Enable'} ${file.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.primary)} disabled={!!busy}
                        onPress={() => changeImageSupport(m, file, { enabled: !file.enabled })}>
                        <Text style={{ color: colors.primary }}>{file.enabled ? 'Disable' : 'Enable'}</Text>
                      </TouchableOpacity>
                      {file.kind === 'lora' && (
                        <>
                          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Lower the strength of ${file.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.border)} disabled={!!busy}
                            onPress={() => changeImageSupport(m, file, { strength: Math.max(0, file.strength - 0.15) })}>
                            <Icon name="minus" size={15} color={colors.text} />
                          </TouchableOpacity>
                          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Raise the strength of ${file.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.border)} disabled={!!busy}
                            onPress={() => changeImageSupport(m, file, { strength: Math.min(2, file.strength + 0.15) })}>
                            <Icon name="plus" size={15} color={colors.text} />
                          </TouchableOpacity>
                        </>
                      )}
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`} accessibilityState={{ disabled: !!busy }} style={btn(colors.error)} disabled={!!busy}
                        onPress={() => confirm('Remove support file?', `${file.name  } will be detached and deleted from Atlantis.`, 'Remove',
                          () => { void changeImageSupport(m, file, { delete: true }); })}>
                        <Icon name="trash-2" size={14} color={colors.error} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        ))}

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>SPEECH-TO-TEXT ({whisperOnDisk.length})</Text>
        {whisperOnDisk.map((w: any) => (
          <View key={w.id} style={[card, styles.rowCenter]}>
            <View style={styles.flexOne}>
              <Text style={[styles.textBase, { color: colors.text }]}>{w.name || w.id}</Text>
              {!!w.size && <Text style={[styles.smallText, { color: colors.textMuted }]}>{w.size} MB</Text>}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete speech model ${w.name || w.id}`} style={btn(colors.error)} onPress={() => delWhisper(w.id, w.name || w.id)}><Icon name="trash-2" size={14} color={colors.error} /><Text style={[styles.actionLabel, { color: colors.error }]}>Delete</Text></TouchableOpacity>
          </View>
        ))}
        <Text style={[styles.mutedNote, { color: colors.textMuted }]}>Natural voices are in Models → Voice. Library packs and encyclopedias are in Settings → Offline Library. Maps are in Atlas → Maps.</Text>
      </ScrollView>
  );

  const overlays = (
    <>
      <Modal transparent visible={!!nicknameTarget} animationType="fade"
        onRequestClose={() => setNicknameTarget(null)}>
        <View style={styles.dialogScrim}>
          <View style={[styles.dialogCard, { backgroundColor: colors.surface }]} accessibilityViewIsModal>
            <Text style={[styles.dialogTitle, { color: colors.text }]} accessibilityRole="header">Model nickname</Text>
            <Text style={{ color: colors.textSecondary }}>Give {nicknameTarget?.name} a friendly name. The original filename and model weights stay unchanged.</Text>
            <TextInput autoFocus maxLength={80} value={nicknameText} onChangeText={setNicknameText}
              testID="model-nickname-input" placeholder={nicknameTarget?.name}
              accessibilityLabel="Model nickname"
              placeholderTextColor={colors.textMuted}
              style={[styles.textInput, { color: colors.text, borderColor: colors.border }]} />
            <View style={styles.dialogActions}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel nickname change" style={styles.dialogAction} onPress={() => setNicknameTarget(null)}><Text style={{ color: colors.text }}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save nickname" style={styles.dialogAction} onPress={() => {
                if (nicknameTarget) setModelNickname(nicknameTarget.id, nicknameText.trim());
                setNicknameTarget(null);
              }}><Text style={[styles.textBase, { color: colors.primary }]}>Save</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
    </>
  );

  if (embedded) {
    return (
      <View style={styles.flexOne} testID="my-models-embedded">
        {body}
        {overlays}
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.flexOne, { backgroundColor: colors.background }]} edges={['top']}>
      {!inWideFrame && (
        <View style={styles.headerRow}>
          <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton}><Icon name="arrow-left" size={22} color={colors.text} /></TouchableOpacity>
          <Text style={[styles.titleText, { color: colors.text }]} accessibilityRole="header">My models</Text>
          <ConnectButton />
        </View>
      )}
      {body}
      {overlays}
    </SafeAreaView>
  );
};

/** The dim layer behind a dialog. */
const SCRIM = scrim(0.6);
const styles = StyleSheet.create({
  scrollBody: { padding: SPACING.md, paddingBottom: 60, width: '100%', maxWidth: 900, alignSelf: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  startSelf: { alignSelf: 'flex-start' },
  flexOne: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  backButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titleText: { ...TYPOGRAPHY.h2, marginLeft: 8, flex: 1 },
  sectionHeading: { fontWeight: '400', fontSize: FONT_SIZE.subtitle },
  storageNote: { marginTop: SPACING.xs },
  sdRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, marginTop: 10 },
  sdLabel: { flex: 1, paddingRight: 8 },
  mutedNote: { fontSize: FONT_SIZE.small, marginTop: SPACING.sm },
  flexText: { flex: 1, marginLeft: 12 },
  textBase: { fontWeight: '400' },
  smallText: { fontSize: FONT_SIZE.small },
  progressText: { marginLeft: 10, flex: 1 },
  sectionLabel: { fontWeight: '400', marginTop: SPACING.sm, marginBottom: 6 },
  textSection: { marginBottom: SPACING.sm },
  textExtras: { marginBottom: 0, paddingTop: SPACING.xs },
  modelMeta: { fontSize: FONT_SIZE.small, marginTop: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap' },
  actionLabel: { marginLeft: 6 },
  blockTop: { marginTop: SPACING.sm },
  smallWarningText: { fontSize: FONT_SIZE.small, fontWeight: '400' },
  guideItem: { marginTop: 7 },
  smallTop: { fontSize: FONT_SIZE.small, marginTop: 5 },
  hintText: { fontSize: FONT_SIZE.small, marginTop: 6 },
  actionLabelSmall: { marginLeft: 6, fontSize: FONT_SIZE.small },
  supportFileRow: { marginTop: SPACING.sm, borderTopWidth: 1, paddingTop: SPACING.sm },
  fileNameText: { fontWeight: '400', fontSize: FONT_SIZE.compact },
  smallNoteTop: { fontSize: FONT_SIZE.small, marginTop: SPACING.xs },
  dialogScrim: { flex: 1, justifyContent: 'center', padding: SPACING.xl, backgroundColor: SCRIM },
  dialogCard: { padding: 20, borderRadius: 14, gap: SPACING.md },
  dialogTitle: { fontWeight: '400', fontSize: FONT_SIZE.title },
  textInput: { borderWidth: 1, borderRadius: 9, minHeight: 48, padding: SPACING.md },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  dialogAction: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});