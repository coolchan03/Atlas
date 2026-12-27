/**
 * A new chat gets its id after the first send. The message box must stay mounted so focus and the keyboard stay alive
 * and the person can type while the reply streams.
 */
import React, { useEffect } from 'react';
import { TextInput, View } from 'react-native';
import { render } from '@testing-library/react-native';
import { useStableComposerKey } from '../../../src/screens/ChatScreen/useStableComposerKey';

let mounts = 0;

const Box: React.FC<{ chatId: string | null }> = ({ chatId }) => {
  const key = useStableComposerKey(chatId, chatId ?? 'new-chat-composer');
  return <Composer key={key} />;
};

const Composer: React.FC = () => {
  useEffect(() => { mounts += 1; }, []);
  return <View><TextInput testID="box" editable /></View>;
};

it('keeps the message box mounted when a new chat gets its id, and remounts on a real chat switch', () => {
  mounts = 0;
  const view = render(<Box chatId={null} />);
  expect(view.getByTestId('box')).toBeTruthy();
  expect(mounts).toBe(1);
  view.rerender(<Box chatId="chat-1" />);
  expect(view.getByTestId('box')).toBeTruthy();
  expect(mounts).toBe(1);
  view.rerender(<Box chatId="chat-2" />);
  expect(mounts).toBe(2);
});
