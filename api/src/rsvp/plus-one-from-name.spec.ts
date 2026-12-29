import { BadRequestException, ConflictException } from '@nestjs/common';
import { RsvpStatus } from '@prisma/client';
import { followTheGuestWhoAdded, plusOneFromName } from './plus-one-from-name';

const prisma = { guest: { findUnique: jest.fn(), count: jest.fn() } };
const host = { id: 'host-1', group: 'Family' };

beforeEach(() => {
  prisma.guest.findUnique.mockReset().mockResolvedValue(null);
  prisma.guest.count.mockReset().mockResolvedValue(0);
});

describe('plusOneFromName', () => {
  it("creates the plus one in the guest's group, with their own code and an answer matching the guest's", async () => {
    for (const status of [RsvpStatus.ATTENDING, RsvpStatus.MAYBE]) {
      const args = await plusOneFromName(prisma as never, host, status, '  Ben   Lim ', []);
      expect(args).toEqual({
        data: {
          primaryName: 'Ben Lim',
          plusOneOfId: 'host-1',
          addedById: 'host-1',
          group: 'Family',
          invitationCode: expect.stringMatching(/^[A-HJ-NP-Z2-9]{8}$/),
          rsvp: { create: { status, attendeeCount: 1 } },
        },
      });
    }
  });

  it('leaves the group empty when the guest has none', async () => {
    const args = await plusOneFromName(prisma as never, { id: 'h', group: null }, RsvpStatus.ATTENDING, 'Ben', []);
    expect(args?.data.group).toBeNull();
  });

  it('adds nobody without a name, or when the guest is not coming', async () => {
    for (const name of [undefined, null, '', '   ']) {
      expect(await plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, name, [])).toBeNull();
    }
    for (const status of [RsvpStatus.DECLINED, RsvpStatus.PENDING]) {
      expect(await plusOneFromName(prisma as never, host, status, 'Ben Lim', [])).toBeNull();
    }
    expect(prisma.guest.findUnique).not.toHaveBeenCalled();
  });

  it('adds nobody when someone with that name is already on the invitation, ignoring case and spaces', async () => {
    const household = [{ primaryName: 'Ana Cruz' }, { primaryName: 'Ben  Lim' }];
    expect(await plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, ' ben lim ', household)).toBeNull();
    expect(await plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, 'Ben Lima', household)).not.toBeNull();
  });

  it('refuses a second plus one from a guest who already added one, with a message for them', async () => {
    prisma.guest.count.mockResolvedValue(1);
    const second = plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, 'Cy Go', [{ primaryName: 'Ben Lim' }]);
    await expect(second).rejects.toBeInstanceOf(BadRequestException);
    await expect(second).rejects.toThrow("You've already added a plus one. To change who you're bringing, please contact us.");
    expect(prisma.guest.count).toHaveBeenCalledWith({ where: { addedById: 'host-1' } });
    // Sending the same name again is still fine (nothing to add).
    expect(await plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, 'ben lim', [{ primaryName: 'Ben Lim' }])).toBeNull();
  });

  it('picks a code no one else has, and gives up after 10 taken codes', async () => {
    prisma.guest.findUnique.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValueOnce(null);
    expect(await plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, 'Ben', [])).not.toBeNull();
    expect(prisma.guest.findUnique).toHaveBeenCalledTimes(2);

    prisma.guest.findUnique.mockReset().mockResolvedValue({ id: 'taken' });
    await expect(plusOneFromName(prisma as never, host, RsvpStatus.ATTENDING, 'Ben', [])).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('followTheGuestWhoAdded', () => {
  const db = { guest: { findMany: jest.fn() }, rsvp: { upsert: jest.fn((args: unknown) => args) } };
  const { ATTENDING, DECLINED, MAYBE, PENDING } = RsvpStatus;
  const added = [
    { id: 'ben', primaryName: 'Ben Lim', rsvp: { status: ATTENDING } },
    { id: 'cy', primaryName: 'Cy Go', rsvp: { status: DECLINED } },
    { id: 'dee', primaryName: 'Dee Sy', rsvp: null },
  ];
  const run = (previous: RsvpStatus | null, next: RsvpStatus | undefined, answered: string[] = []) =>
    followTheGuestWhoAdded(db as never, 'nico', previous, next, new Set(answered));

  beforeEach(() => {
    db.guest.findMany.mockReset().mockResolvedValue(added);
    db.rsvp.upsert.mockClear();
  });

  it('declines everyone the guest added who is not declined yet, even if they were just answered for', async () => {
    const { changed, saves } = await run(ATTENDING, DECLINED, ['ben']);
    expect(changed).toEqual([{ id: 'ben', primaryName: 'Ben Lim', status: DECLINED }, { id: 'dee', primaryName: 'Dee Sy', status: DECLINED }]);
    expect(saves).toHaveLength(2);
    expect(db.rsvp.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { guestId: 'dee' }, create: { guestId: 'dee', status: DECLINED, attendeeCount: 0 },
    }));
    expect(db.guest.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { addedById: 'nico' } }));
  });

  it('declines them on a first reply that is a decline, too', async () => {
    expect((await run(null, DECLINED)).changed.map(g => g.id)).toEqual(['ben', 'dee']);
  });

  it('brings them back with the same answer when the guest stops declining, unless they were just answered for', async () => {
    db.guest.findMany.mockResolvedValue([
      { id: 'ben', primaryName: 'Ben Lim', rsvp: { status: DECLINED } },
      { id: 'cy', primaryName: 'Cy Go', rsvp: { status: DECLINED } },
    ]);
    const back = await run(DECLINED, ATTENDING, ['cy']);
    expect(back.changed).toEqual([{ id: 'ben', primaryName: 'Ben Lim', status: ATTENDING }]);
    expect(db.rsvp.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ status: ATTENDING, attendeeCount: 1 }) }));

    expect((await run(DECLINED, MAYBE)).changed.map(g => [g.id, g.status])).toEqual([['ben', MAYBE], ['cy', MAYBE]]);
  });

  it('leaves them alone for any other change, so they can still answer for themselves', async () => {
    for (const [previous, next] of [[ATTENDING, ATTENDING], [ATTENDING, MAYBE], [MAYBE, ATTENDING], [null, ATTENDING], [PENDING, ATTENDING], [DECLINED, PENDING], [ATTENDING, PENDING]] as const) {
      expect(await run(previous, next)).toEqual({ saves: [], changed: [] });
    }
    expect(await run(ATTENDING, undefined)).toEqual({ saves: [], changed: [] });
    expect(db.guest.findMany).not.toHaveBeenCalled();
  });

  it('does nothing when the guest added nobody', async () => {
    db.guest.findMany.mockResolvedValue([]);
    expect(await run(ATTENDING, DECLINED)).toEqual({ saves: [], changed: [] });
  });
});
