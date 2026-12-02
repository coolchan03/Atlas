import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { HistoryImportSection } from '../../../src/components/settings/HistoryImportSection';
import { parseExternalHistory } from '../../../src/imports/externalHistory';
import { useAuthStore } from '../../../src/stores/authStore';
import { useChatStore } from '../../../src/stores/chatStore';
const mockPick=jest.fn(),mockSave=jest.fn();
jest.mock('../../../src/imports/readExternalHistory',()=>({pickExternalHistory:(...args:unknown[])=>mockPick(...args),saveExternalHistory:(...args:unknown[])=>mockSave(...args)}));
it('reviews an export and requires explicit approval before saving',async()=>{
 useAuthStore.setState({isEnabled:false,isLocked:false});useChatStore.setState({conversations:[]});
 const parsed=parseExternalHistory(JSON.stringify([{uuid:'a',name:'Example',chat_messages:[{sender:'human',text:'Hello'},{sender:'assistant',text:'Reply'}]}]),'claude');
 mockPick.mockResolvedValue(parsed);mockSave.mockReturnValue(1);
 const alerts=jest.spyOn(Alert,'alert').mockImplementation(()=>undefined);
 try {
  const screen=render(<HistoryImportSection/>);
  fireEvent.press(screen.getByTestId('history-provider-claude'));fireEvent.press(screen.getByTestId('history-pick'));
  await waitFor(()=>expect(screen.getByTestId('history-import')).toBeTruthy());
  expect(mockPick).toHaveBeenCalledWith('claude');expect(mockSave).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('history-import'));
  const buttons=alerts.mock.calls.at(-1)?.[2];
  buttons?.find(b=>b.text==='Import')?.onPress?.();
  expect(mockSave).toHaveBeenCalledWith(parsed,new Set([parsed.chats[0].key]));
 } finally { alerts.mockRestore(); }
});
