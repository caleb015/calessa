import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateWeddingSettingsDto } from './dto/update-wedding-settings.dto';

const SINGLETON_ID = 'singleton';
const DAY_MS = 24 * 60 * 60 * 1000;
// Asia/Manila is a fixed UTC+8 with no DST.
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

function manilaMidnight(d: Date): number {
  return Math.floor((d.getTime() + MANILA_OFFSET_MS) / DAY_MS) * DAY_MS - MANILA_OFFSET_MS;
}

@Injectable()
export class WeddingSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  get() {
    return this.prisma.weddingSettings.upsert({
      where: { id: SINGLETON_ID },
      update: {},
      create: { id: SINGLETON_ID },
    });
  }

  async update(dto: UpdateWeddingSettingsDto) {
    const current = await this.get();

    if (dto.requireUniqueTableNumbers && !current.requireUniqueTableNumbers) {
      await this.assertNoDuplicateTableNumbers();
    }
    if (dto.requireUniqueTableNames && !current.requireUniqueTableNames) {
      await this.assertNoDuplicateTableNames();
    }

    const data: Record<string, unknown> = { ...dto };
    // An emptied photo field removes the photo.
    if (dto.welcomeImageUrl === '') data.welcomeImageUrl = null;
    if (dto.rsvpBannerImageUrl === '') data.rsvpBannerImageUrl = null;
    if (dto.rsvpBackgroundImageUrl === '') data.rsvpBackgroundImageUrl = null;
    if (dto.heroMobileImageUrl === '') data.heroMobileImageUrl = null;
    // An emptied font field goes back to the default font; an emptied hero text field to the default placement.
    for (const key of ['fontHeading', 'fontHeadingUrl', 'fontBody', 'fontBodyUrl', 'fontAccent', 'fontAccentUrl', 'fontHero', 'fontHeroUrl', 'heroTextAlign', 'heroTextOffset', 'heroTextOffsetY', 'heroMobileTextOffsetY'] as const) {
      if (dto[key] === '') data[key] = null;
    }
    if (dto.weddingDate) data.weddingDate = new Date(dto.weddingDate);
    if (dto.rsvpDeadline) data.rsvpDeadline = new Date(dto.rsvpDeadline);
    // When the wedding moves to another day, every event moves by the same number of days, keeping
    // its time and its place relative to the wedding (a dinner the night before stays the night before).
    // Saving with the same day, or setting the first wedding date, leaves events alone.
    const newDate = dto.weddingDate ? new Date(dto.weddingDate) : null;
    const shift = newDate && current.weddingDate ? manilaMidnight(newDate) - manilaMidnight(current.weddingDate) : 0;
    const events = shift
      ? await this.prisma.weddingEvent.findMany({ where: { startTime: { not: null } } })
      : [];

    const [settings] = await this.prisma.$transaction([
      this.prisma.weddingSettings.upsert({
        where: { id: SINGLETON_ID },
        update: data,
        create: { id: SINGLETON_ID, ...data },
      }),
      ...events.map((event) => {
        return this.prisma.weddingEvent.update({
          where: { id: event.id },
          data: {
            startTime: new Date(event.startTime!.getTime() + shift),
            endTime: event.endTime ? new Date(event.endTime.getTime() + shift) : null,
          },
        });
      }),
    ]);
    return settings;
  }

  private async assertNoDuplicateTableNumbers() {
    const groups = await this.prisma.seatingTable.groupBy({
      by: ['tableNumber'],
      where: { tableNumber: { not: null } },
      _count: { _all: true },
    });
    const dupes = groups.filter((g) => g._count._all > 1);
    if (dupes.length > 0) {
      const list = dupes.map((g) => `#${g.tableNumber}`).join(', ');
      throw new ConflictException(
        `A few tables are sharing the same number (${list}) — sort those out below first, then flip this back on.`,
      );
    }
  }

  private async assertNoDuplicateTableNames() {
    const groups = await this.prisma.seatingTable.groupBy({
      by: ['name'],
      where: { name: { not: null } },
      _count: { _all: true },
    });
    const dupes = groups.filter((g) => g._count._all > 1);
    if (dupes.length > 0) {
      const list = dupes.map((g) => `"${g.name}"`).join(', ');
      throw new ConflictException(
        `A few tables are sharing the same name (${list}) — sort those out below first, then flip this back on.`,
      );
    }
  }
}
