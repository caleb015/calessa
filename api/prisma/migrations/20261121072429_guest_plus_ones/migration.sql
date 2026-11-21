-- AlterTable
ALTER TABLE "Guest" ADD COLUMN     "plusOneOfId" TEXT;

-- CreateIndex
CREATE INDEX "Guest_plusOneOfId_idx" ON "Guest"("plusOneOfId");

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_plusOneOfId_fkey" FOREIGN KEY ("plusOneOfId") REFERENCES "Guest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
