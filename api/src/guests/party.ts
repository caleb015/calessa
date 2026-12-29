import { RsvpStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** "Ana", "Ana & Ben", "Ana, Ben & Cara". */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/** Who to greet: the guest's party name, or else the guest and everyone on their invitation by name. */
export function partyGreeting(guest: { primaryName: string; partyName?: string | null }, household: { primaryName: string }[]): string {
  return guest.partyName?.trim() || joinNames([guest.primaryName, ...household.map(m => m.primaryName)]);
}

export interface HouseholdMember {
  id: string;
  primaryName: string;
  rsvp: { status: RsvpStatus; dietaryRestrictions: string | null } | null;
  /** Who added them on their RSVP, if anyone (their answer follows that guest's). */
  addedById: string | null;
}

/**
 * Everyone on a guest's invitation: their plus ones, and their plus ones' plus ones, in name order per
 * level. Only names and each person's own answer.
 */
export async function findHousehold(prisma: Pick<PrismaService, 'guest'>, guestId: string): Promise<HouseholdMember[]> {
  const party: HouseholdMember[] = [];
  const seen = new Set([guestId]);
  for (let frontier = [guestId]; frontier.length; ) {
    const found = await prisma.guest.findMany({
      where: { plusOneOfId: { in: frontier } },
      select: { id: true, primaryName: true, addedById: true, rsvp: { select: { status: true, dietaryRestrictions: true } } },
      orderBy: { primaryName: 'asc' },
    });
    const fresh = found.filter(g => !seen.has(g.id));
    fresh.forEach(g => seen.add(g.id));
    party.push(...fresh);
    frontier = fresh.map(g => g.id);
  }
  return party;
}
