/** Write a letter on stationery: pick or add a paper, place the words, have the model draft it, save or copy it. */
import React, { useRef, useState } from 'react';
import { Clipboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import RNFS from 'react-native-fs';
import { launchImageLibrary } from 'react-native-image-picker';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { saveToPhone } from '../study/exportFiles';
import { askShaped } from '../study/engine';
import { useBusinessDrafts } from '../practice/draftStore';
import { DEFAULT_LAYOUT, INKS, PAGE, PAPERS, STICKERS, clampLayout, letterSvg, paperById, type Layout } from './letterSvg';
import { LetterPage } from './LetterPage';
import { useKeptLetters } from './keptLetters';

const EMPTY = { text: '', paper: PAPERS[0].id, layout: DEFAULT_LAYOUT, picture: undefined as string | undefined, stickers: [] as string[] };
const SYSTEM = 'You write short, warm letters and notes. Use only the facts given; invent no names, dates or events. Write only the letter, with a greeting and a sign off, under 120 words.';

/** A PNG where the platform can render one, else the SVG itself. */
async function saveLetter(xml: string, svg: { toDataURL?: (cb: (data: string) => void) => void } | null): Promise<string | null> {
  const png = svg?.toDataURL ? await new Promise<string>((resolve) => { svg.toDataURL!(resolve); }) : '';
  if (png) return saveToPhone('letter.png', 'image/png', (path) => RNFS.writeFile(path, png.replace(/^data:image\/png;base64,/, ''), 'base64'));
  return saveToPhone('letter.svg', 'image/svg+xml', (path) => RNFS.writeFile(path, xml, 'utf8'));
}

export const LettersTab: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const letter = useBusinessDrafts((s) => s.letter) ?? EMPTY;
  const put = (patch: Partial<typeof EMPTY>) => useBusinessDrafts.getState().setLetter({ ...letter, ...patch });
  const place = (patch: Partial<Layout>) => put({ layout: clampLayout({ ...letter.layout, ...patch }) });
  const [about, setAbout] = useState('');
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [width, setWidth] = useState(320);
  const svg = useRef<any>(null);
  // Off until asked for, so a finger on the page still scrolls the screen.
  const [dragging, setDragging] = useState(false);
  const stickers = letter.stickers ?? [];
  const page = { text: letter.text || 'Your letter appears here.', paper: paperById(letter.paper), layout: letter.layout, picture: letter.picture, stickers };
  const { xml, cut } = letterSvg(page);
  const kept = useKeptLetters((s) => s.letters);
  const keep = () => {
    if (!letter.text.trim()) { setSaid('Write something first.'); return; }
    useKeptLetters.getState().keep({ text: letter.text, paper: letter.paper, layout: letter.layout, stickers });
    setSaid(letter.picture ? 'Kept, without your picture.' : 'Kept.');
  };
  const shown = Math.min(width, 480);

  const write = () => {
    if (!about.trim()) { setSaid('Say who it is for and what it is about first.'); return; }
    setBusy(true); setSaid('Writing your letter…');
    askShaped(SYSTEM, about.trim(), { label: 'Writing a letter', maxTokens: 320 })
      .then((text) => { useBusinessDrafts.getState().setLetter({ ...(useBusinessDrafts.getState().letter ?? EMPTY), text: text.trim() }); setSaid('Drafted. Read it and change anything.'); })
      .catch((e: Error) => setSaid(e.message))
      .finally(() => setBusy(false));
  };
  const addPaper = () => {
    launchImageLibrary({ mediaType: 'photo', includeBase64: true, maxWidth: PAGE.width, maxHeight: PAGE.height, quality: 0.6 }, (result) => {
      const asset = result.assets?.[0];
      if (!asset?.base64) return;
      // Kept with the drafts, and Android cannot read back a very large record.
      if (asset.base64.length > 600_000) { setSaid('That picture is too large. Choose a smaller one.'); return; }
      put({ picture: `data:${asset.type ?? 'image/jpeg'};base64,${asset.base64}` });
    });
  };
  const save = () => {
    saveLetter(xml, svg.current).then((name) => setSaid(name ? `Saved as ${name}.` : 'Not saved.')).catch((e: Error) => setSaid(`Could not save: ${e.message}`));
  };
  const chip = ({ id, label, on, press }: { id: string; label: string; on?: boolean; press: () => void }) => (
    <TouchableOpacity key={id} onPress={press} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]} testID={id}>
      <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );
  const nudges: Array<[string, Partial<Layout>]> = [
    ['Left', { x: letter.layout.x - 4 }], ['Right', { x: letter.layout.x + 4 }], ['Up', { y: letter.layout.y - 4 }], ['Down', { y: letter.layout.y + 4 }],
    ['Narrower', { width: letter.layout.width - 6 }], ['Wider', { width: letter.layout.width + 6 }], ['Smaller', { size: letter.layout.size - 3 }], ['Bigger', { size: letter.layout.size + 3 }],
  ];
  return (
    <View style={styles.box} testID="letters-tab" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.row}>
        {PAPERS.map((p) => chip({ id: `paper-${p.id}`, label: p.name, on: !letter.picture && letter.paper === p.id, press: () => put({ paper: p.id, picture: undefined }) }))}
        {chip({ id: 'paper-mine', label: 'My picture', on: !!letter.picture, press: addPaper })}
      </View>
      <TextInput value={about} onChangeText={setAbout} placeholder="For the model: who it is for and what about" placeholderTextColor={styles.meta.color} accessibilityLabel="What the letter is about" multiline style={styles.input} testID="letter-about" />
      <Button title={busy ? 'Writing…' : 'Write it for me'} size="small" variant="outline" onPress={write} disabled={busy} testID="letter-write" />
      <TextInput value={letter.text} onChangeText={(text) => put({ text })} placeholder="Or write it yourself" placeholderTextColor={styles.meta.color} accessibilityLabel="Letter text" multiline style={[styles.input, styles.multi]} testID="letter-text" />
      <View style={styles.row}>
        {STICKERS.map((s) => chip({ id: `sticker-${s.id}`, label: s.name, on: stickers.includes(s.id), press: () => put({ stickers: stickers.includes(s.id) ? stickers.filter((x) => x !== s.id) : [...stickers, s.id] }) }))}
      </View>
      <Text style={styles.meta}>Place the words</Text>
      <View style={styles.row}>
        {chip({ id: 'letter-drag', label: 'Drag on the page', on: dragging, press: () => setDragging(!dragging) })}
        {nudges.map(([label, patch]) => chip({ id: `letter-${label}`, label, press: () => place(patch) }))}
        {chip({ id: 'letter-centre', label: 'Centred', on: letter.layout.align === 'center', press: () => place({ align: letter.layout.align === 'center' ? 'left' : 'center' }) })}
      </View>
      <View style={styles.row}>
        {INKS.map((ink) => (
          <TouchableOpacity key={ink} onPress={() => place({ ink })} accessibilityRole="button" accessibilityLabel={`Ink ${ink}`} style={[styles.ink, { backgroundColor: ink }]} testID={`ink-${ink}`} />
        ))}
      </View>
      <LetterPage input={page} draggable={dragging} width={shown} style={styles.page} onPlace={(layout) => put({ layout })} svgRef={svg} />
      {cut ? <Text style={styles.warn}>Some words do not fit. Make the text smaller or move it up.</Text> : null}
      <View style={styles.row}>
        <Button title="Save the letter" size="small" onPress={save} testID="letter-save" />
        <Button title="Keep this letter" size="small" variant="outline" onPress={keep} testID="letter-keep" />
        <Button title="Copy the words" size="small" variant="outline" onPress={() => { Clipboard.setString(letter.text); setSaid('Copied.'); }} testID="letter-copy" />
      </View>
      {said ? <Text style={styles.meta} testID="letter-said">{said}</Text> : null}
      {kept.length ? <Text style={styles.meta}>Kept letters</Text> : null}
      {kept.map((l) => (
        <View key={l.id} style={styles.row}>
          {chip({ id: `kept-${l.id}`, label: l.text.split('\n')[0].slice(0, 40), press: () => put({ text: l.text, paper: l.paper, layout: l.layout, stickers: l.stickers, picture: undefined }) })}
          {chip({ id: `kept-remove-${l.id}`, label: 'Remove', press: () => useKeptLetters.getState().remove(l.id) })}
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 100, textAlignVertical: 'top' as const },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  ink: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  page: { alignSelf: 'center' as const, borderWidth: 1, borderColor: colors.border },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  warn: { ...TYPOGRAPHY.meta, color: colors.error },
});
