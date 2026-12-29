import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { RsvpStatus } from '@prisma/client';
import { RsvpService } from './rsvp.service';
import { PrismaService } from '../prisma/prisma.service';

const mockGuest = {
  id: 'guest-1',
  primaryName: 'Juan dela Cruz',
  allowedPartySize: 2,
  plusOneAllowed: true,
  invitationCode: 'TESTCODE',
  rsvp: null,
};

const mockRsvp = {
  id: 'rsvp-1',
  guestId: 'guest-1',
  status: RsvpStatus.ATTENDING,
  attendeeCount: 2,
  email: 'juan@example.com',
  phone: null,
  plusOneName: 'Jane',
  mealPreference: null,
  dietaryRestrictions: null,
  message: null,
  songRequest: null,
  submittedAt: new Date(),
  updatedAt: new Date(),
};

const mockSettings = {
  id: 'singleton',
  isPublic: true,
  isRsvpEnabled: true,
  allowMaybe: false,
  rsvpDeadline: null,
};

const mockPrisma = {
  guest: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }), count: jest.fn().mockResolvedValue(0), findFirst: jest.fn().mockResolvedValue(null) },
  $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  rsvp: { findMany: jest.fn(), findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn(), delete: jest.fn() },
  weddingSettings: { findUnique: jest.fn() },
};

describe('RsvpService', () => {
  let service: RsvpService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RsvpService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<RsvpService>(RsvpService);
    jest.clearAllMocks();
    mockPrisma.guest.findMany.mockResolvedValue([]);
  });

  // ── getByCode ──────────────────────────────────────────────────────────────

  describe('getByCode', () => {
    it('returns limited guest data for a valid code', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      const result = await service.getByCode('TESTCODE');
      expect(result).toEqual({ ...mockGuest, household: [] });
    });

    it("lists the guest's party: their plus ones and their plus ones' plus ones", async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      // Ella was added by this guest on their RSVP; Theo was added from the dashboard.
      const ella = { id: 'ella', primaryName: 'Ella', rsvp: null, addedById: mockGuest.id };
      const theo = { id: 'theo', primaryName: 'Theo', rsvp: { status: RsvpStatus.ATTENDING, dietaryRestrictions: null }, addedById: null };
      mockPrisma.guest.findMany
        .mockResolvedValueOnce([ella])
        .mockResolvedValueOnce([theo])
        .mockResolvedValueOnce([]);
      const result = await service.getByCode('TESTCODE');
      // Only whether this guest added them, never who did.
      expect(result.household).toEqual([
        { id: 'ella', primaryName: 'Ella', rsvp: null, addedByYou: true },
        { id: 'theo', primaryName: 'Theo', rsvp: theo.rsvp, addedByYou: false },
      ]);
      expect(mockPrisma.guest.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { plusOneOfId: { in: ['ella'] } } }));
    });

    it('throws NotFoundException for an invalid code', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      await expect(service.getByCode('BADCODE')).rejects.toThrow(NotFoundException);
    });

    it('throws ServiceUnavailableException when the site is not public, without looking up the guest', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ isPublic: false });
      await expect(service.getByCode('TESTCODE')).rejects.toThrow(ServiceUnavailableException);
      expect(mockPrisma.guest.findUnique).not.toHaveBeenCalled();
    });

    it('allows lookup when no WeddingSettings exist', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue(null);
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      const result = await service.getByCode('TESTCODE');
      expect(result).toEqual({ ...mockGuest, household: [] });
    });
  });

  // ── submitByCode ───────────────────────────────────────────────────────────

  describe('submitByCode', () => {
    const validDto = {
      status: RsvpStatus.ATTENDING,
      attendeeCount: 1,
      email: 'juan@example.com',
    };

    beforeEach(() => {
      mockPrisma.guest.findUnique.mockResolvedValue({ ...mockGuest, rsvp: null });
      mockPrisma.weddingSettings.findUnique.mockResolvedValue(mockSettings);
      mockPrisma.rsvp.upsert.mockResolvedValue(mockRsvp);
    });

    it('creates an RSVP for a valid submission', async () => {
      const result = await service.submitByCode('TESTCODE', validDto);
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalled();
      expect(result).toEqual(mockRsvp);
    });

    it('throws NotFoundException for invalid code', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      await expect(service.submitByCode('BADCODE', validDto)).rejects.toThrow(NotFoundException);
    });

    it('throws ServiceUnavailableException when the site is not public, without looking up the guest', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, isPublic: false });
      await expect(service.submitByCode('TESTCODE', validDto)).rejects.toThrow(ServiceUnavailableException);
      expect(mockPrisma.guest.findUnique).not.toHaveBeenCalled();
    });

    it('lets an admin previewing the private site submit, to test the form', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, isPublic: false });
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      mockPrisma.rsvp.upsert.mockResolvedValue({ id: 'rsvp-1', status: RsvpStatus.ATTENDING });
      await expect(service.submitByCode('TESTCODE', validDto, true)).resolves.toBeDefined();
    });

    it('still respects closed RSVPs in preview', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, isPublic: false, isRsvpEnabled: false });
      mockPrisma.guest.findUnique.mockResolvedValue(mockGuest);
      await expect(service.submitByCode('TESTCODE', validDto, true)).rejects.toThrow(UnprocessableEntityException);
    });

    it('throws UnprocessableEntityException when RSVPs are disabled', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, isRsvpEnabled: false });
      await expect(service.submitByCode('TESTCODE', validDto)).rejects.toThrow(UnprocessableEntityException);
    });

    it('throws UnprocessableEntityException when deadline has passed', async () => {
      const pastDate = new Date(Date.now() - 1000);
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, rsvpDeadline: pastDate });
      await expect(service.submitByCode('TESTCODE', validDto)).rejects.toThrow(UnprocessableEntityException);
    });

    it('throws BadRequestException when MAYBE is submitted but not allowed', async () => {
      await expect(
        service.submitByCode('TESTCODE', { ...validDto, status: RsvpStatus.MAYBE }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows MAYBE when allowMaybe is enabled', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, allowMaybe: true });
      await service.submitByCode('TESTCODE', { ...validDto, status: RsvpStatus.MAYBE });
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalled();
    });

    it('throws BadRequestException when attendeeCount exceeds allowedPartySize', async () => {
      await expect(
        service.submitByCode('TESTCODE', { ...validDto, attendeeCount: 5 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows attendeeCount exactly equal to allowedPartySize', async () => {
      await service.submitByCode('TESTCODE', { ...validDto, attendeeCount: mockGuest.allowedPartySize });
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalled();
    });

    it('throws BadRequestException when MAYBE is submitted with attendeeCount of 0', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, allowMaybe: true });
      await expect(
        service.submitByCode('TESTCODE', { ...validDto, status: RsvpStatus.MAYBE, attendeeCount: 0 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when plusOneName provided but not allowed', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({ ...mockGuest, plusOneAllowed: false, rsvp: null });
      await expect(
        service.submitByCode('TESTCODE', { ...validDto, plusOneName: 'Jane' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when ATTENDING with attendeeCount of 0', async () => {
      await expect(
        service.submitByCode('TESTCODE', { ...validDto, status: RsvpStatus.ATTENDING, attendeeCount: 0 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows attendeeCount of 0 when DECLINED', async () => {
      await service.submitByCode('TESTCODE', { ...validDto, status: RsvpStatus.DECLINED, attendeeCount: 0 });
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalled();
    });

    it('allows RSVP submission when no WeddingSettings exist', async () => {
      mockPrisma.weddingSettings.findUnique.mockResolvedValue(null);
      await service.submitByCode('TESTCODE', validDto);
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalled();
    });

    it('upserts with a create payload keyed on guestId for a first-time submission', async () => {
      await service.submitByCode('TESTCODE', validDto);
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalledWith({
        where: { guestId: mockGuest.id },
        update: expect.objectContaining({ ...validDto, updatedAt: expect.any(Date) }),
        create: expect.objectContaining({ guestId: mockGuest.id, ...validDto }),
      });
    });

    it('upserts with an updatedAt timestamp when re-submitting an existing RSVP', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({ ...mockGuest, rsvp: mockRsvp });
      await service.submitByCode('TESTCODE', { ...validDto, status: RsvpStatus.DECLINED, attendeeCount: 0 });
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { guestId: mockGuest.id },
          update: expect.objectContaining({ status: RsvpStatus.DECLINED, attendeeCount: 0, updatedAt: expect.any(Date) }),
        }),
      );
    });

    it('does not throw when deadline is in the future', async () => {
      const futureDate = new Date(Date.now() + 86400000);
      mockPrisma.weddingSettings.findUnique.mockResolvedValue({ ...mockSettings, rsvpDeadline: futureDate });
      await service.submitByCode('TESTCODE', validDto);
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalled();
    });

    describe('answering for the party', () => {
      beforeEach(() => {
        mockPrisma.guest.findMany
          .mockResolvedValueOnce([{ id: 'ella', primaryName: 'Ella', rsvp: null }])
          .mockResolvedValueOnce([]);
      });

      it("saves the guest's answer and each plus one's, together", async () => {
        const result = await service.submitByCode('TESTCODE', {
          ...validDto,
          household: [{ guestId: 'ella', status: RsvpStatus.ATTENDING, dietaryRestrictions: 'No nuts' }],
        });
        expect(result).toEqual(mockRsvp);
        expect(mockPrisma.$transaction).toHaveBeenCalled();
        expect(mockPrisma.rsvp.upsert).toHaveBeenCalledWith(expect.objectContaining({
          where: { guestId: 'guest-1' },
          create: expect.not.objectContaining({ household: expect.anything() }),
        }));
        expect(mockPrisma.rsvp.upsert).toHaveBeenCalledWith(expect.objectContaining({
          where: { guestId: 'ella' },
          create: { guestId: 'ella', status: RsvpStatus.ATTENDING, attendeeCount: 1, dietaryRestrictions: 'No nuts' },
        }));
      });

      it('counts a declining plus one as 0 attendees', async () => {
        await service.submitByCode('TESTCODE', { ...validDto, household: [{ guestId: 'ella', status: RsvpStatus.DECLINED }] });
        expect(mockPrisma.rsvp.upsert).toHaveBeenCalledWith(expect.objectContaining({
          where: { guestId: 'ella' },
          update: expect.objectContaining({ status: RsvpStatus.DECLINED, attendeeCount: 0 }),
        }));
      });

      it("refuses an answer for someone outside the guest's party, saving nothing", async () => {
        await expect(service.submitByCode('TESTCODE', { ...validDto, household: [{ guestId: 'stranger', status: RsvpStatus.ATTENDING }] }))
          .rejects.toThrow(BadRequestException);
        expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      });

      it('refuses two answers for the same person', async () => {
        const twice = [{ guestId: 'ella', status: RsvpStatus.ATTENDING }, { guestId: 'ella', status: RsvpStatus.DECLINED }];
        await expect(service.submitByCode('TESTCODE', { ...validDto, household: twice })).rejects.toThrow(BadRequestException);
      });

      it('refuses "Maybe" for a plus one when Maybe is turned off', async () => {
        await expect(service.submitByCode('TESTCODE', { ...validDto, household: [{ guestId: 'ella', status: RsvpStatus.MAYBE }] }))
          .rejects.toThrow(BadRequestException);
      });
    });
  });

  // ── admin findAll / findOne ────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns all RSVPs with guest included', async () => {
      mockPrisma.rsvp.findMany.mockResolvedValue([mockRsvp]);
      const result = await service.findAll();
      expect(result).toEqual([mockRsvp]);
    });
  });

  describe('findOne', () => {
    it('returns RSVP when found', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue(mockRsvp);
      const result = await service.findOne('rsvp-1');
      expect(result).toEqual(mockRsvp);
    });

    it('throws NotFoundException when not found', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue(null);
      await expect(service.findOne('bad-id')).rejects.toThrow(NotFoundException);
    });
  });

  // ── admin update / remove ──────────────────────────────────────────────────

  describe('update', () => {
    it('updates RSVP fields', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue(mockRsvp);
      mockPrisma.rsvp.update.mockResolvedValue({ ...mockRsvp, status: RsvpStatus.DECLINED });
      const result = await service.update('rsvp-1', { status: RsvpStatus.DECLINED });
      expect(result.status).toBe(RsvpStatus.DECLINED);
      expect(result.alsoUpdated).toEqual([]);
    });

    it('declines the guests this guest added too, and says who', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue({ ...mockRsvp, status: RsvpStatus.ATTENDING });
      mockPrisma.rsvp.update.mockResolvedValue({ ...mockRsvp, status: RsvpStatus.DECLINED });
      mockPrisma.guest.findMany.mockResolvedValue([{ id: 'ben', primaryName: 'Ben Lim', rsvp: { status: RsvpStatus.ATTENDING } }]);
      const result = await service.update('rsvp-1', { status: RsvpStatus.DECLINED });
      expect(result.alsoUpdated).toEqual([{ id: 'ben', primaryName: 'Ben Lim', status: RsvpStatus.DECLINED }]);
      expect(mockPrisma.rsvp.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { guestId: 'ben' }, update: expect.objectContaining({ status: RsvpStatus.DECLINED, attendeeCount: 0 }),
      }));
    });

    it('leaves added guests alone when the answer is not changing', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue({ ...mockRsvp, status: RsvpStatus.ATTENDING });
      mockPrisma.rsvp.update.mockResolvedValue(mockRsvp);
      const result = await service.update('rsvp-1', { mealPreference: 'Fish' });
      expect(result.alsoUpdated).toEqual([]);
      expect(mockPrisma.guest.findMany).not.toHaveBeenCalledWith(expect.objectContaining({ where: { addedById: expect.anything() } }));
    });

    it('throws NotFoundException when RSVP not found', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue(null);
      await expect(service.update('bad-id', {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('deletes RSVP when found', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue(mockRsvp);
      mockPrisma.rsvp.delete.mockResolvedValue(mockRsvp);
      await service.remove('rsvp-1');
      expect(mockPrisma.rsvp.delete).toHaveBeenCalledWith({ where: { id: 'rsvp-1' } });
    });

    it('throws NotFoundException when RSVP not found', async () => {
      mockPrisma.rsvp.findUnique.mockResolvedValue(null);
      await expect(service.remove('bad-id')).rejects.toThrow(NotFoundException);
    });
  });
});
