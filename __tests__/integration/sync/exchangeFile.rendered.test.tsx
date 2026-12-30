/** Two devices with no network merge through encrypted files. Only the cipher, file system and pickers are faked. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

const chat = (id: string, text: string, updatedAt: string) => ({
  id, title: `Chat ${id}`, modelId: 'm', createdAt: '2026-01-01T00:00:00.000Z', updatedAt,
  messages: [{ id: 'm1', role: 'user', content: text, timestamp: 1 }],
});

it('carries chats both ways, shows what will change first, and settles on one conflict copy', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  RN.NativeModules.AtlasDevice = {
    encryptPortableBackup: async (text: string, pass: string) => `atlasbackup:v1:${Buffer.from(JSON.stringify({ pass, text })).toString('base64')}`,
    decryptPortableBackup: async (sealed: string, pass: string) => {
      const opened = JSON.parse(Buffer.from(sealed.slice('atlasbackup:v1:'.length), 'base64').toString());
      if (opened.pass !== pass) throw new Error('bad tag');
      return opened.text;
    },
  };
  const disk = new Map<string, string>();
  const RNFS = require('react-native-fs');
  RNFS.writeFile.mockImplementation(async (p: string, t: string) => { disk.set(p, t); });
  RNFS.appendFile = async (p: string, t: string) => { disk.set(p, (disk.get(p) ?? '') + t); };
  RNFS.readFile.mockImplementation(async (p: string) => disk.get(p) ?? '');
  RNFS.stat.mockImplementation(async (p: string) => ({ size: disk.get(p)?.length ?? 0, isFile: () => true }));
  RNFS.unlink.mockImplementation(async () => undefined);
  let saved = '';
  const picker = require('@react-native-documents/picker');
  picker.saveDocuments.mockImplementation(async ({ sourceUris, fileName }: any) => {
    saved = disk.get(sourceUris[0].replace('file://', ''))!;
    return [{ name: fileName, uri: 'content://saved' }];
  });
  let chosen = '';
  picker.pick.mockImplementation(async () => { disk.set('/picked', chosen); return [{ uri: 'file:///picked', name: 'x.atlasexchange' }]; });
  picker.keepLocalCopy.mockImplementation(async () => [{ status: 'success', localUri: 'file:///picked' }]);

  const AsyncStorage = require('@react-native-async-storage/async-storage');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { nearbySync } = require('../../../src/services/nearbySync');
  const { ExchangeFileSection } = require('../../../src/components/settings/ExchangeFileSection');
  const screen = render(<ExchangeFileSection />);
  const passphrase = 'correct horse battery';
  fireEvent.changeText(screen.getByTestId('exchange-passphrase'), passphrase);

  /** Makes the running app stand in for one of the two devices. */
  const become = async (id: string, conversations: unknown[]) => {
    await AsyncStorage.setItem('atlas-exchange-device-id-v1', id);
    // Swapping the store is not the person deleting chats.
    await nearbySync.suppressRemovals(async () => useChatStore.setState({ conversations }));
  };
  const save = async () => {
    fireEvent.press(screen.getByTestId('exchange-save'));
    await screen.findByText(/^Saved Atlantis-exchange-/);
    return saved;
  };
  const merge = async (file: string) => {
    chosen = file;
    fireEvent.changeText(screen.getByTestId('exchange-passphrase'), passphrase);
    fireEvent.press(screen.getByTestId('exchange-open'));
    const preview = await screen.findByTestId('exchange-preview');
    expect(useChatStore.getState().conversations.length).toBeGreaterThan(0);
    fireEvent.press(screen.getByTestId('exchange-merge'));
    await screen.findByText(/^Merged the file/);
    return preview;
  };
  const ids = () => useChatStore.getState().conversations.map((c: { id: string }) => c.id).sort();

  await become('file-deviceaaaa', [chat('shared', 'written on A', '2026-02-01T00:00:00.000Z'), chat('onlyA', 'a', '2026-02-01T00:00:00.000Z')]);
  const fromA = await save();
  expect(fromA).not.toContain('written on A');

  await become('file-devicebbbb', [chat('shared', 'written on B', '2026-02-02T00:00:00.000Z')]);
  chosen = fromA;
  fireEvent.press(screen.getByTestId('exchange-open'));
  expect(await screen.findByText(/Chats: 1 new, 0 updated, 1 kept as conflict copies/)).toBeTruthy();
  expect(ids()).toEqual(['shared']);
  await merge(fromA);
  const onB = ids();
  expect(onB).toHaveLength(3);
  fireEvent.changeText(screen.getByTestId('exchange-passphrase'), passphrase);
  const fromB = await save();
  const bChats = useChatStore.getState().conversations;

  await become('file-deviceaaaa', [chat('shared', 'written on A', '2026-02-01T00:00:00.000Z'), chat('onlyA', 'a', '2026-02-01T00:00:00.000Z')]);
  await merge(fromB);
  expect(ids()).toEqual(onB);

  // The same file again changes nothing.
  await merge(fromB);
  expect(ids()).toEqual(onB);
  expect(bChats).toHaveLength(3);

  // A wrong passphrase changes nothing.
  const alert = jest.spyOn(RN.Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.changeText(screen.getByTestId('exchange-passphrase'), 'wrong passphrase here');
  chosen = fromB;
  await become('file-devicecccc', [chat('mine', 'c', '2026-02-01T00:00:00.000Z')]);
  fireEvent.press(screen.getByTestId('exchange-open'));
  await new Promise((r) => setTimeout(r, 50));
  expect(alert).toHaveBeenCalled();
  expect(ids()).toEqual(['mine']);
});
