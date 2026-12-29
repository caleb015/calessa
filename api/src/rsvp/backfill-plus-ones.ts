import { Prisma, PrismaClient } from '@prisma/client';
import { findHousehold } from '../guests/party';
import { plusOneFromName } from './plus-one-from-name';
import { ONE_OFF_TRANSACTION } from './contact-details';

type Db = Pick<PrismaClient, 'guest' | 'rsvp'>;

export interface PlannedPlusOne {
  hostId: string;
  hostName: string;
  plusOneName: string;
  /** Why nothing will be added, or null when a guest will be created. */
  skipped: string | null;
  create: Prisma.GuestCreateArgs | null;
}

/**
 * One-off: RSVPs saved before plus-one names became guests. Lists, for every RSVP with a plus-one name,
 * whether a guest would be created, using the same rule as the RSVP form (plusOneFromName).
 */
export async function planPlusOneBackfill(db: Db): Promise<PlannedPlusOne[]> {
  const rsvps = await db.rsvp.findMany({
    where: { plusOneName: { not: null } },
    include: { guest: { select: { id: true, primaryName: true, group: true } } },
    orderBy: { submittedAt: 'asc' },
  });
  const plan: PlannedPlusOne[] = [];
  for (const r of rsvps) {
    const name = r.plusOneName?.trim() ?? '';
    if (!name) continue;
    const household = await findHousehold(db, r.guestId);
    const coming = r.status === 'ATTENDING' || r.status === 'MAYBE';
    let create: Prisma.GuestCreateArgs | null = null;
    let skipped: string | null;
    try {
      create = await plusOneFromName(db, r.guest, r.status, name, household);
      skipped = create ? null : coming ? 'already on their invitation' : `the guest's answer is ${r.status}`;
    } catch {
      skipped = 'they already added a plus one';
    }
    plan.push({ hostId: r.guestId, hostName: r.guest.primaryName, plusOneName: name, skipped, create });
  }
  return plan;
}

/**
 * Creates the planned guests in one transaction. `expected` is the number to create, from a dry run;
 * if the plan has changed since, nothing is written.
 */
export async function applyPlusOneBackfill(prisma: PrismaClient, expected: number): Promise<number> {
  return prisma.$transaction(async tx => {
    const toCreate = (await planPlusOneBackfill(tx)).filter(p => p.create);
    if (toCreate.length !== expected) {
      throw new Error(`Expected to add ${expected} plus ones but the plan has ${toCreate.length}. Nothing was changed.`);
    }
    for (const p of toCreate) await tx.guest.create(p.create!);
    return toCreate.length;
  }, ONE_OFF_TRANSACTION);
}
