import { Alert } from 'react-native';
import { explainError } from './explainError';
import { shareErrorReport } from '../atlasTools/supportReport';

/** An alert that says what failed and what to do next, with the redacted detail and logs only behind "Share details". */
export function showError(title: string, err: unknown, onRetry?: () => void): void {
  const e = explainError(err, title);
  const message = [e.cause, e.next].filter(Boolean).join('\n\n');
  Alert.alert(title, message, [
    ...(onRetry && e.retryable ? [{ text: 'Try again', onPress: onRetry }] : []),
    { text: 'Share details', onPress: () => { void shareErrorReport(title, err); } },
    { text: 'OK', style: 'cancel' as const },
  ]);
}
