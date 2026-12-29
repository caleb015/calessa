/**
 * One-off: turn plus-one names saved on RSVPs (before they became guests) into plus-one guests.
 *
 *   npx tsx scripts/backfill-plus-ones.ts                 # dry run: lists what would be added
 *   npx tsx scripts/backfill-plus-ones.ts --apply=<count> # adds them, only if the count still matches
 *
 * Uses DATABASE_PRISMA_URL. Back up first when running against production.
 */
import { PrismaClient } from '@prisma/client';
import { applyPlusOneBackfill, planPlusOneBackfill } from '../src/rsvp/backfill-plus-ones';

async function main() {
  const prisma = new PrismaClient();
  try {
    const apply = process.argv.find(a => a.startsWith('--apply='));
    const plan = await planPlusOneBackfill(prisma);
    for (const p of plan) {
      console.log(`${p.create ? 'ADD ' : 'SKIP'}  ${p.plusOneName}  (plus one of ${p.hostName})${p.skipped ? `: ${p.skipped}` : ''}`);
    }
    const count = plan.filter(p => p.create).length;
    console.log(`${count} to add, ${plan.length - count} skipped.`);
    if (apply) {
      const added = await applyPlusOneBackfill(prisma, Number(apply.split('=')[1]));
      console.log(`Added ${added}.`);
    } else {
      console.log(`Dry run. To add them: --apply=${count}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(err => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
