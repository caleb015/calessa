import { BadRequestException } from '@nestjs/common';
import { Prisma, RsvpStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { sameName, uniqueInvitationCode } from '../guests/codes';

const COMING: RsvpStatus[] = [RsvpStatus.ATTENDING, RsvpStatus.MAYBE];

/**
 * The "Plus-one name" a guest types on their RSVP becomes a real guest on the list: their plus one, in
 * the same group, with their own invitation code and an RSVP matching the guest's (Attending or Maybe).
 * They're marked as added by that guest (addedById), so their answer follows the guest's later on.
 *
 * Returns the guest to create, or null when there's nothing to add: no name, the guest isn't coming,
 * or someone with that name is already on their invitation (so resubmitting never adds them twice).
 *
 * A guest can add one plus one this way. A different name after that is refused, so typo fixes don't
 * leave duplicates and nobody can keep adding guests from a link (the couple can add more from the dashboard).
 */
export async function plusOneFromName(
  prisma: Pick<PrismaService, 'guest'>,
  host: { id: string; group: string | null },
  status: RsvpStatus,
  name: string | null | undefined,
  household: { primaryName: string }[],
): Promise<Prisma.GuestCreateArgs | null> {
  const trimmed = name?.trim().replace(/\s+/g, ' ');
  if (!trimmed || !COMING.includes(status)) return null;
  if (household.some(m => sameName(m.primaryName) === sameName(trimmed))) return null;
  if (await prisma.guest.count({ where: { addedById: host.id } })) {
    throw new BadRequestException("You've already added a plus one. To change who you're bringing, please contact us.");
  }

  return {
    data: {
      primaryName: trimmed,
      plusOneOfId: host.id,
      addedById: host.id,
      group: host.group,
      invitationCode: await uniqueInvitationCode(prisma),
      rsvp: { create: { status, attendeeCount: 1 } },
    },
  };
}

export interface FollowerChange {
  id: string;
  primaryName: string;
  status: RsvpStatus;
}

/**
 * Guests someone added on their RSVP follow that person's answer (see addedById):
 * - when the person declines, everyone they added is declined too, whatever else was sent;
 * - when the person changes from declined back to attending or maybe, everyone they added gets that
 *   answer again, unless this same save answers for them (`answeredNow`).
 * Any other change leaves them alone, so they can still answer for themselves while the person is coming.
 *
 * Returns the RSVP saves to run (in the caller's transaction) and who changes, for telling the admin.
 */
export async function followTheGuestWhoAdded(
  prisma: Pick<PrismaService, 'guest' | 'rsvp'>,
  adderId: string,
  previous: RsvpStatus | null | undefined,
  next: RsvpStatus | undefined,
  answeredNow: Set<string> = new Set(),
): Promise<{ saves: Prisma.PrismaPromise<unknown>[]; changed: FollowerChange[] }> {
  const none = { saves: [], changed: [] };
  if (!next) return none;
  const declining = next === RsvpStatus.DECLINED;
  const comingBack = COMING.includes(next) && previous === RsvpStatus.DECLINED;
  if (!declining && !comingBack) return none;

  const added = await prisma.guest.findMany({
    where: { addedById: adderId },
    select: { id: true, primaryName: true, rsvp: { select: { status: true } } },
    orderBy: { primaryName: 'asc' },
  });
  const changed = added
    .filter(g => declining || !answeredNow.has(g.id))
    .filter(g => g.rsvp?.status !== next)
    .map(g => ({ id: g.id, primaryName: g.primaryName, status: next }));

  const fields = { status: next, attendeeCount: declining ? 0 : 1 };
  const saves = changed.map(g =>
    prisma.rsvp.upsert({
      where: { guestId: g.id },
      update: { ...fields, updatedAt: new Date() },
      create: { guestId: g.id, ...fields },
    }),
  );
  return { saves, changed };
}
