import { Alert } from 'react-native';
import { confirm } from '../../../src/atlasTools/deviceTools';
import { registerRemoteAsker } from '../../../src/messaging/remoteApprovals';

afterEach(() => registerRemoteAsker(null));

it('the phone can answer a question the computer asked', async () => {
  const settle = jest.fn();
  let answerFromPhone!: (v: boolean | null) => void;
  registerRemoteAsker(() => ({ answer: new Promise((r) => { answerFromPhone = r; }), settle }));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const result = confirm('Run a command?', 'git push', 'Run');
  answerFromPhone(true);
  await expect(result).resolves.toBe(true);
  expect(settle).not.toHaveBeenCalled();
});

it('an answer on the computer is passed to the phone', async () => {
  const settle = jest.fn();
  registerRemoteAsker(() => ({ answer: new Promise(() => undefined), settle }));
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.[0]?.onPress?.(); });
  await expect(confirm('Delete a file?', 'a.txt', 'Delete')).resolves.toBe(false);
  expect(settle).toHaveBeenCalledWith('here-no');
});

it('works as before with no phone paired', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.[1]?.onPress?.(); });
  await expect(confirm('Run?', 'ls', 'Run')).resolves.toBe(true);
});
