/** Upload a resume once on the Resume tools screen: it is read at once, its changes are listed, and it is kept and copied to Downloads. The text is never shown in a box. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { pick } from '@react-native-documents/picker';
import { ResumeToolsScreen } from '../../../src/resume/ResumeToolsScreen';
import { useResumeFiles, resumeNote } from '../../../src/resume/resumeStore';
import { documentService } from '../../../src/services/documentService';
import { llmService } from '../../../src/services/llm';
import * as exportFiles from '../../../src/study/exportFiles';

const WORDS = 'Jane Doe\nData Analyst\nExperience\n- Built dashboards used by 40 people';
const TAILORED = `# Jane Doe\n\n## Experience\n- Built dashboards used by 40 people, with Python and Tableau\n- Led a weekly reporting review for the finance team across three quarters\n\n## Skills\nPython, Tableau, SQL, stakeholder reporting, forecasting, data cleaning`;
const CHANGES = '- Add a number to the Built bullet\n- Name the tools you used';

/** The model answers the review with a short list and the rewrite with a resume, by what the prompt asks for. */
const answerFor = (reply: string) => async (messages: Array<{ content: string }>) => {
  const prompt = JSON.stringify(messages);
  if (prompt.includes('list the changes')) return reply;
  return TAILORED;
};

beforeEach(() => {
  useResumeFiles.setState({ files: [] });
  (pick as jest.Mock).mockResolvedValueOnce([{ uri: 'file:///phone/Jane_CV.pdf', name: 'Jane_CV.pdf', type: 'application/pdf', size: 900 }]);
  // The device boundary: the PDF reader returns the words in the file.
  jest.spyOn(documentService, 'processDocumentFromPath').mockResolvedValue({ id: 'd1', type: 'document', uri: 'file:///app/Jane_CV.pdf', fileName: 'Jane_CV.pdf', textContent: WORDS });
  (RNFS as any).copyFile = jest.fn(async () => undefined);
  (RNFS as any).DownloadDirectoryPath = '/storage/Download';
  (RNFS as any).CachesDirectoryPath = '/mock/caches';
  jest.spyOn(llmService, 'isCurrentlyGenerating').mockReturnValue(false);
  jest.spyOn(llmService, 'generateResponse').mockImplementation(answerFor('No changes needed.') as any);
});

it('reads an uploaded resume, lists what should change, and saves the changes as a new file on request', async () => {
  (llmService.generateResponse as jest.Mock).mockImplementation(answerFor(CHANGES) as any);
  const screen = render(<ResumeToolsScreen />);

  fireEvent.press(screen.getByTestId('resume-upload'));
  await waitFor(() => expect(screen.getByTestId('resume-change-0')).toBeTruthy());
  // The changes come from the rule checks and from the model; the text itself is not in any box.
  expect(screen.getByText('- Add a number to the Built bullet')).toBeTruthy();
  expect(screen.getByText('- Missing section: Skills')).toBeTruthy();
  expect(screen.queryByTestId('resume-text')).toBeNull();
  expect(screen.queryByDisplayValue(WORDS)).toBeNull();

  fireEvent.press(screen.getByTestId('resume-apply'));
  await waitFor(() => expect(screen.getByTestId('resume-applied').props.children).toContain('Jane_CV - updated.pdf'));
  const names = useResumeFiles.getState().files.map((f) => f.name);
  expect(names).toEqual(['Jane_CV - updated.pdf', 'Jane_CV.pdf']);
  expect(useResumeFiles.getState().inUseId).toBe(useResumeFiles.getState().files[0].id);
  expect((llmService.generateResponse as jest.Mock).mock.calls.at(-1)[0][0].content).toContain('Add a number to the Built bullet');
});

it('keeps an uploaded CV, copies it to Downloads and tells the browser', async () => {
  (llmService.generateResponse as jest.Mock).mockImplementation(answerFor(CHANGES) as any);
  const screen = render(<ResumeToolsScreen />);
  expect(screen.getByTestId('resume-files-empty')).toBeTruthy();

  fireEvent.press(screen.getByTestId('resume-upload'));
  await waitFor(() => expect(screen.getByText('CV: Jane_CV.pdf (in use)')).toBeTruthy());
  const [file] = useResumeFiles.getState().files;
  expect(file.kind).toBe('cv');
  await waitFor(() => expect(useResumeFiles.getState().files[0].changes?.length).toBeGreaterThan(0));

  await act(async () => { fireEvent.press(screen.getByTestId(`resume-share-${file.id}`)); });
  await waitFor(() => expect(screen.getByTestId('resume-note').props.children).toContain('Saved to Downloads as Jane_CV.pdf'));
  expect((RNFS as any).copyFile).toHaveBeenCalledWith('/app/Jane_CV.pdf', '/storage/Download/Jane_CV.pdf');
  expect(resumeNote(useResumeFiles.getState().files)).toContain('pick that file');

  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(((_title: string, _message: string, buttons?: Array<{ text?: string; onPress?: () => void }>) => {
    buttons?.find((button) => button.text === 'Remove')?.onPress?.();
  }) as never);
  fireEvent.press(screen.getByTestId(`resume-remove-${file.id}`));
  expect(alert).toHaveBeenCalledWith('Remove this resume?', expect.stringContaining('Jane_CV.pdf'), expect.any(Array));
  expect(useResumeFiles.getState().files).toHaveLength(0);
  expect(useResumeFiles.getState().inUseId).toBeNull();
  expect(screen.getByTestId('resume-files-empty')).toBeTruthy();
  alert.mockRestore();
});

it('moves the in-use resume to the next file and clears it when the last one is removed', () => {
  useResumeFiles.setState({ files: [], inUseId: null });
  const first = useResumeFiles.getState().add({ kind: 'resume', name: 'first.pdf', uri: '/first.pdf', text: 'first' });
  const second = useResumeFiles.getState().add({ kind: 'resume', name: 'second.pdf', uri: '/second.pdf', text: 'second' });
  useResumeFiles.getState().setInUse(second);
  useResumeFiles.getState().remove(second);
  expect(useResumeFiles.getState().inUseId).toBe(first);
  useResumeFiles.getState().remove(first);
  expect(useResumeFiles.getState().inUseId).toBeNull();
});

it('uses the browser save dialog on web so the file can be picked on a website', async () => {
  const RN = require('react-native');
  const originalOS = RN.Platform.OS;
  const originalDoc = (globalThis as { document?: unknown }).document;
  RN.Platform.OS = 'android';
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {} });
  try {
    useResumeFiles.setState({ files: [{ id: 'r-web', kind: 'resume', name: 'Resume.pdf', uri: '/atlas/files/Resume.pdf', text: WORDS, addedAt: 1 }] });
    const save = jest.spyOn(exportFiles, 'saveExistingFile').mockResolvedValue('Resume.pdf');
    const screen = render(<ResumeToolsScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId('resume-share-r-web')); });
    await waitFor(() => expect(screen.getByTestId('resume-note').props.children).toContain('Saved Resume.pdf'));
    expect(save).toHaveBeenCalledWith('/atlas/files/Resume.pdf', 'Resume.pdf', 'application/pdf');
    expect((RNFS as any).copyFile).not.toHaveBeenCalled();
    save.mockRestore();
  } finally {
    RN.Platform.OS = originalOS;
    if (originalDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDoc });
  }
});

it('says so when the file has no readable words', async () => {
  (documentService.processDocumentFromPath as jest.Mock).mockResolvedValue({ id: 'd2', type: 'document', uri: 'file:///app/scan.pdf', textContent: '' });
  const screen = render(<ResumeToolsScreen />);
  fireEvent.press(screen.getByTestId('resume-upload'));
  await waitFor(() => expect(screen.getByTestId('resume-upload-error')).toBeTruthy());
  expect(useResumeFiles.getState().files).toHaveLength(0);
});

describe('tailor to a posting', () => {
  const seed = () => useResumeFiles.setState({ files: [{ id: 'r0', kind: 'resume', name: 'Resume.pdf', uri: 'file:///r0.pdf', text: WORDS, addedAt: 1 }] });

  it('saves the rewritten resume as a new file beside the original', async () => {
    seed();
    const ask = jest.spyOn(llmService, 'generateResponse').mockResolvedValue(TAILORED);
    const screen = render(<ResumeToolsScreen />);
    fireEvent.changeText(screen.getByTestId('resume-posting'), 'We need an analyst with Python and Tableau.');
    fireEvent.press(screen.getByTestId('resume-tailor'));
    await waitFor(() => expect(useResumeFiles.getState().files).toHaveLength(2));
    const [file] = useResumeFiles.getState().files;
    expect(file.name).toBe('Resume - tailored.pdf');
    expect(file.text).toContain('Tableau');
    expect(JSON.stringify(ask.mock.calls[0][0])).toContain('Never invent');
    expect(JSON.stringify(ask.mock.calls[0][0])).toContain('Jane Doe');
  });

  it('keeps the stored resumes and says so when the model returns nothing usable', async () => {
    seed();
    jest.spyOn(llmService, 'generateResponse').mockResolvedValue('Sorry, I cannot help with that.');
    const screen = render(<ResumeToolsScreen />);
    fireEvent.changeText(screen.getByTestId('resume-posting'), 'Analyst wanted.');
    fireEvent.press(screen.getByTestId('resume-tailor'));
    await waitFor(() => expect(screen.getByTestId('resume-tailor-error')).toBeTruthy());
    expect(useResumeFiles.getState().files).toHaveLength(1);
  });
});
