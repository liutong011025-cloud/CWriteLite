-- CreateTable
CREATE TABLE "StoryPerformance" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "claimToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "timeline" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryPerformance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoryPerformance_storyId_inputHash_key" ON "StoryPerformance"("storyId", "inputHash");

-- CreateIndex
CREATE INDEX "StoryPerformance_storyId_updatedAt_idx" ON "StoryPerformance"("storyId", "updatedAt");

-- AddForeignKey
ALTER TABLE "StoryPerformance" ADD CONSTRAINT "StoryPerformance_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
