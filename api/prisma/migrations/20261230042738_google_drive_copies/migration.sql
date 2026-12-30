-- AlterTable
ALTER TABLE "GalleryImage" ADD COLUMN     "driveAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "driveCopiedAt" TIMESTAMP(3),
ADD COLUMN     "driveError" TEXT,
ADD COLUMN     "driveFileId" TEXT;

-- CreateTable
CREATE TABLE "GoogleDriveConnection" (
    "id" TEXT NOT NULL,
    "refreshTokenSecret" TEXT NOT NULL,
    "accountEmail" TEXT,
    "folderId" TEXT NOT NULL,
    "beforeFolderId" TEXT NOT NULL,
    "afterFolderId" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleDriveConnection_pkey" PRIMARY KEY ("id")
);
