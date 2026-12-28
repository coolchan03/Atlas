/** Share failures stay visible (cancelling does not), and a held large paste is kept and warned about when storage fails. */
import React from 'react';
import { Alert, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import { EditorChrome } from '../../../src/artifacts/editors/EditorChrome';
import { useArtifacts } from '../../../src/artifacts/store';
import { useLongPaste } from '../../../src/components/ChatInput/LongPaste';
import { LONG_PASTE_CHARS, MAX_TOTAL_CHARS } from '../../../src/services/longMessage';

const ARTIFACT = { id: 'a1', title: 'Plan', format: 'markdown' as const, revisions: [{ id: 'r1', text: 'Plan body copy', createdAt: 1 }] };
const STATE = {
  artifactId: 'a1', title: 'Plan', format: 'markdown' as const, text: 'Plan body copy',
  baseRevisionId: 'r1', savedTitle: 'Plan', savedText: 'Plan body copy',
};

function shareButtons(alert: jest.SpyInstance): Array<{ text: string; onPress?: () => void }> {
  const call = alert.mock.calls.find((entry) => entry[0] === 'Share a copy?');
  return (call?.[2] ?? []) as Array<{ text: string; onPress?: () => void }>;
}

describe('EditorChrome sharing', () => {
  let alert: jest.SpyInstance;
  let share: jest.SpyInstance;

  beforeEach(() => {
    useArtifacts.setState({ artifacts: [ARTIFACT] });
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    share = jest.spyOn(Share, 'share');
  });

  afterEach(() => {
    alert.mockRestore();
    share.mockRestore();
  });

  function open(): ReturnType<typeof render> {
    return render(
      <EditorChrome instanceId="test" presentation="inline" compact={false} state={STATE} setState={jest.fn()} markSaved={jest.fn()} kind="document" selection="">body</EditorChrome>,
    );
  }

  it('shows an error when the share fails', async () => {
    share.mockRejectedValueOnce(new Error('share sheet failed'));
    const view = open();
    fireEvent.press(view.getByTestId('artifact-share'));
    const confirm = shareButtons(alert).find((b) => b.text === 'Share');
    expect(confirm).toBeTruthy();
    await act(async () => { confirm?.onPress?.(); await Promise.resolve(); });
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not share', 'share sheet failed'));
  });

  it('shows no error when the person cancels the share sheet', async () => {
    share.mockResolvedValueOnce({ action: Share.dismissedAction ?? 'dismissedAction' });
    const view = open();
    fireEvent.press(view.getByTestId('artifact-share'));
    const confirm = shareButtons(alert).find((b) => b.text === 'Share');
    await act(async () => { confirm?.onPress?.(); await Promise.resolve(); });
    expect(alert.mock.calls.some((entry) => entry[0] === 'Could not share')).toBe(false);

    alert.mockClear();
    share.mockRejectedValueOnce(new Error('User did not share'));
    fireEvent.press(view.getByTestId('artifact-share'));
    const confirmAgain = shareButtons(alert).find((b) => b.text === 'Share');
    await act(async () => { confirmAgain?.onPress?.(); await Promise.resolve(); });
    expect(alert.mock.calls.some((entry) => entry[0] === 'Could not share')).toBe(false);
  });

  it('shows no error when the share completes', async () => {
    share.mockResolvedValueOnce({ action: Share.sharedAction ?? 'sharedAction' });
    const view = open();
    fireEvent.press(view.getByTestId('artifact-share'));
    const confirm = shareButtons(alert).find((b) => b.text === 'Share');
    await act(async () => { confirm?.onPress?.(); await Promise.resolve(); });
    expect(alert.mock.calls.some((entry) => entry[0] === 'Could not share')).toBe(false);
    expect(share).toHaveBeenCalledWith({ title: 'Plan', message: 'Plan body copy' });
  });
});

describe('held long paste storage failures', () => {
  let alert: jest.SpyInstance;

  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    alert.mockRestore();
    (AsyncStorage.multiSet as jest.Mock).mockReset();
    await AsyncStorage.clear();
  });

  it('keeps the held text in memory, warns plainly, and can retry the save after storage fails', async () => {
    const onTooLong = jest.fn();
    const big = 'p'.repeat(LONG_PASTE_CHARS + 50);
    (AsyncStorage.multiSet as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
    const { result } = renderHook(() => useLongPaste(onTooLong, 'chat-save-fail'));

    await act(async () => { result.current.take(big); await Promise.resolve(); });
    await waitFor(() => expect(result.current.saveError).toMatch(/could not be saved on this device/));
    expect(result.current.held).toBe(big);
    expect(result.current.compose('typed tail')).toBe(`${big}\n\ntyped tail`);
    expect(alert).toHaveBeenCalledWith('Pasted text not saved', expect.stringMatching(/kept in this chat for now/));

    let saved = false;
    await act(async () => { saved = await result.current.retrySave(); });
    expect(saved).toBe(true);
    expect(result.current.saveError).toBe('');
    expect(await AsyncStorage.getItem(`atlas-long-paste:${encodeURIComponent('chat-save-fail')}`)).toBeTruthy();
  });

  it('keeps the pasted text in the box instead of clearing it when the combined paste is over the limit', async () => {
    const onTooLong = jest.fn();
    const first = 'a'.repeat(LONG_PASTE_CHARS + 10);
    const second = 'b'.repeat(MAX_TOTAL_CHARS - LONG_PASTE_CHARS + 10);
    const { result } = renderHook(() => useLongPaste(onTooLong, 'chat-too-long'));
    await act(async () => { result.current.take(first); await Promise.resolve(); });
    expect(result.current.held).toBe(first);
    let took = true;
    await act(async () => { took = result.current.take(second); await Promise.resolve(); });
    expect(took).toBe(false);
    expect(onTooLong).toHaveBeenCalledTimes(1);
    expect(result.current.held).toBe(first);
  });
});
