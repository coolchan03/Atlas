import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { DraftChecks } from './DraftChecks';
import { ReaderCheckPanel } from './ReaderCheckPanel';
import { LinkCheckPanel } from './LinkCheckPanel';
import { ReadingQueuePanel } from './ReadingQueuePanel';
import { WatchDigestPanel } from './WatchDigestPanel';
import { DraftHistoryPanel } from './DraftHistoryPanel';
import { ReportCheckPanel } from './ReportCheckPanel';
import { ReviewCardsPanel } from '../learning/ReviewCardsPanel';
import { SPACING } from '../constants';
import { ItemActionsPanel } from './ItemActionsPanel';

type Panel = 'work' | 'check' | 'history' | 'report' | 'cards' | 'reader' | 'links' | 'queue' | 'watch';

interface Props {
  projectId: string;
  /** The document's id in the project, or undefined for a new one. */
  historyKey: string;
  topic: string;
  text: string;
}

/** The tools on a shared document: check the draft, its history, check a report, make review cards from the reading. One panel is open at a time. */
export function DraftTools({ projectId, historyKey, topic, text }: Props) {
  const [open, setOpen] = useState<Panel | null>(null);
  const toggle = (panel: Panel) => setOpen((p) => (p === panel ? null : panel));

  return (
    <View testID="draft-tools">
      <View style={styles.row}>
        <Button title="Work on this" variant="outline" size="small" onPress={() => toggle('work')} testID="draft-open-work" />
        <Button title="Check draft" variant="outline" size="small" onPress={() => toggle('check')} testID="draft-open-check" />
        <Button title="History" variant="outline" size="small" onPress={() => toggle('history')} testID="draft-open-history" />
        <Button title="Check report" variant="outline" size="small" onPress={() => toggle('report')} testID="draft-open-report" />
        <Button title="Make cards" variant="outline" size="small" onPress={() => toggle('cards')} testID="draft-open-cards" />
        <Button title="Reader check" variant="outline" size="small" onPress={() => toggle('reader')} testID="draft-open-reader" />
        <Button title="Check links" variant="outline" size="small" onPress={() => toggle('links')} testID="draft-open-links" />
        <Button title="Reading queue" variant="outline" size="small" onPress={() => toggle('queue')} testID="draft-open-queue" />
        <Button title="Watch digest" variant="outline" size="small" onPress={() => toggle('watch')} testID="draft-open-watch" />
      </View>
      {open === 'work' && <ItemActionsPanel item={{ projectId, name: topic, text }} />}
      {open === 'check' && <DraftChecks projectId={projectId} text={text} />}
      {open === 'reader' && <ReaderCheckPanel text={text} />}
      {open === 'links' && <LinkCheckPanel text={text} />}
      {open === 'queue' && <ReadingQueuePanel projectId={projectId} />}
      {open === 'watch' && <WatchDigestPanel projectId={projectId} />}
      {open === 'history' && <DraftHistoryPanel historyKey={historyKey} />}
      {open === 'report' && <ReportCheckPanel />}
      {open === 'cards' && <ReviewCardsPanel subjectId={historyKey} text={text} topic={topic} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
