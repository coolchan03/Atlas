import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { lessonCards, lessonCardsSubject, lessonTopicInput } from '../../src/language/lessonDeckInput';
import { useReviewCards } from '../../src/learning/reviewCardsStore';
import { LessonCardsScreen } from '../../src/language/LessonCardsScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { title: 'Greetings' } }),
}));

beforeEach(() => useReviewCards.setState({ cards: {} }));

it('turns each drilled word into one card and keeps one deck per lesson', () => {
  const deck = lessonTopicInput('Greetings', [{ kind: 'pick', item: { en: 'hello', t: 'hola' } }, { kind: 'pick', item: { en: 'hello', t: 'hola' } }, { kind: 'pick', item: { en: 'good night', t: 'buenas noches' } }] as never);
  const cards = lessonCards(deck);
  expect(cards).toEqual([
    { question: 'How do you say "hello"?', answer: 'hola', topic: 'Greetings' },
    { question: 'How do you say "good night"?', answer: 'buenas noches', topic: 'Greetings' },
  ]);
  const add = useReviewCards.getState().addCards;
  expect(add(lessonCardsSubject('Greetings'), cards)).toBe(2);
  expect(add(lessonCardsSubject(' greetings '), cards)).toBe(0);
});

it('shows the deck and the answer on request, with no make button', () => {
  useReviewCards.getState().addCards(lessonCardsSubject('Greetings'), [{ question: 'How do you say "hello"?', answer: 'hola', topic: 'Greetings' }]);
  const screen = render(<LessonCardsScreen />);
  expect(screen.getByText('How do you say "hello"?')).toBeTruthy();
  expect(screen.queryByTestId('cards-make')).toBeNull();
  const id = useReviewCards.getState().cards[lessonCardsSubject('Greetings')][0].id;
  fireEvent.press(screen.getByTestId(`card-show-${id}`));
  expect(screen.getByTestId(`card-answer-${id}`).props.children).toBe('hola');
});
