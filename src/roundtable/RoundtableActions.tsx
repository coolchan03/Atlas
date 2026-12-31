/** Buttons under a Roundtable transcript; what is offered depends on the session state. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING } from '../constants';
import { wrapUp, type Session } from './engine';
import { canDispatchDecision, textToSendOn } from '../teams/fromRoundtable';
import { SendOnButton } from '../share/SendOnButton';
import { CopyButton } from '../components/CopyButton';

const styles = StyleSheet.create({ actions: { gap: SPACING.sm, marginTop: SPACING.md } });

export const RoundtableActions: React.FC<{
  session: Session; working: boolean; listening: boolean; hasTurns: boolean;
  onRun: (s: Session) => void; onStop: () => void; onListen: () => void; onEpisode: () => void;
  onLeave: () => void; onBuild: () => void; onDispatch: () => void; onSaveSummary: () => void;
  onRerun: () => void; onArchive: () => void; onDelete: () => void;
  canStartBuilding: (s: Session) => boolean; onShare: () => void;
}> = ({ session, working, listening, hasTurns, onRun, onStop, onListen, onEpisode, onLeave, onBuild, onDispatch, onSaveSummary, onRerun, onArchive, onDelete, canStartBuilding, onShare }) => {
  if (working) {
    return <View style={styles.actions}><Button title="Stop" variant="outline" onPress={onStop} testID="roundtable-stop" /></View>;
  }
  const retry = session.status === 'stopped' || session.status === 'error';
  return (
    <View style={styles.actions}>
      {canStartBuilding(session) && <Button title="Start building" onPress={onBuild} testID="roundtable-build" />}
      {canDispatchDecision(session) && <Button title="Give the work to role agents" onPress={onDispatch} testID="roundtable-dispatch" />}
      {session.projectId && session.formatId === 'business-team' && session.status === 'done' && <Button title="Save decision to this project" variant="outline" onPress={onSaveSummary} testID="roundtable-save-decision" />}
      {retry && <Button title={session.status === 'error' ? 'Try again' : 'Continue'} onPress={() => onRun(session)} testID="roundtable-continue" />}
      {session.status !== 'done' && <Button title="Wrap up" variant="outline" onPress={() => onRun(wrapUp(session))} testID="roundtable-wrapup" />}
      {hasTurns && <Button title={listening ? 'Stop listening' : 'Listen'} variant="outline" onPress={onListen} testID="roundtable-listen" />}
      {hasTurns && session.status === 'done' && <Button title="Make an audio episode" variant="outline" onPress={onEpisode} testID="roundtable-episode" />}
      {hasTurns && <Button title="Share" variant="outline" onPress={onShare} testID="roundtable-share" />}
      {hasTurns && session.status === 'done' && <CopyButton text={textToSendOn(session)} label="Copy the conclusion" testID="roundtable-copy" />}
      {hasTurns && <SendOnButton text={textToSendOn(session)} testID="roundtable-send-on" />}
      <Button title="Run again" variant="outline" onPress={onRerun} testID="roundtable-rerun" />
      <Button title="Archive" variant="outline" onPress={onArchive} testID="roundtable-archive" />
      <Button title="Delete roundtable" variant="outline" onPress={onDelete} testID="roundtable-delete" />
      <Button title="New roundtable" variant="outline" onPress={onLeave} testID="roundtable-new" />
    </View>
  );
};
