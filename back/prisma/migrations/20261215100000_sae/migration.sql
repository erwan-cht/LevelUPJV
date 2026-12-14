
-- CreateEnum
CREATE TYPE "SaeStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SaeEventKind" AS ENUM ('REQUIREMENT_CHANGE', 'INCIDENT', 'MESSAGE');

-- CreateEnum
CREATE TYPE "SaeAuthor" AS ENUM ('STUDENT', 'CLIENT', 'TEACHER');

-- CreateTable
CREATE TABLE "Sae" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "brief" TEXT NOT NULL,
    "clientBrief" TEXT NOT NULL,
    "clientName" TEXT NOT NULL DEFAULT 'Le client',
    "promo" TEXT NOT NULL,
    "authorId" INTEGER NOT NULL,
    "status" "SaeStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "teamSize" INTEGER NOT NULL DEFAULT 3,
    "rubric" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sae_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaeMilestone" (
    "id" SERIAL NOT NULL,
    "saeId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "dueAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaeMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaeEvent" (
    "id" SERIAL NOT NULL,
    "saeId" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "kind" "SaeEventKind" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "clientNote" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "SaeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaeTeam" (
    "id" SERIAL NOT NULL,
    "saeId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" INTEGER,
    "memory" TEXT NOT NULL DEFAULT '',
    "grades" JSONB,
    "gradeComment" TEXT NOT NULL DEFAULT '',
    "lastActivityAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaeTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaeTeamMember" (
    "teamId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaeTeamMember_pkey" PRIMARY KEY ("teamId","userId")
);

-- CreateTable
CREATE TABLE "SaeMessage" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "author" "SaeAuthor" NOT NULL,
    "userId" INTEGER,
    "body" TEXT NOT NULL,
    "eventId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaeMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_SaeGroups" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_SaeGroups_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "SaeTeam_saeId_name_key" ON "SaeTeam"("saeId", "name");

-- CreateIndex
CREATE INDEX "SaeMessage_teamId_createdAt_idx" ON "SaeMessage"("teamId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SaeMessage_teamId_eventId_key" ON "SaeMessage"("teamId", "eventId");

-- CreateIndex
CREATE INDEX "_SaeGroups_B_index" ON "_SaeGroups"("B");

-- AddForeignKey
ALTER TABLE "Sae" ADD CONSTRAINT "Sae_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeMilestone" ADD CONSTRAINT "SaeMilestone_saeId_fkey" FOREIGN KEY ("saeId") REFERENCES "Sae"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeEvent" ADD CONSTRAINT "SaeEvent_saeId_fkey" FOREIGN KEY ("saeId") REFERENCES "Sae"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeTeam" ADD CONSTRAINT "SaeTeam_saeId_fkey" FOREIGN KEY ("saeId") REFERENCES "Sae"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeTeam" ADD CONSTRAINT "SaeTeam_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeTeamMember" ADD CONSTRAINT "SaeTeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "SaeTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeTeamMember" ADD CONSTRAINT "SaeTeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeMessage" ADD CONSTRAINT "SaeMessage_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "SaeTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeMessage" ADD CONSTRAINT "SaeMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaeMessage" ADD CONSTRAINT "SaeMessage_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "SaeEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SaeGroups" ADD CONSTRAINT "_SaeGroups_A_fkey" FOREIGN KEY ("A") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SaeGroups" ADD CONSTRAINT "_SaeGroups_B_fkey" FOREIGN KEY ("B") REFERENCES "Sae"("id") ON DELETE CASCADE ON UPDATE CASCADE;

