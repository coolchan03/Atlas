/**
 * The look of a Word document, chosen by the person: one place for the choice, used by every export of text the model wrote (a
 * lesson, a report, an artifact). Pure choices are data; the Alert is the only device part.
 */
import { Alert } from 'react-native';
import type { DocumentStyle } from './docxExport';

export const LOOK_CHOICES: ReadonlyArray<{ label: string; look: DocumentStyle }> = [
  { label: 'Plain', look: 'plain' },
  { label: 'Professional', look: 'professional' },
  { label: 'Pretty', look: 'pretty' },
];

/** Asks which look the Word file should have. Resolves to the look, or null when the person cancels. */
export function chooseDocumentLook(title = 'Look of the document'): Promise<DocumentStyle | null> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      undefined,
      [
        ...LOOK_CHOICES.map((c) => ({ text: c.label, onPress: () => resolve(c.look) })),
        { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}
