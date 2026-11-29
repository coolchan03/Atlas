/** Scan to PDF: a chosen photo is read by the model's eyes (the device boundary), the text can be corrected, and the saved file is a real PDF holding the unchanged photo with the corrected text hidden behind it. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
const mockSees = { reply: '' };
jest.mock('../../src/services/llm', () => ({ llmService: { supportsVision: () => true, generateResponse: jest.fn(async () => mockSees.reply) } }));
jest.mock('../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async () => undefined) }));
jest.mock('../../src/services/llmJobQueue', () => ({ runBackgroundJob: (fn: () => unknown) => fn() }));
const mockSaved: Array<{ fileName: string; bytes: string }> = [];
jest.mock('@react-native-documents/picker', () => ({
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' }, isErrorWithCode: () => false,
  saveDocuments: jest.fn(async ({ sourceUris, fileName }: { sourceUris: string[]; fileName: string }) => {
    mockSaved.push({ fileName, bytes: await require('react-native-fs').readFile(sourceUris[0].replace('file://', ''), 'base64') });
    return [{ name: fileName }];
  }),
}));

it('reads a page, lets the text be fixed, and saves a PDF with the photo and hidden text', async () => {
  const boundary = installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ScanScreen } = require('../../src/scan/ScanScreen');
  const { toBase64 } = require('../../src/atlasVoice/jingles');
  const photo = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 3, 0x20, 4, 0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]); // 1024 x 800, colour
  await (boundary.fs!.module as any).writeFile('/mock/image.jpg', toBase64(photo), 'base64'); // what the picker's mock hands back is file:///mock/image.jpg
  const view = rtl.render(React.createElement(ScanScreen));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('scan-library')); });
  expect(await view.findByTestId('scan-page-1')).toBeTruthy();

  mockSees.reply = 'Invoice 4411\nTotal due: 120.00\nPay by Friday';
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('scan-read-1')); });
  await rtl.waitFor(() => expect(view.getByTestId('scan-text-1').props.value).toMatch(/Invoice 4411/));
  rtl.fireEvent.changeText(view.getByTestId('scan-text-1'), 'Invoice 4411\nTotal due: 125.00\nPay by Friday'); // the person fixes a misread number
  rtl.fireEvent.changeText(view.getByTestId('scan-title'), 'Invoice March');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('scan-make')); });
  expect(await view.findByText('Saved as Invoice March.pdf.')).toBeTruthy();

  const pdf = Buffer.from(mockSaved[0].bytes, 'base64').toString('latin1');
  expect(mockSaved[0].fileName).toBe('Invoice March.pdf');
  expect(pdf.startsWith('%PDF-1.4')).toBe(true);
  expect(pdf).toContain('(Total due: 125.00)'); // the corrected text, not the first reading
  expect(pdf).not.toContain('120.00');
  expect(pdf).toContain(Buffer.from(photo).toString('latin1')); // the photo as it came
  expect(pdf).toMatch(/\/Width 1024 \/Height 800/);
}, 30000);
