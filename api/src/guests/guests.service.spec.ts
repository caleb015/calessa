import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GuestsService } from './guests.service';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';

const mockGuest = {
  id: 'guest-1',
  primaryName: 'Juan dela Cruz',
  email: 'juan@example.com',
  phone: null,
  group: 'Family',
  allowedPartySize: 2,
  plusOneAllowed: true,
  invitationCode: 'TESTCODE',
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  rsvp: null,
  seatingAssignment: null,
};

const mockPrisma = {
  guest: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  weddingSettings: {
    findUnique: jest.fn(),
  },
};

const mockConfig = { get: jest.fn() };
const mockEmail = { sendInvitation: jest.fn() };

describe('GuestsService', () => {
  let service: GuestsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GuestsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: EmailService, useValue: mockEmail },
      ],
    }).compile();

    service = module.get<GuestsService>(GuestsService);
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('returns all guests ordered by createdAt desc', async () => {
      mockPrisma.guest.findMany.mockResolvedValue([mockGuest]);
      const result = await service.findAll();
      expect(result).toEqual([mockGuest]);
      expect(mockPrisma.guest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { createdAt: 'desc' } }),
      );
    });

    it("includes each guest's seat (table name and number, seat label) for the Seat column", async () => {
      mockPrisma.guest.findMany.mockResolvedValue([]);
      await service.findAll();
      const { include } = mockPrisma.guest.findMany.mock.calls.at(-1)[0];
      expect(include.seatingAssignment).toEqual({
        select: { seatLabel: true, table: { select: { id: true, tableNumber: true, name: true } } },
      });
      // The RSVP and plus ones are still included.
      expect(include).toEqual(expect.objectContaining({ rsvp: true, plusOneOf: expect.anything(), plusOnes: expect.anything() }));
    });
  });

  describe('findOne', () => {
    it('returns guest when found', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      const result = await service.findOne('guest-1');
      expect(result).toEqual(mockGuest);
      expect(mockPrisma.guest.findUnique).toHaveBeenCalledWith({
        where: { id: 'guest-1' },
        include: expect.objectContaining({
          rsvp: true,
          seatingAssignment: { include: { table: true } },
          // who they're a plus one of, and their own plus ones
          plusOneOf: { select: { id: true, primaryName: true } },
          plusOnes: expect.objectContaining({ select: expect.objectContaining({ id: true, primaryName: true }) }),
        }),
      });
    });

    it('throws NotFoundException when guest not found', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      await expect(service.findOne('bad-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('auto-generates invitation code when not provided', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      mockPrisma.guest.create.mockResolvedValue(mockGuest);
      await service.create({ primaryName: 'Test' });
      const { data } = mockPrisma.guest.create.mock.calls[0][0];
      expect(data.invitationCode).toBeDefined();
      expect(typeof data.invitationCode).toBe('string');
      expect(data.invitationCode.length).toBe(8);
    });

    it('uses provided invitation code', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      mockPrisma.guest.create.mockResolvedValue(mockGuest);
      await service.create({ primaryName: 'Test', invitationCode: 'MYCODE12' });
      const { data } = mockPrisma.guest.create.mock.calls[0][0];
      expect(data.invitationCode).toBe('MYCODE12');
    });

    it('throws ConflictException when provided code already exists', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      await expect(
        service.create({ primaryName: 'Test', invitationCode: 'TESTCODE' }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when all 10 auto-generate attempts collide', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest); // always collides
      await expect(service.create({ primaryName: 'Test' })).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('updates guest fields', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      mockPrisma.guest.update.mockResolvedValue({ ...mockGuest, primaryName: 'Updated' });
      const result = await service.update('guest-1', { primaryName: 'Updated' });
      expect(result.primaryName).toBe('Updated');
    });

    it('throws NotFoundException when guest not found', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      await expect(service.update('bad-id', { primaryName: 'X' })).rejects.toThrow(NotFoundException);
    });

    describe('for a guest someone added on their RSVP', () => {
      const ben = { ...mockGuest, id: 'ben', plusOneOfId: 'nico', addedById: 'nico' };
      const dataSent = (): unknown => (mockPrisma.guest.update.mock.calls.at(-1) as [{ data: unknown }])[0].data;
      beforeEach(() => {
        mockPrisma.guest.update.mockReset().mockResolvedValue(ben);
        mockPrisma.guest.findUnique.mockReset().mockImplementation(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id === 'ben' ? ben : where.id ? { id: where.id, plusOneOfId: null } : null));
      });

      it('stops them following that guest when they are unlinked or moved to someone else', async () => {
        await service.update('ben', { plusOneOfId: null });
        expect(dataSent()).toEqual({ plusOneOfId: null, addedById: null });
        await service.update('ben', { plusOneOfId: 'ana' });
        expect(dataSent()).toEqual({ plusOneOfId: 'ana', addedById: null });
      });

      it('keeps them following when "Plus one of" is saved unchanged, or not sent', async () => {
        await service.update('ben', { plusOneOfId: 'nico', notes: 'Vegetarian' });
        expect(dataSent()).toEqual({ plusOneOfId: 'nico', notes: 'Vegetarian' });
        await service.update('ben', { primaryName: 'Ben Lim' });
        expect(dataSent()).toEqual({ primaryName: 'Ben Lim' });
      });

      it('changes nothing about following for guests nobody added', async () => {
        mockPrisma.guest.findUnique.mockImplementation(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id === 'kim' ? { ...mockGuest, id: 'kim', addedById: null } : where.id ? { id: where.id, plusOneOfId: null } : null));
        await service.update('kim', { plusOneOfId: null });
        expect(dataSent()).toEqual({ plusOneOfId: null });
      });
    });

    it('throws ConflictException when new invitation code belongs to another guest', async () => {
      const otherGuest = { ...mockGuest, id: 'guest-2' };
      mockPrisma.guest.findUnique
        .mockResolvedValueOnce(mockGuest)   // findOne check
        .mockResolvedValueOnce(otherGuest); // code conflict check
      await expect(
        service.update('guest-1', { invitationCode: 'TAKEN111' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('bulkCreate', () => {
    it('returns created count when all succeed', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      mockPrisma.guest.create.mockResolvedValue(mockGuest);
      const result = await service.bulkCreate({
        guests: [{ primaryName: 'Guest A' }, { primaryName: 'Guest B' }],
      });
      expect(result.created).toBe(2);
      expect(result.skipped).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it('skips duplicates and reports them in errors', async () => {
      mockPrisma.guest.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockGuest); // second code conflicts
      mockPrisma.guest.create
        .mockResolvedValueOnce(mockGuest)
        .mockRejectedValueOnce(new ConflictException('already in use'));
      const result = await service.bulkCreate({
        guests: [
          { primaryName: 'Guest A' },
          { primaryName: 'Guest B', invitationCode: 'TAKEN111' },
        ],
      });
      expect(result.created).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.errors[0].row).toBe(2);
      expect(result.errors[0].name).toBe('Guest B');
    });
  });

  describe('remove', () => {
    it('deletes guest when found', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      mockPrisma.guest.delete.mockResolvedValue(mockGuest);
      await service.remove('guest-1');
      expect(mockPrisma.guest.delete).toHaveBeenCalledWith({ where: { id: 'guest-1' } });
    });

    it('throws NotFoundException when guest not found', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      await expect(service.remove('bad-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('sendInvitation', () => {
    it('emails the guest their RSVP link with wedding details', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      mockPrisma.guest.findMany.mockResolvedValue([]); // no plus ones
      mockConfig.get.mockReturnValue('https://raissaandcaleb.com');
      const weddingDate = new Date('2027-02-12T07:00:00.000Z');
      const settings = { weddingDate, coupleNameA: 'Caleb', coupleNameB: 'Raissa', inviteButtonText: 'Reply here' };
      mockPrisma.weddingSettings.findUnique.mockResolvedValue(settings);

      await expect(service.sendInvitation('guest-1')).resolves.toEqual({ sent: true, to: 'juan@example.com' });
      expect(mockEmail.sendInvitation).toHaveBeenCalledWith({
        to: 'juan@example.com',
        guestName: 'Juan dela Cruz',
        rsvpLink: 'https://raissaandcaleb.com/rsvp/TESTCODE',
        weddingDate,
        coupleNameA: 'Caleb',
        coupleNameB: 'Raissa',
        template: settings,
      });
      expect(mockPrisma.weddingSettings.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ select: expect.objectContaining({ inviteButtonText: true, inviteAccentColor: true }) }),
      );
    });

    it("greets the guest's whole party: their party name, or everyone on the invitation", async () => {
      mockConfig.get.mockReturnValue('https://raissaandcaleb.com');
      mockPrisma.weddingSettings.findUnique.mockResolvedValue(null);
      const greeting = async (guest: object, ...levels: { id: string; primaryName: string }[][]) => {
        mockPrisma.guest.findUnique.mockResolvedValue({ ...mockGuest, ...guest });
        mockPrisma.guest.findMany.mockReset();
        for (const level of [...levels, []]) mockPrisma.guest.findMany.mockResolvedValueOnce(level.map(g => ({ ...g, rsvp: null })));
        mockEmail.sendInvitation.mockClear();
        await service.sendInvitation('guest-1');
        return (mockEmail.sendInvitation.mock.calls[0][0] as { guestName: string }).guestName;
      };

      expect(await greeting({ primaryName: 'Marco Reyes' }, [{ id: 'ella', primaryName: 'Ella Reyes' }], [{ id: 'theo', primaryName: 'Theo Reyes' }]))
        .toBe('Marco Reyes, Ella Reyes & Theo Reyes');
      expect(await greeting({ primaryName: 'Marco Reyes', partyName: 'The Reyes Family' }, [{ id: 'ella', primaryName: 'Ella Reyes' }]))
        .toBe('The Reyes Family');
      expect(await greeting({ primaryName: 'Ana Lim', partyName: '  ' })).toBe('Ana Lim');
    });

    it('rejects guests without an email and sends nothing', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({ ...mockGuest, email: null });
      await expect(service.sendInvitation('guest-1')).rejects.toThrow(BadRequestException);
      expect(mockEmail.sendInvitation).not.toHaveBeenCalled();
    });

    it('propagates email provider failures instead of reporting success', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      mockPrisma.guest.findMany.mockResolvedValue([]);
      mockPrisma.weddingSettings.findUnique.mockResolvedValue(null);
      mockEmail.sendInvitation.mockRejectedValueOnce(new Error('provider down'));
      await expect(service.sendInvitation('guest-1')).rejects.toThrow('provider down');
    });
  });
});
