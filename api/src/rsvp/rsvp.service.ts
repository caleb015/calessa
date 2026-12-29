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
import { findHousehold } from '../guests/party';
import { followTheGuestWhoAdded, plusOneFromName } from './plus-one-from-name';
import { fillEmptyContactDetails } from './contact-details';
import { guestIdForCode } from '../guests/codes';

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

    // Codes match in any case, so a link typed in lower case still works.
    const id = await guestIdForCode(this.prisma, code);
    const guest = id && await this.prisma.guest.findUnique({
      where: { id },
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
    // For each person on the invitation, only whether this guest added them (so their answer follows).
    const household = (await this.householdOf(guest.id)).map(({ addedById, ...m }) => ({ ...m, addedByYou: addedById === guest.id }));
    return { ...guest, household };
  }

  /** The guest's party, whom they can answer for from their link. */
  private householdOf(guestId: string) {
    return findHousehold(this.prisma, guestId);
  }

  async submitByCode(code: string, dto: SubmitRsvpDto, preview = false) {
    const settings = await this.prisma.weddingSettings.findUnique({
      where: { id: SINGLETON_SETTINGS_ID },
    });

    // While the site is private, only an admin previewing it can submit (to test the RSVP form).
    if (settings && !settings.isPublic && !preview) {
      throw new ServiceUnavailableException('The website is not currently available');
    }

    const id = await guestIdForCode(this.prisma, code);
    const guest = id && await this.prisma.guest.findUnique({
      where: { id },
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
    const members = await this.householdOf(guest.id);

    // A plus-one name typed on the form becomes a real guest on the list (once).
    const newPlusOne = await plusOneFromName(this.prisma, guest, answer.status, answer.plusOneName, members);

    // Guests this guest added follow their answer (declining declines them too).
    const follow = await followTheGuestWhoAdded(
      this.prisma, guest.id, guest.rsvp?.status, answer.status, new Set(household.map(h => h.guestId)),
    );
    const followed = new Set(follow.changed.map(g => g.id));

    // An email or phone they gave fills an empty box on their profile (never overwrites one).
    const contact = fillEmptyContactDetails(this.prisma, guest, answer.email, answer.phone);
    if (!household.length && !newPlusOne && !follow.saves.length && !contact.length) return own;

    // Answers for the guest's plus ones: each must be in this guest's party, answered at most once.
    const party = new Set(members.map(g => g.id));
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
      // An answer for someone who follows the guest is replaced by the guest's own (below).
      ...household.filter(h => !followed.has(h.guestId)).map(({ guestId, status, dietaryRestrictions }) => {
        const fields = { status, attendeeCount: status === RsvpStatus.DECLINED ? 0 : 1, dietaryRestrictions };
        return this.prisma.rsvp.upsert({
          where: { guestId },
          update: { ...fields, updatedAt: new Date() },
          create: { guestId, ...fields },
        });
      }),
      ...(newPlusOne ? [this.prisma.guest.create(newPlusOne)] : []),
      ...follow.saves,
      ...contact,
    ]);
    return saved;
  }

  // ── Admin ──────────────────────────────────────────────────────────────────

  findAll() {
    return this.prisma.rsvp.findMany({
      orderBy: { submittedAt: 'desc' },
      include: { guest: { include: { plusOneOf: { select: { id: true, primaryName: true } } } } },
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

  /**
   * Saves an admin's edit. Guests this guest added follow a change of answer (as on the RSVP page), and
   * the reply lists them in `alsoUpdated` so the dashboard can say so.
   */
  async update(id: string, dto: AdminUpdateRsvpDto) {
    const rsvp = await this.findOne(id);
    const follow = await followTheGuestWhoAdded(this.prisma, rsvp.guestId, rsvp.status, dto.status);
    const [saved] = await this.prisma.$transaction([
      this.prisma.rsvp.update({ where: { id }, data: dto }),
      ...follow.saves,
    ]);
    return { ...saved, alsoUpdated: follow.changed };
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.rsvp.delete({ where: { id } });
  }
}
