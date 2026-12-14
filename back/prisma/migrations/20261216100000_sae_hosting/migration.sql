
-- CreateTable
CREATE TABLE "SaeDeploy" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "userId" INTEGER,
    "sha" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "kind" TEXT,
    "log" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SaeDeploy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaeDeploy_teamId_createdAt_idx" ON "SaeDeploy"("teamId", "createdAt");

-- AddForeignKey
ALTER TABLE "SaeDeploy" ADD CONSTRAINT "SaeDeploy_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "SaeTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeDeploy" ADD CONSTRAINT "SaeDeploy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

