/**
 * Learn hub destinations (S2-05): existing tutor, exam, study and language/travel screens grouped under one Learn
 * area. Pure data so the hub, tests and any future menu share one list; every entry opens an existing route.
 */
export interface LearnDestination {
  id: string;
  title: string;
  description: string;
  icon: string;
  screen: string;
  params?: object;
}

export const LEARN_TUTOR_LINKS: LearnDestination[] = [
  { id: 'learn-teach', screen: 'TeachList', icon: 'book-open', title: 'Teach the AI', description: 'Teach a subject and read what it learned' },
  { id: 'learn-teach-back', screen: 'TeachBack', icon: 'refresh-cw', title: 'Teach-back', description: 'Upload or paste what you are learning, explain it back, and see what you missed' },
  { id: 'learn-ask-notes', screen: 'AskNotes', icon: 'help-circle', title: 'Ask your notes', description: 'Ask questions and get answers with quotes from your notes' },
  { id: 'learn-practice', screen: 'Practice', icon: 'clipboard', title: 'Practice questions', description: 'Import a Quizlet set or your own exam, then flashcards, drills and mock exams' },
  { id: 'learn-roundtable', screen: 'Roundtable', icon: 'users', title: 'Roundtable', description: 'Debates, mock interviews, resume roast, classes and other role-play practice' },
  { id: 'learn-brief', screen: 'DailyBrief', icon: 'sunrise', title: 'Daily briefing', description: 'A short audio briefing from the topics you pick' },
];

export const LEARN_LANGUAGE_LINKS: LearnDestination[] = [
  { id: 'learn-phrases', screen: 'Phrases', icon: 'message-circle', title: 'Travel phrases', description: 'Useful phrases by situation, with playback and a phrase of the day' },
  { id: 'learn-translator', screen: 'Translator', icon: 'globe', title: 'Translator', description: 'Translate typed text, speech or a picture' },
  { id: 'learn-language', screen: 'Language', icon: 'book', title: 'Language course', description: 'Lessons, review and practice by level' },
  { id: 'learn-trip', screen: 'Trip', icon: 'map', title: 'Trip planner', description: 'Plan days, stops and notes for a trip' },
  { id: 'learn-vacation-basics', screen: 'VacationBasics', icon: 'sun', title: 'Vacation basics', description: 'Trip phrases and games for your destination language' },
  { id: 'learn-word-book', screen: 'WordBook', icon: 'bookmark', title: 'Word book', description: 'Saved words and phrases from your lessons' },
];
