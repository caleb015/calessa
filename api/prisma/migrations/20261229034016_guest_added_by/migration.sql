-- AlterTable
ALTER TABLE "Guest" ADD COLUMN     "addedById" TEXT;

-- CreateIndex
CREATE INDEX "Guest_addedById_idx" ON "Guest"("addedById");

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "Guest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
