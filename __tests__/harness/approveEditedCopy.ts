import { Alert } from 'react-native';

export interface EditPrompt { title: string; message: string }

/** Approve the real edit-review alert and retain its contents for integration assertions. */
export function approveEditedCopy(): EditPrompt[] {
  const prompts: EditPrompt[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation(((title: string, message: string, buttons: Array<{ text: string; onPress?: () => void }>) => {
    prompts.push({ title, message });
    buttons.find((button) => button.text === 'Save edited copy')?.onPress?.();
  }) as never);
  return prompts;
}

export function declineEditedCopy(): EditPrompt[] {
  const prompts: EditPrompt[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation(((title: string, message: string, buttons: Array<{ text: string; onPress?: () => void }>) => {
    prompts.push({ title, message });
    buttons.find((button) => button.text === 'Deny')?.onPress?.();
  }) as never);
  return prompts;
}
