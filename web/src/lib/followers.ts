/** Someone whose answer changed with another guest's (they were added on that guest's RSVP). */
export interface FollowerChange {
  id: string;
  primaryName: string;
  status: 'ATTENDING' | 'DECLINED' | 'MAYBE' | 'PENDING';
}

const STATUS_WORDS: Record<FollowerChange['status'], string> = {
  ATTENDING: 'Attending',
  DECLINED: 'Declined',
  MAYBE: 'Maybe',
  PENDING: 'Pending',
};

const joinNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * What to tell the couple after they change a guest's answer, when people that guest added changed too:
 * "Ben Lim was also set to Declined, because they were added on this guest's RSVP." Null when nobody did.
 */
export function alsoUpdatedMessage(result: unknown): string | null {
  const changed = (result as { alsoUpdated?: FollowerChange[] } | null)?.alsoUpdated ?? [];
  if (!changed.length) return null;
  const status = STATUS_WORDS[changed[0].status] ?? changed[0].status;
  const names = joinNames(changed.map(c => c.primaryName));
  return changed.length === 1
    ? `${names} was also set to ${status}, because they were added on this guest's RSVP.`
    : `${names} were also set to ${status}, because they were added on this guest's RSVP.`;
}
