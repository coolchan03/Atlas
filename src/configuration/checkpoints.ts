import type { Agent } from '../stores/agentStore';
import type { Project } from '../types';

type AgentSettings = Pick<Agent, 'name' | 'description' | 'systemPrompt' | 'lessons' | 'temperature' | 'topP' | 'maxTokens' | 'repeatPenalty' | 'contextLength' | 'modelId' | 'voiceProfileId' | 'enabledTools' | 'consultable' | 'projectId' | 'skills'>;
type ProjectSettings = Pick<Project, 'name' | 'description' | 'systemPrompt' | 'defaultAgentId' | 'answerLength' | 'chatOverrides' | 'citeBooks' | 'verifiedAnswers' | 'sourceRules' | 'sourceGuide' | 'profileId' | 'customProfile' | 'allowLearningActivities'>;
export interface Checkpoint<T> { id: string; at: number; settings: T }
export type AgentCheckpoint = Checkpoint<AgentSettings>;
export type ProjectCheckpoint = Checkpoint<ProjectSettings>;

export function agentSettings(a: Agent): AgentSettings {
  // Explicit allowlist: never include identity, private memories, history or credentials.
  const { name, description, systemPrompt, lessons, temperature, topP, maxTokens, repeatPenalty, contextLength, modelId, voiceProfileId, enabledTools, consultable, projectId, skills } = a;
  return { name, description, systemPrompt, lessons, temperature, topP, maxTokens, repeatPenalty, contextLength, modelId, voiceProfileId, enabledTools: enabledTools?.slice(), consultable, projectId, skills: skills?.slice() };
}
export function projectSettings(p: Project): ProjectSettings {
  const { name, description, systemPrompt, defaultAgentId, answerLength, chatOverrides, citeBooks, verifiedAnswers, sourceRules, sourceGuide, profileId, customProfile, allowLearningActivities } = p;
  return { name, description, systemPrompt, defaultAgentId, answerLength, chatOverrides: chatOverrides ? { ...chatOverrides } : undefined, citeBooks, verifiedAnswers, sourceRules, sourceGuide, profileId, customProfile, allowLearningActivities };
}
export function keepCheckpoint<T>(history: Checkpoint<T>[] | undefined, item: Checkpoint<T>): Checkpoint<T>[] {
  if ((history?.length ?? 0) >= 10) throw new Error('Checkpoint list is full. Delete an old checkpoint first.');
  return [item, ...(history ?? [])];
}
export function uniqueMemories(memories: string[]): string[] {
  const seen = new Set<string>();
  return memories.map(m => m.trim()).filter(m => {
    const key = m.toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
