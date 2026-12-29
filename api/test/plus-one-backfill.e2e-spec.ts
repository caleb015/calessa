import { PrismaClient } from '@prisma/client';
import { applyPlusOneBackfill, planPlusOneBackfill } from '../src/rsvp/backfill-plus-ones';

// The one-off script that turns plus-one names saved before this change into guests.
describe('Plus-one backfill (e2e)', () => {
  const prisma = new PrismaClient();
  const PREFIX = 'BACKFILL';
  const ids = { coming: '', declined: '', already: '', noName: '', addedBefore: '' };
  const clean = async () => {
    await prisma.guest.deleteMany({ where: { plusOneOf: { invitationCode: { startsWith: PREFIX } } } });
    await prisma.guest.deleteMany({ where: { invitationCode: { startsWith: PREFIX } } });
  };
  const mine = (plan: Awaited<ReturnType<typeof planPlusOneBackfill>>) => plan.filter(p => Object.values(ids).includes(p.hostId));

  beforeAll(async () => {
    await clean();
    // Only rows this test owns should be planned, but other suites may leave plus-one names around.
    await prisma.rsvp.updateMany({ where: { plusOneName: { not: null }, guest: { invitationCode: { not: { startsWith: PREFIX } } } }, data: { plusOneName: null } });
    const guest = (name: string, n: number, extra = {}) =>
      prisma.guest.create({ data: { primaryName: name, invitationCode: `${PREFIX}${n}`, plusOneAllowed: true, ...extra } });
    ids.coming = (await guest('E2E Coming', 1, { group: 'Family' })).id;
    ids.declined = (await guest('E2E Declined', 2)).id;
    ids.already = (await guest('E2E Already', 3)).id;
    ids.noName = (await guest('E2E Blank', 4)).id;
    await guest('E2E Kim', 5, { plusOneOfId: ids.already });
    // Already added a plus one on their RSVP, under a different name than the one saved.
    ids.addedBefore = (await guest('E2E Added', 6)).id;
    await guest('E2E Lou', 7, { plusOneOfId: ids.addedBefore, addedById: ids.addedBefore });
    await prisma.rsvp.createMany({
      data: [
        { guestId: ids.coming, status: 'ATTENDING', attendeeCount: 1, plusOneName: 'Ben Lim' },
        { guestId: ids.declined, status: 'DECLINED', attendeeCount: 0, plusOneName: 'Dee Sy' },
        { guestId: ids.already, status: 'ATTENDING', attendeeCount: 1, plusOneName: 'e2e kim' },
        { guestId: ids.noName, status: 'ATTENDING', attendeeCount: 1, plusOneName: '   ' },
        { guestId: ids.addedBefore, status: 'ATTENDING', attendeeCount: 1, plusOneName: 'Someone Else' },
      ],
    });
  });
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
  });

  it('lists who would be added and who is skipped, and why, without changing anything', async () => {
    const plan = mine(await planPlusOneBackfill(prisma));
    expect(plan.map(p => [p.plusOneName, p.hostName, p.skipped])).toEqual([
      ['Ben Lim', 'E2E Coming', null],
      ['Dee Sy', 'E2E Declined', "the guest's answer is DECLINED"],
      ['e2e kim', 'E2E Already', 'already on their invitation'],
      ['Someone Else', 'E2E Added', 'they already added a plus one'],
    ]);
    expect(await prisma.guest.count({ where: { plusOneOfId: ids.coming } })).toBe(0);
  });

  it('writes nothing if the number to add has changed since the dry run', async () => {
    await expect(applyPlusOneBackfill(prisma, 5)).rejects.toThrow('Expected to add 5 plus ones but the plan has 1. Nothing was changed.');
    expect(await prisma.guest.count({ where: { plusOneOfId: ids.coming } })).toBe(0);
  });

  it('adds the planned plus ones, and has nothing left to add afterwards', async () => {
    expect(await applyPlusOneBackfill(prisma, 1)).toBe(1);
    const ben = await prisma.guest.findFirstOrThrow({ where: { plusOneOfId: ids.coming }, include: { rsvp: true } });
    expect(ben).toMatchObject({ primaryName: 'Ben Lim', group: 'Family', addedById: ids.coming, rsvp: { status: 'ATTENDING', attendeeCount: 1 } });
    // The guests' own RSVPs are untouched.
    expect(await prisma.rsvp.findUnique({ where: { guestId: ids.coming } })).toMatchObject({ status: 'ATTENDING', plusOneName: 'Ben Lim' });
    expect(await prisma.guest.count({ where: { plusOneOfId: ids.declined } })).toBe(0);
    expect(await prisma.guest.count({ where: { plusOneOfId: ids.already } })).toBe(1);

    expect(mine(await planPlusOneBackfill(prisma)).filter(p => p.create)).toHaveLength(0);
    await expect(applyPlusOneBackfill(prisma, 0)).resolves.toBe(0);
  });
});
