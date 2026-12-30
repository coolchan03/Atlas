/** Where a day or a date group begins, in a chat and in the chat list. Pure. */
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (time: number, now: Date) => Math.round((startOfDay(now) - startOfDay(new Date(time))) / 86_400_000);

function dayName(time: number, now: Date): string {
  const days = daysAgo(time, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const date = new Date(time);
  return date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** For a chat that spans more than one day: the id of each day's first message, with that day's name. */
export function messageDayLabels(items: Array<{ id: string; timestamp?: number }>, now = new Date()): Map<string, string> {
  const out = new Map<string, string>();
  let last: number | undefined;
  for (const item of items) {
    if (!item.timestamp) continue;
    const day = startOfDay(new Date(item.timestamp));
    if (day !== last) out.set(item.id, dayName(item.timestamp, now));
    last = day;
  }
  return out.size > 1 ? out : new Map();
}

const listGroup = (row: { pinned: boolean; updatedAt: string }, now: Date): string => {
  if (row.pinned) return 'Pinned';
  const days = daysAgo(Date.parse(row.updatedAt), now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Previous 7 days';
  return days < 30 ? 'Previous 30 days' : 'Older';
};

/** The id of the first chat list row of each group, with the group's name. Chats shown inside an open folder stay with it. */
export function chatListHeadings(rows: Array<{ id: string; pinned: boolean; updatedAt: string; nested?: boolean }>, now = new Date()): Map<string, string> {
  const out = new Map<string, string>();
  let last = '';
  for (const row of rows) {
    if (row.nested) continue;
    const group = listGroup(row, now);
    if (group !== last) out.set(row.id, group);
    last = group;
  }
  return out.size > 1 ? out : new Map();
}
