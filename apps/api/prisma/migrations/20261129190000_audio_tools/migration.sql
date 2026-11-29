-- AlterTable
ALTER TABLE "FileAsset" ADD COLUMN     "bpm" DOUBLE PRECISION,
ADD COLUMN     "lufs" DOUBLE PRECISION,
ADD COLUMN     "musicalKey" TEXT,
ADD COLUMN     "truePeak" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "FileComment" ADD COLUMN     "endSeconds" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "musicalKey" TEXT,
ADD COLUMN     "tempoConfirmed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProjectMarker" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startSec" DOUBLE PRECISION NOT NULL,
    "endSec" DOUBLE PRECISION NOT NULL,
    "color" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectMarker_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectMarker_projectId_startSec_idx" ON "ProjectMarker"("projectId", "startSec");

-- AddForeignKey
ALTER TABLE "ProjectMarker" ADD CONSTRAINT "ProjectMarker_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
