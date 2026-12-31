/** The project form's saved fields, shared by editing and retrying setup without creating a second project. */
import { useProjectStore } from '../stores/projectStore';
import { uniqueName } from '../utils/uniqueName';
import { normalizeProjectChatOverrides, type ProjectChatOverrides } from '../projects/projectChatOverrides';
import type { ProjectKind } from '../projects/projectTypes';
import type { ToolPreset } from '../projects/toolPreset';

export type ProjectFormData = {
  name: string; description: string; iconName: string; iconImage?: string; systemPrompt: string; allowLearningActivities: boolean;
  shareDocumentsWithChildren: boolean; shareContentWithParent: boolean; defaultAgentId: string;
  answerLength: 'short' | 'normal'; chatOverrides: ProjectChatOverrides; toolPreset: ToolPreset;
};

/** The fields saved on a project, existing or new. */
export function projectSaveFields(formData: ProjectFormData, kind: ProjectKind, parentId?: string) {
  return {
    name: formData.name.trim(),
    description: formData.description.trim(),
    iconName: formData.iconName || undefined,
    iconImage: formData.iconImage || undefined,
    systemPrompt: formData.systemPrompt.trim(),
    allowLearningActivities: formData.allowLearningActivities,
    shareDocumentsWithChildren: formData.shareDocumentsWithChildren,
    shareContentWithParent: formData.shareContentWithParent,
    defaultAgentId: formData.defaultAgentId || undefined,
    answerLength: formData.answerLength,
    chatOverrides: normalizeProjectChatOverrides(formData.chatOverrides),
    toolPreset: formData.toolPreset,
    kind,
    parentId,
  };
}

/** The input for createProject, leaving out empty optional values. */
export function newProjectInput(fields: ReturnType<typeof projectSaveFields>) {
  const { iconName, iconImage, defaultAgentId, chatOverrides, parentId, ...rest } = fields;
  return {
    ...rest,
    ...(iconName ? { iconName } : {}),
    ...(iconImage ? { iconImage } : {}),
    ...(defaultAgentId ? { defaultAgentId } : {}),
    ...(chatOverrides ? { chatOverrides } : {}),
    ...(parentId ? { parentId } : {}),
  };
}

export interface SaveProjectOps<T extends { id: string }> {
  existingProjectId?: string;
  createdProjectId: string | null;
  setupState: { projectId: string } | null;
  fields: ReturnType<typeof projectSaveFields>;
  createProject: (input: ReturnType<typeof newProjectInput>) => T;
  updateProject: (id: string, fields: ReturnType<typeof projectSaveFields>) => void;
  markClean: () => void;
  onCreated: (id: string) => void;
  leaveNow: () => void;
  retrySetup: (id: string) => void;
}

/** Saves an edited project, retries setup for an already-created project, or creates a new project once. */
export function saveProjectFlow<T extends { id: string }>(ops: SaveProjectOps<T>): void {
  if (ops.existingProjectId) {
    ops.updateProject(ops.existingProjectId, ops.fields);
    ops.leaveNow();
    return;
  }
  const pendingId = ops.createdProjectId ?? ops.setupState?.projectId ?? null;
  if (pendingId) {
    // The project already exists; retry its setup files without creating a second project.
    ops.updateProject(pendingId, ops.fields);
    ops.markClean();
    ops.retrySetup(pendingId);
    return;
  }
  const input = newProjectInput(ops.fields);
  // A second project with the same name could not be told apart in any list, so it gets a number.
  const created = ops.createProject({ ...input, name: uniqueName(input.name, useProjectStore.getState().projects.map((p) => p.name)) });
  ops.onCreated(created.id);
  ops.markClean();
  ops.retrySetup(created.id);
}
