import React, { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { pickPicture } from '../services/pickPicture';
import { loadVisionModel, visionChoices } from '../translator/translateService';
import { useAppStore } from '../stores/appStore';
import { languageExtras } from './extras';
import { AI_NOTE, ExtraHeader, SayButton } from './extraKit';
import { createStyles } from './ListeningScreen.styles';
import { Tappable } from './Tappable';
import type { Found } from './wordcam';

/** Word Cam: point the camera at what is around you and learn the words for it. Needs a model that can see pictures. */
export const WordCamScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  useAppStore((s) => s.activeModelId); // the choices follow the selected model
  const choices = visionChoices();
  const [uri, setUri] = useState<string | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);

  const run = async (source: 'camera' | 'library') => {
    setError(null);
    const picked = await pickPicture(source);
    if (picked.error) { setError(picked.error); return; }
    if (!picked.asset?.uri) return;
    setUri(picked.asset.uri); setFound(null); setSaved(null); setBusy(true);
    try { setFound(await languageExtras.wordCam({ uri: picked.asset.uri, mimeType: picked.asset.type })); } catch (e) { setError(String((e as Error)?.message || e)); }
    setBusy(false);
  };
  const switchTo = async (id: string) => { setSwitching(id); setError(null); try { await loadVisionModel(id); } catch (e) { setError(String((e as Error)?.message || e)); } setSwitching(null); };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ExtraHeader title="Word Cam" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.body}>Take a photo of what is around you, or choose one. Atlas names what it sees in the language you are learning.</Text>
        {!choices.selectedCanSee && (
          <View testID="wordcam-vision-hint">
            <Text style={styles.error}>{choices.selectedName ? `${choices.selectedName} cannot see pictures.` : 'No model is selected.'}{choices.others.length ? ' Use one that can:' : ' Download a model with a vision file (the eye icon in My models) to use Word Cam.'}</Text>
            {choices.others.map((m) => <Button key={m.id} title={switching === m.id ? `Loading ${m.name}...` : `Use ${m.name}`} variant="outline" size="small" disabled={switching !== null} onPress={() => switchTo(m.id)} />)}
          </View>
        )}
        <Button title="Take a photo" onPress={() => run('camera')} disabled={busy} testID="wordcam-camera" />
        <Button title="Choose a picture" variant="outline" onPress={() => run('library')} disabled={busy} testID="wordcam-library" />
        {!!uri && <Image source={{ uri }} style={styles.photo} resizeMode="contain" accessibilityLabel="The picture" />}
        {busy && <View style={styles.progressRow}><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>Looking at the picture...</Text></View>}
        {!!error && <Text style={styles.error} testID="wordcam-error">{error}</Text>}
        {!!found && (
          <View testID="wordcam-result">
            <Text style={styles.meta}>{AI_NOTE} A picture can be misread.</Text>
            {found.map((f) => (
              <View key={f.t} style={styles.line} testID="wordcam-word">
                <View style={styles.progressRow}><View style={styles.pieceText}><Tappable text={f.t} style={styles.target} />{!!f.r && <Text style={styles.english}>{f.r}</Text>}</View><SayButton text={f.t} /></View>
                <Text style={styles.english}>{f.en}</Text>
                {!!f.sentence && <Text style={styles.body}>{f.sentence.t} · <Text style={styles.english}>{f.sentence.en}</Text></Text>}
              </View>
            ))}
            <Button title={saved === null ? 'Save these words to My words' : saved ? `Saved ${saved} new word${saved === 1 ? '' : 's'}` : 'Already in My words'} variant="outline" disabled={saved !== null} onPress={() => setSaved(languageExtras.saveFound(found))} testID="wordcam-save" />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};
