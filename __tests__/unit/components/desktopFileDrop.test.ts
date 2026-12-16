import { act, renderHook, waitFor } from '@testing-library/react-native';
import { listenForFileDrops, useDesktopFileDrop } from '../../../src/components/ChatInput/useDesktopFileDrop';

describe('desktop composer file drops', () => {
  it('signals a file drag, prevents browser navigation, forwards dropped files, and removes its listeners', () => {
    const handlers = new Map<string, EventListener>();
    const target = {
      addEventListener: jest.fn((name: string, listener: EventListener) => handlers.set(name, listener)),
      removeEventListener: jest.fn((name: string) => handlers.delete(name)),
    } as unknown as HTMLElement;
    const dragState = jest.fn();
    const onFiles = jest.fn();
    const file = { name: 'statement.pdf' } as File;
    const stop = listenForFileDrops(target, onFiles, dragState);
    const event = (types: string[], files: File[] = []) => ({
      dataTransfer: { types, files, dropEffect: 'none' },
      preventDefault: jest.fn(),
      stopPropagation: jest.fn(),
    }) as unknown as DragEvent;

    const enter = event(['Files']);
    handlers.get('dragenter')!(enter);
    expect(enter.preventDefault).toHaveBeenCalled();
    expect(dragState).toHaveBeenLastCalledWith(true);

    const over = event(['Files']);
    handlers.get('dragover')!(over);
    expect(over.preventDefault).toHaveBeenCalled();
    expect((over.dataTransfer as DataTransfer).dropEffect).toBe('copy');

    const drop = event(['Files'], [file]);
    handlers.get('drop')!(drop);
    expect(drop.preventDefault).toHaveBeenCalled();
    expect(drop.stopPropagation).toHaveBeenCalled();
    expect(onFiles).toHaveBeenCalledWith([file]);
    expect(dragState).toHaveBeenLastCalledWith(false);

    stop();
    expect(target.removeEventListener).toHaveBeenCalledTimes(4);
  });

  it('does not hijack non-file drags', () => {
    const handlers = new Map<string, EventListener>();
    const target = { addEventListener: (_name: string, listener: EventListener) => handlers.set(_name, listener), removeEventListener: jest.fn() } as unknown as HTMLElement;
    const onFiles = jest.fn();
    listenForFileDrops(target, onFiles, jest.fn());
    const event = { dataTransfer: { types: ['text/plain'], files: [] }, preventDefault: jest.fn(), stopPropagation: jest.fn() } as unknown as DragEvent;
    handlers.get('drop')!(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('resolves dropped files through the Windows host bridge before passing them into the attachment pipeline', async () => {
    const previousHost = (globalThis as any).atlasHost;
    const pathForDroppedFile = jest.fn(async (file: File) => `/${file.name}`);
    (globalThis as any).atlasHost = { pathForDroppedFile };
    const handlers = new Map<string, EventListener>();
    const target = {
      addEventListener: (name: string, listener: EventListener) => handlers.set(name, listener),
      removeEventListener: (name: string) => handlers.delete(name),
    } as unknown as HTMLElement;
    const onFiles = jest.fn();
    const onError = jest.fn();
    const onDragState = jest.fn();
    const file = { name: 'statement.pdf' } as File;
    try {
      renderHook(() => useDesktopFileDrop({ current: target }, { onFiles, onError, onDragState }));
      const drop = {
        dataTransfer: { types: ['Files'], files: [file], dropEffect: 'none' },
        preventDefault: jest.fn(),
        stopPropagation: jest.fn(),
      } as unknown as DragEvent;
      act(() => handlers.get('drop')!(drop));
      await waitFor(() => expect(onFiles).toHaveBeenCalledWith([{ uri: '/statement.pdf', name: 'statement.pdf' }]));
      expect(pathForDroppedFile).toHaveBeenCalledWith(file);
      expect(onError).not.toHaveBeenCalled();
    } finally {
      if (previousHost === undefined) delete (globalThis as any).atlasHost;
      else (globalThis as any).atlasHost = previousHost;
    }
  });
});
