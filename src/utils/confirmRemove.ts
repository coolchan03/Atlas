import { Alert } from 'react-native';

/** One tap must not destroy something a person made. Ask first, and name the thing being removed. */
export function confirmRemove(what: string, remove: () => void, detail = 'This cannot be undone.'): void {
  Alert.alert(`Delete ${what}?`, detail, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: remove },
  ]);
}
