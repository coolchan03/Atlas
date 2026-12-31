/** The running bar for a team, from the run's last checkpoint. Shows nothing when the team is idle. */
import React from 'react';
import { RunningBar } from '../components/RunningBar';
import { isTeamRunRunning, stopTeamRun } from '../teams/runner';
import type { TeamRunRecord } from '../teams/store';
import type { Team } from '../teams/types';

export function teamWorkingText(team: Team, run: TeamRunRecord | undefined): { title: string; detail: string; activeId?: string } {
  const activeId = run?.checkpoint?.activeMemberId;
  const who = team.members.find((m) => m.id === activeId)?.name;
  const tool = run?.checkpoint?.activeTool;
  const round = run?.checkpoint?.round ?? 0;
  return {
    activeId,
    title: who ? `${who} is working` : 'The team is starting',
    detail: [tool ? `Using ${tool}` : '', round > 0 ? `Round ${round} of ${team.roundLimit}` : ''].filter(Boolean).join(' · '),
  };
}

export const TeamRunningBar: React.FC<{ team: Team; run: TeamRunRecord | undefined }> = ({ team, run }) => {
  if (!run?.running || !isTeamRunRunning(team.id)) return null;
  const { title, detail, activeId } = teamWorkingText(team, run);
  return <RunningBar testID="team-running" title={title} detail={detail} people={team.members} activeId={activeId} onStop={() => stopTeamRun(team.id)} />;
};
