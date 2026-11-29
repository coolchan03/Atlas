/** One tap after a meeting makes the minutes, review cards, reminders for dated items and a follow-up email; a second tap does not double anything. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => {
  const nav = { navigate: jest.fn(), goBack: jest.fn() };
  return { useNavigation: () => nav, useRoute: () => ({ params: { id: 'rec1' } }), useFocusEffect: () => {}, useIsFocused: () => true };
});
const u = (speaker: number, start: number, text: string) => ({ speaker, start, end: start + 5, text });

it('makes minutes, cards, reminders and an email in one tap, and does not double them on a second tap', () => {
  installNativeBoundary({ fs: true });
  const React = require('react');
  const rtl = requireRTL();
  const { useRecordings } = require('../../../src/atlasRecorder/store');
  const { useSchedule } = require('../../../src/schedule/store');
  const { useCards } = require('../../../src/cards/store');
  const { useArtifacts } = require('../../../src/artifacts/store');
  const { RecordingDetailScreen } = require('../../../src/atlasRecorder/RecordingDetailScreen');
  useSchedule.setState({ tasks: [] }); useCards.setState({ cards: [] }); useArtifacts.setState({ artifacts: [] });
  useRecordings.setState({ recordings: [{
    id: 'rec1', title: 'Budget call', createdAt: new Date().toISOString(), durationSec: 60, audioPath: '/a.wav', status: 'done', labelled: true,
    speakerNames: { 0: 'Dana', 1: 'Lee' },
    utterances: [
      u(0, 0, 'Thanks for joining. We decided to go with the cheaper vendor. I will send the revised budget by Friday.'),
      u(1, 10, 'Great. Can you book the meeting room for next week? What about the travel costs for the team this year?'),
    ],
  }] });
  const view = rtl.render(React.createElement(RecordingDetailScreen));
  rtl.fireEvent.press(view.getByTestId('pack-run'));
  expect(view.getByTestId('pack-result').props.children.join('')).toMatch(/2 action items found\)\. 2 review cards added\. 2 reminders set\./);
  const docs = useArtifacts.getState().artifacts.filter((a: { kind: string }) => a.kind === 'document');
  expect(docs).toHaveLength(1);
  expect(docs[0].title).toBe('Minutes: Budget call');
  expect(JSON.parse(docs[0].data).text).toMatch(/cheaper vendor/);
  const email = view.getByTestId('pack-email').props.children;
  expect(email).toMatch(/^Follow-up: Budget call/);
  expect(email).toMatch(/Decisions\n- .*cheaper vendor/);
  expect(email).toMatch(/Dana: Send the revised budget by Friday \([A-Z][a-z]+day, /);
  expect(email).not.toMatch(/by Friday \(by/);
  expect(email).not.toMatch(/Still open\n- Can you book/);
  expect(email).toMatch(/Still open\n- What about the travel costs/);

  rtl.fireEvent.press(view.getByTestId('pack-run'));
  expect(useSchedule.getState().tasks).toHaveLength(2);
  expect(useCards.getState().cards).toHaveLength(2);
  expect(useArtifacts.getState().artifacts.filter((a: { kind: string }) => a.kind === 'document')).toHaveLength(1);
  expect(view.getByTestId('pack-result').props.children.join('')).toMatch(/0 reminders set/);
});
