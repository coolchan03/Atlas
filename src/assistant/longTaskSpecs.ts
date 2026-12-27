/** Tool descriptions for the long-task tools, kept in a leaf module so the tool list does not pull in the Long run engine. */
import type { ToolDefinition } from '../services/tools/types';

export const LONG_TASK_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'write_book',
    name: 'write_book',
    displayName: 'Write a book',
    icon: 'book-open',
    description: 'Start writing a whole book in the background: story bible, outline, three drafts, final copy, then two rounds of editor review and revision. Every stage is saved as a document in the project. Before you call this, ask the person how long the story should be if they have not said: short story (about 2,000 to 7,500 words, 1 to 3 chapters), novella (about 20,000 to 40,000 words, 6 to 12 chapters), novel (about 70,000 to 100,000 words, 16 to 30 chapters), or epic (120,000 words or more, 24 to 30 chapters). Pass that choice as length: the outline and every chapter prompt use it. Use it after you and the person have agreed what the story is about: pass that agreed idea. The person\'s journal notes and project documents are added as notes (set useNotes to false to leave them out). In a writing project that has a story bible with content, the book starts from the bible at the outline stage. In a project, its chats and documents are used when no idea is given. In a chat outside a project, what was discussed in this chat is used when no idea is given. If there is no story to use, ask for the idea first. It asks the person before starting.',
    parameters: {
      title: { type: 'string', description: 'The book title. Defaults to the project name or "My book".' },
      idea: { type: 'string', description: 'What the book is about, the premise or instructions. With no idea, the open project chats and files are used.' },
      projectId: { type: 'string', description: 'Optional project id to save the book in. Defaults to the open project, or a new writing project.' },
      useNotes: { type: 'boolean', description: 'Include the person\'s journal notes, and the project documents when an idea is given, as notes for the book. Defaults to true.' },
      length: { type: 'string', required: true, enum: ['short', 'novella', 'novel', 'epic'], description: 'How long the story should be: short (short story), novella, novel or epic. Ask the person first if they have not said.' },
    },
  },
  {
    id: 'start_long_run',
    name: 'start_long_run',
    displayName: 'Start a long run',
    icon: 'layers',
    description: 'Start a Long run in the background: one instruction done over many documents of the open project (or projectId), one document at a time, with a report at the end. Give the instruction, for example "Summarize each in plain English" or "List every deadline". The person can pause, resume or cancel it in Long tasks or Tasks. It asks the person before starting.',
    parameters: {
      instruction: { type: 'string', description: 'What to do with each document.', required: true },
      projectId: { type: 'string', description: 'Optional project id whose documents to use. Defaults to the open project.' },
    },
  },
];

/** True for the two long-task tools, used by the permission group and tests. */
export const LONG_TASK_TOOL_IDS = LONG_TASK_TOOL_SPECS.map((spec) => spec.id);
