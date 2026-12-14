import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { parsePlanText, planToText } from '../../../src/overnight/planText';
import { overnightChatTitle, runOvernightCoding } from '../../../src/coding/overnightCoding';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/coding/codingTool', () => ({ runCodingTask: jest.fn(async () => 'Added parser tests; 2 failures fixed.') }));

const actions: OvernightActions = {
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 0),
  miniapp: jest.fn(async () => 'ok'),
  code: jest.fn(async () => 'Done. The result is in the chat.\nmore'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
};

beforeEach(() => resetOvernightForTests());

test('a coding task is added from the builder', () => {
  const screen = render(<OvernightCard actions={actions} />);
  fireEvent.changeText(screen.getByTestId('overnight-code-task'), 'Add tests for the parser');
  fireEvent.press(screen.getByTestId('overnight-code-add'));
  expect(screen.getByText('1. Coding: Add tests for the parser')).toBeTruthy();
});

test('the text form writes and reads a coding line, a comma and a number staying in the task', () => {
  const items = [{ kind: 'code' as const, task: 'Fix the login bug,\n5 minutes max' }];
  const text = planToText(items, () => '');
  expect(text).toBe('code: Fix the login bug, 5 minutes max');
  expect(parsePlanText(text, () => undefined)).toEqual({ items: [{ kind: 'code', task: 'Fix the login bug, 5 minutes max' }], problems: [] });
  expect(parsePlanText('code:', () => undefined).problems[0]).toMatch(/what to build or fix/);
});

test('the overnight coding run keeps its reply as a coding chat', async () => {
  const before = useChatStore.getState().conversations.length;
  const note = await runOvernightCoding('Add tests for the parser');
  expect(note.split('\n')[0]).toBe(`Done. The result is in the chat "${overnightChatTitle('Add tests for the parser')}".`);
  const chat = useChatStore.getState().conversations[0];
  expect(useChatStore.getState().conversations).toHaveLength(before + 1);
  expect(chat.kind).toBe('coding');
  expect(chat.messages.map((m) => m.content)).toEqual(['Add tests for the parser', 'Added parser tests; 2 failures fixed.']);
  await expect(runOvernightCoding('  ')).rejects.toThrow(/Say what/);
});
