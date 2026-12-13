/** Upload a resume once on the Resume tools screen: it is kept, shown, loaded into the tools, copied to Downloads, and the browser knows about it. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { pick } from '@react-native-documents/picker';
import { ResumeToolsScreen } from '../../../src/resume/ResumeToolsScreen';
import { useResumeFiles, resumeNote } from '../../../src/resume/resumeStore';
import { documentService } from '../../../src/services/documentService';

const WORDS = 'Jane Doe\nData Analyst\nExperience\n- Built dashboards used by 40 people';

beforeEach(() => {
  useResumeFiles.setState({ files: [] });
  (pick as jest.Mock).mockResolvedValueOnce([{ uri: 'file:///phone/Jane_CV.pdf', name: 'Jane_CV.pdf', type: 'application/pdf', size: 900 }]);
  // The device boundary: the PDF reader returns the words in the file.
  jest.spyOn(documentService, 'processDocumentFromPath').mockResolvedValue({ id: 'd1', type: 'document', uri: 'file:///app/Jane_CV.pdf', fileName: 'Jane_CV.pdf', textContent: WORDS });
  (RNFS as any).copyFile = jest.fn(async () => undefined);
  (RNFS as any).DownloadDirectoryPath = '/storage/Download';
});

it('keeps an uploaded CV, loads it into the tools, copies it to Downloads and tells the browser', async () => {
  const screen = render(<ResumeToolsScreen />);
  expect(screen.getByTestId('resume-files-empty')).toBeTruthy();

  fireEvent.press(screen.getByTestId('resume-upload'));
  await waitFor(() => expect(screen.getByText('CV: Jane_CV.pdf')).toBeTruthy());
  const [file] = useResumeFiles.getState().files;
  expect(file.kind).toBe('cv');

  fireEvent.press(screen.getByTestId(`resume-use-${file.id}`));
  expect(screen.getByTestId('resume-text').props.value).toBe(WORDS);

  await act(async () => { fireEvent.press(screen.getByTestId(`resume-share-${file.id}`)); });
  await waitFor(() => expect(screen.getByTestId('resume-note').props.children).toContain('Saved to Downloads as Jane_CV.pdf'));
  expect((RNFS as any).copyFile).toHaveBeenCalledWith('/app/Jane_CV.pdf', '/storage/Download/Jane_CV.pdf');
  expect(resumeNote(useResumeFiles.getState().files)).toContain('pick that file');

  fireEvent.press(screen.getByTestId(`resume-remove-${file.id}`));
  expect(useResumeFiles.getState().files).toHaveLength(0);
  expect(screen.getByTestId('resume-files-empty')).toBeTruthy();
});

it('says so when the file has no readable words', async () => {
  (documentService.processDocumentFromPath as jest.Mock).mockResolvedValue({ id: 'd2', type: 'document', uri: 'file:///app/scan.pdf', textContent: '' });
  const screen = render(<ResumeToolsScreen />);
  fireEvent.press(screen.getByTestId('resume-upload'));
  await waitFor(() => expect(screen.getByTestId('resume-upload-error')).toBeTruthy());
  expect(useResumeFiles.getState().files).toHaveLength(0);
});

describe('tailor to a posting', () => {
  const { llmService } = require('../../../src/services/llm');
  const TAILORED = `# Jane Doe\n\n## Experience\n- Built dashboards used by 40 people, with Python and Tableau\n- Led a weekly reporting review for the finance team across three quarters\n\n## Skills\nPython, Tableau, SQL, stakeholder reporting, forecasting, data cleaning`;

  it('saves the rewritten resume as a new file beside the original', async () => {
    jest.spyOn(llmService, 'isCurrentlyGenerating').mockReturnValue(false);
    const ask = jest.spyOn(llmService, 'generateResponse').mockResolvedValue(TAILORED);
    (RNFS as any).CachesDirectoryPath = '/mock/caches';
    const screen = render(<ResumeToolsScreen />);
    fireEvent.changeText(screen.getByTestId('resume-text'), WORDS);
    fireEvent.changeText(screen.getByTestId('resume-posting'), 'We need an analyst with Python and Tableau.');
    fireEvent.press(screen.getByTestId('resume-tailor'));
    await waitFor(() => expect(useResumeFiles.getState().files).toHaveLength(1));
    const [file] = useResumeFiles.getState().files;
    expect(file.name).toBe('Resume - tailored.pdf');
    expect(file.text).toContain('Tableau');
    expect(JSON.stringify(ask.mock.calls[0][0])).toContain('Never invent');
    expect(JSON.stringify(ask.mock.calls[0][0])).toContain('Jane Doe');
  });

  it('keeps the stored resumes and says so when the model returns nothing usable', async () => {
    jest.spyOn(llmService, 'isCurrentlyGenerating').mockReturnValue(false);
    jest.spyOn(llmService, 'generateResponse').mockResolvedValue('Sorry, I cannot help with that.');
    const screen = render(<ResumeToolsScreen />);
    fireEvent.changeText(screen.getByTestId('resume-text'), WORDS);
    fireEvent.changeText(screen.getByTestId('resume-posting'), 'Analyst wanted.');
    fireEvent.press(screen.getByTestId('resume-tailor'));
    await waitFor(() => expect(screen.getByTestId('resume-tailor-error')).toBeTruthy());
    expect(useResumeFiles.getState().files).toHaveLength(0);
  });
});
