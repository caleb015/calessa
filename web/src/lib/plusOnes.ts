// Plus ones: a guest can be the plus one of another guest, and one guest can have several plus ones.

export interface GuestLink {
  id: string;
  primaryName: string;
  group?: string | null;
  plusOneOfId?: string | null;
  plusOneOf?: { id: string; primaryName: string } | null;
}

/**
 * The guests that `guestId` could be a plus one of: everyone except themselves and anyone who is
 * (directly or further along) their own plus one, which would make a loop. Sorted by name.
 */
export function plusOneOfChoices<T extends GuestLink>(guests: T[], guestId: string): T[] {
  const hostOf = new Map(guests.map(g => [g.id, g.plusOneOfId ?? null]));
  const leadsTo = (id: string) => {
    const seen = new Set<string>();
    for (let at: string | null = id; at && !seen.has(at); at = hostOf.get(at) ?? null) {
      if (at === guestId) return true;
      seen.add(at);
    }
    return false;
  };
  return guests.filter(g => !leadsTo(g.id)).sort((a, b) => a.primaryName.localeCompare(b.primaryName));
}

/**
 * The guests who could become `hostId`'s plus one: everyone except the host, their current plus ones,
 * and anyone the host is (directly or further along) a plus one of, which would make a loop. Sorted by name.
 */
export function plusOneChoices<T extends GuestLink>(guests: T[], hostId: string): T[] {
  const hostOf = new Map(guests.map(g => [g.id, g.plusOneOfId ?? null]));
  const above = new Set<string>();
  for (let at: string | null = hostId; at && !above.has(at); at = hostOf.get(at) ?? null) above.add(at);
  return guests
    .filter(g => !above.has(g.id) && g.plusOneOfId !== hostId)
    .sort((a, b) => a.primaryName.localeCompare(b.primaryName));
}

/**
 * The guest list with each guest's plus ones right after them (in name order), so they read together.
 * A plus one whose guest isn't in the list (e.g. filtered out) stays where it was.
 */
export function withPlusOnesNested<T extends GuestLink>(guests: T[]): { guest: T; nested: boolean }[] {
  const shown = new Set(guests.map(g => g.id));
  const plusOnesOf = new Map<string, T[]>();
  for (const g of guests) {
    if (g.plusOneOfId && shown.has(g.plusOneOfId) && g.plusOneOfId !== g.id) {
      plusOnesOf.set(g.plusOneOfId, [...(plusOnesOf.get(g.plusOneOfId) ?? []), g]);
    }
  }
  const out: { guest: T; nested: boolean }[] = [];
  const placed = new Set<string>();
  const place = (g: T, nested: boolean) => {
    if (placed.has(g.id)) return;
    placed.add(g.id);
    out.push({ guest: g, nested });
    for (const p of [...(plusOnesOf.get(g.id) ?? [])].sort((a, b) => a.primaryName.localeCompare(b.primaryName))) place(p, true);
  };
  for (const g of guests) {
    if (!(g.plusOneOfId && shown.has(g.plusOneOfId))) place(g, false);
  }
  for (const g of guests) place(g, false); // anything left (only possible with bad data) still shows
  return out;
}

/** Everyone on `hostId`'s invitation: their plus ones, and their plus ones' plus ones, in name order per level. */
export function householdOf<T extends GuestLink>(guests: T[], hostId: string): T[] {
  const out: T[] = [];
  const seen = new Set([hostId]);
  for (let frontier = [hostId]; frontier.length; ) {
    const next = guests
      .filter(g => g.plusOneOfId && frontier.includes(g.plusOneOfId) && !seen.has(g.id))
      .sort((a, b) => a.primaryName.localeCompare(b.primaryName));
    next.forEach(g => seen.add(g.id));
    out.push(...next);
    frontier = next.map(g => g.id);
  }
  return out;
}

/** A short note on a guest's party for lists: their party name, or whose plus one they are. */
export function partyLabel(g: { partyName?: string | null; plusOneOf?: { primaryName: string } | null }): string {
  return g.partyName?.trim() || (g.plusOneOf ? `Plus one of ${g.plusOneOf.primaryName}` : '');
}

/** The party names that apply to a guest: their own, and those of everyone they're (further along) a plus one of. */
export function partyNamesOf<T extends GuestLink & { partyName?: string | null }>(guests: T[], guestId: string): string[] {
  const byId = new Map(guests.map(g => [g.id, g]));
  const names: string[] = [];
  const seen = new Set<string>();
  for (let at = byId.get(guestId); at && !seen.has(at.id); at = at.plusOneOfId ? byId.get(at.plusOneOfId) : undefined) {
    seen.add(at.id);
    if (at.partyName?.trim()) names.push(at.partyName.trim());
  }
  return names;
}
