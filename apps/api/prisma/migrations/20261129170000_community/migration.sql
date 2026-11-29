-- CreateEnum
CREATE TYPE "PostKind" AS ENUM ('text', 'track', 'collab', 'event', 'playlist', 'milestone', 'image');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'collab_interest';
ALTER TYPE "NotificationType" ADD VALUE 'social_repost';

-- AlterTable
ALTER TABLE "SocialPost" ADD COLUMN     "collabTags" JSONB,
ADD COLUMN     "collabTitle" TEXT,
ADD COLUMN     "feedback" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "fileId" TEXT,
ADD COLUMN     "hashtags" JSONB,
ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "kind" "PostKind" NOT NULL DEFAULT 'text',
ADD COLUMN     "publicLink" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "repostOfId" TEXT,
ADD COLUMN     "shareCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shortId" TEXT;

-- Posts que já existiam ganham o tipo de acordo com o que citam e um código de link.
UPDATE "SocialPost" SET "kind" = 'playlist' WHERE "playlistId" IS NOT NULL;
UPDATE "SocialPost" SET "kind" = 'track' WHERE "trackId" IS NOT NULL OR ("projectId" IS NOT NULL AND "playlistId" IS NULL);
UPDATE "SocialPost" SET "shortId" = substr(md5("id" || random()::text), 1, 8) WHERE "shortId" IS NULL;

-- CreateTable
CREATE TABLE "SocialPostInterest" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialPostInterest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SocialPostInterest_postId_userId_key" ON "SocialPostInterest"("postId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialPost_shortId_key" ON "SocialPost"("shortId");

-- CreateIndex
CREATE INDEX "SocialPost_createdAt_idx" ON "SocialPost"("createdAt");

-- CreateIndex
CREATE INDEX "SocialPost_authorId_createdAt_idx" ON "SocialPost"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "SocialPost_kind_createdAt_idx" ON "SocialPost"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPost" ADD CONSTRAINT "SocialPost_repostOfId_fkey" FOREIGN KEY ("repostOfId") REFERENCES "SocialPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPostInterest" ADD CONSTRAINT "SocialPostInterest_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPostInterest" ADD CONSTRAINT "SocialPostInterest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
