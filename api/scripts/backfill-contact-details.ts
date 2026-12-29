/**
 * One-off: copy emails and phones given on RSVPs onto guest profiles where the profile box is empty.
 *
 *   npx tsx scripts/backfill-contact-details.ts                            # dry run: lists what would be filled
 *   npx tsx scripts/backfill-contact-details.ts --apply=<emails>,<phones>  # fills them, only if the counts still match
 *
 * Uses DATABASE_PRISMA_URL. Back up first when running against production. Never overwrites a filled box.
 */
import { PrismaClient } from '@prisma/client';
import { applyContactBackfill, planContactBackfill } from '../src/rsvp/contact-details';

async function main() {
  const prisma = new PrismaClient();
  try {
    const apply = process.argv.find(a => a.startsWith('--apply='));
    const plan = await planContactBackfill(prisma);
    for (const f of plan) console.log(`FILL  ${f.name}: ${[f.email && 'email', f.phone && 'phone'].filter(Boolean).join(' and ')}`);
    const emails = plan.filter(f => f.email).length;
    const phones = plan.filter(f => f.phone).length;
    console.log(`${emails} emails and ${phones} phones to fill, for ${plan.length} guests.`);
    if (apply) {
      const [e, p] = apply.split('=')[1].split(',').map(Number);
      const done = await applyContactBackfill(prisma, { emails: e, phones: p });
      console.log(`Filled ${done.emails} emails and ${done.phones} phones.`);
    } else {
      console.log(`Dry run. To fill them: --apply=${emails},${phones}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(err => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
