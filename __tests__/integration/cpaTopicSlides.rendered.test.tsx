/**
 * A CPA topic's "Slides" button opens its deck in the existing presentation editor: the exam screen is mounted, the person taps
 * a topic's Slides button, and the Presentations route receives a title slide, a slide for the point and the review questions.
 * Only the navigator and the device boundary are faked.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: { code: 'FAR' } }),
}));

function open() {
  installNativeBoundary({ fs: true });
  mockNavigate.mockClear();
  const rtl = requireRTL();
  const React = require('react');
  const { ragService } = require('../../src/services/rag');
  jest.spyOn(ragService, 'getDocumentsByProject').mockResolvedValue([]);
  return { rtl, React, screens: require('../../src/cpa/CpaScreens'), cpa: require('../../src/cpa/store').useCpa };
}

it('opens a CPA topic as slides in the presentation editor', () => {
  const { rtl, React, screens, cpa } = open();
  require('../../src/cpa/setup').setupAllCpaExams();
  const topic = cpa.getState().exams.FAR!.topics.find((t: { name: string }) => t.name.length > 0)!;
  const view = rtl.render(React.createElement(screens.CpaExamScreen));
  rtl.fireEvent.press(view.getByTestId(`cpa-slides-${topic.id}`));
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  const [route, deck] = mockNavigate.mock.calls[0];
  expect(route).toBe('Presentations');
  expect(deck.name).toBe(topic.name.slice(0, 70));
  expect(deck.slides[0]).toMatchObject({ layout: 'title', title: topic.name });
  expect(deck.slides[1]).toMatchObject({ layout: 'bullets', title: topic.name, subtitle: 'Point 1 of 1' });
  expect(deck.slides.map((s: { title: string }) => s.title)).toEqual([topic.name, topic.name, 'Summary', 'Review questions']);
});
