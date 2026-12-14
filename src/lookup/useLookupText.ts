/** Look up: reading the words in the picture once, the selected lines, and copying them. */
import { useEffect, useRef, useState } from 'react';
import { Clipboard } from 'react-native';
import { lookupNative } from './lookupNative';
import { linesInBox, selectedText, toggleLine } from './lookupText';
import type { TextLine } from './lookupText';
import type { Box } from './lookupBox';

export type ReadState = 'idle' | 'reading' | 'done' | 'failed';

export function useLookupText(uri: string | undefined) {
  const [lines, setLines] = useState<TextLine[]>([]);
  const [read, setRead] = useState<ReadState>('idle');
  const [picked, setPicked] = useState<number[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const reading = useRef<Promise<TextLine[]> | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { reading.current = null; setLines([]); setPicked([]); setRead('idle'); setNote(null); }, [uri]);

  /** Reads the words once per picture; later calls get the same answer. */
  const readLines = (): Promise<TextLine[]> => {
    const native = lookupNative();
    if (!uri || !native) { setRead('failed'); setNote('Reading words works in the Android app.'); return Promise.resolve([]); }
    if (!reading.current) {
      setRead('reading');
      setNote('Reading the words in the picture...');
      reading.current = native.readText(uri).then((found) => {
        if (alive.current) { setLines(found.lines); setRead('done'); setNote(found.lines.length ? null : 'No words were found in this picture.'); }
        return found.lines;
      }, (e) => {
        reading.current = null;
        if (alive.current) { setRead('failed'); setNote(String((e as Error)?.message ?? e)); }
        return [];
      });
    }
    return reading.current;
  };

  const copy = (text: string) => {
    if (!text) return;
    Clipboard.setString(text);
    const count = text.split('\n').length;
    setNote(count === 1 ? 'Copied 1 line.' : `Copied ${count} lines.`);
  };

  /** Copies the words inside a drawn box, reading the picture first if needed. */
  const copyBox = async (box: Box) => {
    const found = await readLines();
    const inside = linesInBox(found, box);
    if (!alive.current) return;
    if (!inside.length) { if (found.length) setNote('No words are inside the box.'); return; }
    setPicked(inside);
    copy(selectedText(found, inside));
  };

  const allPicked = lines.length > 0 && picked.length === lines.length;
  return {
    lines, read, picked, note, allPicked,
    text: selectedText(lines, picked),
    readLines,
    toggle: (index: number) => setPicked((p) => toggleLine(p, index)),
    selectAll: () => setPicked(allPicked ? [] : lines.map((_l, i) => i)),
    copy,
    copyBox,
  };
}
