import { useEffect, useRef, type MutableRefObject } from 'react';
import { currentTarget } from '../../platform/featureSupport';

type DroppedDocument = { uri: string; name: string };
type DropHost = { pathForDroppedFile?: (file: File) => Promise<string> };
type DropTarget = Pick<HTMLElement, 'addEventListener' | 'removeEventListener'>;

/** Attaches OS file drops to the desktop composer without changing the native phone/tablet gesture model. */
export function listenForFileDrops(target: DropTarget, onFiles: (files: File[]) => void, onDragState: (active: boolean) => void): () => void {
  let depth = 0;
  const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  const onDragEnter = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth += 1;
    onDragState(true);
  };
  const onDragOver = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) onDragState(false);
  };
  const onDrop = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    depth = 0;
    onDragState(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) onFiles(files);
  };
  target.addEventListener('dragenter', onDragEnter as EventListener);
  target.addEventListener('dragover', onDragOver as EventListener);
  target.addEventListener('dragleave', onDragLeave as EventListener);
  target.addEventListener('drop', onDrop as EventListener);
  return () => {
    target.removeEventListener('dragenter', onDragEnter as EventListener);
    target.removeEventListener('dragover', onDragOver as EventListener);
    target.removeEventListener('dragleave', onDragLeave as EventListener);
    target.removeEventListener('drop', onDrop as EventListener);
  };
}

/** Resolves only File objects supplied by a real Windows drop through Electron's constrained preload bridge. */
export function useDesktopFileDrop(
  targetRef: MutableRefObject<HTMLElement | null>,
  handlers: {
    onFiles: (files: DroppedDocument[]) => void;
    onError: (error: unknown) => void;
    onDragState: (active: boolean) => void;
  },
): void {
  const callbacks = useRef(handlers);
  callbacks.current = handlers;
  useEffect(() => {
    if (currentTarget() !== 'windows') return;
    const target = targetRef.current;
    const host = (globalThis as { atlasHost?: DropHost }).atlasHost;
    if (!target || !host?.pathForDroppedFile) return;
    return listenForFileDrops(target, (files) => {
      void Promise.all(files.map(async (file) => ({ uri: await host.pathForDroppedFile!(file), name: file.name })))
        .then((documents) => callbacks.current.onFiles(documents))
        .catch((error: unknown) => callbacks.current.onError(error));
    }, (active) => callbacks.current.onDragState(active));
  }, [targetRef]);
}
