/**
 * Shared state for a link that opens outside Atlantis. A failed open stays visible (never swallowed) and offers a
 * Copy public link fallback, so the person can still reach the page by pasting it in a browser.
 */
import React, { useCallback, useState } from 'react';
import { Clipboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE } from '../constants';
import { openExternalUrl } from '../services/externalLink';

export interface ExternalLinkController {
  /** Opens the link; returns true when the browser accepted it. An optional callback runs only on success. */
  open: (url: string | null | undefined, onOpened?: () => void) => Promise<boolean>;
  /** Copies the last link that failed to open. */
  copyFailed: () => void;
  /** Clears the error and copy note (for example when the screen changes source). */
  reset: () => void;
  error: string;
  errorUrl: string;
  failedUrl: string;
  copied: string;
  copiedUrl: string;
}

export function useExternalLink(): ExternalLinkController {
  const [error, setError] = useState('');
  const [errorUrl, setErrorUrl] = useState('');
  const [failedUrl, setFailedUrl] = useState('');
  const [copied, setCopied] = useState('');
  const [copiedUrl, setCopiedUrl] = useState('');

  const reset = useCallback(() => {
    setError(''); setErrorUrl(''); setFailedUrl(''); setCopied(''); setCopiedUrl('');
  }, []);

  const open = useCallback(async (url: string | null | undefined, onOpened?: () => void): Promise<boolean> => {
    const target = String(url ?? '').trim();
    setError(''); setErrorUrl(''); setFailedUrl(''); setCopied(''); setCopiedUrl('');
    const result = await openExternalUrl(target);
    if (result.ok) { onOpened?.(); return true; }
    setError(result.error ?? 'Could not open the link.');
    setErrorUrl(target);
    if (result.copyable) setFailedUrl(result.url);
    return false;
  }, []);

  const copyFailed = useCallback(() => {
    if (!failedUrl) return;
    try {
      Clipboard.setString(failedUrl);
      setCopied('Public link copied.');
      setCopiedUrl(failedUrl);
    } catch {
      setError('Could not copy the link. Copy it from your browser instead.');
      setErrorUrl(failedUrl);
      setCopied('');
      setCopiedUrl('');
    }
  }, [failedUrl]);

  return { open, copyFailed, reset, error, errorUrl, failedUrl, copied, copiedUrl };
}

/** Shows the failure and the Copy public link fallback for the URL that failed. Renders nothing otherwise. */
export const ExternalLinkFeedback: React.FC<{ link: ExternalLinkController; url: string | null | undefined; testID: string }> = ({ link, url, testID }) => {
  const { colors } = useTheme();
  const target = String(url ?? '').trim();
  const showError = !!link.error && link.errorUrl === target;
  const showCopied = !!link.copied && link.copiedUrl === target;
  if (!showError && !showCopied) return null;
  return (
    <View style={styles.wrap} testID={`${testID}-feedback`}>
      {showError ? <Text style={[styles.error, { color: colors.error }]} testID={`${testID}-error`}>{link.error}</Text> : null}
      {link.failedUrl === target && target ? (
        <TouchableOpacity
          style={styles.copyButton}
          onPress={link.copyFailed}
          accessibilityRole="button"
          accessibilityLabel="Copy public link"
          testID={`${testID}-copy`}
        >
          <Text style={[styles.copyText, { color: colors.primary }]}>Copy public link</Text>
        </TouchableOpacity>
      ) : null}
      {showCopied ? <Text style={[styles.copied, { color: colors.textSecondary }]} testID={`${testID}-copied`}>{link.copied}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 4, marginTop: 4 },
  error: { fontSize: FONT_SIZE.small, lineHeight: 16 },
  copyButton: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  copyText: { fontSize: FONT_SIZE.compact },
  copied: { fontSize: FONT_SIZE.small },
});
