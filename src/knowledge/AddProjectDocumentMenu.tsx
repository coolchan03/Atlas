/**
 * The Add menu for a project's knowledge base: choose files from this device, or make a new Markdown or text file
 * inside Atlantis. The new file opens in the project document editor, so it is saved in the app without another app.
 */
import React, { useState } from 'react';
import { MenuSheet } from '../artifacts/editors/MenuSheet';
import { PromptSheet } from '../artifacts/editors/PromptSheet';
import { projectTextFileName, TEXT_FILE_HINT, type TextFileKind } from '../projects/newTextFile';

interface Props {
  visible: boolean;
  onClose: () => void;
  onPickFiles: () => void;
  /** Opens the project document editor with the new file's name, such as "Story bible.md". */
  onCreate: (name: string) => void;
}

const KIND_TITLE: Record<TextFileKind, string> = { markdown: 'New Markdown file', text: 'New text file' };

export function AddProjectDocumentMenu({ visible, onClose, onPickFiles, onCreate }: Props) {
  const [kind, setKind] = useState<TextFileKind | null>(null);
  return (
    <>
      <MenuSheet visible={visible && !kind} title="Add to this project" onClose={onClose} items={[
        { id: 'files-device', label: 'Files from this device', icon: 'upload', onPress: onPickFiles },
        { id: 'new-markdown', label: 'New Markdown file (.md)', icon: 'file-text', onPress: () => setKind('markdown') },
        { id: 'new-text', label: 'New text file (.txt)', icon: 'type', onPress: () => setKind('text') },
      ]} />
      <PromptSheet visible={!!kind} title={kind ? KIND_TITLE[kind] : ''} label="File name" placeholder="e.g. Story bible"
        confirm="Create" hint={kind ? TEXT_FILE_HINT[kind] : undefined} onCancel={() => setKind(null)}
        onSubmit={(value) => {
          if (!kind) return;
          const name = projectTextFileName(value, kind);
          setKind(null);
          onCreate(name);
        }} />
    </>
  );
}
