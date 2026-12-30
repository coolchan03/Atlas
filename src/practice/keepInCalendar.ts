/** Puts the rows of a social calendar into the business calendar, once each. */
import type { SocialCalendarRow } from '../business/socialCalendarCsv';
import { saveRecord } from './register';
import { usePractice } from './practiceStore';

export function keepInCalendar(rows: SocialCalendarRow[], projectId?: string): string {
  const { records = [] } = usePractice.getState().getWorkspace(projectId);
  let next = records;
  let added = 0;
  for (const row of rows) {
    const title = `${row.platform}: ${row.hook || row.content_pillar}`.slice(0, 160);
    if (next.some((r) => r.kind === 'post' && r.due === row.date && r.title === title)) continue;
    next = saveRecord(next, { kind: 'post', title, due: row.date, status: 'Idea', fields: { platform: row.platform, caption: row.caption } });
    added += 1;
  }
  if (added) usePractice.getState().setRecords(next, projectId);
  return added ? `${added} ${added === 1 ? 'post' : 'posts'} put in the business calendar. Your phone calendar is unchanged.` : 'Those posts are already in the business calendar.';
}
