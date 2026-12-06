/**
 * Asks the person before Atlas acts. One place for every "may I?" dialog: browser presses, GitHub writes.
 * No answer in two minutes counts as no. "Always" is offered only where the caller allows it.
 */
import { Alert } from 'react-native';
import { CONFIRM_TIMEOUT_MS } from '../atlasTools/deviceTools';

export type Decision = 'deny' | 'once' | 'site';

export function askChoice(title: string, message: string, options: { allowAlways: boolean; alwaysLabel?: string }): Promise<Decision> {
  return new Promise<Decision>((resolve) => {
    const timer = setTimeout(() => resolve('deny'), CONFIRM_TIMEOUT_MS);
    const answer = (d: Decision) => { clearTimeout(timer); resolve(d); };
    const buttons = [
      { text: 'Deny', style: 'cancel' as const, onPress: () => answer('deny') },
      { text: 'Allow', onPress: () => answer('once') },
      ...(options.allowAlways ? [{ text: options.alwaysLabel ?? 'Always on this site', onPress: () => answer('site') }] : []),
    ];
    Alert.alert(title, message, buttons, { cancelable: true, onDismiss: () => answer('deny') });
  });
}
