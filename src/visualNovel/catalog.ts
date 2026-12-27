/**
 * Built-in story lesson content (S3-01). Every lesson, question and explanation here was written for Atlas and works
 * fully offline. No paid question bank or third-party question set is copied. The two new guide portraits are original
 * art in assets/visualNovel; Jake and Shelly reuse the app's existing original art.
 */
import type {
  ActionDef, ActionId, CharacterId, Difficulty, SceneDef, SceneId, SessionLength, VisualNovelCharacter, VisualNovelLesson,
} from './types';

export const CHARACTERS: VisualNovelCharacter[] = [
  {
    id: 'jake', name: 'Jake', role: 'Adult pal and study partner', adult: true,
    blurb: 'A warm, sporty adult friend who keeps practice relaxed and steady.',
    expressions: [
      { mood: 'neutral', label: 'Calm', image: require('../assets/agents/jake.png') },
      { mood: 'warm', label: 'Warm smile', image: require('../assets/agents/jake-hero.png') },
    ],
    greeting: (title) => `Jake: Ready when you are. Let's take "${title}" one step at a time.`,
    praise: 'Jake: That is the right idea. You reasoned it out.',
    retry: 'Jake: No rush. Let us look at why together and try the next one.',
    light: 'Jake: Good to spend this study hour with you.',
  },
  {
    id: 'maya', name: 'Maya', role: 'Adult tutor and lab mentor', adult: true,
    blurb: 'An original adult tutor who asks clear questions and explains mistakes kindly.',
    expressions: [
      { mood: 'neutral', label: 'Focused', image: require('../assets/visualNovel/maya.png') },
      { mood: 'warm', label: 'Encouraging', image: require('../assets/visualNovel/maya-hero.png') },
    ],
    greeting: (title) => `Maya: I am glad to study with you. We will work through "${title}" together.`,
    praise: 'Maya: Exactly. You can explain that step now.',
    retry: 'Maya: That is a useful mistake to notice. Here is the reason, then we move on.',
    light: 'Maya: I like studying with you. Let us make this hour count.',
  },
  {
    id: 'prof-owl', name: 'Professor Owl', role: 'Adult anthropomorphic owl lecturer', adult: true,
    blurb: 'A patient original owl professor who loves precise questions and good sources.',
    expressions: [
      { mood: 'neutral', label: 'Kind', image: require('../assets/visualNovel/prof-owl.png') },
      { mood: 'thinking', label: 'Curious', image: require('../assets/visualNovel/prof-owl-hero.png') },
    ],
    greeting: (title) => `Professor Owl: Hoo. Let us examine "${title}". Bring your questions, not just answers.`,
    praise: 'Professor Owl: Precisely. That answer follows from the evidence.',
    retry: 'Professor Owl: A wrong answer is a clue. Read the explanation, then continue.',
    light: 'Professor Owl: A pleasant evening for a good book and good company.',
  },
  {
    id: 'shelly', name: 'Shelly', role: 'Your adult learning companion', adult: true,
    blurb: 'The app companion, here as an adult guide who keeps track of your practice.',
    expressions: [
      { mood: 'neutral', label: 'Learning', image: require('../assets/shelly/learning.png') },
      { mood: 'happy', label: 'Celebrating', image: require('../assets/shelly/celebrate.png') },
      { mood: 'thinking', label: 'Thinking', image: require('../assets/shelly/planning.png') },
    ],
    greeting: (title) => `Shelly: Let's learn "${title}" with a short story and real questions.`,
    praise: 'Shelly: Correct. I will remember that you know this one.',
    retry: 'Shelly: Good try. I saved this idea for review so it comes back later.',
    light: 'Shelly: It is nice to learn alongside you.',
  },
];

export const SCENES: SceneDef[] = [
  {
    id: 'library', name: 'Library', icon: 'book-open', description: 'A quiet town library with tall windows and a wooden study table.',
    spots: { guided: 'quiet study table', solo: 'window seat', explain: 'small whiteboard corner' },
  },
  {
    id: 'cafe', name: 'Cafe', icon: 'coffee', description: 'A corner cafe with a chalkboard menu and a table by the door.',
    spots: { guided: 'corner booth', solo: 'table by the window', explain: 'chalkboard wall' },
  },
  {
    id: 'field-trip', name: 'Field trip', icon: 'map', description: 'A walk through the old town square with a notebook in hand.',
    spots: { guided: 'bench near the archive', solo: 'steps of the town hall', explain: 'market notice board' },
  },
  {
    id: 'laboratory', name: 'Laboratory', icon: 'thermometer', description: 'A bright teaching lab with models, microscopes and a lab bench.',
    spots: { guided: 'lab bench with a model', solo: 'microscope station', explain: 'whiteboard beside the sink' },
  },
];

const DOWN: Record<Difficulty, Difficulty> = { easy: 'easy', standard: 'easy', challenge: 'standard' };
const UP: Record<Difficulty, Difficulty> = { easy: 'standard', standard: 'challenge', challenge: 'challenge' };

export const ACTIONS: ActionDef[] = [
  {
    id: 'guided', label: 'Work through an example first', icon: 'eye',
    detail: 'The guide shows one worked example. Working difficulty steps down one level, and mastery points are smaller.',
    masteryBonus: 0.8, adjustDifficulty: (base) => DOWN[base],
    dialogue: (character, lesson, spot) => [
      `${character.name}: Let's start gently. We will look at one worked example first.`,
      `You settle into the ${spot}. ${lesson.source.title} lies open beside you.`,
      'The example shows the method. Your answer still shows what you know.',
    ],
  },
  {
    id: 'solo', label: 'Try it on your own', icon: 'edit-3',
    detail: 'You answer without an example first. Working difficulty stays as chosen.',
    masteryBonus: 1, adjustDifficulty: (base) => base,
    dialogue: (character, lesson, spot) => [
      `${character.name}: I will wait while you think it through on your own.`,
      `You take the ${spot} and open ${lesson.source.title}.`,
      'Take your time. Read the question twice before you choose.',
    ],
  },
  {
    id: 'explain', label: 'Explain the idea back', icon: 'message-circle',
    detail: 'You say the rule in your own words first. Working difficulty steps up one level, and mastery points are larger.',
    masteryBonus: 1.2, adjustDifficulty: (base) => UP[base],
    dialogue: (character, lesson, spot) => [
      `${character.name}: Before we begin, teach the idea back to me in one sentence.`,
      `You stand by the ${spot} and explain the rule from ${lesson.source.title} out loud.`,
      'Putting it in your own words prepares you for a harder question.',
    ],
  },
];

const ORIGINAL = 'Original lesson written for Atlas in 2026. It is not copied from a paid or scraped question bank.';

export const LESSONS: VisualNovelLesson[] = [
  {
    id: 'algebra-one-step', subjectId: 'mathematics', subject: 'Mathematics', title: 'One-step equations',
    summary: 'Keep an equation balanced by doing the inverse operation to both sides.',
    sceneId: 'library', source: { title: 'Atlas original notes: One-step equations', note: ORIGINAL, license: 'original' },
    questions: [
      {
        id: 'alg-1', concept: 'inverse addition', topic: 'Equations', prompt: 'Solve for x: x + 5 = 12',
        choices: ['7', '17', '5', '12'], answer: 0,
        explanation: 'Subtract 5 from both sides: x = 12 - 5 = 7. Check: 7 + 5 = 12.',
        hint: 'Undo adding 5 by subtracting 5 from both sides.', sourceNote: 'Atlas original notes: balance rule for addition.',
      },
      {
        id: 'alg-2', concept: 'inverse subtraction', topic: 'Equations', prompt: 'Solve for y: y - 3 = 9',
        choices: ['6', '12', '9', '3'], answer: 1,
        explanation: 'Add 3 to both sides: y = 9 + 3 = 12. Check: 12 - 3 = 9.',
        hint: 'Undo subtracting 3 by adding 3 to both sides.', sourceNote: 'Atlas original notes: balance rule for subtraction.',
      },
      {
        id: 'alg-3', concept: 'inverse multiplication', topic: 'Equations', prompt: 'Solve for x: 4x = 20',
        choices: ['16', '24', '5', '4'], answer: 2,
        explanation: 'Divide both sides by 4: x = 20 / 4 = 5. Check: 4 x 5 = 20.',
        hint: '4x means 4 times x. Undo multiplying by 4.', sourceNote: 'Atlas original notes: balance rule for multiplication.',
      },
      {
        id: 'alg-4', concept: 'inverse division', topic: 'Equations', prompt: 'Solve for m: m / 6 = 4',
        choices: ['10', '24', '2', '6'], answer: 1,
        explanation: 'Multiply both sides by 6: m = 4 x 6 = 24. Check: 24 / 6 = 4.',
        hint: 'Undo dividing by 6 by multiplying by 6.', sourceNote: 'Atlas original notes: balance rule for division.',
      },
      {
        id: 'alg-5', concept: 'word problem to equation', topic: 'Equations',
        prompt: 'A number plus 8 equals 15. Which equation finds the number n?',
        choices: ['n - 8 = 15', '8n = 15', 'n / 8 = 15', 'n + 8 = 15'], answer: 3,
        explanation: '"A number plus 8" is n + 8, and "equals 15" makes n + 8 = 15, so n = 7.',
        hint: 'Translate each word into a symbol first.', sourceNote: 'Atlas original notes: translating words into equations.',
      },
      {
        id: 'alg-6', concept: 'word problem division', topic: 'Equations',
        prompt: 'Three equal books weigh 12 kg in total. Which equation finds the weight b of one book?',
        choices: ['3b = 12', 'b + 3 = 12', 'b / 3 = 12', '12b = 3'], answer: 0,
        explanation: 'Three equal books means 3 times b. So 3b = 12 and b = 4 kg.',
        hint: 'Equal groups mean multiplication.', sourceNote: 'Atlas original notes: equal groups as multiplication.',
      },
      {
        id: 'alg-7', concept: 'zero identity', topic: 'Equations', prompt: 'Solve for z: z + 11 = 11',
        choices: ['22', '11', '0', '1'], answer: 2,
        explanation: 'Subtract 11 from both sides: z = 0. Adding zero leaves 11 unchanged.',
        hint: 'What number can you add to 11 and still get 11?', sourceNote: 'Atlas original notes: additive identity.',
      },
    ],
  },
  {
    id: 'biology-cells', subjectId: 'biology', subject: 'Biology', title: 'Cells and energy',
    summary: 'Plant and animal cells have parts with clear jobs, and energy flows through them in different ways.',
    sceneId: 'laboratory', source: { title: 'Atlas original notes: Cells and energy', note: ORIGINAL, license: 'original' },
    questions: [
      {
        id: 'bio-1', concept: 'mitochondria energy release', topic: 'Cell parts',
        prompt: 'Which organelle releases energy from glucose during cellular respiration?',
        choices: ['Nucleus', 'Mitochondrion', 'Cell wall', 'Vacuole'], answer: 1,
        explanation: 'Mitochondria carry out cellular respiration, which releases usable energy from glucose. They do not "make" energy; they release it from stored chemical bonds.',
        hint: 'Its nickname is the powerhouse of the cell.', sourceNote: 'Atlas original notes: cell parts and respiration.',
      },
      {
        id: 'bio-2', concept: 'chloroplast location', topic: 'Plant cells',
        prompt: 'In a plant cell, where does photosynthesis take place?',
        choices: ['Chloroplast', 'Nucleus', 'Ribosome', 'Cell membrane'], answer: 0,
        explanation: 'Chloroplasts contain the structures that capture light energy to make glucose from carbon dioxide and water.',
        hint: 'The green structures in plant cells.', sourceNote: 'Atlas original notes: plant cell structures.',
      },
      {
        id: 'bio-3', concept: 'chlorophyll pigment', topic: 'Plant cells',
        prompt: 'Which green pigment captures light energy for photosynthesis?',
        choices: ['Hemoglobin', 'Chitin', 'Chlorophyll', 'Keratin'], answer: 2,
        explanation: 'Chlorophyll is the green pigment inside chloroplasts that absorbs light energy.',
        hint: 'Its name starts like the word for green in Greek.', sourceNote: 'Atlas original notes: pigments in plants.',
      },
      {
        id: 'bio-4', concept: 'photosynthesis inputs', topic: 'Photosynthesis',
        prompt: 'Which gas do plants take in from the air for photosynthesis?',
        choices: ['Oxygen', 'Nitrogen', 'Helium', 'Carbon dioxide'], answer: 3,
        explanation: 'Photosynthesis uses carbon dioxide and water, plus light energy, to make glucose and oxygen.',
        hint: 'The gas people breathe out.', sourceNote: 'Atlas original notes: photosynthesis word equation.',
      },
      {
        id: 'bio-5', concept: 'photosynthesis output oxygen', topic: 'Photosynthesis',
        prompt: 'Which gas is released during photosynthesis?',
        choices: ['Oxygen', 'Carbon dioxide', 'Methane', 'Hydrogen'], answer: 0,
        explanation: 'Photosynthesis releases oxygen as a by-product when water is split using light energy.',
        hint: 'The gas humans need to breathe in.', sourceNote: 'Atlas original notes: photosynthesis word equation.',
      },
      {
        id: 'bio-6', concept: 'cell membrane control', topic: 'Cell parts',
        prompt: 'Which cell structure controls what enters and leaves the cell?',
        choices: ['Cell wall', 'Cell membrane', 'Nucleolus', 'Chromosome'], answer: 1,
        explanation: 'The cell membrane is selectively permeable, so it controls what moves in and out of the cell.',
        hint: 'Every cell has this boundary around its contents.', sourceNote: 'Atlas original notes: boundaries of the cell.',
      },
      {
        id: 'bio-7', concept: 'nucleus genetic information', topic: 'Cell parts',
        prompt: 'In most animal and plant cells, where is genetic information mainly stored?',
        choices: ['Mitochondrion', 'Nucleus', 'Vacuole', 'Golgi body'], answer: 1,
        explanation: 'The nucleus holds most of the cell\'s DNA, which carries genetic instructions.',
        hint: 'The control centre of the cell.', sourceNote: 'Atlas original notes: the nucleus.',
      },
    ],
  },
  {
    id: 'history-sources', subjectId: 'history', subject: 'History & reading', title: 'Reading like a historian',
    summary: 'Ask who wrote a source, when, and what evidence supports each claim.',
    sceneId: 'field-trip', source: { title: 'Atlas original notes: Reading like a historian', note: ORIGINAL, license: 'original' },
    questions: [
      {
        id: 'his-1', concept: 'close reading time detail', topic: 'Reading evidence',
        prompt: 'Read: "The market opened at dawn and closed before the evening bell." When did the market close?',
        choices: ['At dawn', 'Before the evening bell', 'After midnight', 'The text does not say'], answer: 1,
        explanation: 'The sentence directly states it closed before the evening bell. That is a fact stated in the text.',
        hint: 'Look for the second event in the sentence.', sourceNote: 'Atlas original reading passage: town market notice.',
      },
      {
        id: 'his-2', concept: 'inference from detail', topic: 'Reading evidence',
        prompt: 'A letter says "the river rose higher than any farmer could remember." What does this suggest?',
        choices: ['The river was unusually high', 'The farmers were not observant', 'The river dried up', 'It rained only once'], answer: 0,
        explanation: 'Comparing the river to what farmers remember supports an unusual high level. It is an inference from the wording.',
        hint: 'Compare "higher than any farmer could remember" with normal levels.', sourceNote: 'Atlas original reading passage: a farm letter.',
      },
      {
        id: 'his-3', concept: 'primary source', topic: 'Sources',
        prompt: 'Source A is a receipt from 1892. Source B is a story retold in 2020. Which is a primary source for 1892 prices?',
        choices: ['Source B', 'Both are primary sources', 'Source A', 'Neither is a source'], answer: 2,
        explanation: 'A receipt made in 1892 is a primary source for 1892 prices. A later retelling is secondary.',
        hint: 'A primary source comes from the time being studied.', sourceNote: 'Atlas original notes: primary and secondary sources.',
      },
      {
        id: 'his-4', concept: 'unsupported claim', topic: 'Sources',
        prompt: 'An author writes "Most people loved the new bridge" but gives no survey or record. How should you treat this claim?',
        choices: ['As proven fact', 'As an opinion that needs evidence', 'As a primary source', 'As a date'], answer: 1,
        explanation: 'A statement about what most people thought needs evidence. Without it, treat the claim as unsupported.',
        hint: 'Ask what evidence would show what "most people" thought.', sourceNote: 'Atlas original notes: claims need evidence.',
      },
      {
        id: 'his-5', concept: 'supporting detail', topic: 'Reading evidence',
        prompt: 'Which detail best supports "the town grew busier"?',
        choices: ['The town had one quiet road', 'More stalls and carts filled the square', 'The river froze in winter', 'The archive was built of stone'], answer: 1,
        explanation: 'More stalls and carts is direct evidence of more activity in the square.',
        hint: 'Choose the detail that shows more people or trade.', sourceNote: 'Atlas original notes: matching evidence to a claim.',
      },
      {
        id: 'his-6', concept: 'conflicting sources', topic: 'Sources',
        prompt: 'Two letters disagree about the harvest. What is the best next step?',
        choices: ['Ignore both letters', 'Pick the shorter letter', 'Delete the later letter', 'Check other records and note both accounts'], answer: 3,
        explanation: 'Historians compare accounts and look for other records, such as receipts or weather notes, before deciding what likely happened.',
        hint: 'Do not choose a side at once. Look for more records.', sourceNote: 'Atlas original notes: conflicting evidence.',
      },
      {
        id: 'his-7', concept: 'source date limits', topic: 'Sources',
        prompt: 'Why does the date a document was written matter?',
        choices: ['The author could only know events up to that date', 'Older documents are always false', 'Dates prove every claim in it', 'Dates replace the need to read carefully'], answer: 0,
        explanation: 'A document cannot report events after it was written. Its date limits what the author could have observed.',
        hint: 'Think about what an author in the past could know about later events.', sourceNote: 'Atlas original notes: dating a source.',
      },
    ],
  },
];

export const DEFAULT_LESSON_ID = LESSONS[0].id;

export const characterById = (id: CharacterId | null | undefined): VisualNovelCharacter =>
  CHARACTERS.find((character) => character.id === id) ?? CHARACTERS[0];

/** Built-in lessons plus any lessons built from the person's own imported materials. */
export const allLessons = (customLessons: VisualNovelLesson[] = []): VisualNovelLesson[] => [...LESSONS, ...customLessons];

/** Looks up a built-in or imported lesson. Unknown ids fall back to the first built-in lesson. */
export const lessonById = (id: string | null | undefined, customLessons: VisualNovelLesson[] = []): VisualNovelLesson =>
  customLessons.find((lesson) => lesson.id === id) ?? LESSONS.find((lesson) => lesson.id === id) ?? LESSONS[0];

export const sceneById = (id: SceneId): SceneDef => SCENES.find((scene) => scene.id === id) ?? SCENES[0];

export const actionById = (id: ActionId): ActionDef => ACTIONS.find((action) => action.id === id) ?? ACTIONS[1];

export const SESSION_LENGTHS: SessionLength[] = [3, 5, 7];
export const DIFFICULTIES: Difficulty[] = ['easy', 'standard', 'challenge'];
export const SUBJECTS: Array<{ id: string; label: string }> = LESSONS.reduce<Array<{ id: string; label: string }>>((list, lesson) => {
  if (!list.some((subject) => subject.id === lesson.subjectId)) list.push({ id: lesson.subjectId, label: lesson.subject });
  return list;
}, []);

/** Subjects with one extra "My materials" subject when the person has imported any material. */
export const subjectsWith = (customLessons: VisualNovelLesson[] = []): Array<{ id: string; label: string }> => {
  if (!customLessons.length) return SUBJECTS;
  const first = customLessons[0];
  return SUBJECTS.some((subject) => subject.id === first.subjectId) ? SUBJECTS : [...SUBJECTS, { id: first.subjectId, label: first.subject }];
};
export const DIFFICULTY_INFO: Record<Difficulty, { label: string; detail: string }> = {
  easy: { label: 'Easy', detail: 'Hints show before you answer. Working mastery weight: 1.' },
  standard: { label: 'Standard', detail: 'No hint first. Working mastery weight: 1.5.' },
  challenge: { label: 'Challenge', detail: 'No hint first. Working mastery weight: 2.' },
};
