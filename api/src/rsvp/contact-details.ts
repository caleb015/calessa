import { Prisma, PrismaClient } from '@prisma/client';

type Db = Pick<PrismaClient, 'guest'>;

/**
 * One-off scripts make many small writes over the network to the live database inside one transaction;
 * Prisma's default 5-second limit isn't enough (it rolls everything back). Give them a minute.
 */
export const ONE_OFF_TRANSACTION = { timeout: 60_000, maxWait: 10_000 };

const filled = (v: string | null | undefined) => Boolean(v?.trim());
/** The guest's box is still empty in the database (checked again at write time, so it's never overwritten). */
const stillEmpty = (field: 'email' | 'phone') => ({ OR: [{ [field]: null }, { [field]: '' }] });

/**
 * An email or phone a guest gives on their RSVP is copied onto their profile, but only into an empty box,
 * so the "Send invitation" button and the guest list have it too. Nothing the couple entered is overwritten.
 * Returns the writes to run in the caller's transaction.
 */
export function fillEmptyContactDetails(
  db: Db,
  guest: { id: string; email: string | null; phone: string | null },
  email: string | null | undefined,
  phone: string | null | undefined,
): Prisma.PrismaPromise<unknown>[] {
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  if (filled(email) && !filled(guest.email)) {
    writes.push(db.guest.updateMany({ where: { id: guest.id, ...stillEmpty('email') }, data: { email: email!.trim() } }));
  }
  if (filled(phone) && !filled(guest.phone)) {
    writes.push(db.guest.updateMany({ where: { id: guest.id, ...stillEmpty('phone') }, data: { phone: phone!.trim() } }));
  }
  return writes;
}

export interface ContactFill {
  guestId: string;
  name: string;
  email: string | null;
  phone: string | null;
}

/**
 * One-off: guests who replied before RSVP contact details were copied to profiles. Lists, for each guest
 * with an empty email or phone on their profile, what their RSVP would fill in.
 */
export async function planContactBackfill(db: Db): Promise<ContactFill[]> {
  const guests = await db.guest.findMany({
    where: { rsvp: { isNot: null } },
    select: { id: true, primaryName: true, email: true, phone: true, rsvp: { select: { email: true, phone: true } } },
    orderBy: { primaryName: 'asc' },
  });
  return guests
    .map(g => ({
      guestId: g.id,
      name: g.primaryName,
      email: !filled(g.email) && filled(g.rsvp?.email) ? g.rsvp!.email!.trim() : null,
      phone: !filled(g.phone) && filled(g.rsvp?.phone) ? g.rsvp!.phone!.trim() : null,
    }))
    .filter(f => f.email || f.phone);
}

/**
 * Fills them in, in one transaction, only if the counts still match the dry run (`expected`); otherwise
 * nothing is written. Each write also checks the box is still empty.
 */
export async function applyContactBackfill(
  prisma: PrismaClient,
  expected: { emails: number; phones: number },
): Promise<{ emails: number; phones: number }> {
  return prisma.$transaction(async tx => {
    const plan = await planContactBackfill(tx);
    const counts = { emails: plan.filter(f => f.email).length, phones: plan.filter(f => f.phone).length };
    if (counts.emails !== expected.emails || counts.phones !== expected.phones) {
      throw new Error(
        `Expected ${expected.emails} emails and ${expected.phones} phones, but the plan has ${counts.emails} and ${counts.phones}. Nothing was changed.`,
      );
    }
    for (const f of plan) {
      for (const write of fillEmptyContactDetails(tx, { id: f.guestId, email: null, phone: null }, f.email, f.phone)) await write;
    }
    return counts;
  }, ONE_OFF_TRANSACTION);
}
