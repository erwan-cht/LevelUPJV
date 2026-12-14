
-- CreateTable
CREATE TABLE "SaeCommit" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "sha" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorEmail" TEXT NOT NULL,
    "userId" INTEGER,
    "message" TEXT NOT NULL,
    "committedAt" TIMESTAMP(3) NOT NULL,
    "additions" INTEGER NOT NULL DEFAULT 0,
    "deletions" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaeCommit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaePush" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "userId" INTEGER,
    "ref" TEXT NOT NULL,
    "fromSha" TEXT,
    "toSha" TEXT NOT NULL,
    "commitCount" INTEGER NOT NULL DEFAULT 0,
    "reviewStatus" TEXT NOT NULL DEFAULT 'none',
    "review" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaePush_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaeCommit_teamId_committedAt_idx" ON "SaeCommit"("teamId", "committedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SaeCommit_teamId_sha_key" ON "SaeCommit"("teamId", "sha");

-- CreateIndex
CREATE INDEX "SaePush_teamId_createdAt_idx" ON "SaePush"("teamId", "createdAt");

-- AddForeignKey
ALTER TABLE "SaeCommit" ADD CONSTRAINT "SaeCommit_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "SaeTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeCommit" ADD CONSTRAINT "SaeCommit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaePush" ADD CONSTRAINT "SaePush_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "SaeTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaePush" ADD CONSTRAINT "SaePush_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

