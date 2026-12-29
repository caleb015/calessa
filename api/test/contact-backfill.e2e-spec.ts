import { PrismaClient } from '@prisma/client';
import { applyContactBackfill, planContactBackfill } from '../src/rsvp/contact-details';

// The one-off script that copies RSVP emails and phones onto empty guest profiles.
describe('Contact details backfill (e2e)', () => {
  const prisma = new PrismaClient();
  const PREFIX = 'CFILLE2E';
  const ids: Record<string, string> = {};
  const clean = () => prisma.guest.deleteMany({ where: { invitationCode: { startsWith: PREFIX } } });
  const mine = (plan: Awaited<ReturnType<typeof planContactBackfill>>) => plan.filter(f => Object.values(ids).includes(f.guestId));

  beforeAll(async () => {
    await clean();
    // Only this test's rows should be planned; other suites may leave RSVP contact details around.
    await prisma.rsvp.updateMany({ where: { guest: { invitationCode: { not: { startsWith: PREFIX } } } }, data: { email: null, phone: null } });
    const guest = async (key: string, n: number, profile: object, rsvp: object | null) => {
      const g = await prisma.guest.create({ data: { primaryName: `E2E Fill ${key}`, invitationCode: `${PREFIX}${n}`, ...profile } });
      ids[key] = g.id;
      if (rsvp) await prisma.rsvp.create({ data: { guestId: g.id, status: 'ATTENDING', attendeeCount: 1, ...rsvp } });
    };
    await guest('both', 1, {}, { email: 'both@example.com', phone: '0917 1' });
    await guest('emailOnly', 2, { phone: '0918 2' }, { email: 'e@example.com', phone: '0917 2' });
    await guest('filled', 3, { email: 'mine@example.com', phone: '0918 3' }, { email: 'other@example.com', phone: '0917 3' });
    await guest('blankRsvp', 4, {}, { email: '  ', phone: null });
    await guest('noRsvp', 5, {}, null);
  });
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
  });

  it('lists only empty profile boxes the RSVP can fill, without changing anything', async () => {
    const plan = mine(await planContactBackfill(prisma));
    expect(plan.map(f => [f.name, f.email, f.phone])).toEqual([
      ['E2E Fill both', 'both@example.com', '0917 1'],
      ['E2E Fill emailOnly', 'e@example.com', null],
    ]);
    expect(await prisma.guest.findUnique({ where: { id: ids.both } })).toMatchObject({ email: null, phone: null });
  });

  it('writes nothing if the counts changed since the dry run', async () => {
    await expect(applyContactBackfill(prisma, { emails: 5, phones: 1 })).rejects.toThrow('Nothing was changed.');
    expect(await prisma.guest.findUnique({ where: { id: ids.both } })).toMatchObject({ email: null });
  });

  it('fills them in, overwrites nothing, and has nothing left to fill afterwards', async () => {
    expect(await applyContactBackfill(prisma, { emails: 2, phones: 1 })).toEqual({ emails: 2, phones: 1 });
    expect(await prisma.guest.findUnique({ where: { id: ids.both } })).toMatchObject({ email: 'both@example.com', phone: '0917 1' });
    expect(await prisma.guest.findUnique({ where: { id: ids.emailOnly } })).toMatchObject({ email: 'e@example.com', phone: '0918 2' });
    expect(await prisma.guest.findUnique({ where: { id: ids.filled } })).toMatchObject({ email: 'mine@example.com', phone: '0918 3' });
    expect(await prisma.guest.findUnique({ where: { id: ids.blankRsvp } })).toMatchObject({ email: null });
    expect(mine(await planContactBackfill(prisma))).toEqual([]);
    await expect(applyContactBackfill(prisma, { emails: 0, phones: 0 })).resolves.toEqual({ emails: 0, phones: 0 });
  });
});
