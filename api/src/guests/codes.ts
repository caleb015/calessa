import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Names match ignoring case and extra spaces ("ben  lim" is "Ben Lim"). */
export const sameName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, which are easy to mix up

export function generateCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

/** A new invitation code no guest has yet. Gives up after 10 tries. */
export async function uniqueInvitationCode(prisma: Pick<PrismaService, 'guest'>): Promise<string> {
  for (let attempts = 0; attempts < 10; attempts++) {
    const candidate = generateCode();
    const existing = await prisma.guest.findUnique({ where: { invitationCode: candidate } });
    if (!existing) return candidate;
  }
  throw new ConflictException('Could not generate a unique invitation code, please try again');
}

/**
 * The guest with this invitation code, ignoring spaces around it and capitals, so a link typed in lower
 * case (or changed by an app) still works. An exact match wins; codes are unique, so case variants are rare.
 */
export async function guestIdForCode(prisma: Pick<PrismaService, 'guest'>, code: string): Promise<string | null> {
  const trimmed = code.trim();
  if (!trimmed) return null;
  const exact = await prisma.guest.findUnique({ where: { invitationCode: trimmed }, select: { id: true } });
  if (exact) return exact.id;
  const anyCase = await prisma.guest.findFirst({
    where: { invitationCode: { equals: trimmed, mode: 'insensitive' } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return anyCase?.id ?? null;
}
