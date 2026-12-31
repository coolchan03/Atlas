import React, { useEffect, useRef, useState } from 'react';
import { Clipboard, StyleSheet } from 'react-native';
import { Button } from './Button';

const SHOWN_MS = 2000;

/** Copies a result and says so for a moment. The one copy button for results across the tools. */
export function CopyButton({ text, label = 'Copy', testID }: { text: string; label?: string; testID: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // A new result is not the one that was copied.
  useEffect(() => { setCopied(false); }, [text]);

  const copy = () => {
    Clipboard.setString(text);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), SHOWN_MS);
  };

  return <Button title={copied ? 'Copied' : label} variant="outline" size="small" onPress={copy} disabled={!text} testID={testID} style={styles.start} />;
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
});
