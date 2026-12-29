// How an event's times read on its dashboard card. Like the event editor, this uses the browser's
// local time (the same as the wedding's for the couple in Manila).

const TIME = { hour: 'numeric', minute: '2-digit' } as const;

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** "Fri 12 Feb", or "Fri 12 Feb 2027" with the year. */
const formatDay = (d: Date, withYear: boolean) => {
  const part = (options: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', options);
  const day = `${part({ weekday: 'short' })} ${d.getDate()} ${part({ month: 'short' })}`;
  return withYear ? `${day} ${d.getFullYear()}` : day;
};
const formatTime = (d: Date) => d.toLocaleTimeString('en-US', TIME);

/** Calendar days from one date to another (0 = same day, 1 = the next day, after midnight). */
function daysApart(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

/**
 * "Fri 12 Feb 2027 · 4:00 PM – 9:00 PM", "… · 4:00 PM – Sat 13 Feb, 1:00 AM" when it ends on another day,
 * or "… · 4:00 PM" with no end time. Null when there's no start time.
 */
export function eventWhen(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start) return null;
  const s = new Date(start);
  const opening = `${formatDay(s, true)} · ${formatTime(s)}`;
  if (!end) return opening;
  const e = new Date(end);
  return dayKey(s) === dayKey(e)
    ? `${opening} – ${formatTime(e)}`
    : `${opening} – ${formatDay(e, false)}, ${formatTime(e)}`;
}

/**
 * A warning when the times look like a mistake: an end before the start, an end with no start, or an
 * end more than a day after the start (ending after midnight is fine). Null when they look right.
 */
export function eventTimeProblem(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!end) return null;
  if (!start) return 'Has an end time but no start time.';
  const s = new Date(start);
  const e = new Date(end);
  if (e <= s) return 'Ends before it starts. Check the end time.';
  const days = daysApart(s, e);
  return days > 1 ? `Ends ${days} days after it starts. Check the end time.` : null;
}
