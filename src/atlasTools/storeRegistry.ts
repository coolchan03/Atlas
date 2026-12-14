import { logIgnored } from '../utils/logIgnored';
/**
 * Every persisted app store by its storage key, so backup restore and offline sync can load
 * new data into the running app right away (otherwise the in-memory store would write its old
 * state back over it). One list, used by both.
 */
const STORES: Record<string, () => any> = {
  'atlas-review-cards': () => require('../learning/reviewCardsStore').useReviewCards,
  'atlas-vacation-pauses': () => require('../schedule/vacationStore').useVacationPauses,
  'atlas-teams-storage': () => require('../teams/store').useTeamStore,
  'atlas-draft-history': () => require('../writing/draftHistoryStore').useDraftHistory,
  'atlas-book-pipeline': () => require('../writing/bookPipelineStore').useBookPipeline,
  'atlas-language-trips': () => require('../language/tripStore').useTripStore,
  'atlas-contacts': () => require('../crm/contactStore').useContacts,
  'atlas-ontology': () => require('../ontology/ontologyStore').useOntology,
  'atlas-result-alerts': () => require('../schedule/resultAlerts').useResultAlerts,
  'atlas-game-sheets': () => require('../game/sheetStore').useGameSheets,
  'atlas-custom-widget': () => require('../widgets/customStore').useCustomWidget,
  'atlas-canvas-widget': () => require('../widgets/canvas/canvasStore').useCanvasWidget,
  'atlas-canvas-library': () => require('../widgets/canvas/canvasLibrary').useCanvasLibrary,
  'atlas-literature-reviews': () => require('../study/literatureStore').useLiteratureReviews,
  'atlas-answer-strictness': () => require('../study/answerStrictnessStore').useAnswerStrictness,
  'local-llm-chat-storage': () => require('../stores/chatStore').useChatStore,
  'remote-servers': () => require('../stores/remoteServerStore').useRemoteServerStore,
  'atlas-test-suites': () => require('../services/sandbox/testSuites').useTestSuites,
  'atlas-site-grants': () => require('../services/browser/siteGrants').useSiteGrants,
  'atlas-github': () => require('../services/github/githubRepos').useGitHubRepos,
  'local-llm-whisper-storage': () => require('../stores/whisperStore').useWhisperStore,
  'local-llm-app-storage': () => require('../stores/appStore').useAppStore,
  'local-llm-project-storage': () => require('../stores/projectStore').useProjectStore,
  'atlas-agent-storage': () => require('../stores/agentStore').useAgentStore,
  'atlas-voice-settings': () => require('../atlasVoice/store').useAtlasVoiceStore,
  'atlas-voice-profiles': () => require('../atlasVoice/profiles').useVoiceProfiles,
  'atlas-voice-reference-metadata-v1': () => require('../atlasVoice/cloneStore').useCloneReferences,
  'atlas-search-settings': () => require('../services/tools/webSearchProviders').useSearchSettings,
  'atlas-maps': () => require('../atlasMaps/maps').useMaps,
  'atlas-survival-manual': () => require('../survival/store').useSurvivalStore,
  'atlas-chat-prefs': () => require('./chatPrefs').useChatPrefs,
  'atlas-off-grid': () => require('./offGrid').useOffGrid,
  'atlas-offline-library': () => require('./offlineLibrary').useOfflineLibrary,
  'atlas-low-power': () => require('./lowPower').useLowPower,
  'atlas-nudges': () => require('./nudges').useNudges,
  'atlas-learning': () => require('../learning/store').useLearningStore,
  'atlas-study': () => require('../study/engine').useStudyStore,
  'atlas-study-progress': () => require('../study/progress').useStudyProgress,
  'atlas-daily-brief': () => require('./dailyBrief').useBriefPrefs,
  'atlas-checklists': () => require('./checklists').useChecklists,
  'atlas-journal': () => require('../journal/store').useJournal,
  'atlas-journal-import': () => require('../stores/journalStore').useJournalStore,
  'atlas-therapy-memory': () => require('../stores/therapyStore').useTherapyStore,
  'atlas-trips': () => require('../trip/store').useTrips,
  'atlas-capsules': () => require('../capsule/store').useCapsules,
  'atlas-trails': () => require('../trail/store').useTrails,
  'atlas-language': () => require('../language/store').useLanguage,
  'atlas-vacation': () => require('../vacation/store').useVacation,
  'atlas-recordings': () => require('../atlasRecorder/store').useRecordings,
  'atlas-about-me': () => require('../stores/aboutMeStore').useAboutMe,
  'atlas-skills': () => require('../skills/skillsStore').useSkills,
  'atlas-custom-helpers': () => require('../workflows/customHelpers').useCustomHelpers,
  'atlas-schedule': () => require('../schedule/store').useSchedule,
  'atlas-undo': () => require('../services/undo/undoLog').useUndoLog,
  'atlas-widgets': () => require('../widgets/store').useWidgetContent,
  'atlas-approvals': () => require('../services/approvals/approvalQueue').useApprovalQueue,
  'atlas-autofill': () => require('../services/browser/autofillProfile').useAutofillProfile,
  'atlas-resume-files': () => require('../resume/resumeStore').useResumeFiles,
  'atlas-topics': () => require('../topics/store').useTopics,
  'atlas-pins': () => require('../pins/store').usePins,
  'atlas-saved-prompts': () => require('../prompts/store').usePromptLibrary,
  'atlas-knowledge-review-policy': () => require('../learning/knowledgeReviewPrefs').useKnowledgeReviewPrefs,
  'atlas-exercises': () => require('../study/exercises').useExerciseStore,
  'atlas-ask-later': () => require('../topics/askLater').useAskLater,
  'atlas-roundtable': () => require('../roundtable/store').useRoundtables,
  'atlas-cpa-prep': () => require('../cpa/store').useCpa,
  'atlas-study-plan': () => require('../study/planStore').usePlanStore,
  'atlas-custom-home-shortcuts-v1': () => require('../screens/HomeScreen/homeShortcutStore').useHomeShortcuts,
  'atlas-call-prefs': () => require('../screens/HomeScreen/callPrefs').useCallPrefs,
  'atlas-pressure-log': () => require('./pressureLog').usePressureLog,
  'atlas-memory-choice-v1': () => require('../stores/autoMemory').useAutoMemory,
  'atlas-official-docs': () => require('../standards/officialDocs').useOfficialDocs,
};

/** Loads the given stores from storage again (unknown keys and missing stores are skipped). */
export async function rehydrateStores(keys: Iterable<string>): Promise<void> {
  for (const key of keys) {
    try { await STORES[key]?.()?.persist?.rehydrate?.(); } catch (skippedError) { /* store not present in this build */ logIgnored('storeRegistry.ts line 58')(skippedError); }
  }
}

export const persistedStoreKeys = () => Object.keys(STORES);
