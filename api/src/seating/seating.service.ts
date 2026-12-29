import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSeatingTableDto, UpdateSeatingTableDto, CreateSeatingAssignmentDto, UpdateSeatingAssignmentDto } from './dto/seating.dto';

/** Who a guest is a plus one of, so parties can be seated together. */
const PARTY_LINK = { select: { id: true, primaryName: true } } as const;

@Injectable()
export class SeatingService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Tables ─────────────────────────────────────────────────────────────────

  findAllTables() {
    return this.prisma.seatingTable.findMany({
      orderBy: [{ tableNumber: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
      // Each seated guest's answer, so the Seating page can count people and flag anyone who declined.
      include: { assignments: { include: { guest: { include: { plusOneOf: PARTY_LINK, rsvp: { select: { status: true, attendeeCount: true } } } } } } },
    });
  }

  async findOneTable(id: string) {
    const table = await this.prisma.seatingTable.findUnique({
      where: { id },
      include: { assignments: { include: { guest: { include: { plusOneOf: PARTY_LINK } } } } },
    });
    if (!table) throw new NotFoundException(`Table ${id} not found`);
    return table;
  }

  async createTable(dto: CreateSeatingTableDto) {
    await this.assertTableFieldsUnique({ tableNumber: dto.tableNumber, name: dto.name });
    return this.prisma.seatingTable.create({ data: dto });
  }

  async updateTable(id: string, dto: UpdateSeatingTableDto) {
    await this.findOneTable(id);
    await this.assertTableFieldsUnique({ tableNumber: dto.tableNumber, name: dto.name }, id);
    return this.prisma.seatingTable.update({ where: { id }, data: dto });
  }

  private async assertTableFieldsUnique(
    fields: { tableNumber?: number | null; name?: string | null },
    excludeId?: string,
  ) {
    const settings = await this.prisma.weddingSettings.findFirst();
    if (!settings) return;

    if (settings.requireUniqueTableNumbers && fields.tableNumber != null) {
      const existing = await this.prisma.seatingTable.findFirst({
        where: { tableNumber: fields.tableNumber, ...(excludeId ? { id: { not: excludeId } } : {}) },
      });
      if (existing) {
        throw new ConflictException(
          `Table number ${fields.tableNumber} is already taken — since unique table numbers are turned on, give this one a different number.`,
        );
      }
    }

    if (settings.requireUniqueTableNames && fields.name) {
      const existing = await this.prisma.seatingTable.findFirst({
        where: { name: fields.name, ...(excludeId ? { id: { not: excludeId } } : {}) },
      });
      if (existing) {
        throw new ConflictException(
          `The name "${fields.name}" is already taken — since unique table names are turned on, give this one a different name.`,
        );
      }
    }
  }

  async removeTable(id: string) {
    await this.findOneTable(id);
    return this.prisma.seatingTable.delete({ where: { id } });
  }

  // ── Assignments ────────────────────────────────────────────────────────────

  findAllAssignments() {
    return this.prisma.seatingAssignment.findMany({
      include: { guest: true, table: true },
    });
  }

  async findOneAssignment(id: string) {
    const assignment = await this.prisma.seatingAssignment.findUnique({
      where: { id },
      include: { guest: true, table: true },
    });
    if (!assignment) throw new NotFoundException(`Assignment ${id} not found`);
    return assignment;
  }

  async createAssignment(dto: CreateSeatingAssignmentDto) {
    const existing = await this.prisma.seatingAssignment.findUnique({
      where: { guestId: dto.guestId },
    });
    if (existing) throw new ConflictException(`Guest is already assigned to a table`);
    return this.prisma.seatingAssignment.create({
      data: dto,
      include: { guest: true, table: true },
    });
  }

  async updateAssignment(id: string, dto: UpdateSeatingAssignmentDto) {
    await this.findOneAssignment(id);
    return this.prisma.seatingAssignment.update({
      where: { id },
      data: dto,
      include: { guest: true, table: true },
    });
  }

  async removeAssignment(id: string) {
    await this.findOneAssignment(id);
    return this.prisma.seatingAssignment.delete({ where: { id } });
  }

  // ── Unassigned guests ──────────────────────────────────────────────────────

  async findUnassignedGuests() {
    return this.prisma.guest.findMany({
      where: { seatingAssignment: null },
      orderBy: { primaryName: 'asc' },
      include: { rsvp: true, plusOneOf: PARTY_LINK },
    });
  }
}
