export function parseSmsSchedule(text: string, now = Date.now()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y,mo,d,h,mi] = m.slice(1).map(Number);
  const date = new Date(y,mo-1,d,h,mi,0,0);
  const at = date.getTime();
  if (date.getFullYear() !== y || date.getMonth() !== mo-1 || date.getDate() !== d ||
    date.getHours() !== h || date.getMinutes() !== mi || at < now+30000 || at > now+30*86400000) return null;
  return at;
}
export const validSmsNumber=(value:string)=>/^\+[1-9][0-9]{6,14}$/.test(value.trim());
