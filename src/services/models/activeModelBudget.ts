/**
 * Picks the model facts that the tool budget reads for the active model. Local models keep their
 * GGUF metadata; remote models use their id, name and provider details (for example Ollama's
 * parameter_size). The saved tier override is looked up by model id for both backends, so a change
 * in the Models hub applies to every chat, Agent Mode turn and coding turn at once.
 */
import type { DownloadedModel, RemoteModel } from '../../types';
import type { ModelMetadataInput, ModelProfileInput } from './modelProfile';

export interface ActiveModelInfoLike {
  isRemote: boolean;
  model: DownloadedModel | RemoteModel | null;
}

export interface ActiveModelBudgetInput {
  activeModel?: DownloadedModel | null;
  activeModelInfo?: ActiveModelInfoLike;
  /** True when the remote server store says a remote text model is active. */
  remoteModelActive?: boolean;
  /** Extra local metadata from the loaded engine, when the model record has none. */
  localMetadata?: ModelMetadataInput | null;
}

export interface ActiveModelBudgetProfile {
  model: ModelProfileInput | null;
  remote: boolean;
}

function remoteProfile(model: DownloadedModel | RemoteModel): ModelProfileInput {
  const details = 'details' in model && model.details && typeof model.details === 'object'
    ? model.details as Record<string, unknown>
    : undefined;
  const parameterSize = typeof details?.parameter_size === 'string' ? details.parameter_size : undefined;
  return {
    id: model.id,
    name: model.name,
    ...(details ? { metadata: details } : {}),
    ...(parameterSize ? { fileName: parameterSize } : {}),
  };
}

/** The profile to use for tool-budget decisions in this turn. Never caches between turns. */
export function activeModelBudgetProfile(input: ActiveModelBudgetInput): ActiveModelBudgetProfile {
  const remote = !!input.remoteModelActive || !!input.activeModelInfo?.isRemote;
  const info = input.activeModelInfo;
  if (info?.isRemote && info.model) return { model: remoteProfile(info.model), remote: true };
  if (input.activeModel) {
    return {
      model: { ...input.activeModel, ...(input.localMetadata ? { metadata: input.localMetadata } : {}) },
      remote,
    };
  }
  if (remote && info?.model) return { model: remoteProfile(info.model), remote };
  return { model: null, remote };
}
