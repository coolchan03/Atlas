/** Optional source-grounded AI scenes: prompt grounding, cleaning bounds, generation success and failure. */
import {
  MAX_SCENE_CHARS, MAX_SCENE_WORDS, SCENE_SOURCE_LIMIT, buildScenePrompt, cleanSceneText, generateGroundedScene,
} from '../../../src/visualNovel/aiScene';
import { characterById, lessonById } from '../../../src/visualNovel/catalog';
import type { VisualNovelLesson } from '../../../src/visualNovel/types';

const lesson = lessonById('algebra-one-step');
const guide = characterById('maya');

describe('buildScenePrompt', () => {
  it('grounds the scene in the lesson source and only the first source notes', () => {
    const extended: VisualNovelLesson = {
      ...lesson,
      questions: [
        ...lesson.questions,
        { ...lesson.questions[0], id: 'extra-question', topic: 'Extra topic', sourceNote: 'Extra source note that must not be sent.' },
      ],
    };
    const prompt = buildScenePrompt(extended, guide);
    expect(prompt.system).toContain(guide.name);
    expect(prompt.system).toContain(guide.role);
    expect(prompt.system).toMatch(/Use ONLY the lesson source and question notes/);
    expect(prompt.system).toMatch(/Do not add facts, names, numbers, dates or places/);
    expect(prompt.system).toMatch(/No markdown/);
    expect(prompt.user).toContain(lesson.title);
    expect(prompt.user).toContain(lesson.subject);
    expect(prompt.user).toContain(lesson.source.title);
    expect(prompt.user).toContain(lesson.source.note);
    for (const question of lesson.questions.slice(0, SCENE_SOURCE_LIMIT)) {
      expect(prompt.user).toContain(question.topic);
      expect(prompt.user).toContain(question.sourceNote);
      expect(prompt.user).toContain(question.concept);
    }
    expect(prompt.user).not.toContain('Extra source note that must not be sent.');
    expect(prompt.user).not.toContain('Extra topic');
    expect(prompt.user).toContain(`GUIDE: ${guide.name}. Start with the guide speaking or narrating.`);
  });

  it('includes every question note when the lesson has fewer than the source limit', () => {
    const shortLesson: VisualNovelLesson = { ...lesson, questions: lesson.questions.slice(0, 2) };
    const prompt = buildScenePrompt(shortLesson, guide);
    expect(prompt.user).toContain(lesson.questions[0].sourceNote);
    expect(prompt.user).toContain(lesson.questions[1].sourceNote);
    expect(prompt.user).not.toContain(lesson.questions[2].sourceNote);
  });
});

describe('cleanSceneText', () => {
  it('removes reasoning and control markers and leaves a short usable scene', () => {
    const raw = '<|channel|>analysis<|message|>secret plan<|channel|>final<|message|>Line one\nLine two';
    expect(cleanSceneText(raw)).toBe('Line one Line two');
    expect(cleanSceneText('<think>hidden</think>Visible scene')).toBe('Visible scene');
  });

  it('removes markdown, fences and bracketed stage directions', () => {
    const raw = '**Hello** [smile] *there*\n```js\nconst hidden = 1;\n```\n# Heading\n- item one';
    const cleaned = cleanSceneText(raw);
    expect(cleaned).toContain('Hello');
    expect(cleaned).toContain('there');
    expect(cleaned).toContain('Heading');
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toContain('[smile]');
    expect(cleaned).not.toContain('const hidden');
    expect(cleaned).not.toContain('#');
    expect(cleaned).not.toContain('*');
  });

  it('keeps at most four lines and enforces the word and character limits', () => {
    const manyLines = Array.from({ length: 8 }, (_, index) => `Line ${index + 1}`).join('\n');
    const lines = cleanSceneText(manyLines);
    expect(lines).toContain('Line 4');
    expect(lines).not.toContain('Line 5');
    const long = cleanSceneText(Array.from({ length: 150 }, (_, index) => `word${index + 1}`).join(' '));
    expect(long.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(MAX_SCENE_WORDS);
    expect(long.length).toBeLessThanOrEqual(MAX_SCENE_CHARS);
    const giant = cleanSceneText('a'.repeat(900));
    expect(giant.length).toBe(MAX_SCENE_CHARS);
    expect(giant.endsWith('…')).toBe(true);
  });

  it('returns an empty string for empty, blank or marker-only input', () => {
    expect(cleanSceneText('')).toBe('');
    expect(cleanSceneText('   \n\t ')).toBe('');
    expect(cleanSceneText('<channel><|im_end|>')).toBe('');
    expect(cleanSceneText('[only a stage direction]')).toBe('');
  });

  it('keeps ordinary punctuation, comparisons and numbers intact', () => {
    expect(cleanSceneText('If x < 3, add 2 and get 5 — then check it.')).toBe('If x < 3, add 2 and get 5 — then check it.');
  });
});

describe('generateGroundedScene', () => {
  it('passes the grounded prompt to the generator, cleans the result and reports it', async () => {
    const generate = jest.fn(async (system: string, user: string) => {
      expect(system).toContain('Use ONLY the lesson source');
      expect(user).toContain(lesson.source.note);
      return '<channel>**Maya helps** [smile] balance both sides.';
    });
    const scene = await generateGroundedScene(lesson, guide, generate);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(scene).toBe('Maya helps balance both sides.');
  });

  it('maps missing-model, busy and context errors to plain messages with the offline fallback note', async () => {
    const noModel = jest.fn().mockRejectedValue(new Error('No model selected. Load a text model first.'));
    await expect(generateGroundedScene(lesson, guide, noModel)).rejects.toThrow(/No text model is ready.*built-in scene still works offline/);
    const busy = jest.fn().mockRejectedValue(new Error('Generation already in progress'));
    await expect(generateGroundedScene(lesson, guide, busy)).rejects.toThrow(/The AI is busy.*built-in scene still works offline/);
    const long = jest.fn().mockRejectedValue(new Error('The context window is too long for this prompt'));
    await expect(generateGroundedScene(lesson, guide, long)).rejects.toThrow(/larger context model/);
  });

  it('cleans up generic errors and truncated messages without leaking raw stacks', async () => {
    const generic = jest.fn().mockRejectedValue(new Error('The engine stopped.\nPlease retry.'));
    await expect(generateGroundedScene(lesson, guide, generic)).rejects.toThrow(/The engine stopped\. Please retry\./);
    const long = jest.fn().mockRejectedValue('x'.repeat(400));
    try {
      await generateGroundedScene(lesson, guide, long);
      throw new Error('expected a rejection');
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/^Could not write the AI scene: /);
      expect(message.length).toBeLessThan(320);
      expect(message).toContain('built-in scene still works offline');
    }
  });

  it('rejects a blank or marker-only model reply so the built-in scene stays in use', async () => {
    const blank = jest.fn().mockResolvedValue('  <channel>  ');
    await expect(generateGroundedScene(lesson, guide, blank)).rejects.toThrow(/no usable scene text.*built-in scene/);
  });
});
