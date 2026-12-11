/**
 * The offline tools a person reaches from home: the home tiles open their screens, the learning path builds a week plan,
 * and resume tools check a resume and copy the name and title into About me.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), getParent: () => ({ navigate: mockNavigate }) }),
}));

import { HomeToolTiles } from '../../../src/screens/HomeScreen/HomeToolTiles';
import { LearningPathScreen } from '../../../src/study/LearningPathScreen';
import { ResumeToolsScreen } from '../../../src/resume/ResumeToolsScreen';
import { useAboutMe, EMPTY_ABOUT } from '../../../src/stores/aboutMeStore';

beforeEach(() => {
  mockNavigate.mockClear();
  useAboutMe.setState({ about: { ...EMPTY_ABOUT } });
});

describe('home tool tiles', () => {
  it('opens the coding rules and learning path screens from home', () => {
    const screen = render(<HomeToolTiles />);
    fireEvent.press(screen.getByTestId('home-coding-rules'));
    expect(mockNavigate).toHaveBeenLastCalledWith('CodingRules');
    fireEvent.press(screen.getByTestId('home-learning-path'));
    expect(mockNavigate).toHaveBeenLastCalledWith('LearningPath');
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

  it('reviews the resume and lists posting keywords it lacks', () => {
    const screen = render(<ResumeToolsScreen />);
    fireEvent.changeText(screen.getByTestId('resume-text'), resume);
    fireEvent.changeText(screen.getByTestId('resume-posting'), 'Looking for Python and Tableau experience');
    fireEvent.press(screen.getByTestId('resume-check'));
    expect(screen.getByText('- Missing section: Education')).toBeTruthy();
    expect(screen.getByTestId('resume-missing').props.children).toContain('python');
  });

  it('copies the name and title into About me', () => {
    const screen = render(<ResumeToolsScreen />);
    fireEvent.changeText(screen.getByTestId('resume-text'), resume);
    fireEvent.press(screen.getByTestId('resume-use-about'));
    expect(useAboutMe.getState().about.name).toBe('Jane Doe');
    expect(useAboutMe.getState().about.work).toBe('Data Analyst');
    expect(screen.getByTestId('resume-copied').props.children).toBe('Jane Doe, Data Analyst');
  });
});
