import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { INVITE_SELECT } from '../email/invite-template';
import { CreateGuestDto } from './dto/create-guest.dto';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { BulkCreateGuestsDto } from './dto/bulk-create-guests.dto';
import { BulkGuestRowDto } from './dto/bulk-guest-row.dto';
import { findHousehold, partyGreeting } from './party';

/** Names match ignoring case and extra spaces. */
const sameName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** What's shown about a linked guest (the guest they're a plus one of, or their plus ones). */
const PLUS_ONE_SELECT = { id: true, primaryName: true } as const;
const SEAT_SELECT = { seatLabel: true, table: { select: { id: true, tableNumber: true, name: true } } } as const;

function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

@Injectable()
export class GuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly emailService: EmailService,
  ) {}

  findAll() {
    return this.prisma.guest.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        rsvp: true,
        plusOneOf: { select: PLUS_ONE_SELECT },
        plusOnes: { select: PLUS_ONE_SELECT, orderBy: { primaryName: 'asc' } },
        // For the guest list's Seat column: which table (and seat) they're at, if any.
        seatingAssignment: { select: SEAT_SELECT },
      },
    });
  }

  async findOne(id: string) {
    const guest = await this.prisma.guest.findUnique({
      where: { id },
      include: {
        rsvp: true,
        seatingAssignment: { include: { table: true } },
        plusOneOf: { select: PLUS_ONE_SELECT },
        plusOnes: { select: { ...PLUS_ONE_SELECT, rsvp: { select: { status: true } } }, orderBy: { primaryName: 'asc' } },
      },
    });
    if (!guest) throw new NotFoundException(`Guest ${id} not found`);
    return guest;
  }

  async create(dto: CreateGuestDto) {
    let code = dto.invitationCode;
    if (!code) {
      for (let attempts = 0; attempts < 10; attempts++) {
        const candidate = generateCode();
        const existing = await this.prisma.guest.findUnique({ where: { invitationCode: candidate } });
        if (!existing) { code = candidate; break; }
      }
      if (!code) throw new ConflictException('Could not generate a unique invitation code, please try again');
    } else {
      const existing = await this.prisma.guest.findUnique({ where: { invitationCode: code } });
      if (existing) throw new ConflictException(`Invitation code '${code}' is already in use`);
    }

    if (dto.plusOneOfId) await this.assertCanBePlusOneOf(null, dto.plusOneOfId);

    return this.prisma.guest.create({
      data: { ...dto, invitationCode: code },
    });
  }

  async update(id: string, dto: UpdateGuestDto) {
    await this.findOne(id);

    if (dto.invitationCode) {
      const existing = await this.prisma.guest.findUnique({ where: { invitationCode: dto.invitationCode } });
      if (existing && existing.id !== id) {
        throw new ConflictException(`Invitation code '${dto.invitationCode}' is already in use`);
      }
    }

    if (dto.plusOneOfId) await this.assertCanBePlusOneOf(id, dto.plusOneOfId);

    return this.prisma.guest.update({ where: { id }, data: dto });
  }

  /**
   * A guest can be the plus one of any other guest, but not of themselves, and not of anyone who is
   * (directly or further along) their own plus one, which would make a loop.
   */
  private async assertCanBePlusOneOf(guestId: string | null, plusOneOfId: string) {
    if (plusOneOfId === guestId) throw new BadRequestException('A guest can\'t be their own plus one');
    let current: string | null = plusOneOfId;
    const seen = new Set<string>();
    while (current && !seen.has(current)) {
      seen.add(current);
      const host: { id: string; plusOneOfId: string | null } | null =
        await this.prisma.guest.findUnique({ where: { id: current }, select: { id: true, plusOneOfId: true } });
      if (!host) {
        if (current === plusOneOfId) throw new BadRequestException('That guest no longer exists');
        break;
      }
      if (guestId && host.plusOneOfId === guestId) {
        throw new BadRequestException('That guest is already this guest\'s plus one, so this would make a loop');
      }
      current = host.plusOneOfId;
    }
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.guest.delete({ where: { id } });
  }

  async sendInvitation(id: string): Promise<{ sent: boolean; to: string }> {
    const guest = await this.findOne(id);
    if (!guest.email) {
      throw new BadRequestException('This guest has no email address on file');
    }

    const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? 'https://raissaandcaleb.com';
    const rsvpLink = `${frontendUrl}/rsvp/${guest.invitationCode}`;

    const settings = await this.prisma.weddingSettings.findUnique({
      where: { id: 'singleton' },
      select: {
        weddingDate: true,
        coupleNameA: true,
        coupleNameB: true,
        ...INVITE_SELECT,
      },
    });

    await this.emailService.sendInvitation({
      to: guest.email,
      // One invitation for the whole party, greeted like their RSVP page.
      guestName: partyGreeting(guest, await findHousehold(this.prisma, guest.id)),
      rsvpLink,
      weddingDate: settings?.weddingDate,
      coupleNameA: settings?.coupleNameA,
      coupleNameB: settings?.coupleNameB,
      template: settings,
    });

    return { sent: true, to: guest.email };
  }

  /**
   * Adds many guests at once. A bad row is skipped and reported (by its 1-based row number) instead of
   * stopping the import. A row can name who it is a plus one of: someone already on the list or another
   * row of the import. Those names are matched before anything is saved, so a row whose guest can't be
   * found (or is ambiguous, or wasn't added) is skipped too, never added half-linked.
   */
  async bulkCreate(dto: BulkCreateGuestsDto) {
    const results: { created: number; skipped: number; errors: { row: number; name: string; reason: string }[] } = {
      created: 0,
      skipped: 0,
      errors: [],
    };
    const fail = (i: number, name: string, reason: string) => {
      results.skipped++;
      results.errors.push({ row: i + 1, name, reason });
    };

    // 1. Check each row on its own.
    const rows = new Map<number, BulkGuestRowDto>();
    for (let i = 0; i < dto.guests.length; i++) {
      const row = plainToInstance(BulkGuestRowDto, dto.guests[i]);
      const problems = await validate(row, { whitelist: true, forbidNonWhitelisted: true });
      if (problems.length) {
        fail(i, typeof row.primaryName === 'string' ? row.primaryName : '', problems.flatMap(p => Object.values(p.constraints ?? {})).join('; '));
      } else {
        rows.set(i, row);
      }
    }

    // 2. Work out who each row is a plus one of: an existing guest's id, or another row's index.
    const existing = await this.prisma.guest.findMany({ select: { id: true, primaryName: true } });
    const named = (name: string) => [
      ...existing.filter(g => sameName(g.primaryName) === sameName(name)).map(g => ({ guestId: g.id })),
      ...[...dto.guests.keys()]
        .filter(j => typeof dto.guests[j].primaryName === 'string' && sameName(dto.guests[j].primaryName) === sameName(name))
        .map(j => ({ row: j })),
    ];
    const host = new Map<number, { guestId: string } | { row: number }>();
    for (const [i, row] of [...rows]) {
      if (!row.plusOneOfName) continue;
      const matches = named(row.plusOneOfName);
      const reason =
        matches.length === 0 ? `No guest named "${row.plusOneOfName}" on the guest list or in this import`
        : matches.length > 1 ? `More than one guest is named "${row.plusOneOfName}", so it's unclear whose plus one this is`
        : 'row' in matches[0] && matches[0].row === i ? "A guest can't be their own plus one"
        : null;
      if (reason) {
        rows.delete(i);
        fail(i, row.primaryName, reason);
      } else {
        host.set(i, matches[0]);
      }
    }

    // Rows that are each other's plus ones (directly or around a circle) can't be added.
    const linkable = new Set(rows.keys());
    for (const i of linkable) {
      const seen: number[] = [];
      for (let at: number | undefined = i; at !== undefined && linkable.has(at); ) {
        if (seen.includes(at)) {
          if (at === i) {
            rows.delete(i);
            fail(i, dto.guests[i].primaryName as string, 'These guests are set as each other\'s plus ones, which makes a loop');
          }
          break;
        }
        seen.push(at);
        const h = host.get(at);
        at = h && 'row' in h ? h.row : undefined;
      }
    }

    // 3. Add the guests, each one after the guest they're a plus one of.
    const createdId = new Map<number, string>();
    for (let progress = true; progress && rows.size; ) {
      progress = false;
      for (const [i, row] of [...rows]) {
        const h = host.get(i);
        if (h && 'row' in h && !createdId.has(h.row)) {
          if (rows.has(h.row)) continue; // their guest isn't added yet
          rows.delete(i);
          progress = true;
          fail(i, row.primaryName, `Not added because "${row.plusOneOfName}" (line ${h.row + 1}) wasn't added`);
          continue;
        }
        const guest: BulkGuestRowDto = { ...row };
        delete guest.plusOneOfName; // only used to find their guest
        const plusOneOfId = h ? ('row' in h ? createdId.get(h.row) : h.guestId) : guest.plusOneOfId;
        rows.delete(i);
        progress = true;
        try {
          const created = await this.create({ ...guest, ...(plusOneOfId && { plusOneOfId }) });
          createdId.set(i, created.id);
          results.created++;
        } catch (err) {
          fail(i, row.primaryName, err instanceof Error ? err.message : 'Unknown error');
        }
      }
    }

    results.errors.sort((a, b) => a.row - b.row);
    return results;
  }
}
