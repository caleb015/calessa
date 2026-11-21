import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SubmitRsvpDto } from './dto/submit-rsvp.dto';
import { AdminUpdateRsvpDto } from './dto/admin-update-rsvp.dto';
import { RsvpStatus } from '@prisma/client';

const SINGLETON_SETTINGS_ID = 'singleton';

@Injectable()
export class RsvpService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Public ─────────────────────────────────────────────────────────────────

  async getByCode(code: string, preview = false) {
    const settings = await this.prisma.weddingSettings.findUnique({
      where: { id: SINGLETON_SETTINGS_ID },
      select: { isPublic: true },
    });
    if (settings && !settings.isPublic && !preview) {
      throw new ServiceUnavailableException('The website is not currently available');
    }

    const guest = await this.prisma.guest.findUnique({
      where: { invitationCode: code },
      select: {
        id: true,
        primaryName: true,
        partyName: true,
        email: true,
        phone: true,
        allowedPartySize: true,
        plusOneAllowed: true,
        requiresMealSelection: true,
        rsvp: true,
      },
    });
    if (!guest) throw new NotFoundException('Invitation code not found');
    return { ...guest, household: await this.householdOf(guest.id) };
  }

  /**
   * The guest's party: their plus ones, and their plus ones' plus ones, in name order. Only names and
   * each person's own answer, so the guest can answer for them from one link.
   */
  private async householdOf(guestId: string) {
    const party: { id: string; primaryName: string; rsvp: { status: RsvpStatus; dietaryRestrictions: string | null } | null }[] = [];
    const seen = new Set([guestId]);
    for (let frontier = [guestId]; frontier.length; ) {
      const found = await this.prisma.guest.findMany({
        where: { plusOneOfId: { in: frontier } },
        select: { id: true, primaryName: true, rsvp: { select: { status: true, dietaryRestrictions: true } } },
        orderBy: { primaryName: 'asc' },
      });
      const fresh = found.filter(g => !seen.has(g.id));
      fresh.forEach(g => seen.add(g.id));
      party.push(...fresh);
      frontier = fresh.map(g => g.id);
    }
    return party;
  }

  async submitByCode(code: string, dto: SubmitRsvpDto, preview = false) {
    const settings = await this.prisma.weddingSettings.findUnique({
      where: { id: SINGLETON_SETTINGS_ID },
    });

    // While the site is private, only an admin previewing it can submit (to test the RSVP form).
    if (settings && !settings.isPublic && !preview) {
      throw new ServiceUnavailableException('The website is not currently available');
    }

    const guest = await this.prisma.guest.findUnique({
      where: { invitationCode: code },
      include: { rsvp: true },
    });
    if (!guest) throw new NotFoundException('Invitation code not found');

    if (settings && !settings.isRsvpEnabled) {
      throw new UnprocessableEntityException('RSVPs are currently closed');
    }

    if (settings?.rsvpDeadline && new Date() > settings.rsvpDeadline) {
      throw new UnprocessableEntityException('The RSVP deadline has passed');
    }

    if (dto.status === RsvpStatus.MAYBE && settings && !settings.allowMaybe) {
      throw new BadRequestException('"Maybe" is not an accepted RSVP response');
    }

    if (
      (dto.status === RsvpStatus.ATTENDING || dto.status === RsvpStatus.MAYBE) &&
      dto.attendeeCount < 1
    ) {
      throw new BadRequestException('Attendee count must be at least 1 when attending');
    }

    if (dto.attendeeCount > guest.allowedPartySize) {
      throw new BadRequestException(
        `Attendee count cannot exceed the allowed party size of ${guest.allowedPartySize}`,
      );
    }

    if (dto.plusOneName && !guest.plusOneAllowed) {
      throw new BadRequestException('A plus-one is not allowed for this invitation');
    }

    const { household = [], ...answer } = dto;
    const own = this.prisma.rsvp.upsert({
      where: { guestId: guest.id },
      update: { ...answer, updatedAt: new Date() },
      create: { guestId: guest.id, ...answer },
    });
    if (!household.length) return own;

    // Answers for the guest's plus ones: each must be in this guest's party, answered at most once.
    const party = new Set((await this.householdOf(guest.id)).map(g => g.id));
    const answered = new Set<string>();
    for (const h of household) {
      if (!party.has(h.guestId) || answered.has(h.guestId)) {
        throw new BadRequestException('Someone in this RSVP is not part of this invitation');
      }
      answered.add(h.guestId);
      if (h.status === RsvpStatus.MAYBE && settings && !settings.allowMaybe) {
        throw new BadRequestException('"Maybe" is not an accepted RSVP response');
      }
    }
    const [saved] = await this.prisma.$transaction([
      own,
      ...household.map(({ guestId, status, dietaryRestrictions }) => {
        const fields = { status, attendeeCount: status === RsvpStatus.DECLINED ? 0 : 1, dietaryRestrictions };
        return this.prisma.rsvp.upsert({
          where: { guestId },
          update: { ...fields, updatedAt: new Date() },
          create: { guestId, ...fields },
        });
      }),
    ]);
    return saved;
  }

  // ── Admin ──────────────────────────────────────────────────────────────────

  findAll() {
    return this.prisma.rsvp.findMany({
      orderBy: { submittedAt: 'desc' },
      include: { guest: true },
    });
  }

  async findOne(id: string) {
    const rsvp = await this.prisma.rsvp.findUnique({
      where: { id },
      include: { guest: true },
    });
    if (!rsvp) throw new NotFoundException(`RSVP ${id} not found`);
    return rsvp;
  }

  async update(id: string, dto: AdminUpdateRsvpDto) {
    await this.findOne(id);
    return this.prisma.rsvp.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.rsvp.delete({ where: { id } });
  }
}
