/** Review cards end to end: make them from a document in My items, review them (show answer, knew it / not yet), and have the AI add some. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  const { useCards } = require('../../src/cards/store');
  useCards.setState({ cards: [] });
  return { tools, useCards, rtl: requireRTL(), React: require('react'), call: (n: string, a: object) => tools.callTool(n, a, { confirm: async () => true }) };
}
const DOC = '# Trip\n\nWe leave for Lisbon on the 3rd of June.\n\n## Money\n\nBudget: 1,500 euros for the whole trip';

it('makes cards from a document in My items, then reviews them one at a time', async () => {
  const { useCards, rtl, React, call } = setup();
  const doc: any = await call('office_create', { kind: 'document', title: 'Trip plan', content: DOC });
  const { ItemsScreen } = require('../../src/office/ItemsScreen');
  const items = rtl.render(React.createElement(ItemsScreen));
  rtl.fireEvent.press(items.getByTestId(`item-open-${doc.result.id}`));
  rtl.fireEvent.press(items.getByTestId('item-cards'));
  expect(items.getByTestId('item-message').props.children).toMatch(/2 cards added/);
  rtl.fireEvent.press(items.getByTestId('item-cards'));
  expect(items.getByTestId('item-message').props.children).toMatch(/already in Review cards/); // not added twice
  expect(useCards.getState().cards).toHaveLength(2);

  const { ReviewScreen } = require('../../src/cards/ReviewScreen');
  const review = rtl.render(React.createElement(ReviewScreen));
  expect(review.getByTestId('review-left').props.children.join('')).toMatch(/2 due · Document "Trip plan"/);
  expect(review.queryByTestId('review-back')).toBeNull(); // the answer waits until asked for
  rtl.fireEvent.press(review.getByTestId('review-show'));
  expect(review.getByTestId('review-back')).toBeTruthy();
  rtl.fireEvent.press(review.getByTestId('review-right'));
  expect(review.getByTestId('review-left').props.children.join('')).toMatch(/1 due/); // the one answered right is not due again today
  rtl.fireEvent.press(review.getByTestId('review-show'));
  rtl.fireEvent.press(review.getByTestId('review-wrong'));
  expect(review.getByTestId('review-left').props.children.join('')).toMatch(/1 due/); // the one missed is due again now
  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(((_t: string, _m: unknown, b: any) => { b?.find((x: any) => x.text === 'Remove')?.onPress?.(); }) as any);
  rtl.fireEvent.press(review.getByLabelText('Remove the deck Document "Trip plan"'));
  expect(alert).toHaveBeenCalled();
  expect(review.getByTestId('review-none')).toBeTruthy();
});

it('lets the AI add cards from a document or its own, and says how many are due', async () => {
  const { useCards, call } = setup();
  const doc: any = await call('office_create', { kind: 'document', title: 'Notes', content: DOC });
  expect((await call('cards_add', { from: 'document', id: doc.result.id })).result).toMatchObject({ added: 2, due: 2 });
  expect((await call('cards_add', { from: 'document', id: doc.result.id })).result.added).toBe(0);
  expect((await call('cards_add', { from: 'own', deck: 'Spanish verbs', cards: [{ front: 'to be (permanent)', back: 'ser' }, { front: 'to be (temporary)', back: 'estar' }] })).result.added).toBe(2);
  expect(useCards.getState().cards.filter((c: any) => c.deck === 'Spanish verbs')).toHaveLength(2);
  expect((await call('cards_add', { from: 'own' })).error).toMatch(/Give the cards/);
  expect((await call('cards_add', { from: 'graph' })).error).toMatch(/no knowledge graph/);
  expect((await call('cards_add', { from: 'document', id: 'nope' })).error).toMatch(/no document/);
});
