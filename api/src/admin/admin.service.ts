import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RsvpStatus } from '@prisma/client';

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (starting with =, +, -, @, a tab or a
 * line break) gets an apostrophe in front, so it shows as plain text. Guests type some of these values
 * on a public page, so a message like "=HYPERLINK(...)" must never become a working formula.
 */
export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = typeof value === 'string' && /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

const toCsv = (rows: (string | number)[][]) => rows.map(row => row.map(csvCell).join(',')).join('\n');

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    const [guests, rsvps] = await Promise.all([
      this.prisma.guest.findMany({ include: { rsvp: true } }),
      this.prisma.rsvp.findMany({ orderBy: { submittedAt: 'desc' }, take: 10, include: { guest: true } }),
    ]);

    const totalGuests = guests.length;
    const totalInvitations = guests.length;
    const confirmed = guests.filter(g => g.rsvp?.status === RsvpStatus.ATTENDING).length;
    const declined = guests.filter(g => g.rsvp?.status === RsvpStatus.DECLINED).length;
    const maybe = guests.filter(g => g.rsvp?.status === RsvpStatus.MAYBE).length;
    const pending = guests.filter(g => !g.rsvp || g.rsvp.status === RsvpStatus.PENDING).length;
    const totalHeadcount = guests
      .filter(g => g.rsvp?.status === RsvpStatus.ATTENDING)
      .reduce((sum, g) => sum + (g.rsvp?.attendeeCount ?? 0), 0);
    // Meals, dietary notes and plus-ones count only guests who are coming (attending or maybe). A guest
    // who declines keeps their old answers saved, in case they accept again, but they aren't counted.
    const coming = guests.filter(g => g.rsvp?.status === RsvpStatus.ATTENDING || g.rsvp?.status === RsvpStatus.MAYBE);
    const plusOneCount = coming.filter(g => g.rsvp?.plusOneName).length;
    const allergyCount = coming.filter(g => g.rsvp?.dietaryRestrictions).length;
    const mealCounts = coming
      .filter(g => g.rsvp?.mealPreference)
      .reduce<Record<string, number>>((acc, g) => {
        const pref = g.rsvp!.mealPreference!;
        acc[pref] = (acc[pref] ?? 0) + 1;
        return acc;
      }, {});

    return {
      totalGuests,
      totalInvitations,
      confirmed,
      declined,
      maybe,
      pending,
      totalHeadcount,
      plusOneCount,
      allergyCount,
      mealCounts,
      recentRsvps: rsvps,
    };
  }

  async exportGuestsCsv(): Promise<string> {
    const guests = await this.prisma.guest.findMany({
      orderBy: { primaryName: 'asc' },
      include: { rsvp: true, plusOneOf: { select: { primaryName: true } } },
    });

    const headers = [
      'Name', 'Email', 'Phone', 'Group',
      'Allowed Party Size', 'Plus One Allowed', 'Requires Meal Selection',
      'Invitation Code', 'RSVP Status', 'Notes', 'Plus One Of', 'Party Name',
    ];

    const rows = guests.map(g => [
      g.primaryName,
      g.email ?? '',
      g.phone ?? '',
      g.group ?? '',
      g.allowedPartySize,
      g.plusOneAllowed ? 'Yes' : 'No',
      g.requiresMealSelection ? 'Yes' : 'No',
      g.invitationCode,
      g.rsvp?.status ?? 'PENDING',
      g.notes ?? '',
      g.plusOneOf?.primaryName ?? '',
      g.partyName ?? '',
    ]);

    return toCsv([headers, ...rows]);
  }

  async exportRsvpsCsv(): Promise<string> {
    const rsvps = await this.prisma.rsvp.findMany({
      orderBy: { submittedAt: 'desc' },
      include: { guest: { include: { plusOneOf: { select: { primaryName: true } } } } },
    });

    const headers = [
      'Guest Name', 'Email', 'Phone', 'Status',
      'Attendee Count', 'Plus One Name', 'Meal Preference',
      'Dietary Restrictions', 'Message', 'Song Request', 'Submitted At',
      'Plus One Of', 'Party Name',
    ];

    const rows = rsvps.map(r => [
      r.guest.primaryName,
      r.email ?? '',
      r.phone ?? '',
      r.status,
      r.attendeeCount,
      r.plusOneName ?? '',
      r.mealPreference ?? '',
      r.dietaryRestrictions ?? '',
      r.message ?? '',
      r.songRequest ?? '',
      r.submittedAt.toISOString(),
      r.guest.plusOneOf?.primaryName ?? '',
      r.guest.partyName ?? '',
    ]);

    return toCsv([headers, ...rows]);
  }
}
