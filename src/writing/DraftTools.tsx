import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { DraftChecks } from './DraftChecks';
import { DraftHistoryPanel } from './DraftHistoryPanel';
import { ReportCheckPanel } from './ReportCheckPanel';
import { ReviewCardsPanel } from '../learning/ReviewCardsPanel';
import { SPACING } from '../constants';

type Panel = 'check' | 'history' | 'report' | 'cards';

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
        <Button title="Check draft" variant="outline" size="small" onPress={() => toggle('check')} testID="draft-open-check" />
        <Button title="History" variant="outline" size="small" onPress={() => toggle('history')} testID="draft-open-history" />
        <Button title="Check report" variant="outline" size="small" onPress={() => toggle('report')} testID="draft-open-report" />
        <Button title="Make cards" variant="outline" size="small" onPress={() => toggle('cards')} testID="draft-open-cards" />
      </View>
      {open === 'check' && <DraftChecks projectId={projectId} text={text} />}
      {open === 'history' && <DraftHistoryPanel historyKey={historyKey} />}
      {open === 'report' && <ReportCheckPanel />}
      {open === 'cards' && <ReviewCardsPanel subjectId={historyKey} text={text} topic={topic} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
