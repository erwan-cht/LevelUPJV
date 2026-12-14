-- CreateEnum
CREATE TYPE "PlannedExamKind" AS ENUM ('PAPER', 'ONLINE', 'ORAL', 'PROJECT');

-- CreateEnum
CREATE TYPE "PlannedExamStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "PlannedExam" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "subject" "Subject" NOT NULL,
    "kind" "PlannedExamKind" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL,
    "room" TEXT NOT NULL DEFAULT '',
    "program" TEXT NOT NULL DEFAULT '',
    "promo" TEXT NOT NULL,
    "groupId" INTEGER,
    "status" "PlannedExamStatus" NOT NULL DEFAULT 'PENDING',
    "rejectReason" TEXT NOT NULL DEFAULT '',
    "proposedById" INTEGER,
    "reviewedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannedExam_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlannedExam_promo_status_startsAt_idx" ON "PlannedExam"("promo", "status", "startsAt");

-- CreateIndex
CREATE INDEX "PlannedExam_proposedById_status_idx" ON "PlannedExam"("proposedById", "status");

-- AddForeignKey
ALTER TABLE "PlannedExam" ADD CONSTRAINT "PlannedExam_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedExam" ADD CONSTRAINT "PlannedExam_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedExam" ADD CONSTRAINT "PlannedExam_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

