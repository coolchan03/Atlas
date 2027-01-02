/** Starting form state for the project edit screen, including the prefilled client-project template. Pure. */
import type { ProjectFormData } from '../screens/projectSave';
import type { ProjectKind } from './projectTypes';
import { clientProjectPrefill } from '../business/clientProject';
import { getBusinessProfile } from '../business/businessProfile';
import { normalizeProjectChatOverrides } from './projectChatOverrides';
import { toolPresetOf } from './toolPreset';

export interface ProjectDraftState { kind: ProjectKind; parentId?: string; formData: ProjectFormData }

export interface ProjectInitialOptions {
  parentId?: string;
  template?: string;
  parentProject?: { id?: string; name?: string; kind?: string } | null;
}

/** The state the form opens with, and the baseline for the unsaved-changes check. */
export function projectInitialState(existingProject: any, options: ProjectInitialOptions = {}): ProjectDraftState {
  const { parentId: parentIdParam, template, parentProject } = options;
  const defaults: ProjectFormData = { name: '', description: '', iconName: '', iconImage: '', systemPrompt: '', allowLearningActivities: true, shareDocumentsWithChildren: false, shareContentWithParent: false, defaultAgentId: '', answerLength: 'normal', chatOverrides: {}, toolPreset: 'act' };
  if (!existingProject) {
    if (template === 'business-client') {
      const prefill = clientProjectPrefill(parentProject, parentIdParam ? getBusinessProfile(parentIdParam).businessName : undefined);
      if (prefill) return { kind: 'business', parentId: parentIdParam, formData: { ...defaults, description: prefill.description, systemPrompt: prefill.systemPrompt, shareContentWithParent: true } };
    }
    return { kind: 'general', parentId: parentIdParam, formData: defaults };
  }
  return {
    kind: existingProject.kind ?? 'general',
    parentId: existingProject.parentId,
    formData: { ...defaults, name: existingProject.name ?? '', description: existingProject.description ?? '', iconName: existingProject.iconName ?? '', iconImage: existingProject.iconImage ?? '', systemPrompt: existingProject.systemPrompt ?? '',
      allowLearningActivities: existingProject.allowLearningActivities !== false, shareDocumentsWithChildren: existingProject.shareDocumentsWithChildren !== false,
      shareContentWithParent: !!existingProject.parentId && existingProject.shareContentWithParent !== false, defaultAgentId: existingProject.defaultAgentId ?? '',
      answerLength: existingProject.answerLength ?? 'normal', chatOverrides: normalizeProjectChatOverrides(existingProject.chatOverrides) ?? {}, toolPreset: toolPresetOf(existingProject.toolPreset) },
  };
}
