/** Accessibility labels and states on the project learning games. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import { seedApp } from '../../harness/monkeySeed';

it('labels match-game answers and source links for screen readers', () => {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  seedApp('full');
  const { ProjectLearningGame } = require('../../../src/components/ProjectLearningGame');
  const activity = {
    kind: 'match',
    title: 'Match',
    createdAt: 1,
    learningTerms: [
      { answer: 'lease', clue: 'Clue for lease', src: [1] },
      { answer: 'asset', clue: 'Clue for asset', src: [2] },
    ],
    sources: [{ n: 1, doc: 'Notes one' }, { n: 2, doc: 'Notes two' }],
  };
  const view = rtl.render(React.createElement(ProjectLearningGame, { activity, onOpenSource: jest.fn() }));

  expect(view.getByLabelText('Open source 1: Notes one').props.accessibilityRole).toBe('button');
  const answer = view.getByLabelText('lease');
  expect(answer.props.accessibilityRole).toBe('button');
  expect(answer.props.accessibilityState).toMatchObject({ disabled: false, selected: false });
  rtl.fireEvent.press(answer);
  expect(view.getByLabelText('lease').props.accessibilityState).toMatchObject({ disabled: true, selected: true });
  expect(view.getByLabelText('Next clue').props.accessibilityRole).toBe('button');
});
