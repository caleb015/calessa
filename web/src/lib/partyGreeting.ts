/** "Ana", "Ana & Ben", "Ana, Ben & Cara". */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/**
 * Who the RSVP page says hello to: the party name set in the dashboard, or else the guest and
 * everyone on their invitation by name.
 */
export function partyGreeting(guest: { primaryName: string; partyName?: string | null; household?: { primaryName: string }[] }): string {
  return guest.partyName?.trim() || joinNames([guest.primaryName, ...(guest.household ?? []).map(m => m.primaryName)]);
}
