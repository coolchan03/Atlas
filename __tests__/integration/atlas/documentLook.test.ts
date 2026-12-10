/**
 * Any Word file of text the model wrote asks for a look first: the choice you make is the look the file gets, and cancel writes nothing.
 * Only the system Alert is faked.
 */
import { Alert } from 'react-native';
import { installNativeBoundary } from '../../harness/nativeBoundary';
import { chooseDocumentLook } from '../../../src/services/documentLook';
import { docxParts } from '../../../src/services/docxExport';

beforeEach(() => { installNativeBoundary({ fs: true }); jest.restoreAllMocks(); });

const pressLabelled = (label: string) => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
  (buttons as Array<{ text?: string; onPress?: () => void }>).find((b) => b.text === label)?.onPress?.();
});

it('gives the file the look the person picks', async () => {
  pressLabelled('Professional');
  const look = await chooseDocumentLook();
  expect(look).toBe('professional');
  const plain = docxParts('Notes', '# Notes\n\nA line.', 'plain');
  const chosen = docxParts('Notes', '# Notes\n\nA line.', look ?? 'plain');
  expect(chosen['word/document.xml']).not.toEqual(plain['word/document.xml']);
});

it('writes nothing when the person cancels', async () => {
  pressLabelled('Cancel');
  expect(await chooseDocumentLook()).toBeNull();
});
