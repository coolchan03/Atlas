/**
 * Asks the person before Atlas acts. One place for every "may I?" dialog: browser presses, GitHub writes.
 * No answer in two minutes counts as no. "Always" is offered only where the caller allows it.
 */
import { Alert } from 'react-native';
import { CONFIRM_TIMEOUT_MS } from '../atlasTools/deviceTools';

export type Decision = 'deny' | 'once' | 'site';

export function askChoice(title: string, message: string, options: { allowAlways: boolean; alwaysLabel?: string }): Promise<Decision> {
  return new Promise<Decision>((resolve) => {
    let settled = false;
    const answer = (d: Decision) => {
      if (settled) {
        // The dialog outlived its wait: the action already counted as no. Say so, instead of a tap that silently does nothing.
        if (d !== 'deny') Alert.alert('Too late', 'Atlantis stopped waiting for that answer, so nothing was done. Ask again if you still want it.');
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(d);
    };
    const timer = setTimeout(() => answer('deny'), CONFIRM_TIMEOUT_MS);
    const buttons = [
      { text: 'Deny', style: 'cancel' as const, onPress: () => answer('deny') },
      { text: 'Allow', onPress: () => answer('once') },
      ...(options.allowAlways ? [{ text: options.alwaysLabel ?? 'Always on this site', onPress: () => answer('site') }] : []),
    ];
    Alert.alert(title, message, buttons, { cancelable: true, onDismiss: () => answer('deny') });
  });
}
