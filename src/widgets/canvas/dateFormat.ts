/**
 * Formats a date with the letters of Java's SimpleDateFormat, the same patterns the phone uses when it redraws a clock
 * (for example "HH:mm" or "EEE d MMM"). Used for the preview and for values that are worked out once. Text in single quotes
 * is kept as written; '' is a quote. Letters this does not know are kept as they are.
 */
const pad = (n: number, width: number): string => String(n).padStart(width, '0');

function name(date: Date, part: 'weekday' | 'month', long: boolean): string {
  return date.toLocaleDateString(undefined, { [part]: long ? 'long' : 'short' } as Intl.DateTimeFormatOptions);
}

function month(d: Date, count: number): string {
  if (count >= 4) return name(d, 'month', true);
  if (count === 3) return name(d, 'month', false);
  return pad(d.getMonth() + 1, count);
}

function dayOfYear(d: Date): number {
  return Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / 86400000) + 1;
}

function field(letter: string, count: number, d: Date): string | null {
  const h24 = d.getHours();
  switch (letter) {
    case 'y': return count === 2 ? pad(d.getFullYear() % 100, 2) : String(d.getFullYear());
    case 'M': case 'L': return month(d, count);
    case 'd': return pad(d.getDate(), count);
    case 'E': return name(d, 'weekday', count >= 4);
    case 'u': return String(((d.getDay() + 6) % 7) + 1);
    case 'H': return pad(h24, count);
    case 'k': return pad(h24 === 0 ? 24 : h24, count);
    case 'h': return pad(h24 % 12 === 0 ? 12 : h24 % 12, count);
    case 'K': return pad(h24 % 12, count);
    case 'm': return pad(d.getMinutes(), count);
    case 's': return pad(d.getSeconds(), count);
    case 'a': return h24 < 12 ? 'AM' : 'PM';
    case 'D': return pad(dayOfYear(d), count);
    default: return null;
  }
}

export function formatDate(date: Date, pattern: string): string {
  let out = '';
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === "'") {
      if (pattern[i + 1] === "'") { out += "'"; i += 2; continue; }
      const end = pattern.indexOf("'", i + 1);
      out += pattern.slice(i + 1, end < 0 ? undefined : end);
      i = end < 0 ? pattern.length : end + 1;
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let count = 1;
      while (pattern[i + count] === c) count += 1;
      out += field(c, count, date) ?? c.repeat(count);
      i += count;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}
