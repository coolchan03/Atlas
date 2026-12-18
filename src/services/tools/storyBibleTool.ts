/**
 * The save_story_bible tool: one section of a writing project's story bible ("Story bible.md", a document in the project's files).
 * It reads the current text and writes it back against that same text, so a change made in between is refused, not overwritten.
 */
import { ToolCall } from './types';
import { requireString } from './toolArgs';
import { STORY_BIBLE_NAME } from '../../projects/setupFiles';
import { BIBLE_SECTIONS, BIBLE_SECTION_KEYS, bibleSectionFor, putBibleSection } from '../../writing/storyBible';

export const STORY_BIBLE_TOOL_IDS = new Set(['save_story_bible']);

export async function runStoryBibleTool(call: ToolCall): Promise<string> {
  const content = requireString(call, 'content');
  if (!content) throw new Error('Missing required parameter: content');
  const projectId = call.context?.projectId;
  if (!projectId) return 'This chat is not in a project, so there is no story bible to save to.';
  const section = bibleSectionFor(typeof call.arguments?.section === 'string' ? call.arguments.section : undefined);
  if (!section) return `Name the section to save to: ${BIBLE_SECTION_KEYS.join(', ')}.`;
  if (call.signal?.aborted) throw new Error('The save was cancelled, so nothing was written.'); // no writes after a timeout or cancel

  const { ragService } = require('../rag'); // NOSONAR
  const current = await ragService.readProjectNote(projectId, STORY_BIBLE_NAME);
  const mode = call.arguments?.mode === 'replace' ? 'replace' : 'append';
  const text = putBibleSection(current?.text ?? '', { section, body: content, mode });
  await ragService.saveProjectNote({
    projectId, name: STORY_BIBLE_NAME, text, mode: 'replace',
    ...(current ? { replacesDocId: current.id, expectedText: current.text } : {}),
  });
  return `Saved to the ${BIBLE_SECTIONS[section]} section of the story bible ("${STORY_BIBLE_NAME}"). It is in this project's files.`;
}
