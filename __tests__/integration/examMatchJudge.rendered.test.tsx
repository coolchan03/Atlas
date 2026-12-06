/**
 * The model judges topics the keyword check missed: a preparer-conduct passage teaches "Circular 230 and preparer rules" in other words,
 * so the topic moves out of the gaps. The on-device model is the boundary and is faked here; SQLite is the real one.
 */
import { installRealSqlite } from '../harness/sqliteFake';
import { requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { courseId: 'c1' } }),
}));
jest.mock('../../src/study/engine', () => ({
  ...jest.requireActual('../../src/study/engine'),
  askModel: jest.fn(async (_system: string, user: string) => (user.includes('Circular 230') ? 'YES' : 'NO')),
}));

const para = (text: string, n: number) => Array.from({ length: n }, (_, i) => ({ content: `${text} ${i}`, position: i }));

it('a topic the books teach in other words counts as covered once the model has read them', async () => {
  installRealSqlite();
  const rtl = requireRTL();
  const React = require('react');
  const { ragService } = require('../../src/services/rag');
  const { useProjectStore } = require('../../src/stores/projectStore');
  const { useTopics } = require('../../src/topics/store');
  const { TopicBoardScreen } = require('../../src/topics/TopicScreens');
  const project = useProjectStore.getState().createProject({ name: 'Tax books', description: '', systemPrompt: '', icon: '#10B981' });
  await ragService.appendProjectDocuments([{ projectId: project.id, name: 'Tax book.pdf', path: '/x', size: 10, enabled: true, createdAt: '2026-01-01',
    chunks: [...para('Practitioners before the IRS must follow the conduct rules that govern return preparers and their duties of competence', 3)] }]);
  useTopics.setState({ courses: [{ id: 'c1', topic: 'Tax', title: 'Tax book', summary: '', style: '', theme: 'Tax', request: { topic: 'Tax', goal: '', level: '', how: '', minutes: 15 },
    squares: [{ key: 's1', format: 'lesson', title: 'Basis', focus: 'Basis of property', unit: 'U1' }, { key: 's2', format: 'quiz', title: 'Final quiz', focus: 'All', unit: 'U1', checkpoint: true }],
    content: {}, progress: { s1: { stars: 3 } }, createdAt: 1, sources: [], projectId: project.id }] });
  const view = rtl.render(React.createElement(TopicBoardScreen));
  rtl.fireEvent.press(view.getByTestId('course-tools-toggle'));
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('exam-match-REG')); });
  await rtl.waitFor(() => expect(view.getByTestId('exam-match-result')).toBeTruthy());
  // Keywords alone find nothing here to add (the lesson on the board is about basis), so the heading below only appears when the model's
  // verdict says the books teach the topic, and then the topic is listed under it.
  expect(view.getByText(/In your books, not on the board yet/)).toBeTruthy();
  expect(view.getByText('• Circular 230 and preparer rules')).toBeTruthy();
});
