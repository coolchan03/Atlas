/**
 * The offline tools a person reaches from home: the home tiles open their screens, the learning path builds a week plan,
 * and resume tools read a resume and copy the name and title into About me.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), getParent: () => ({ navigate: mockNavigate }) }),
}));

import { HomeToolTiles } from '../../../src/screens/HomeScreen/HomeToolTiles';
import { LearningPathScreen } from '../../../src/study/LearningPathScreen';
import { ResumeToolsScreen } from '../../../src/resume/ResumeToolsScreen';
import { useAboutMe, EMPTY_ABOUT } from '../../../src/stores/aboutMeStore';
import { useResumeFiles } from '../../../src/resume/resumeStore';

beforeEach(() => {
  mockNavigate.mockClear();
  useAboutMe.setState({ about: { ...EMPTY_ABOUT } });
});

describe('home tool tiles', () => {
  it('opens the code workspace and learning path screens from home', () => {
    const screen = render(<HomeToolTiles />);
    fireEvent.press(screen.getByTestId('home-code-workspace'));
    expect(mockNavigate).toHaveBeenLastCalledWith('CodeWorkspace');
    fireEvent.press(screen.getByTestId('home-documents-workspace'));
    expect(mockNavigate).toHaveBeenLastCalledWith('DocumentsWorkspace');
    fireEvent.press(screen.getByTestId('home-learning-path'));
    expect(mockNavigate).toHaveBeenLastCalledWith('LearningPath');
  });

  it('no longer lists My practice or the unusual tools as separate home tiles', () => {
    const screen = render(<HomeToolTiles />);
    for (const id of ['home-my-practice', 'home-journal', 'home-time-capsule', 'home-people', 'home-pdf-forms', 'home-database', 'home-widget-designer']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByTestId('home-widgets')).toBeTruthy();
  });
});

describe('learning path screen', () => {
  it('builds a week-by-week plan with the prerequisites the person listed', () => {
    const screen = render(<LearningPathScreen />);
    fireEvent.changeText(screen.getByTestId('path-goal'), 'Basic statistics');
    fireEvent.changeText(screen.getByTestId('path-weeks'), '4');
    fireEvent.changeText(screen.getByTestId('path-prereqs'), 'Algebra\n\nFractions');
    fireEvent.press(screen.getByTestId('path-build'));
    expect(screen.getByTestId('path-result')).toBeTruthy();
    expect(screen.getByText('- Algebra')).toBeTruthy();
    expect(screen.getByText('- Fractions')).toBeTruthy();
    expect(screen.getByTestId('path-week-4')).toBeTruthy();
    expect(screen.queryByTestId('path-week-5')).toBeNull();
  });

  it('says what is missing when there is no goal', () => {
    const screen = render(<LearningPathScreen />);
    fireEvent.press(screen.getByTestId('path-build'));
    expect(screen.getByTestId('path-error').props.children).toBe('Name the goal first.');
    expect(screen.queryByTestId('path-result')).toBeNull();
  });
});

describe('resume tools screen', () => {
  const resume = 'Jane Doe\nData Analyst\nExperience\n- Built dashboards for sales\nSkills\n- SQL, Excel';
  const seedResume = () => useResumeFiles.setState({ files: [{ id: 'r1', kind: 'resume', name: 'Jane.pdf', uri: 'file:///jane.pdf', text: resume, addedAt: 1 }] });

  it('reviews the resume and lists posting keywords it lacks', async () => {
    const { llmService } = require('../../../src/services/llm');
    jest.spyOn(llmService, 'isCurrentlyGenerating').mockReturnValue(false);
    jest.spyOn(llmService, 'generateResponse').mockResolvedValue('No changes needed.');
    seedResume();
    const screen = render(<ResumeToolsScreen />);
    fireEvent.press(screen.getByTestId('resume-review'));
    await waitFor(() => expect(screen.getByText('- Missing section: Education')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('resume-posting'), 'Looking for Python and Tableau experience');
    expect(screen.getByTestId('resume-missing').props.children).toContain('python');
  });

  it('copies the name and title into About me', () => {
    seedResume();
    const screen = render(<ResumeToolsScreen />);
    fireEvent.press(screen.getByTestId('resume-use-about'));
    expect(useAboutMe.getState().about.name).toBe('Jane Doe');
    expect(useAboutMe.getState().about.work).toBe('Data Analyst');
    expect(screen.getByTestId('resume-copied').props.children).toBe('Jane Doe, Data Analyst');
  });
});
