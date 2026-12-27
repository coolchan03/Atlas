/**
 * Exam materials (Stage 3, S3-03): one simple place under Learn that links to the existing planner, exam prep,
 * practice, teach and document screens, gives a hand-checked list of open or legally accessible sources, and lets an
 * optional local model suggest sources from that verified list and the person's own imported documents.
 *
 * No textbooks are downloaded or scraped. Links open the source's own page; the person reads the license there.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Clipboard, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { ScreenHeader } from '../../components/ScreenHeader';
import { DestinationList } from '../../shell/DestinationList';
import { go } from '../../shell/destinations';
import { useActiveTextModel } from '../../hooks/useActiveTextModel';
import { useProjectStore } from '../../stores/projectStore';
import { useExerciseStore } from '../../study/exercises';
import { useCpa } from '../../cpa/store';
import { ragService } from '../../services/rag';
import { useTheme, type ThemeColors } from '../../theme';
import { SIZES } from '../../design/tokens';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  EXAM_LEVEL_LABEL, EXAM_SOURCE_TYPES, LICENSE_WARNING, SOURCE_KIND_LABEL,
  type ExamLevel, type ExamSource, type ExamSourceKind,
} from './catalog';
import { filterSources } from './search';
import { suggestExamSources, type ExamSourceSuggestion, type ModelCaller, type SuggestSourcesResult, type UserDocument } from './suggestions';
import { studyDestinations, userDocumentRoute } from './destinations';
import { normalizeTopic, useSavedExamSources } from './savedSources';

export interface ExamMaterialsScreenProps {
  embedded?: boolean;
  /** Optional model caller (tests or another screen); omit to use the active local text model. */
  ask?: ModelCaller | null;
  /** Optional preloaded user documents; omit to read each project's indexed documents. */
  userDocuments?: UserDocument[];
}

interface StudyCounts { examsSetUp: number; covered: number; topics: number; questions: number; answered: number; projects: number }

const LEVELS: ExamLevel[] = ['general', 'school', 'college', 'professional'];

const defaultModelCaller: ModelCaller = (system, user) =>
  (require('../../study/engine') as typeof import('../../study/engine')).askModel(system, user);

function sourceBadge(source: ExamSource): string {
  if (source.openLicense) return `Open license: ${SOURCE_KIND_LABEL[source.kind]}`;
  return source.kind === 'free-course' ? 'Free to view, not open: free site lessons' : `Free to view, not open: ${SOURCE_KIND_LABEL[source.kind]}`;
}

function examStateLine(counts: StudyCounts): string {
  if (counts.examsSetUp === 0) return 'No professional exam is set up yet. Open Exam prep when you want to add one.';
  const s = counts.examsSetUp === 1 ? '' : 's';
  return `${counts.examsSetUp} exam${s} set up, ${counts.covered} of ${counts.topics} topics ticked as covered.`;
}

function practiceStateLine(counts: StudyCounts): string {
  if (counts.questions === 0) return 'No practice questions yet. Import your own questions or make them from a project document.';
  const s = counts.questions === 1 ? '' : 's';
  return `${counts.questions} practice question${s} in your bank, ${counts.answered} answered.`;
}

const StudyStateCard: React.FC<{ counts: StudyCounts; colors: ThemeColors }> = ({ counts, colors }) => (
  <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="exam-study-state">
    <Text style={[styles.sectionTitle, { color: colors.text }]}>Your study right now</Text>
    <Text style={[styles.body, { color: colors.textSecondary }]}>{examStateLine(counts)}</Text>
    <Text style={[styles.body, { color: colors.textSecondary }]}>{practiceStateLine(counts)}</Text>
    <Text style={[styles.small, { color: colors.textMuted }]}>{`${counts.projects} project${counts.projects === 1 ? '' : 's'} on this device.`}</Text>
  </View>
);

const SourceCard: React.FC<{
  source: ExamSource; colors: ThemeColors; onOpen: (url: string, title: string) => void; onCopy: (url: string, title: string) => void;
}> = ({ source, colors, onOpen, onCopy }) => (
  <View testID={`exam-source-${source.id}`} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
    <Text style={[styles.cardTitle, { color: colors.text }]}>{source.title}</Text>
    <Text style={[styles.small, { color: colors.textSecondary }]}>{source.organization}</Text>
    <Text style={[styles.small, { color: source.openLicense ? colors.primary : colors.error }]} testID={`exam-source-license-${source.id}`}>{sourceBadge(source)}</Text>
    <Text style={[styles.body, { color: colors.text }]}>{source.description}</Text>
    <Text style={[styles.small, { color: colors.textSecondary }]}>{`Subjects: ${source.subjects.join(', ')}`}</Text>
    <Text style={[styles.small, { color: colors.textSecondary }]}>{`License: ${source.license}`}</Text>
    <Text style={[styles.small, { color: colors.textMuted }]}>{`Credit: ${source.attribution}`}</Text>
    <Text style={[styles.small, { color: colors.textMuted }]}>{source.termsNote}</Text>
    <View style={styles.row}>
      <TouchableOpacity style={[styles.btn, { borderColor: colors.primary }]} onPress={() => onOpen(source.url, source.title)}
        accessibilityRole="button" accessibilityLabel={`Open ${source.title} website`} testID={`exam-source-open-${source.id}`}>
        <Icon name="external-link" size={16} color={colors.primary} /><Text style={[styles.btnText, { color: colors.primary }]}>Open source</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.btn, { borderColor: colors.border }]} onPress={() => onCopy(source.url, source.title)}
        accessibilityRole="button" accessibilityLabel={`Copy link for ${source.title}`} testID={`exam-source-copy-${source.id}`}>
        <Icon name="copy" size={16} color={colors.text} /><Text style={[styles.btnText, { color: colors.text }]}>Copy link</Text>
      </TouchableOpacity>
    </View>
  </View>
);

const SuggestionCard: React.FC<{
  suggestion: ExamSourceSuggestion; colors: ThemeColors; isSaved: boolean; fromModel: boolean;
  onOpen: (url: string, title: string) => void; onCopy: (url: string, title: string) => void;
  onOpenDoc: (projectId: string | undefined, title: string) => void; onSave: (suggestion: ExamSourceSuggestion) => void;
}> = ({ suggestion, colors, isSaved, fromModel, onOpen, onCopy, onOpenDoc, onSave }) => (
  <View testID={`exam-suggestion-${suggestion.id}`} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
    <Text style={[styles.cardTitle, { color: colors.text }]}>{suggestion.title}</Text>
    {!!suggestion.organization && <Text style={[styles.small, { color: colors.textSecondary }]}>{suggestion.organization}</Text>}
    <Text style={[styles.body, { color: colors.text }]}>{suggestion.reason}</Text>
    <Text style={[styles.small, { color: colors.textSecondary }]} testID={`exam-citation-${suggestion.id}`}>{suggestion.citation}</Text>
    {!!suggestion.license && <Text style={[styles.small, { color: colors.textMuted }]}>{`License: ${suggestion.license}`}</Text>}
    {!!suggestion.attribution && <Text style={[styles.small, { color: colors.textMuted }]}>{`Credit: ${suggestion.attribution}`}</Text>}
    {suggestion.kind === 'catalog' && (
      <Text style={[styles.small, { color: colors.textMuted }]}>{fromModel ? 'AI suggestion: verify the source and its license before you use it.' : 'From the verified source list. Check the license on the source page before you use it.'}</Text>
    )}
    <View style={styles.row}>
      {!!suggestion.url && (
        <TouchableOpacity style={[styles.btn, { borderColor: colors.primary }]} onPress={() => onOpen(suggestion.url!, suggestion.title)}
          accessibilityRole="button" accessibilityLabel={`Open source page for ${suggestion.title}`} testID={`exam-open-${suggestion.id}`}>
          <Icon name="external-link" size={16} color={colors.primary} /><Text style={[styles.btnText, { color: colors.primary }]}>Open page</Text>
        </TouchableOpacity>
      )}
      {!!suggestion.url && (
        <TouchableOpacity style={[styles.btn, { borderColor: colors.border }]} onPress={() => onCopy(suggestion.url!, suggestion.title)}
          accessibilityRole="button" accessibilityLabel={`Copy link for ${suggestion.title}`} testID={`exam-copy-${suggestion.id}`}>
          <Icon name="copy" size={16} color={colors.text} /><Text style={[styles.btnText, { color: colors.text }]}>Copy link</Text>
        </TouchableOpacity>
      )}
      {suggestion.kind === 'user-document' && (
        <TouchableOpacity style={[styles.btn, { borderColor: colors.primary }]} onPress={() => onOpenDoc(suggestion.projectId, suggestion.title)}
          accessibilityRole="button" accessibilityLabel={`Open project documents for ${suggestion.title}`} testID={`exam-open-doc-${suggestion.id}`}>
          <Icon name="folder" size={16} color={colors.primary} /><Text style={[styles.btnText, { color: colors.primary }]}>Open documents</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={[styles.btn, { borderColor: colors.border }, isSaved && styles.disabled]} onPress={() => onSave(suggestion)} disabled={isSaved}
        accessibilityRole="button" accessibilityState={{ disabled: isSaved }} accessibilityLabel={isSaved ? `${suggestion.title} is saved` : `Save ${suggestion.title} for this topic`} testID={`exam-save-${suggestion.id}`}>
        <Icon name={isSaved ? 'check' : 'bookmark'} size={16} color={colors.text} /><Text style={[styles.btnText, { color: colors.text }]}>{isSaved ? 'Saved' : 'Save'}</Text>
      </TouchableOpacity>
    </View>
  </View>
);

const SavedList: React.FC<{
  rows: ReturnType<typeof useSavedExamSources.getState>['saved']; colors: ThemeColors;
  onOpen: (url: string, title: string) => void; onRemove: (key: string) => void;
}> = ({ rows, colors, onOpen, onRemove }) => {
  if (!rows.length) return null;
  return (
    <View style={styles.section} testID="exam-saved">
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Saved for this topic</Text>
      {rows.map((row, index) => (
        <View key={row.key} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`exam-saved-row-${index}`}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{row.suggestion.title}</Text>
          <Text style={[styles.small, { color: colors.textSecondary }]}>{row.suggestion.citation}</Text>
          <View style={styles.row}>
            {!!row.suggestion.url && (
              <TouchableOpacity style={[styles.btn, { borderColor: colors.primary }]} onPress={() => onOpen(row.suggestion.url!, row.suggestion.title)}
                accessibilityRole="button" accessibilityLabel={`Open saved source ${row.suggestion.title}`} testID={`exam-saved-open-${index}`}>
                <Icon name="external-link" size={16} color={colors.primary} /><Text style={[styles.btnText, { color: colors.primary }]}>Open page</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={[styles.btn, { borderColor: colors.border }]} onPress={() => onRemove(row.key)}
              accessibilityRole="button" accessibilityLabel={`Remove saved source ${row.suggestion.title}`} testID={`exam-saved-remove-${index}`}>
              <Icon name="trash-2" size={16} color={colors.text} /><Text style={[styles.btnText, { color: colors.text }]}>Remove</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
};

interface SuggestSectionProps {
  colors: ThemeColors; docs: UserDocument[]; modelReady: boolean; modelName: string; ask: ModelCaller | null | undefined;
  onOpen: (url: string, title: string) => void; onCopy: (url: string, title: string) => void; onStatus: (text: string) => void;
}

const SuggestSection: React.FC<SuggestSectionProps> = ({ colors, docs, modelReady, modelName, ask, onOpen, onCopy, onStatus }) => {
  const saved = useSavedExamSources((s) => s.saved);
  const saveSource = useSavedExamSources((s) => s.save);
  const removeSaved = useSavedExamSources((s) => s.remove);
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<ExamLevel>('general');
  const [result, setResult] = useState<SuggestSourcesResult | null>(null);
  const [suggesting, setSuggesting] = useState(false);

  const cleanTopic = normalizeTopic(result?.topic ?? topic);
  const topicSaved = useMemo(() => (cleanTopic ? saved.filter((row) => normalizeTopic(row.topic) === cleanTopic) : []), [saved, cleanTopic]);

  const note = (text: string): void => { onStatus(text); };

  const runSuggest = async (): Promise<void> => {
    if (suggesting) return;
    setSuggesting(true);
    note('');
    try {
      const caller: ModelCaller | null = ask !== undefined ? ask : (modelReady ? defaultModelCaller : null);
      setResult(await suggestExamSources({ topic, level, userDocuments: docs, model: caller }));
    } catch (error: any) {
      setResult(null);
      note(`Could not look up sources: ${String(error?.message || error).slice(0, 140)}`);
    } finally {
      setSuggesting(false);
    }
  };

  const openUserDocument = (projectId: string | undefined, title: string): void => {
    if (!projectId) { note(`No project is recorded for ${title}.`); return; }
    const route = userDocumentRoute({ projectId });
    go(route.screen, route.params);
  };

  const saveForTopic = (suggestion: ExamSourceSuggestion): void => {
    saveSource(result?.topic ?? topic, suggestion);
    note(`Saved ${suggestion.title} for this topic.`);
  };

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Find sources for a topic</Text>
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        Type an exam or topic. Your own imported documents are matched first. With a local model, the model may pick
        from the verified open list below; it cannot add a link that is not in the list.
      </Text>
      <TextInput
        value={topic}
        onChangeText={(value) => { setTopic(value); setResult(null); note(''); }}
        placeholder="For example: calculus, macroeconomics, anatomy"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        accessibilityLabel="Exam or topic"
        testID="exam-topic-input"
        returnKeyType="search"
        onSubmitEditing={() => { void runSuggest(); }}
      />
      <View style={styles.chipRow} testID="exam-level-row">
        {LEVELS.map((item) => {
          const on = item === level;
          return (
            <TouchableOpacity key={item} onPress={() => { setLevel(item); setResult(null); note(''); }} style={[styles.chip, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface }]}
              accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Level ${EXAM_LEVEL_LABEL[item]}`} testID={`exam-level-${item}`}>
              <Text style={[styles.chipText, { color: on ? colors.background : colors.text }]}>{EXAM_LEVEL_LABEL[item]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.small, { color: modelReady ? colors.textSecondary : colors.textMuted }]} testID="exam-model-status">
        {modelReady
          ? `AI suggestions are ready with ${modelName}. They are suggestions only; check every source and license.`
          : 'AI suggestions need a downloaded local model. The open source list and your own documents still work.'}
      </Text>
      <TouchableOpacity onPress={() => { void runSuggest(); }} disabled={suggesting}
        style={[styles.primaryBtn, { backgroundColor: colors.primary }, suggesting ? styles.disabled : null]}
        accessibilityRole="button" accessibilityLabel="Find sources for this topic" testID="exam-suggest-button">
        {suggesting ? <ActivityIndicator size="small" color={colors.background} /> : <Icon name="search" size={18} color={colors.background} />}
        <Text style={[styles.primaryBtnText, { color: colors.background }]}>{suggesting ? 'Looking for sources' : 'Find sources'}</Text>
      </TouchableOpacity>
      {!!result && (
        <View style={styles.section} testID="exam-suggest-result">
          <Text style={[styles.small, { color: colors.textSecondary }]} testID="exam-suggest-note">{result.message}</Text>
          {result.suggestions.length === 0 && (
            <Text style={[styles.small, { color: colors.textMuted }]} testID="exam-suggest-empty">
              No source matched that topic yet. Try fewer words, or look in the full list below.
            </Text>
          )}
          {result.suggestions.map((suggestion) => (
            <SuggestionCard key={suggestion.id} suggestion={suggestion} colors={colors} isSaved={topicSaved.some((row) => row.suggestion.id === suggestion.id)}
              fromModel={result.usedModel} onOpen={onOpen} onCopy={onCopy} onOpenDoc={openUserDocument} onSave={saveForTopic} />
          ))}
        </View>
      )}
      <SavedList rows={topicSaved} colors={colors} onOpen={onOpen} onRemove={removeSaved} />
    </View>
  );
};

const CatalogSection: React.FC<{ colors: ThemeColors; onOpen: (url: string, title: string) => void; onCopy: (url: string, title: string) => void }> = ({ colors, onOpen, onCopy }) => {
  const [catalogQuery, setCatalogQuery] = useState('');
  const [kind, setKind] = useState<ExamSourceKind | 'all'>('all');
  const catalogList = useMemo(() => filterSources({ query: catalogQuery, kind }), [catalogQuery, kind]);
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Open and free study sources</Text>
      <Text style={[styles.small, { color: colors.textMuted }]} testID="exam-license-warning">{LICENSE_WARNING}</Text>
      <TextInput
        value={catalogQuery}
        onChangeText={setCatalogQuery}
        placeholder="Filter the list by subject or name"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        accessibilityLabel="Filter sources by subject or name"
        testID="exam-catalog-search"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow} testID="exam-type-row">
        {EXAM_SOURCE_TYPES.map((type) => {
          const on = type.id === kind;
          return (
            <TouchableOpacity key={type.id} onPress={() => setKind(type.id)} style={[styles.chip, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface }]}
              accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Show ${type.label}`} testID={`exam-type-${type.id}`}>
              <Text style={[styles.chipText, { color: on ? colors.background : colors.text }]}>{type.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {catalogList.length === 0 && <Text style={[styles.small, { color: colors.textSecondary }]} testID="exam-catalog-empty">No source in the list matches that filter.</Text>}
      {catalogList.map((source) => <SourceCard key={source.id} source={source} colors={colors} onOpen={onOpen} onCopy={onCopy} />)}
    </View>
  );
};

export const ExamMaterialsScreen: React.FC<ExamMaterialsScreenProps> = ({ embedded = false, ask, userDocuments }) => {
  const { colors } = useTheme();
  const active = useActiveTextModel();
  const projects = useProjectStore((s) => s.projects);
  const exercises = useExerciseStore((s) => s.exercises);
  const progress = useExerciseStore((s) => s.progress);
  const cpaExams = useCpa((s) => s.exams);
  const [docs, setDocs] = useState<UserDocument[]>(userDocuments ?? []);
  const [docsLoading, setDocsLoading] = useState(!userDocuments && projects.length > 0);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (userDocuments) { setDocs(userDocuments); setDocsLoading(false); return; }
    let live = true;
    setDocsLoading(projects.length > 0);
    (async () => {
      const out: UserDocument[] = [];
      for (const project of projects.slice(0, 25)) {
        try {
          const list = await ragService.getDocumentsByProject(project.id);
          for (const doc of list) out.push({ id: `${project.id}:${doc.id}`, title: doc.name, projectId: project.id, projectName: project.name });
        } catch { /* locked or not ready yet: skip this project */ }
      }
      if (live) { setDocs(out.slice(0, 200)); setDocsLoading(false); }
    })().catch(() => { if (live) setDocsLoading(false); });
    return () => { live = false; };
  }, [projects, userDocuments]);

  const modelReady = ask !== undefined ? !!ask : !!active.modelId && !active.isRemote;
  const modelName = ask !== undefined ? 'test model' : active.modelName;

  const counts = useMemo<StudyCounts>(() => {
    const exams = Object.values(cpaExams).filter(Boolean);
    const topics = exams.flatMap((exam) => exam?.topics ?? []);
    const questionCount = Object.keys(exercises).length;
    const answered = Object.values(progress).filter((entry) => entry?.answered).length;
    return { examsSetUp: exams.length, covered: topics.filter((entry) => entry.covered).length, topics: topics.length, questions: questionCount, answered, projects: projects.length };
  }, [cpaExams, exercises, progress, projects]);

  const destinations = useMemo(() => studyDestinations(projects[0]?.id).map((link) => ({
    id: `exam-dest-${link.id}`, title: link.title, description: link.description, icon: link.icon,
    onPress: () => go(link.screen, link.params),
  })), [projects]);

  const copyLink = (url: string, title: string): void => {
    try {
      Clipboard.setString(url);
      setStatus(`Copied the link to ${title}. Check the license on the source page before you copy or share the content.`);
    } catch {
      setStatus('Could not copy the link. Open the source page and copy the address from your browser.');
    }
  };

  const openLink = (url: string, title: string): void => {
    setStatus('');
    Linking.openURL(url).catch(() => setStatus(`Could not open the page for ${title}. Copy the link and open it in your browser.`));
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Exam materials" />}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="exam-materials-screen">
        <Text style={[styles.lead, { color: colors.textSecondary }]}>
          Find open study material, use your own documents, and open the study tools that are already in Atlantis.
          Nothing is downloaded, scraped or bought here. Links open the source's own page, where you can read its license.
        </Text>
        <StudyStateCard counts={counts} colors={colors} />
        <DestinationList testID="exam-destinations" items={destinations} />
        <SuggestSection colors={colors} docs={docs} modelReady={modelReady} modelName={modelName} ask={ask} onOpen={openLink} onCopy={copyLink} onStatus={setStatus} />
        {!!status && <Text style={[styles.small, { color: colors.textSecondary }]} testID="exam-status">{status}</Text>}
        <CatalogSection colors={colors} onOpen={openLink} onCopy={copyLink} />
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Use your own documents</Text>
        <Text style={[styles.small, { color: colors.textSecondary }]}>
          Import your own notes, books you may use, or documents you have permission to read. Then link them to a project
          and make original practice questions from them. Do not upload or copy textbooks you do not have the right to use.
        </Text>
        <Text style={[styles.small, { color: colors.textMuted }]} testID="exam-user-docs-count">
          {docsLoading ? 'Reading your project documents…' : `${docs.length} imported document${docs.length === 1 ? '' : 's'} found in your projects.`}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm, width: '100%', maxWidth: 920, alignSelf: 'center' },
  section: { gap: SPACING.sm },
  lead: { ...TYPOGRAPHY.body, fontWeight: '400' },
  sectionTitle: { ...TYPOGRAPHY.h3, fontWeight: '400', marginTop: SPACING.md },
  stateCard: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  cardTitle: { ...TYPOGRAPHY.body, fontWeight: '400' },
  body: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  small: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, fontWeight: '400' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  typeRow: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  chip: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.md, borderRadius: 24, borderWidth: 1 },
  chipText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  btn: { minHeight: SIZES.touchTarget, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.md, borderRadius: 10, borderWidth: 1 },
  btnText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  primaryBtn: { minHeight: SIZES.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.lg, borderRadius: 10 },
  primaryBtnText: { ...TYPOGRAPHY.body, fontWeight: '400' },
  disabled: { opacity: 0.6 },
});
